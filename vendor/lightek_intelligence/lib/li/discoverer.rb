# frozen_string_literal: true
module LI
  # Discovers closed-form knowledge from observations by exact linear algebra over Q:
  # try polynomial models of increasing degree (Occam order); solve by Gauss-Jordan elimination in
  # Rational arithmetic; accept only if the system is consistent AND held-out samples are reproduced.
  # With `tolerance` (noisy data) it solves the exact normal equations (A^T A) c = A^T b instead.
  module Discoverer
    Fit = Struct.new(:poly, :expr, :degree, :failures, :used_samples)
    module_function

    def monomials(n, d)
      out = []
      rec = lambda do |i, left, cur|
        if i == n then out << cur.dup
        else
          (0..left).each { |e| cur << e; rec.(i + 1, left - e, cur); cur.pop }
        end
      end
      rec.(0, d, [])
      out.sort_by { |m| [m.sum, m.reverse] }
    end

    def eval_mon(m, xs) = m.each_with_index.reduce(Rational(1)) { |a, (e, i)| a * xs[i]**e }

    # returns [:ok, solution] | [:inconsistent] | [:underdetermined]
    def solve(rows, rhs)
      n = rows.first.size
      m = rows.each_with_index.map { |r, i| r + [rhs[i]] }
      r = 0
      pivots = []
      n.times do |c|
        p = (r...m.size).find { |i| m[i][c] != 0 } or next
        m[r], m[p] = m[p], m[r]
        inv = 1 / m[r][c]
        m[r] = m[r].map { |x| x * inv }
        m.each_index { |i| next if i == r || m[i][c] == 0; f = m[i][c]; m[i] = m[i].zip(m[r]).map { |a, b| a - f * b } }
        pivots << c
        r += 1
      end
      return [:inconsistent] if (r...m.size).any? { |i| m[i][n] != 0 }
      return [:underdetermined] if pivots.size < n
      [:ok, pivots.each_with_index.map { |_, i| m[i][n] }]
    end

    def fit(names, samples, max_degree: 3, tolerance: nil)
      data = samples.map { |s| [names.map { |n| Rational(s["in"][n]) }, Rational(s["out"])] }
      train = data.each_with_index.reject { |_, i| i % 4 == 3 }.map(&:first)
      hold = data.each_with_index.select { |_, i| i % 4 == 3 }.map(&:first)
      failures = []
      (0..max_degree).each do |d|
        mons = monomials(names.size, d)
        if train.size < mons.size + 1
          failures << { "approach" => "poly_fit_deg#{d}", "reason" => "insufficient samples (#{train.size} < #{mons.size + 1})" }
          break
        end
        a = train.map { |xs, _| mons.map { |m| eval_mon(m, xs) } }
        b = train.map(&:last)
        if tolerance
          at = a.transpose
          a2 = at.map { |row| at.map { |col| row.zip(col).sum { |x, y| x * y } } }
          b2 = at.map { |row| row.zip(b).sum { |x, y| x * y } }
          st, coef = solve(a2, b2)
        else
          st, coef = solve(a, b)
        end
        unless st == :ok
          failures << { "approach" => "poly_fit_deg#{d}", "reason" => st.to_s }
          next
        end
        coef = coef.map { |c| c.rationalize(Rational(tolerance) / 10) } if tolerance
        tol = tolerance ? Rational(tolerance) : 0
        ok = hold.all? { |xs, y| (mons.each_with_index.sum { |m, i| coef[i] * eval_mon(m, xs) } - y).abs <= tol }
        unless ok
          failures << { "approach" => "poly_fit_deg#{d}", "reason" => "held-out samples not reproduced" }
          next
        end
        terms = {}
        mons.each_with_index do |m, i|
          next if coef[i] == 0
          mono = names.each_with_index.select { |_, j| m[j] > 0 }.map { |nm, j| ["v:#{nm}", m[j]] }.sort
          terms[mono] = coef[i]
        end
        poly = Poly.new(terms)
        return Fit.new(poly, poly.to_expr, d, failures, data.size)
      end
      Fit.new(nil, nil, nil, failures, data.size)
    end
  end
end
