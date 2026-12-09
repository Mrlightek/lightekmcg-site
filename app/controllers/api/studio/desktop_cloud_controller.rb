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

      def venture_readiness
        phase = params.require(:phase).to_s
        raise ArgumentError, "Unknown venture stage" unless %w[enrollment drop operations launch].include?(phase)
        site = phase == "drop" ? site_context : website
        LightekPwa::Policy.new(user: current_user, site: site).authorize!("home")
        return render(json: { site_id: site.id.to_s }) if phase == "enrollment"

        checks = {}
        posts = {}
        if phase != "operations"
          posts[:cut] = venture_attachment(site, :cut, "video/mp4", require_id: phase == "launch")
          posts[:bundle] = venture_attachment(site, :bundle, Post::SHOW_PACKAGE_TYPE, require_id: phase == "launch")
          checks[:cut], checks[:bundle] = posts[:cut].present?, posts[:bundle].present?
          checks[:bundle] = false if posts[:cut] == posts[:bundle]
        end
        checks.merge!(venture_operations(site, params.require(:venture_title).to_s)) unless phase == "drop"
        if phase == "launch"
          checks[:storefront] = LightekCommerce::Product.where(site: site, published: true).exists?
          page = site.home_page
          checks[:infrastructure] = site.manifest.to_h["hosted_application_key"].present? &&
            !!(page&.published? && page.sections.exists?)
        end
        readiness = { checks: checks, posts: posts, host: phase == "launch" ? site.host : nil }
        if %w[operations launch].include?(phase)
          readiness[:rules_version] = 2
          readiness[:money_rules] = LightekPwa::VentureMoneyReadiness.new(user: current_user, site: site).summary(susu_linked: checks.fetch(:susu))
        end
        render json: readiness
      end

      private

      def venture_attachment(site, key, content_type, require_id:)
        id = params["#{key}_post"].to_s
        checksum = params.require("#{key}_checksum").to_s
        valid_id = (!require_id && id.empty?) || id.match?(/\A[1-9][0-9]{0,18}\z/)
        raise ArgumentError, "Invalid publication reference" unless valid_id &&
          checksum.match?(/\A[A-Za-z0-9+\/]{22}==\z/)
        posts = Post.unexpired.where(site_id: site.id, user_id: current_user.id, parent_id: nil,
          visibility: "public", audience: "everyone", moderation_state: "published")
        posts = posts.where(id: id) if id.present?
        posts.joins(media_attachments: :blob).where(active_storage_blobs: { content_type: content_type, checksum: checksum })
          .order(id: :desc).pick("posts.id")&.to_s
      end

      def venture_operations(site, title)
        raise ArgumentError, "Invalid venture name" if title.blank? || title.length > 80 || title.match?(/[[:cntrl:]]/)
        profile = current_user.profile
        creator_card = profile.present? && profile.handle.present? && profile.display_name.present?
        susu = SusuMembership.where(user: current_user).exists? || SusuGroup.where(organizer: current_user).exists?
        employer = LightekPeople::Access.employers_for(current_user).find_by(id: site.tenant_id) if site.tenant_type == "User"
        accounting = if employer
          access = LightekAccounting::Access.new(actor: current_user, employer: employer)
          (employer.can_access_feature?("commerce_workspace") || employer.can_access_feature?("bookkeeping_workspace")) &&
            access.allowed?(:read) && access.books.where(name: title).exists?
        end
        { creator_card: !!creator_card, susu: !!susu, accounting: !!accounting }
      end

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
