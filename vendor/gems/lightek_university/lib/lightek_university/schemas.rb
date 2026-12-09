# frozen_string_literal: true

require "json_schemer"

module LightekUniversity
  module Schemas
    DOCUMENTS = %w[lab_manifest telemetry credential_ledger].to_h do |name|
      [name, JSON.parse(File.read(File.join(ROOT, "schemas", "#{name}.schema.json")))]
    end.freeze
    DOCUMENTS_BY_ID = DOCUMENTS.values.to_h { |document| [document.fetch("$id"), document] }.freeze
    OPTIONS = {ref_resolver: ->(uri) { DOCUMENTS_BY_ID.fetch(uri.to_s) }}.freeze
    VALIDATORS = DOCUMENTS.transform_values { |document| JSONSchemer.schema(document, **OPTIONS) }.freeze
    TELEMETRY_DEFINITIONS = %w[metrics learner].to_h do |name|
      source = DOCUMENTS.fetch("telemetry")
      [name, JSONSchemer.schema({"$schema" => source.fetch("$schema"),
                                 "$ref" => source.fetch("$id") + "#/$defs/#{name}"}, **OPTIONS)]
    end.freeze

    def self.validate!(name, value, definition: nil)
      validator = definition ? TELEMETRY_DEFINITIONS.fetch(definition) : VALIDATORS.fetch(name)
      error = validator.validate(value).first
      return value unless error

      raise ValidationError, "#{name}#{error.fetch('data_pointer')}: #{error.fetch('error')}"
    end
  end
end
