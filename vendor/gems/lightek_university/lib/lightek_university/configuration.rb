# frozen_string_literal: true

require "logger"
require "rbconfig"

module LightekUniversity
  class Configuration
    attr_accessor :storage, :job_runner, :logger, :feedback, :signing_key, :verification_key, :runtime_paths, :clock, :submission_resolver

    def initialize
      @logger = Logger.new(File::NULL)
      @runtime_paths = {"ruby" => RbConfig.ruby, "node" => "node"}
      @clock = -> { Time.now.utc }
    end

    def storage!
      storage or raise ConfigurationError, "Configure a storage adapter"
    end
  end
end
