# frozen_string_literal: true
module LI
  # Decides whether `new` may supersede `old`. History is never deleted; the active pointer moves.
  #   correction : disagrees with old somewhere, AND proves it with counter-example vectors (new right, old wrong)
  #   coverage   : agrees on the overlap, additionally defined where old is not
  #   efficiency : identical behaviour at >= min_gain lower cost
  module Evolution
    Assessment = Struct.new(:verdict, :details) do
      def improvement? = %i[correction coverage efficiency].include?(verdict)
    end
    module_function

    def assess(old, new, resolver, min_gain: 0.2)
      perm = Dedup.concept_perm(old, new)
      return Assessment.new(:incompatible, "signature differs (concepts/units)") unless perm &&
        old.output["concept"] == new.output["concept"] && old.output["unit"] == new.output["unit"]
      st = Dedup.compare(old, new, perm, resolver, n: 48)
      if st[:differ] > 0
        proven = proofs(old, new, resolver)
        return Assessment.new(:correction, "disagree on #{st[:differ]} probes; #{proven} counter-example(s) prove the fix") if proven > 0
        return Assessment.new(:incompatible, "disagrees on #{st[:differ]} probes without proof")
      end
      return Assessment.new(:incompatible, "narrower domain than active version") if st[:a_only] > 0
      return Assessment.new(:coverage, "defined on #{st[:b_only]} additional probes") if st[:b_only] > 0
      if new.cost <= old.cost * (1 - min_gain)
        Assessment.new(:efficiency, "cost #{old.cost} -> #{new.cost}")
      else
        Assessment.new(:equivalent, "no measurable improvement")
      end
    end

    # counter-example vectors that `new` satisfies and `old` does not (new must satisfy ALL of them)
    def proofs(old, new, resolver)
      vs = new.evidence["corrections"] || []
      n = 0
      vs.each do |v|
        env = v["in"].transform_values { |x| Rational(x) }
        want = Rational(v["out"])
        got_new = Dedup.try(new, env, resolver)
        return 0 unless got_new && Capsule.close?(got_new, want)
        got_old = Dedup.try(old, env, resolver)
        n += 1 unless got_old && Capsule.close?(got_old, want)
      end
      n
    end
  end
end
