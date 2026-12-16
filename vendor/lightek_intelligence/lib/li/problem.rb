# frozen_string_literal: true
module LI
  # A problem to solve: wanted concept (+unit), available givens (concept, unit, optional value).
  class Problem
    attr_reader :domain, :goal, :givens, :tags, :text, :params

    def self.from(h)
      h = Canon.dup(h)
      new(domain: h["domain"], goal: h["goal"], givens: h["givens"] || [], tags: h["tags"] || [],
          text: h["text"].to_s, params: h["params"] || {})
    end

    def initialize(domain: nil, goal:, givens:, tags: [], text: "", params: {})
      @domain = domain
      @goal = { "concept" => goal["concept"], "unit" => goal["unit"].to_s }
      @givens = givens.map { |g| { "concept" => g["concept"], "unit" => g["unit"].to_s, "value" => g["value"] } }
      @tags = tags
      @text = text
      @params = params
    end

    def given(concept) = @givens.find { |g| g["concept"] == concept }
    def values? = @givens.all? { |g| !g["value"].nil? }
    def with_values(map) = Problem.new(domain: domain, goal: goal, tags: tags, text: text, params: params,
                                       givens: givens.map { |g| g.merge("value" => map.fetch(g["concept"])) })

    # value-free problem signature (cache keys, failure records)
    def signature
      Canon.digest("goal" => [goal["concept"], goal["unit"]],
                   "givens" => givens.map { |g| [g["concept"], g["unit"]] }.sort)
    end

    def instance_key = Canon.digest("sig" => signature, "vals" => givens.map { |g| [g["concept"], g["value"].to_s] }.sort,
                                    "params" => params)

    def query_tokens
      t = Hash.new(0.0)
      t["out:#{goal['concept']}"] += 3
      givens.each { |g| t["in:#{g['concept']}"] += 2 }
      t["dom:#{domain}"] += 1 if domain
      tags.each { |x| t["tag:#{x}"] += 1.5 }
      Index.words(text).each { |w| t["w:#{w}"] += 1 }
      t
    end

    def reduced
      # lowest terms: givens sorted & de-duplicated by concept
      Problem.new(domain: domain, goal: goal, tags: tags, text: text, params: params,
                  givens: givens.uniq { |g| g["concept"] }.sort_by { |g| g["concept"] })
    end
  end
end
