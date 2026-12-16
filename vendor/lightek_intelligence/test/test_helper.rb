# frozen_string_literal: true
$LOAD_PATH.unshift File.expand_path("../lib", __dir__)
require "minitest/autorun"
require "li"
require "li/scenario"
require "li/adapters/redis_cache"
require "li/adapters/sidekiq_jobs"

module Helpers
  include LI

  def port(*a, **k) = Scenario.port(*a, **k)
  def mkcap(lineage, ins, out, result, **kw) = Scenario.cap(lineage, ins, out, result, **kw)
  def vec(c, pts, resolver: nil) = Scenario.with_vectors(c, pts, resolver: resolver)

  def area_cap(l = "geo.area")
    vec(mkcap(l, [port("l", "length", "m"), port("w", "width", "m")], port("a", "area", "m2"), ["mul", ["v", "l"], ["v", "w"]], tags: %w[area]),
        [{ "l" => "3", "w" => "4" }, { "l" => "5", "w" => "2" }, { "l" => "7/2", "w" => "2" }])
  end

  def store_with(*caps)
    s = Store.new
    caps.each { |c| s.put(c); s.activate(c.id) }
    s
  end

  def world(central_opts = {}) = Scenario.setup(central_opts)
end
