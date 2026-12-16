# frozen_string_literal: true
module LI
  # Executable knowledge is data: S-expressions as JSON arrays. No eval, no code strings.
  #   ["n","3/4"] literal   ["v","x"] variable   ["c","pi"] constant   ["b",true] boolean
  #   ["add",..] ["mul",..] ["sub",a,b] ["div",a,b] ["neg",a] ["pow",a,b] ["sqrt",a] ...
  #   ["if",c,t,e]  ["lt",a,b] ... ["and",..] ["or",..] ["not",a]  ["na"]  ["call",id,{arg=>expr}]
  module Expr
    NARY   = %w[add mul min max and or].freeze
    BINARY = %w[sub div mod lt le gt ge eq ne pow].freeze
    UNARY  = %w[neg abs sqrt floor ceil round ln exp not inv gt0 ge0 eq0 ne0].freeze
    CONSTS = %w[pi e].freeze
    NUM_RE = %r{\A-?\d{1,30}(\.\d{1,30})?(/[1-9]\d{0,29})?\z}
    IDENT  = /\A[a-z][a-z0-9_]{0,40}\z/
    ID_RE  = /\A[0-9a-f]{64}\z/
    LIMITS = { depth: 24, nodes: 400, nary: 16, max_pow: 64 }.freeze

    module_function

    def num(str) = Rational(str)

    # Raises InvalidKnowledge (shape) or UnsafeKnowledge (forbidden op / resource). Returns node count.
    def validate!(node, limits = LIMITS)
      counter = [0]
      walk(node, 1, counter, limits)
      counter[0]
    end

    def walk(node, depth, counter, lim)
      raise UnsafeKnowledge, "expression too deep" if depth > lim[:depth]
      counter[0] += 1
      raise UnsafeKnowledge, "expression too large" if counter[0] > lim[:nodes]
      raise InvalidKnowledge, "node must be a non-empty array" unless node.is_a?(Array) && node[0].is_a?(String)
      op = node[0]
      case op
      when "n"
        raise InvalidKnowledge, "bad literal" unless node.size == 2 && node[1].is_a?(String) && node[1] =~ NUM_RE
      when "v"
        raise InvalidKnowledge, "bad variable" unless node.size == 2 && node[1].is_a?(String) && node[1] =~ IDENT
      when "c"
        raise InvalidKnowledge, "bad constant" unless node.size == 2 && CONSTS.include?(node[1])
      when "b"
        raise InvalidKnowledge, "bad boolean" unless node.size == 2 && [true, false].include?(node[1])
      when "na"
        raise InvalidKnowledge, "bad na" unless node.size == 1
      when *NARY
        raise InvalidKnowledge, "#{op} needs 2..#{lim[:nary]} args" unless node.size.between?(3, lim[:nary] + 1)
        node[1..].each { |c| walk(c, depth + 1, counter, lim) }
      when *BINARY
        raise InvalidKnowledge, "#{op} needs 2 args" unless node.size == 3
        if op == "pow" && node[2][0] == "n" && node[2][1].is_a?(String) && node[2][1] =~ NUM_RE
          e = Rational(node[2][1])
          raise UnsafeKnowledge, "pow exponent too large" if e.abs > lim[:max_pow]
        end
        node[1..].each { |c| walk(c, depth + 1, counter, lim) }
      when *UNARY
        raise InvalidKnowledge, "#{op} needs 1 arg" unless node.size == 2
        walk(node[1], depth + 1, counter, lim)
      when "if"
        raise InvalidKnowledge, "if needs 3 args" unless node.size == 4
        node[1..].each { |c| walk(c, depth + 1, counter, lim) }
      when "call"
        ok = node.size == 3 && node[1].is_a?(String) && node[1] =~ ID_RE && node[2].is_a?(Hash) &&
             node[2].size <= 12 && node[2].keys.all? { |k| k =~ IDENT }
        raise InvalidKnowledge, "bad call" unless ok
        node[2].each_value { |c| walk(c, depth + 1, counter, lim) }
      else
        raise UnsafeKnowledge, "unknown operation #{op.to_s[0, 24].inspect}"
      end
    end

    def children(node)
      case node[0]
      when "call" then node[2].values
      when "n", "v", "c", "b", "na" then []
      else node[1..]
      end
    end

    def free_vars(node, acc = Set.new)
      if node[0] == "v" then acc << node[1]
      else children(node).each { |c| free_vars(c, acc) }
      end
      acc
    end

    def calls(node, acc = [])
      acc << node[1] if node[0] == "call"
      children(node).each { |c| calls(c, acc) }
      acc.uniq
    end

    def size(node) = 1 + children(node).sum { |c| size(c) }

    def ops(node, acc = Hash.new(0))
      acc[node[0]] += 1
      children(node).each { |c| ops(c, acc) }
      acc
    end

    def substitute(node, map)
      case node[0]
      when "v" then map.fetch(node[1], node)
      when "n", "c", "b", "na" then node
      when "call" then ["call", node[1], node[2].transform_values { |c| substitute(c, map) }]
      else [node[0], *node[1..].map { |c| substitute(c, map) }]
      end
    end

    # tiny constructors
    def n(x) = ["n", Canon.rat(x)]
    def v(name) = ["v", name.to_s]
  end
end
