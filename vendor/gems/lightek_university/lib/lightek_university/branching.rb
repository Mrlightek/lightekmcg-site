# frozen_string_literal: true

module LightekUniversity
  module Branching
    module_function

    def route(manifest, failures, passed)
      should = failures.map do |key, reasons|
        drill = manifest.fetch("should").fetch(key)
        {"branch" => "should/#{drill.fetch('id')}", "instructions" => drill.fetch("instructions"),
         "reasons" => reasons}
      end
      could = if passed
        manifest.fetch("could").map do |extension|
          {"branch" => "could/#{extension.fetch('id')}", "instructions" => extension.fetch("instructions"),
           "status" => yield(extension.fetch("check")) ? "earned" : "unlocked",
           "bonus_points" => extension.fetch("bonus_points")}
        end
      else
        []
      end
      bonus = could.select { |item| item.fetch("status") == "earned" }.sum { |item| item.fetch("bonus_points") }
      [{"should" => should, "could" => could}, {"earned" => bonus.positive?, "bonus_points" => bonus}]
    end
  end
end
