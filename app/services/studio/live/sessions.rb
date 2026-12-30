# frozen_string_literal: true

module Studio
  module Live
    class Sessions
      class Busy < StandardError; end
      def self.scope = StudioLiveOperation.where("metadata ->> 'broadcaster' = ?", "browser_v1")
      def self.for_user(user)
        ::Gatekeeper::StudioLivePolicy.authorize!(user: user)
        scope.where("CAST(metadata ->> 'owner_id' AS TEXT) = ?", user.id.to_s)
      end
      def self.find!(id, user)
        operation = scope.find(id)
        ::Gatekeeper::StudioLivePolicy.authorize!(user: user, operation: operation)
        authorize_content!(operation, user)
        operation
      end
      def self.authorize_content!(operation, user)
        return unless %w[lightek simulcast].include?(operation.metadata["destination"])
        access=LightekCommunity::Access.new(user: user, site_id: operation.studio_project.site_id)
        post=access.posts.find(operation.metadata.fetch("post_id"))
        access.participate!(post.community) if post.community
      end
      def self.create!(user:, destination:, title:, site: nil, community_slug: nil, audience: "everyone", supporters_only: false, ticket_cents: nil)
        ::Gatekeeper::StudioLivePolicy.authorize!(user: user)
        LightekPwa::Policy.new(user: user, site: site).authorize!("watch") if %w[lightek simulcast].include?(destination) && site
        raise ArgumentError, "Choose a supported destination." unless %w[test tiktok restream lightek simulcast channel_input].include?(destination)
        if destination == "channel_input"
          raise ArgumentError, "Choose a site for the channel contribution." unless site
          Studio::Broadcasting::Access.authorize!(user, site)
        end
        provider = destination == "simulcast" ? "restream" : destination
        if !%w[test lightek channel_input].include?(destination) && !Destination.configured?(user, provider: provider)
          raise Destination::Unavailable, "Configure your #{Destination.provider!(provider)[:label]} streaming destination first."
        end
        raise Encoder::Failure, "FFmpeg is not installed on the application server." unless Encoder.available?
        raise ArgumentError, "A configured site is required for Lightek broadcasts." if %w[lightek simulcast].include?(destination) && !site
        if ticket_cents.present?
          unless destination == "lightek" && !supporters_only && community_slug.blank? && audience == "everyone"
            raise ArgumentError, "For tickets choose Lightek, My Space, everyone and turn off subscription access."
          end
          unless ticket_cents.to_s.match?(/\A[0-9]{3,6}\z/) && (100..100_000).cover?(ticket_cents.to_i)
            raise ArgumentError, "Enter a ticket price between $1 and $1,000."
          end
          ticket_cents = ticket_cents.to_i
        else
          ticket_cents = nil
        end
        if supporters_only || ticket_cents
          raise ArgumentError, "Supporter streams require Lightek only." unless destination == "lightek"
          unless user.profile && LightekPwa::CreatorSupport.enabled?(site) &&
              LightekPwa::CreatorOffer.exists?(site: site, creator: user, enabled: true)
            raise ArgumentError, "Enable a creator subscription offer first."
          end
        end
        title = title.to_s.strip
        raise ArgumentError, "Enter a broadcast title of 1–120 characters." unless title.length.between?(1, 120)
        user.with_lock do
          # Serialize capacity reservations across Passenger processes on PostgreSQL.
          user.class.connection.execute("SELECT pg_advisory_xact_lock(54182931)") if user.class.connection.adapter_name == "PostgreSQL"
          scope.where(status: %w[draft connecting live]).where("updated_at < ?", 45.seconds.ago).update_all(status: "failed", error_message: "Capture connection expired.", ended_at: Time.current)
          raise Busy, "End your current broadcast session before starting another." if for_user(user).where(status: %w[draft connecting live]).exists?
          raise Busy, "The broadcaster is at capacity. Try again after another session ends." if scope.where(status: %w[draft connecting live]).count >= 2
          project = StudioProject.create!(owner: user, site: site, name: title, description: "Lightek browser broadcast")
          operation=StudioLiveOperation.create!(studio_project: project, platform: %w[test lightek simulcast channel_input].include?(destination) ? "lightek_streaming" : "tiktok", status: "draft", credential_ref: %w[test lightek channel_input].include?(destination) ? nil : Destination.slug(user, provider: provider),
            metadata: { "broadcaster" => "browser_v1", "owner_id" => user.id, "destination" => destination, "title" => title, "supporters_only" => supporters_only, "ticket_cents" => ticket_cents })
          if %w[lightek simulcast].include?(destination)
            access=LightekCommunity::Access.new(user: user, site_id: site&.id)
            community=community_slug.present? ? access.community!(community_slug) : nil
            access.participate!(community) if community
            LightekCommunity::Audience.authorize!(audience, profile: user.profile, super_admin: access.super_admin?)
            LightekCommunity::Audience.compatible!(community, audience)
            post=Post.create!(user: user, site: site, community: community, kind: "live", distribution: "lightek_streaming", title: title, audience: audience,
              visibility: community&.visibility=="private" ? "community" : "public", request_key: "live-#{operation.id}", metadata: { "live_operation_id"=>operation.id, "supporters_only"=>supporters_only, "ticket_cents"=>ticket_cents })
            operation.update!(metadata: operation.metadata.merge("post_id"=>post.id))
          end
          operation
        end
      end
      def self.playback_allowed?(operation, site, creator, viewer)
        if operation.metadata["ticket_cents"]
          return false unless viewer && creator
          return true if viewer.id == creator.id
          return false unless operation.status == "live" && operation.metadata["post_id"].present?
          return LightekPwa::CreatorPayment.where(site: site, creator: creator, supporter: viewer,
            post_id: operation.metadata["post_id"], kind: "ticket").includes(:order).any? do |payment|
              payment.valid_ticket?(operation.metadata["ticket_cents"])
            end
        end
        return true unless operation.metadata["supporters_only"]
        return false unless viewer && creator
        return true if viewer.id == creator.id
        LightekPwa::CreatorPayment.where(site: site, creator: creator, supporter: viewer,
          kind: "subscription").includes(order: :commerce_subscription).any?(&:active_subscription?)
      end
      def self.ticket(operation, user)
        Rails.application.message_verifier("studio_live").generate({ "operation_id" => operation.id, "user_id" => user.id }, purpose: "browser_broadcast", expires_in: 2.minutes)
      end
      def self.from_ticket!(ticket, user)
        data = Rails.application.message_verifier("studio_live").verified(ticket.to_s, purpose: "browser_broadcast")
        raise ::Gatekeeper::StudioLivePolicy::Denied, "Broadcast connection expired. Start a new session." unless data && data["user_id"].to_s == user.id.to_s
        find!(data.fetch("operation_id"), user)
      end
      def self.event!(operation, event, error = nil)
        status = { "sending" => "live", "ended" => "ended", "failed" => "failed" }.fetch(event)
        attrs = { status: status, updated_at: Time.current }
        attrs[:started_at] = Time.current if status == "live"
        attrs.merge!(ended_at: Time.current, error_message: error) if %w[ended failed].include?(status)
        scope.where(id: operation.id, status: %w[connecting live ending]).update_all(attrs)
        Post.where(id: operation.metadata["post_id"], user_id: operation.metadata["owner_id"]).update_all(expires_at: 24.hours.from_now) if %w[ended failed].include?(status)
      end
    end
  end
end
