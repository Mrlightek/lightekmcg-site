# frozen_string_literal: true
module LI
  # Exact multivariate Laurent polynomial over Q whose "variables" are atoms:
  #   "v:x" variable, "c:pi" constant, "o:<canonical json>" opaque canonical sub-expression.
  # Monomial = sorted [[atom, exponent], ...]; polynomial = {monomial => Rational}.
  # Two ring-equivalent expressions have identical Poly (and identical to_expr) -- this is the
  # normal form used to reduce problems "to lowest terms".
  class Poly
    class TooComplex < StandardError; end
    MAX_TERMS = 400
    ONE = [].freeze
    attr_reader :terms

    def initialize(terms = {})
      @terms = terms.reject { |_, c| c == 0 }.freeze
    end

    def self.const(r) = new({ ONE => Rational(r) })
    def self.atom(key) = new({ [[key, 1]].freeze => Rational(1) })
    def self.zero = new({})

    def self.mono_mul(a, b)
      h = Hash.new(0)
      a.each { |k, e| h[k] += e }
      b.each { |k, e| h[k] += e }
      h.reject { |_, e| e == 0 }.sort.map(&:freeze).freeze
    end

    def +(other) = Poly.new(terms.merge(other.terms) { |_, a, b| a + b })
    def -@ = Poly.new(terms.transform_values(&:-@))
    def -(other) = self + (-other)
    def scale(r) = Poly.new(terms.transform_values { |c| c * r })

    def *(other)
      out = Hash.new(0)
      terms.each do |m1, c1|
        other.terms.each do |m2, c2|
          out[Poly.mono_mul(m1, m2)] += c1 * c2
        end
        raise TooComplex if out.size > MAX_TERMS * 4
      end
      p = Poly.new(out)
      raise TooComplex if p.terms.size > MAX_TERMS
      p
    end

    def pow(n)
      raise ArgumentError unless n.is_a?(Integer) && n >= 0
      result = Poly.const(1)
      base = self
      while n > 0
        result *= base if n.odd?
        n >>= 1
        base *= base if n > 0
      end
      result
    end

    def constant? = terms.empty? || (terms.size == 1 && terms.key?(ONE))
    def constant_value = terms[ONE] || Rational(0)
    def zero? = terms.empty?
    def ==(other) = other.is_a?(Poly) && terms == other.terms
    def hash = terms.hash
    alias eql? ==

    # Multiplicative inverse. Exact for constants and single monomials (Laurent);
    # otherwise an opaque atom inv(canonical expression).
    def inverse
      raise ZeroDivisionError, "division by zero polynomial" if zero?
      if constant?
        Poly.const(1 / constant_value)
      elsif terms.size == 1
        (m, c), = terms.to_a
        Poly.new({ m.map { |k, e| [k, -e].freeze }.freeze => 1 / c })
      else
        Poly.atom("o:" + Canon.json(["inv", to_expr]))
      end
    end

    def self.mono_key(m) = m.map { |k, e| "#{k}^#{e}" }.join("*")

    def self.atom_expr(key)
      kind, rest = key.split(":", 2)
      case kind
      when "v" then ["v", rest]
      when "c" then ["c", rest]
      else JSON.parse(rest)
      end
    end

    def to_expr
      return Expr.n(0) if zero?
      sorted = terms.sort_by { |m, _| Poly.mono_key(m) }
      parts = sorted.map { |m, c| term_expr(m, c) }
      parts.size == 1 ? parts[0] : ["add", *parts]
    end

    def free_atoms = terms.keys.flat_map { |m| m.map(&:first) }.uniq

    private

    def term_expr(m, c)
      factors = m.map { |k, e| e == 1 ? Poly.atom_expr(k) : ["pow", Poly.atom_expr(k), Expr.n(e)] }
      parts = (c == 1 && !factors.empty? ? [] : [Expr.n(c)]) + factors
      parts.size == 1 ? parts[0] : ["mul", *parts]
    end
  end
end
