# frozen_string_literal: true
module LI
  # Knowledge isolation. Private data never leaves an instance unless it is (1) explicitly authorised,
  # (2) scanned clean, and (3) exported as a sanitised, self-contained capsule with synthetic evidence.
  module Privacy
    Finding = Struct.new(:path, :kind)

    # Per-instance registry of private values (customer ids, account numbers, names). Stored only as
    # salted SHA-256 digests; any capsule containing a matching literal is blocked.
    class Vault
      def initialize(salt: "vault") = (@salt = salt; @digests = Set.new; @terms = [])
      def norm(v) = (v.to_s =~ Expr::NUM_RE ? Canon.rat(Rational(v.to_s)) : v.to_s.strip.downcase)
      def dig(v) = Digest::SHA256.hexdigest("#{@salt}:#{norm(v)}")
      def add(v) = (@digests << dig(v); self)
      def add_term(t) = (@terms << t.to_s.downcase; self)
      def include?(v) = @digests.include?(dig(v))
      def terms = @terms
      def empty? = @digests.empty? && @terms.empty?
    end

    class Scanner
      PATTERNS = {
        email: /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/,
        ssn: /\b\d{3}-\d{2}-\d{4}\b/,
        phone: /(?:\+?\d{1,3}[ .-])?\(?\d{3}\)?[ .-]\d{3}[ .-]\d{4}\b/,
        ipv4: /\b(?:\d{1,3}\.){3}\d{1,3}\b/,
        aws_key: /AKIA[0-9A-Z]{16}/,
        api_key: /\bsk-[A-Za-z0-9]{16,}|\bgh[pousr]_[A-Za-z0-9]{20,}/,
        private_key: /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
        jwt: /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\./,
        url_credentials: %r{\w+://[^\s/:@]+:[^\s/@]+@},
        credential_assignment: /(password|passwd|secret|api[_-]?key|token)\s*[:=]/i
      }.freeze

      def initialize(vault: nil, extra_terms: [])
        @vault = vault
        @terms = (extra_terms + (vault&.terms || [])).map(&:downcase)
      end

      def scan(data)
        out = []
        walk(data, "", out)
        out
      end

      private

      def walk(o, path, out)
        case o
        when Hash then o.each { |k, v| str(k.to_s, "#{path}/#{k}(key)", out); walk(v, "#{path}/#{k}", out) }
        when Array then o.each_with_index { |v, i| walk(v, "#{path}[#{i}]", out) }
        when String then str(o, path, out)
        when Integer then str(o.to_s, path, out)
        end
      end

      def luhn?(digits)
        sum = digits.reverse.chars.each_with_index.sum do |ch, i|
          d = ch.to_i
          i.odd? ? (d * 2 > 9 ? d * 2 - 9 : d * 2) : d
        end
        (sum % 10).zero?
      end

      def entropy(s)
        s.chars.tally.values.sum { |c| p = c.to_f / s.size; -p * Math.log2(p) }
      end

      def str(s, path, out)
        return if s =~ Expr::ID_RE
        PATTERNS.each { |kind, re| out << Finding.new(path, kind) if s =~ re }
        s.scan(/(?:\d[ -]?){13,19}/) do |m|
          digits = m.gsub(/\D/, "")
          out << Finding.new(path, :credit_card) if digits.size.between?(13, 19) && luhn?(digits)
        end
        s.scan(%r{[A-Za-z0-9+/=_-]{24,}}) do |tok|
          out << Finding.new(path, :secret_like) if entropy(tok) > 3.8 && tok =~ /\d/ && tok =~ /[A-Za-z]/
        end
        if path.start_with?("/procedure", "/conditions") && s =~ Expr::NUM_RE && s.gsub(/\D/, "").size > 12
          out << Finding.new(path, :long_numeric_literal)
        end
        low = s.downcase
        @terms.each { |t| out << Finding.new(path, :private_term) if !t.empty? && low.include?(t) }
        return unless @vault
        out << Finding.new(path, :vault_value) if @vault.include?(s)
        s.split(/[^A-Za-z0-9.\/-]+/).each { |tok| out << Finding.new(path, :vault_value) if tok.size > 2 && @vault.include?(tok) }
      end
    end
  end
end
