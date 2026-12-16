# frozen_string_literal: true
module LI
  # Exact (Rational) linear unit conversion. Unknown units convert only to themselves.
  module Units

    TABLE = {
      "m" => [:length, Rational(1)], "cm" => [:length, Rational(1, 100)], "km" => [:length, Rational(1000)],
      "ft" => [:length, Rational(381, 1250)], "in" => [:length, Rational(254, 10_000)],
      "m2" => [:area, Rational(1)], "ft2" => [:area, Rational(381, 1250)**2],
      "l" => [:volume, Rational(1)], "gal" => [:volume, Rational(3_785_411_784, 1_000_000_000)],
      "kg" => [:mass, Rational(1)], "lb" => [:mass, Rational(45_359_237, 100_000_000)],
      "s" => [:time, Rational(1)], "min" => [:time, Rational(60)], "h" => [:time, Rational(3600)],
      "ratio" => [:ratio, Rational(1)], "pct" => [:ratio, Rational(1, 100)], "" => [:ratio, Rational(1)]
    }.freeze

    module_function

    def dimension(u) = (TABLE[u.to_s] || [:"unit:#{u}", nil])[0]

    # multiplier m such that value_in_to = value_in_from * m ; nil if incompatible
    def factor(from, to)
      from = from.to_s
      to = to.to_s
      return Rational(1) if from == to
      a = TABLE[from]
      b = TABLE[to]
      return nil unless a && b && a[0] == b[0]
      a[1] / b[1]
    end
  end
end
