module Studio
  module Compute
    class Queue
      def self.economy?(operation)
        (operation.provider == "blender" && CpuProfile.economy?(operation.manifest)) ||
          (operation.provider == "layered_2d" && operation.manifest.dig("composition_2d", "version")==1)
      end

      def self.name(operation)
        return "studio" if Federation::Dispatch.enabled?(operation)
        return "studio" unless dedicated_for?(operation)
        dedicated_name
      end

      def self.dedicated_for?(operation)
        economy?(operation) && dedicated? && operation.metadata["cpu_routing_mode"] != "standard"
      end

      def self.dedicated_name
        raise ArgumentError, "Dedicated CPU workers require shared Studio storage" unless shared_storage?
        "studio_cpu"
      end

      def self.dedicated? = ENV["STUDIO_CPU_DEDICATED_QUEUE"] == "1"
      def self.shared_storage? = ENV["STUDIO_CPU_SHARED_STORAGE"] == "1"
      def self.worker? = ENV["STUDIO_CPU_WORKER"] == "1"
    end
  end
end
