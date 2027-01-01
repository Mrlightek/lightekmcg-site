# frozen_string_literal: true

require "json"

module LightekCommunity
  module DymondMine
    CATALOG = JSON.parse(File.read(File.expand_path("../../../config/dymond_mine.json", __dir__)), freeze: true)
    BOOK_CLUB_TOPICS = {
      "spoiler-free" => [
        "Episode 1 · The Familiar Stranger (spoiler-free)",
        "What drew you into Crystal Shells? Share first impressions here and save plot reveals for the full discussion."
      ],
      "full-discussion" => [
        "Episode 1 · The Familiar Stranger (full discussion)",
        "Spoilers for Episode 1 are welcome here. Which moment stayed with you, and what do you think it sets up?"
      ]
    }.freeze

    def self.rooms
      CATALOG.flat_map { |group| group.fetch("rooms") }
    end

    def self.slug(site_id, key)
      "dymond-mine-#{site_id}-#{key}"
    end

    def self.slugs(site_id)
      rooms.map { |key, *| slug(site_id, key) }
    end

    def self.room?(community)
      community && community.slug&.start_with?("dymond-mine-") && slugs(community.site_id).include?(community.slug)
    end

    def self.directory(records, site_id, presenter)
      by_slug = records.index_by(&:slug)
      CATALOG.filter_map do |group|
        visible = group.fetch("rooms").filter_map do |key, *|
          record = by_slug[slug(site_id, key)]
          presenter.community(record) if record
        end
        { name: group.fetch("name"), rooms: visible } if visible.any?
      end
    end

    def self.install_staging!(configuration, environment: ENV)
      host = configuration.fetch("domain")
      email = configuration.fetch("owner_email")
      unless environment["LIGHTEK_RELEASE_ASSURANCE_TARGET"] == "1" &&
          environment["LIGHTEK_DEPLOYED_SITE_HOST"] == host &&
          host.match?(/\Abatch-d-[a-z0-9-]+\.staging\.(?:[a-z0-9-]+\.)+[a-z]{2,}\z/) &&
          email.match?(/\Astaging-[a-z0-9-]+@example\.test\z/)
        raise ArgumentError, "Dymond Mine staging activation requires the bound Release Assurance host and synthetic owner"
      end

      site = DymondSite::Site.find_by!(host: host)
      owner = User.find_by!(email_address: email).profile
      raise ArgumentError, "Dymond Mine staging owner needs a profile" unless owner

      install!(site: site, owner: owner)
      installed = Community.where(site: site, slug: slugs(site.id)).count
      raise "Dymond Mine staging activation is incomplete" unless installed == rooms.size

      installed
    end

    def self.install!(site:, owner:)
      site.with_lock do
        rooms.each do |key, name, description, audience|
          room = Community.find_or_create_by!(site: site, slug: slug(site.id, key)) do |record|
            record.assign_attributes(name: name, description: description, owner_profile: owner,
              audience: audience || "everyone", visibility: "public", sections: %w[conversations members about])
          end
          room.memberships.find_or_create_by!(profile_id: room.owner_profile_id) { |membership| membership.role = "owner" }
        end
        club = Community.find_by!(site: site, slug: slug(site.id, "crystal-shells"))
        BOOK_CLUB_TOPICS.each do |key, (title, content)|
          Post.find_or_create_by!(site: site, community: club, user_id: club.owner_profile.user_id,
            request_key: "#{club.slug}-episode-1-#{key}") do |post|
            post.assign_attributes(title: title, content: content, kind: "post", visibility: "public", audience: club.audience)
          end
        end
      end
    end
  end
end
