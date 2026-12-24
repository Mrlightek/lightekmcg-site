# frozen_string_literal: true

# Explicit local-owner bootstrap only, never called by image build or startup.
require "json"
abort "Local lab only" unless ENV["LIGHTEK_CLOUD_OS_LOCAL_LAB"] == "1" && ENV["STUDIO_CLOUD_HOST_MODE"] == "mac_vm"
abort "Existing administrator; use the existing account recovery workflow" if User.exists?(role: "super_admin")
input = JSON.parse(STDIN.read)
User.create!(email_address: input.fetch("email"), first_name: input.fetch("first_name"),
             last_name: input.fetch("last_name"), role: "super_admin",
             password: input.fetch("password"), password_confirmation: input.fetch("password"))
puts "Local administrator created. Existing login and MFA rules remain in force."
