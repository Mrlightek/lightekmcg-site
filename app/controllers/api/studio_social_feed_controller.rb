# frozen_string_literal: true

module Api
  # Read-only, site-scoped video feed for Studio's embedded first-party web view.
  # Authentication and media requests use the same Rails session, including MFA.
  class StudioSocialFeedController < ApplicationController
    include StudioBlobStreaming
    allow_unauthenticated_access only: %i[index media]
    protect_from_forgery with: :exception
    before_action :private_response
    before_action :resolve_tab
    before_action :require_feed_session
    before_action :resolve_feed

    rescue_from ActiveRecord::RecordNotFound do
      render plain: "Video or Lightek site not found.", status: :not_found
    end
    rescue_from LightekPwa::Policy::Denied, LightekCommunity::AccessDenied do
      render plain: "This feed is not available for your account.", status: :forbidden
    end

    TYPES = %w[video/mp4 video/quicktime].freeze
    PAGE_SIZE = 20

    def index
      records = video_posts
      if params[:before].present?
        raise ActiveRecord::RecordNotFound unless params[:before].to_s.match?(/\A[1-9]\d{0,17}\z/)
        records = records.where("posts.id < ?", params[:before].to_i)
      end
      rows = records.order(id: :desc).includes(user: :profile, media_attachments: :blob).limit(PAGE_SIZE + 1).to_a
      @next_before = rows.length > PAGE_SIZE ? rows[PAGE_SIZE - 1].id : nil
      @cards = rows.first(PAGE_SIZE).map do |post|
        attachment = post.media.find { |file| TYPES.include?(file.blob.content_type) }
        { id: post.id, title: post.title.presence || "Video", author: post.user.profile&.public_display_name || "Creator",
          profile_id: post.user.profile&.id, url: "/api/lightek/studio-feed/posts/#{post.id}/media/#{attachment.id}?tab=#{@tab}",
          content_type: attachment.blob.content_type }
      end
      @signed_in = current_user.present?
      respond_to do |format|
        format.html { render :index, layout: false }
        format.json { render json: { tab: @tab, signed_in: @signed_in, posts: @cards, next_before: @next_before } }
      end
    end

    def media
      post = video_posts.find(params[:post_id])
      blob = post.media.find(params[:attachment_id]).blob
      raise ActiveRecord::RecordNotFound unless TYPES.include?(blob.content_type)
      response.headers["X-Content-Type-Options"] = "nosniff"
      stream_blob(blob)
    end

    private

    def private_response
      response.headers["Cache-Control"] = "private, no-store"
      response.headers["Referrer-Policy"] = "same-origin"
      response.headers["X-Content-Type-Options"] = "nosniff"
    end

    def resolve_tab
      @tab = params.fetch(:tab, "discover").to_s
      raise ActiveRecord::RecordNotFound unless %w[discover following].include?(@tab)
    end

    def require_feed_session
      # Guests may see discovery, but a signed-in session must go through the
      # inherited full authentication checks (including MFA and delegation).
      require_authentication if authenticated? || @tab == "following"
    end

    def resolve_feed
      site = LightekPwa::SiteContext.resolve(request.host)
      policy = LightekPwa::Policy.new(user: current_user, site: site)
      policy.authorize!("home")
      policy.authorize!("watch")
      @access = LightekCommunity::Access.new(user: current_user, site_id: site.id)
      @access.require_profile! if @tab == "following"
    end

    def video_posts
      records = @access.posts.where(parent_id: nil, moderation_state: "published")
      if @tab == "following"
        followed = LightekSocial::Follow.where(follower_profile_id: @access.profile.id).select(:followed_profile_id)
        records = records.where(visibility: %w[public followers community], user_id: Profile.where(id: followed).select(:user_id))
      else
        records = records.where(visibility: "public")
      end
      # Filtering in SQL before pagination avoids empty pages full of non-video posts.
      records.joins(media_attachments: :blob).where(active_storage_blobs: { content_type: TYPES }).distinct
    end
  end
end
