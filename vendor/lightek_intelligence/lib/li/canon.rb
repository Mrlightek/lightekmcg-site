# frozen_string_literal: true
module LI
  # Canonical JSON: sorted keys, no whitespace, no floats. Digest = SHA-256.
  module Canon
    module_function

    def json(o)
      case o
      when Hash
        "{" + o.map { |k, v| [k.to_s, v] }.sort_by(&:first)
               .map { |k, v| "#{JSON.generate(k)}:#{json(v)}" }.join(",") + "}"
      when Array then "[" + o.map { |v| json(v) }.join(",") + "]"
      when Symbol then JSON.generate(o.to_s)
      when Float
        raise ArgumentError, "floats are not allowed in canonical knowledge" unless o.finite?
        JSON.generate(o)
      else JSON.generate(o)
      end
    end

    def digest(o) = Digest::SHA256.hexdigest(json(o))

    # Deep copy with string keys (JSON round trip).
    def dup(o) = JSON.parse(JSON.generate(o))

    def rat(r)
      r = Rational(r)
      r.denominator == 1 ? r.numerator.to_s : "#{r.numerator}/#{r.denominator}"
    end
  end
end
