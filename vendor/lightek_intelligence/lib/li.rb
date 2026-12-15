# frozen_string_literal: true
# LI — Lightek Intelligence. Deterministic, CPU-first knowledge system.
# Standard library only (json, digest, openssl, set).
require "json"
require "digest"
require "set"
require "openssl"

module LI
  VERSION = "0.1.0"

  class Error < StandardError; end
  class InvalidKnowledge < Error; end   # malformed / schema violation
  class UnsafeKnowledge < Error; end    # disallowed operation or resource bomb
  class EvalError < Error; end          # runtime arithmetic / domain error
  class NotApplicable < EvalError; end  # preconditions not met
  class BudgetExceeded < EvalError; end # fuel / magnitude budget exhausted
  class Unbound < EvalError; end
  class Unsolvable < Error; end
end

%w[canon expr units poly simplify evaluator probe capsule store index problem
   retriever composer discoverer dedup validator evolution privacy crypto
   ledger central cache acquisition optimizer instance].each do |f|
  require_relative "li/#{f}"
end
