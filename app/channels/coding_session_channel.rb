# frozen_string_literal: true

class CodingSessionChannel < Turbo::StreamsChannel
  def subscribed
    name = verified_stream_name_from_params
    id = /\Acoding-session:([0-9]{1,19})\z/.match(name.to_s)&.[](1)
    return reject unless id && current_user&.coding_sessions&.exists?(id: id)

    stream_from name
  end
end
