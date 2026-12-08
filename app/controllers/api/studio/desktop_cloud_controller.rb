# frozen_string_literal: true

module Api
  module Studio
    class DesktopCloudController < ApplicationController
      protect_from_forgery with: :exception
      before_action { response.set_header("Cache-Control", "private, no-store") }
      rescue_from ActiveRecord::RecordNotFound do
        render json: { error: "Cloud resource not found" }, status: :not_found
      end
      rescue_from LightekAgency::PackagePolicy::Denied, LightekPwa::Policy::Denied do
        render json: { error: "Cloud workspace access is required" }, status: :forbidden
      end
      rescue_from ArgumentError, JSON::ParserError, ActiveRecord::RecordInvalid do |error|
        render json: { error: error.message }, status: :unprocessable_entity
      end

      def page
        record = website.pages.find(params[:id])
        render json: page_payload(record)
      end

      def update_page
        title = params.require(:title).to_s.strip
        raise ArgumentError, "Use a page title up to 160 characters" if title.blank? || title.length > 160 || title.match?(/[[:cntrl:]]/)
        record = website.pages.find(params[:id])
        record.with_lock do
          if record.title != title
            if page_revision(record) != params.require(:revision)
              return render json: { error: "The page changed since it was loaded" }, status: :conflict
            end
            record.update!(title: title)
          end
        end
        render json: page_payload(record).merge(status: "completed")
      end

      def show_upload
        site = site_context
        LightekPwa::Policy.new(user: current_user, site: site).authorize!("create")
        LightekPwa::Network.require_local_write!(user: current_user, site: site)
        file = params.require(:file)
        unless file.respond_to?(:tempfile) && File.extname(file.original_filename).downcase == ".ltkshow" &&
               file.size.positive? && file.size <= 70.megabytes
          raise ArgumentError, "Choose a .ltkshow bundle up to 70 MB"
        end
        profile = JSON.parse(file.tempfile.read)
        unless profile.is_a?(Hash) && profile["format"] == "lightek.show-profile" && profile["version"] == 1 &&
               profile["profile"].is_a?(Hash) && profile["assets"].is_a?(Hash)
          raise ArgumentError, "Choose a version 1 Lightek show bundle"
        end
        file.tempfile.rewind
        blob = ActiveStorage::Blob.create_and_upload!(io: file.tempfile, filename: file.original_filename,
          content_type: Post::SHOW_PACKAGE_TYPE, identify: false,
          metadata: { "lightek_user_id" => current_user.id, "lightek_site_id" => site.id })
        render json: { signed_id: blob.signed_id }, status: :created
      end

      private

      def site_context
        LightekPwa::SiteContext.resolve(request.host) || raise(ActiveRecord::RecordNotFound)
      end

      def website
        site = LightekSettings::WebsiteIdentity.sites_for(current_user).find(site_context.id)
        raise ActiveRecord::RecordNotFound if current_user.role == "client" && site.tenant != current_user
        LightekAgency::PackagePolicy.authorize!(site.tenant, "website")
        site
      end

      def page_revision(record)
        record.updated_at.utc.iso8601(6)
      end

      def page_payload(record)
        { id: record.id, title: record.title, slug: record.slug, revision: page_revision(record) }
      end
    end
  end
end
