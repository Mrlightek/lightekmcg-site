# frozen_string_literal: true

namespace :lightek do
  desc "Install the Dymond Mine rooms for a site and its designated owner"
  task :install_dymond_mine, %i[site_id owner_profile_id] => :environment do |_task, args|
    site = DymondSite::Site.find(Integer(args[:site_id]))
    owner = Profile.find(Integer(args[:owner_profile_id]))
    LightekCommunity::DymondMine.install!(site: site, owner: owner)
    puts "Dymond Mine installed for site #{site.id}"
  end
end
