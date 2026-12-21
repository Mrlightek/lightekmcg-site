# frozen_string_literal: true

class StudioBroadcastChannel < ApplicationCable::Channel
  def subscribed
    @operation = Studio::Live::Sessions.from_ticket!(params[:ticket], current_user)
    @last_heartbeat = Time.current
    Rails.logger.info("[StudioLive] subscribed operation=#{@operation.id} user=#{current_user.id}")
  rescue ::Gatekeeper::StudioLivePolicy::Denied, ActiveRecord::RecordNotFound
    Rails.logger.info("[StudioLive] subscription rejected")
    reject
  rescue StandardError => error
    Rails.logger.error("[StudioLive] subscription failed class=#{error.class.name}")
    reject
  end
  def start(data = {})
    ::Gatekeeper::StudioLivePolicy.authorize!(user: current_user.reload, operation: @operation)
    authorize_source!
    input_format = Studio::Live::Encoder.capture_format(data.fetch("capture_container", "webm"))
    @operation.with_lock do
      raise Studio::Live::Encoder::Failure, "This session was already started. Start a new session." unless @operation.status == "draft"
      @operation.update!(status: "connecting")
      @claimed = true
    end
    Rails.logger.info("[StudioLive] encoder starting operation=#{@operation.id} user=#{current_user.id}")
    test = @operation.metadata["destination"] == "test"
    hls = %w[lightek simulcast channel_input].include?(@operation.metadata["destination"])
    output = hls ? Studio::Live::Encoder.hls_path(@operation.id) : test ? Studio::Live::Encoder.recording_path(@operation.id) : Studio::Live::Destination.output!(current_user, provider: @operation.metadata.fetch("destination"))
    relay = @operation.metadata["destination"] == "simulcast" ? Studio::Live::Destination.output!(current_user, provider: "restream") : nil
    @encoder = Studio::Live::Encoder.new(output: output, test: test, hls: hls, relay_output: relay, input_format: input_format, on_event: method(:encoder_event)).start!
    transmit({ event: "ready" })
  rescue StandardError => error
    fail_session(error)
  end
  def chunk(data)
    raise Studio::Live::Encoder::Failure, "Start a new broadcast session." unless @encoder
    sequence = @encoder.append!(encoded: data["live_chunk"], sequence: data["sequence"])
    heartbeat
    transmit({ event: "ack", sequence: sequence })
  rescue Studio::Live::Encoder::InputClosed
    # The encoder's terminal event carries the diagnosis. A trailing chunk
    # must not replace it with a generic transport failure.
    nil
  rescue StandardError => error
    fail_session(error)
  end
  def stop(_data = {})
    @encoder&.stop!
    unless @encoder
      Studio::Live::Sessions.scope.where(id: @operation.id, status: "draft").update_all(status: "cancelled", ended_at: Time.current) if @operation
    end
  end
  def heartbeat(_data = {})
    return unless @operation && Time.current - @last_heartbeat >= 5
    if @operation.reload.status == "ending"
      @encoder&.stop!
      return
    end
    ::Gatekeeper::StudioLivePolicy.authorize!(user: current_user.reload, operation: @operation)
    LightekPwa::Policy.new(user: current_user, site: @operation.studio_project.site).authorize!("watch") if %w[lightek simulcast].include?(@operation.metadata["destination"])
    authorize_source!
    Studio::Live::Sessions.scope.where(id: @operation.id, status: %w[draft connecting live]).update_all(updated_at: Time.current)
    @last_heartbeat = Time.current
  rescue ::Gatekeeper::StudioLivePolicy::Denied, LightekCommunity::AccessDenied, LightekPwa::Policy::Denied, LightekAgency::PackagePolicy::Denied, ActiveRecord::RecordNotFound => error
    fail_session(error)
  end
  def unsubscribed
    stop
  end
  private
  def authorize_source!
    Studio::Live::Sessions.authorize_content!(@operation, current_user)
    if @operation.metadata["destination"] == "channel_input"
      Studio::Broadcasting::Access.authorize!(current_user, @operation.studio_project.site)
    end
  end

  # Action Cable's debug action/transmit logger must never print media chunks or tickets.
  def logger
    @silent_logger ||= ActiveSupport::Logger.new(File::NULL)
  end
  def encoder_event(event, error)
    ActiveRecord::Base.connection_pool.with_connection do
      Studio::Live::Sessions.event!(@operation, event, error)
    end
    transmit({ event: event, error: error, download_url: event == "ended" && @operation.metadata["destination"] == "test" ? "/dashboard/live/#{@operation.id}/recording" : nil })
  end
  def fail_session(error)
    public_error = case error
    when Studio::Live::Encoder::Failure, Studio::Live::Destination::Unavailable, ::Gatekeeper::StudioLivePolicy::Denied then error.message
    else "The broadcast could not continue. Check server configuration and start a new session."
    end
    Studio::Live::Sessions.event!(@operation, "failed", public_error) if @operation && @claimed
    @encoder&.stop!(failure: public_error)
    transmit({ event: "failed", error: public_error })
  end
end
