# frozen_string_literal: true
module LI
  # Sparse TF-IDF inverted index over symbolic features (concepts, tags, ops, words).
  # No embeddings: cosine similarity over explicit, human-readable features.
  class Index
    def self.words(text) = text.to_s.downcase.scan(/[a-z0-9]+/).select { |w| w.size >= 3 }.uniq

    def self.tokens_for(cap)
      t = Hash.new(0.0)
      t["out:#{cap.output['concept']}"] += 3
      cap.inputs.each { |i| t["in:#{i['concept']}"] += 2 }
      t["dom:#{cap.domain}"] += 1
      cap.tags.each { |x| t["tag:#{x}"] += 1.5 }
      cap.all_exprs.each { |e| Expr.ops(e).each_key { |op| t["op:#{op}"] += 0.5 unless %w[n v].include?(op) } }
      words(cap["summary"].to_s + " " + cap.lineage.tr("._~-", " ")).each { |w| t["w:#{w}"] += 1 }
      t
    end

    def initialize
      @post = {}
      @docs = {}
    end

    def size = @docs.size

    def attach(store)
      store.active.each { |c| add(c) }
      store.subscribe { |ev, cap| ev == :activate ? add(cap) : remove(cap.id) }
      self
    end

    def add(cap)
      remove(cap.id) if @docs.key?(cap.id)
      toks = self.class.tokens_for(cap)
      @docs[cap.id] = toks
      toks.each { |tk, w| (@post[tk] ||= {})[cap.id] = w }
    end

    def remove(id)
      toks = @docs.delete(id) or return
      toks.each_key do |tk|
        @post[tk]&.delete(id)
        @post.delete(tk) if @post[tk]&.empty?
      end
    end

    # Candidate generation from selective tokens only (common tokens such as op:mul would touch every
    # document); candidates are then scored exactly with full TF-IDF cosine.
    def search(query, limit: 10)
      n = @docs.size
      return [] if n.zero?
      idf = ->(tk) { Math.log(1 + n.to_f / (@post[tk]&.size || 1)) }
      qn = Math.sqrt(query.sum { |tk, w| (w * idf.(tk))**2 })
      return [] if qn.zero?
      cutoff = [50, n * 0.05].max
      partial = Hash.new(0.0)
      query.each do |tk, w|
        next unless (pl = @post[tk]) && pl.size <= cutoff
        i = idf.(tk)
        pl.each { |id, dw| partial[id] += w * i * dw * i }
      end
      cand = partial.sort_by { |id, sc| [-sc, id] }.first(200).map(&:first)
      cand = @docs.keys.first(200) if cand.empty? && query.keys.any? { |tk| @post.key?(tk) }
      cand.map do |id|
        doc = @docs[id]
        dot = query.sum { |tk, w| (dw = doc[tk]) ? w * idf.(tk) * dw * idf.(tk) : 0.0 }
        next if dot.zero?
        dn = Math.sqrt(doc.sum { |tk, w| (w * idf.(tk))**2 })
        [id, dot / (qn * dn)]
      end.compact.sort_by { |id, sc| [-sc, id] }.first(limit)
    end
  end
end
