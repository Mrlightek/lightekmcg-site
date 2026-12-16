# frozen_string_literal: true

require "digest"
require "securerandom"
require "ipaddr"
require_relative "../../../vendor/lightek_cognition/modules/lightek_technology_intelligence/lib/lightek/lti/engine"
require_relative "../../../vendor/lightek_cognition/modules/lightek_recursive_self_improvement/lib/lightek/lrsi/engine"

module AiCoder
  # Native, bounded technology tasks. Unsupported requests fail explicitly:
  # a local language model remains optional for unrestricted prose/code generation.
  class NativeModel
    NAME = "lightek-native"
    attr_reader :model

    def initialize
      @model = NAME
      @technology = LightekCognition::LTI::Engine.new
    end

    def call(messages:, rules:)
      prompt = messages.reverse.find { |message| message[:role] == "user" }.fetch(:content).strip
      answer = case prompt
      when /\Agcd (-?\d{1,12}) (-?\d{1,12})\z/i
        a, b = Regexp.last_match.captures.map { |n| Integer(n, 10) }
        result = @technology.optimize_algorithm_gcd(a: a, b: b)
        "GCD of #{a} and #{b}: #{result.fetch(:gcd)}. Euclidean algorithm: #{result.fetch(:euclidean_steps)} remainder operations."
      when /\Asubnet (\d{1,3}(?:\.\d{1,3}){3})\/(\d{1,2}) hosts (\d{1,9})\z/i
        ip, prefix, hosts = Regexp.last_match.captures
        prefix = Integer(prefix, 10)
        hosts = Integer(hosts, 10)
        raise ArgumentError, "Use prefix 1–30 and a positive host count." unless prefix.between?(1, 30) && hosts.positive?
        network = IPAddr.new("#{ip}/#{prefix}").to_s
        result = @technology.design_ipv4_subnet(base_ip: network, prefix_len: prefix, required_hosts: hosts)
        "Network: #{result.fetch(:cidr)}. Usable hosts: #{result.fetch(:usable_hosts)}. " +
          (result.fetch(:fits_requirement) ? "Capacity meets the requirement." : "Capacity does not meet the requirement.")
      when /\Abuild gcd\z/i
        # Offer a complete fixed implementation, not an arbitrary Ruby evaluator.
        # The supplied run action can execute its self-checks in the existing sandbox.
        fence = 96.chr * 3
        "#{GCD_EXPLANATION}\n\n#{fence}ruby:gcd.rb\n#{GCD_SOURCE}#{fence}"
      else
        raise ArgumentError, "Native LTI supports: gcd 48 18; subnet 192.168.1.0/24 hosts 100; build gcd. Choose an installed local model for other coding requests."
      end
      yield answer if block_given?
      answer
    rescue IPAddr::InvalidAddressError
      raise ArgumentError, "Enter a valid IPv4 network."
    end

    GCD_EXPLANATION = "Euclidean GCD implementation with executable self-checks. Syntax and repository rules are checked before saving; run the file in the isolated sandbox to execute its checks."

    GCD_SOURCE = <<~RUBY.freeze
      # frozen_string_literal: true

      def gcd(a, b)
        a, b = Integer(a).abs, Integer(b).abs
        until b.zero?
          a, b = b, a % b
        end
        a
      end

      if __FILE__ == $PROGRAM_NAME
        [[48, 18, 6], [0, 0, 0], [-21, 14, 7], [97, 89, 1], [270, 192, 6]].each do |a, b, expected|
          raise "GCD self-check failed" unless gcd(a, b) == expected
        end
        puts "GCD self-checks passed"
      end
    RUBY
  end

end
