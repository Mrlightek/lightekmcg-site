# frozen_string_literal: true
module LI
  # Instance-level result memo. Interface (get/set) matches a thin Redis wrapper, see adapters/redis_cache.rb.
  module Cache
    # entries remember which capsules produced the value; the optimizer ignores them once any is inactive
    def self.encode(v, cids = []) = (v.is_a?(Float) ? { "f" => v } : { "r" => Canon.rat(v) }).merge("c" => cids)
    def self.decode(h) = h["f"] ? h["f"] : Rational(h["r"])
    def self.cids(h) = h["c"] || []

    class Memory
      attr_reader :hits, :misses

      def initialize(max: 4096) = (@max = max; @h = {}; @hits = 0; @misses = 0)
      def size = @h.size

      def get(k)
        if @h.key?(k)
          @hits += 1
          v = @h.delete(k)
          @h[k] = v
        else
          @misses += 1
          nil
        end
      end

      def set(k, v)
        @h.delete(k)
        @h[k] = v
        @h.delete(@h.keys.first) while @h.size > @max
        v
      end
    end
  end
end
