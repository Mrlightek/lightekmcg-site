# frozen_string_literal: true
module LI
  module Adapters
    # Drop-in replacement for LI::Cache::Memory backed by Redis. `client` is any object responding to
    # get(key) and set(key, value, ex: seconds) (redis-rb, Rails.cache.redis, ...). No hard dependency on the gem.
    class RedisCache
      def initialize(client, namespace: "li:memo:", ttl: 86_400)
        @c = client
        @ns = namespace
        @ttl = ttl
      end

      def get(key)
        raw = @c.get(@ns + key)
        raw && JSON.parse(raw)
      end

      def set(key, value)
        @c.set(@ns + key, JSON.generate(value), ex: @ttl)
        value
      end
    end
  end
end
