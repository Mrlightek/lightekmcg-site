# frozen_string_literal: true
module LI
  # Total, bounded interpreter. Every node costs one "op" (deterministic cost metric, machine independent).
  # Guards: fuel, call depth, magnitude (bit length), exponent cap.
  class Evaluator
    MAX_BITS = 8192
    attr_reader :ops

    def initialize(fuel: 20_000, resolver: nil, max_depth: 8)
      @fuel = fuel
      @resolver = resolver
      @max_depth = max_depth
      @ops = 0
    end

    def eval(node, env, depth = 0)
      @ops += 1
      raise BudgetExceeded, "fuel exhausted" if @ops > @fuel
      case node[0]
      when "n" then Rational(node[1])
      when "v" then env.fetch(node[1]) { raise Unbound, "unbound #{node[1]}" }
      when "c" then node[1] == "pi" ? Math::PI : Math::E
      when "b" then node[1]
      when "na" then raise NotApplicable, "branch not applicable"
      when "add" then chk(node[1..].reduce(Rational(0)) { |a, c| a + num(eval(c, env, depth)) })
      when "mul" then chk(node[1..].reduce(Rational(1)) { |a, c| chk(a * num(eval(c, env, depth))) })
      when "sub" then chk(num(eval(node[1], env, depth)) - num(eval(node[2], env, depth)))
      when "neg" then -num(eval(node[1], env, depth))
      when "div" then div(num(eval(node[1], env, depth)), num(eval(node[2], env, depth)))
      when "inv" then div(Rational(1), num(eval(node[1], env, depth)))
      when "mod"
        a = num(eval(node[1], env, depth)); b = num(eval(node[2], env, depth))
        raise EvalError, "mod by zero" if b == 0
        a % b
      when "pow" then pow(num(eval(node[1], env, depth)), num(eval(node[2], env, depth)))
      when "sqrt" then sqrt(num(eval(node[1], env, depth)))
      when "abs" then num(eval(node[1], env, depth)).abs
      when "floor" then Rational(num(eval(node[1], env, depth)).floor)
      when "ceil" then Rational(num(eval(node[1], env, depth)).ceil)
      when "round" then Rational(num(eval(node[1], env, depth)).round)
      when "ln"
        v = num(eval(node[1], env, depth))
        raise EvalError, "ln domain" unless v > 0
        fin(Math.log(v.to_f))
      when "exp"
        v = num(eval(node[1], env, depth))
        raise EvalError, "exp overflow" if v > 700
        fin(Math.exp(v.to_f))
      when "min" then node[1..].map { |c| num(eval(c, env, depth)) }.min
      when "max" then node[1..].map { |c| num(eval(c, env, depth)) }.max
      when "lt" then num(eval(node[1], env, depth)) < num(eval(node[2], env, depth))
      when "le" then num(eval(node[1], env, depth)) <= num(eval(node[2], env, depth))
      when "gt" then num(eval(node[1], env, depth)) > num(eval(node[2], env, depth))
      when "ge" then num(eval(node[1], env, depth)) >= num(eval(node[2], env, depth))
      when "eq" then num(eval(node[1], env, depth)) == num(eval(node[2], env, depth))
      when "ne" then num(eval(node[1], env, depth)) != num(eval(node[2], env, depth))
      when "gt0" then num(eval(node[1], env, depth)) > 0
      when "ge0" then num(eval(node[1], env, depth)) >= 0
      when "eq0" then num(eval(node[1], env, depth)) == 0
      when "ne0" then num(eval(node[1], env, depth)) != 0
      when "not" then !bool(eval(node[1], env, depth))
      when "and" then node[1..].all? { |c| bool(eval(c, env, depth)) }
      when "or" then node[1..].any? { |c| bool(eval(c, env, depth)) }
      when "if" then bool(eval(node[1], env, depth)) ? eval(node[2], env, depth) : eval(node[3], env, depth)
      when "call" then call(node, env, depth)
      else raise UnsafeKnowledge, "unknown op #{node[0]}"
      end
    end

    private

    def call(node, env, depth)
      raise BudgetExceeded, "call depth" if depth + 1 > @max_depth
      cap = @resolver&.call(node[1]) or raise Unbound, "unknown capsule #{node[1][0, 8]}"
      args = node[2].transform_values { |c| eval(c, env, depth) }
      cap.apply(args, self, depth + 1)
    end

    def num(x)
      case x
      when Rational then x
      when Integer then Rational(x)
      when Float then x
      else raise EvalError, "expected number"
      end
    end

    def bool(x)
      raise EvalError, "expected boolean" unless x == true || x == false
      x
    end

    def fin(x)
      raise EvalError, "non-finite result" unless x.finite?
      x
    end

    def chk(v)
      if v.is_a?(Rational)
        raise BudgetExceeded, "magnitude" if v.numerator.bit_length + v.denominator.bit_length > MAX_BITS
      else fin(v)
      end
      v
    end

    def div(a, b)
      raise EvalError, "division by zero" if b == 0
      chk(a / b)
    end

    def sqrt(v)
      raise EvalError, "sqrt domain" if v < 0
      if v.is_a?(Rational)
        n = Integer.sqrt(v.numerator); d = Integer.sqrt(v.denominator)
        return Rational(n, d) if n * n == v.numerator && d * d == v.denominator
      end
      Math.sqrt(v.to_f)
    end

    def pow(b, e)
      if e.is_a?(Rational) && e.denominator == 1
        k = e.numerator
        raise BudgetExceeded, "exponent" if k.abs > 64
        raise EvalError, "zero to negative power" if b == 0 && k < 0
        if b.is_a?(Rational)
          bits = (b.numerator.bit_length + b.denominator.bit_length) * k.abs
          raise BudgetExceeded, "magnitude" if bits > MAX_BITS
        end
        return chk(b**k)
      end
      raise EvalError, "pow domain" if b.to_f <= 0
      fin(b.to_f**e.to_f)
    end
  end
end
