# frozen_string_literal: true
module LI
  # Reduces expressions to a canonical normal form ("lowest terms"):
  #  * ring operations (+,-,*, integer powers, division by monomials) -> exact Laurent polynomial
  #  * constants folded exactly (Rational), comparisons -> sign tests of normalised polynomials
  #  * boolean/min/max/if flattened, sorted, de-duplicated
  #  * calls to other capsules are inlined (when a resolver can find them)
  module Simplify
    MAXPOW = 64
    module_function

    def ex(node, subst: {}, resolver: nil) = poly(node, subst: subst, resolver: resolver).to_expr

    def opaque(expr) = Poly.atom("o:" + Canon.json(expr))
    def bool_atom(b) = opaque(["b", b])

    def lit_bool(e)
      e.is_a?(Array) && e[0] == "b" ? e[1] : nil
    end

    def poly(node, subst: {}, resolver: nil)
      p = ->(c) { poly(c, subst: subst, resolver: resolver) }
      e = ->(c) { poly(c, subst: subst, resolver: resolver).to_expr }
      case node[0]
      when "n" then Poly.const(Rational(node[1]))
      when "v" then subst.fetch(node[1]) { Poly.atom("v:#{node[1]}") }
      when "c" then Poly.atom("c:#{node[1]}")
      when "b" then bool_atom(node[1])
      when "na" then opaque(["na"])
      when "add" then node[1..].map(&p).reduce(:+)
      when "mul" then node[1..].map(&p).reduce(:*)
      when "sub" then p.(node[1]) - p.(node[2])
      when "neg" then -p.(node[1])
      when "inv" then safe_inv(p.(node[1]), ["inv", e.(node[1])])
      when "div"
        a = p.(node[1]); b = p.(node[2])
        safe_inv(b, ["div", a.to_expr, b.to_expr]) { |inv| a * inv }
      when "pow"
        base = p.(node[1]); ex_ = p.(node[2])
        if ex_.constant? && ex_.constant_value.denominator == 1 && ex_.constant_value.abs <= MAXPOW
          n = ex_.constant_value.to_i
          if n >= 0 then base.pow(n)
          else safe_inv(base, ["pow", base.to_expr, ex_.to_expr]) { |inv| inv.pow(-n) }
          end
        else opaque(["pow", base.to_expr, ex_.to_expr])
        end
      when "abs", "sqrt", "floor", "ceil", "round", "ln", "exp"
        fold_unary(node[0], p.(node[1]))
      when "min", "max" then minmax(node[0], node[1..].map(&e))
      when "mod"
        a = p.(node[1]); b = p.(node[2])
        if a.constant? && b.constant? && b.constant_value != 0 then Poly.const(a.constant_value % b.constant_value)
        else opaque(["mod", a.to_expr, b.to_expr])
        end
      when "lt" then cmp("gt0", p.(node[2]) - p.(node[1]))
      when "le" then cmp("ge0", p.(node[2]) - p.(node[1]))
      when "gt" then cmp("gt0", p.(node[1]) - p.(node[2]))
      when "ge" then cmp("ge0", p.(node[1]) - p.(node[2]))
      when "eq" then cmp("eq0", p.(node[1]) - p.(node[2]))
      when "ne" then cmp("ne0", p.(node[1]) - p.(node[2]))
      when "gt0", "ge0", "eq0", "ne0" then cmp(node[0], p.(node[1]))
      when "not" then negate(e.(node[1]))
      when "and", "or" then logic(node[0], node[1..].map(&e))
      when "if"
        c = e.(node[1]); t = p.(node[2]); f = p.(node[3])
        case lit_bool(c)
        when true then t
        when false then f
        else t == f ? t : opaque(["if", c, t.to_expr, f.to_expr])
        end
      when "call"
        args = node[2].transform_values(&p)
        cap = resolver&.call(node[1])
        cap ? cap.poly_with(args, resolver) : opaque(["call", node[1], args.transform_values(&:to_expr)])
      else raise UnsafeKnowledge, "unknown op #{node[0]}"
      end
    end

    def safe_inv(b, fallback_expr)
      inv = b.inverse
      block_given? ? yield(inv) : inv
    rescue ZeroDivisionError
      opaque(fallback_expr)
    end

    def fold_unary(op, a)
      if a.constant?
        v = a.constant_value
        case op
        when "abs" then return Poly.const(v.abs)
        when "floor" then return Poly.const(v.floor)
        when "ceil" then return Poly.const(v.ceil)
        when "round" then return Poly.const(v.round)
        when "sqrt"
          if v >= 0
            n = Integer.sqrt(v.numerator); d = Integer.sqrt(v.denominator)
            return Poly.const(Rational(n, d)) if n * n == v.numerator && d * d == v.denominator
          end
        when "exp" then return Poly.const(1) if v == 0
        when "ln" then return Poly.const(0) if v == 1
        end
      end
      opaque([op, a.to_expr])
    end

    def minmax(op, exprs)
      polys = exprs.map { |x| poly(x) }
      if polys.all?(&:constant?)
        vals = polys.map(&:constant_value)
        return Poly.const(op == "min" ? vals.min : vals.max)
      end
      uniq = exprs.uniq.sort_by { |x| Canon.json(x) }
      return Poly.new(poly(uniq[0]).terms) if uniq.size == 1
      opaque([op, *uniq])
    end

    def cmp(kind, pl)
      if pl.constant?
        v = pl.constant_value
        return bool_atom({ "gt0" => v > 0, "ge0" => v >= 0, "eq0" => v == 0, "ne0" => v != 0 }[kind])
      end
      lead = pl.terms.min_by { |m, _| Poly.mono_key(m) }[1]
      pl = pl.scale(kind == "gt0" || kind == "ge0" ? 1 / lead.abs : 1 / lead)
      opaque([kind, pl.to_expr])
    end

    def negate(c)
      b = lit_bool(c)
      return bool_atom(!b) unless b.nil?
      case c[0]
      when "gt0" then cmp("ge0", -poly(c[1]))
      when "ge0" then cmp("gt0", -poly(c[1]))
      when "eq0" then cmp("ne0", poly(c[1]))
      when "ne0" then cmp("eq0", poly(c[1]))
      when "not" then Poly.new(poly(c[1]).terms)
      else opaque(["not", c])
      end
    end

    def logic(op, exprs)
      flat = exprs.flat_map { |x| x[0] == op ? x[1..] : [x] }
      absorbing = (op == "or")
      return bool_atom(absorbing) if flat.any? { |x| lit_bool(x) == absorbing }
      flat = flat.reject { |x| lit_bool(x) == !absorbing }.uniq.sort_by { |x| Canon.json(x) }
      return bool_atom(!absorbing) if flat.empty?
      return Poly.new(poly(flat[0]).terms) if flat.size == 1
      opaque([op, *flat])
    end
  end
end
