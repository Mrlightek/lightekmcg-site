# frozen_string_literal: true

require_relative "nevaeh/normalizer"
require_relative "nevaeh/epistemic"
require_relative "nevaeh/trace"
require_relative "nevaeh/hardware_profile"
require_relative "nevaeh/boundary"
require_relative "nevaeh/execution_registry"
require_relative "nevaeh/algorithms/problem_decomposer"
require_relative "nevaeh/algorithms/first_principles_reasoner"
require_relative "nevaeh/algorithms/analogical_reasoner"
require_relative "nevaeh/algorithms/causal_reasoner"
require_relative "nevaeh/algorithms/hypothesis_tester"
require_relative "nevaeh/algorithms/tactical_planner"
require_relative "nevaeh/algorithms/mathematical_simplifier"
require_relative "nevaeh/algorithms/resource_decision_maker"
require_relative "nevaeh/algorithms/self_corrector"
require_relative "nevaeh/algorithms/cross_disciplinary_reasoner"
require_relative "nevaeh/engine"

module LightekReasoning
  VERSION = "0.2.0"
end
