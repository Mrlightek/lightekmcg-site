# frozen_string_literal: true

require_relative "lib/lightek_university/version"

Gem::Specification.new do |spec|
  spec.name = "lightek_university"
  spec.version = LightekUniversity::VERSION
  spec.authors = ["LightekMCG"]
  spec.summary = "Deterministic studio lab assessment and credential issuance"
  spec.description = "A framework-independent curriculum and assessment gem for human and engine learners."
  spec.homepage = "https://lightekmcg.com"
  spec.required_ruby_version = ">= 3.2"
  spec.files = Dir["lib/**/*", "schemas/*.json", "curriculum/**/*", "docs/*.md", "README.md"].select { |file| File.file?(file) }
  spec.require_paths = ["lib"]
  spec.add_dependency "base64", ">= 0.2", "< 1"
  spec.add_dependency "logger", ">= 1.6", "< 2"
  spec.add_dependency "json_schemer", "~> 2.4"
  spec.add_dependency "openssl", ">= 3.1", "< 5"
end
