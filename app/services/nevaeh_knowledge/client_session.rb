# frozen_string_literal: true

module NevaehKnowledge
  module ClientSession
    module_function

    def create!(actor:, network_key:, central_public_key:)
      Engine.active!(actor)
      raise ArgumentError, "Invalid network identity" unless Engine::UUID.match?(network_key.to_s)

      client_key = SecureRandom.uuid
      central_key = Engine.descriptor(central_public_key).fetch("key")
      secret = Engine.generate_key
      state = build(client_key, central_key, secret.private_to_pem).persisted_state
      box = LightekIdentity::Sealed.pack({ "pem" => secret.private_to_pem, "state" => state },
        context: context(actor.id, client_key))
      client = Client.create!(user_id: actor.id, client_key: client_key, network_key: network_key,
        central_public_key: central_key, private_box: box)
      [ client, secret.public_to_pem ]
    end

    # A trusted local acquisition caller can supply a deterministic calculator.
    # Remote contributors never get access to application capability execution.
    def with_instance(actor:, client_key:)
      Engine.active!(actor)
      row = Client.find_by!(user_id: actor.id, client_key: client_key)
      row.with_lock do
        Engine.active!(actor.reload)
        seal_context = context(row.user_id, row.client_key)
        payload = LightekIdentity::Sealed.open(row.private_box, context: seal_context)
        instance = build(row.client_key, row.central_public_key, payload.fetch("pem")).restore!(payload.fetch("state"))
        result = yield instance, row
        state = instance.persisted_state
        raise LI::Error, "Client knowledge limit reached" if state.fetch("store").fetch("capsules").size > Engine::MAX_CAPSULES ||
          JSON.generate(state).bytesize > 6.megabytes

        row.update!(private_box: LightekIdentity::Sealed.pack(payload.merge("state" => state), context: seal_context))
        result
      end
    end

    def build(client_key, public_key, private_key)
      LocalInstance.new(client_key, central_descriptor: Engine.descriptor(public_key), signer: Engine.signer(private_key))
    end

    def context(user_id, client_key) = "nevaeh-knowledge-client:#{user_id}:#{client_key}"

    def problem!(data)
      givens = data["givens"]
      unless data.keys.sort == %w[givens goal] && valid_port?(data["goal"], %w[concept unit]) &&
        givens.is_a?(Array) && givens.size.between?(1, 8) && givens.all? { |given| valid_port?(given, %w[concept unit value]) &&
          given["value"].is_a?(String) && LI::Expr::NUM_RE.match?(given["value"]) } &&
        givens.pluck("concept").uniq.size == givens.size
        raise ArgumentError, "Invalid numeric knowledge problem"
      end

      LI::Problem.from(data)
    end

    def valid_port?(port, keys)
      port.is_a?(Hash) && port.keys.difference(keys).empty? &&
        port["concept"].is_a?(String) && LI::Expr::IDENT.match?(port["concept"]) &&
        (!port.key?("unit") || (port["unit"].is_a?(String) && LI::Schema::UNIT.match?(port["unit"])))
    end

    def solve!(actor:, client_key:, problem:, calculator: nil)
      with_instance(actor: actor, client_key: client_key) do |client|
        client.solve(problem, calculator: calculator)
      end
    end

    def sync!(actor:, client_key:, page:)
      with_instance(actor: actor, client_key: client_key) do |client, row|
        client.apply_page!(page, row.network_key)
      end
    end
  end
end
