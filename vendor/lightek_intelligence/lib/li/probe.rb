# frozen_string_literal: true
module LI
  # Deterministic pseudo-random probe points (SHA-256 based, identical on every machine).
  # Used for validation, dedup and conflict detection. Coordinates are drawn from a set of
  # SET+1 distinct rationals per variable => Schwartz-Zippel bound d/SET per point for degree d.
  module Probe
    SET = 1009
    DEFAULT_RANGE = [Rational(1, 2), Rational(64)].freeze
    @salt = ""

    class << self
      # Deployment secret mixed into every probe seed. A central server SHOULD set a private salt so a
      # contributor cannot pre-compute a function that agrees with the (otherwise public) probe points.
      attr_accessor :salt
    end

    module_function

    def frac(seed, k, i)
      Rational(Digest::SHA256.digest("#{Probe.salt}|#{seed}:#{k}:#{i}").unpack1("Q>") % SET + 1, SET + 1)
    end

    def points(ranges, n, seed: "li")
      (0...n).map do |k|
        ranges.each_with_index.map { |(lo, hi), i| lo + (hi - lo) * frac(seed, k, i) }
      end
    end

    def diag(lo, hi, arity, n, seed: "li-diag")
      (0...n).map { |k| Array.new(arity, lo + (hi - lo) * frac(seed, k, 0)) }
    end
  end
end
