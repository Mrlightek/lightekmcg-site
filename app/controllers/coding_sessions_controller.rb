# frozen_string_literal: true

class CodingSessionsController < ApplicationController
  layout false
  protect_from_forgery with: :exception
  before_action { response.set_header("Cache-Control", "private, no-store") }

  rate_limit to: 8, within: 1.minute, only: :reply, by: -> { current_user.id }
  rate_limit to: 10, within: 1.minute, only: :create, by: -> { current_user.id }
  rate_limit to: 4, within: 1.minute, only: :run, by: -> { current_user.id }

  rescue_from ActiveRecord::RecordNotFound do
    render json: { error: "Coding session or file was not found." }, status: :not_found
  end
  rescue_from ArgumentError, ActiveRecord::RecordInvalid do |error|
    render json: { error: error.message }, status: :unprocessable_entity
  end
  rescue_from CodingSession::Changed do |error|
    render json: { error: error.message }, status: :conflict
  end
  rescue_from AiCoder::SandboxRunner::Unavailable do |error|
    render json: { error: error.message }, status: :service_unavailable
  end
  rescue_from AiCoder::LocalStreamService::Error do |error|
    Rails.logger.warn("Nevaeh coding workspace unavailable (#{error.class})")
    render json: { error: "The local Ollama model is unavailable or couldn’t finish the reply." }, status: :service_unavailable
  end

  def index
    respond_to do |format|
      format.html { workspace(nil) }
      format.json { render json: { sessions: sessions.map { |session| NevaehOs::CodingConversation.summary(session) } } }
    end
  end

  def show
    session = current_user.coding_sessions.find(params[:id])
    respond_to do |format|
      format.html { workspace(session) }
      format.json { render json: NevaehOs::CodingConversation.transcript(session) }
    end
  end

  def create
    session = current_user.coding_sessions.create!(title: "New coding conversation")
    render json: NevaehOs::CodingConversation.transcript(session), status: :created
  end

  def models
    native = AiCoder::NativeModel::NAME
    installed = []
    selected = native
    if ENV["LLM_ENABLED"] == "true"
      begin
        client = AiCoder::LocalStreamService.new
        installed = client.models - [ native ]
        selected = installed.include?(client.model) ? client.model : (installed.first || native)
      rescue AiCoder::LocalStreamService::Error
        # The deterministic LTI path is available even if Ollama is stopped.
      end
    end
    render json: { models: [ native, *installed ], selected: selected }
  end

  def reply
    session = current_user.coding_sessions.find(params.require(:session_id))
    model = params[:model]
    native = AiCoder::NativeModel::NAME
    if model == native || (model.blank? && ENV["LLM_ENABLED"] != "true")
      model = native
    else
      if ENV["LLM_ENABLED"] != "true"
        return render json: { error: "Choose the native Lightek model; Ollama is disabled." }, status: :service_unavailable
      end
      if model.present? && (!model.is_a?(String) || !AiCoder::LocalStreamService.new.models.include?(model))
        raise ArgumentError, "Choose a model installed on the local Ollama server."
      end
    end

    render json: NevaehOs::CodingConversation.call(user: current_user, session: session, prompt: params.require(:prompt),
      request_id: params.require(:request_id), model: model.presence)
  end

  def run
    session = current_user.coding_sessions.find(params[:id])
    message = session.coding_messages.where(role: "assistant").find(params[:message_id])
    render json: { execution: message.run_artifact!(params.require(:filename)) }
  end

  private

  def sessions
    current_user.coding_sessions.order(updated_at: :desc, id: :desc).limit(30)
  end

  def workspace(session)
    @sessions = ([ session ] + sessions.to_a).compact.uniq
    @session = session
    @messages = session ? session.coding_messages.where(role: %w[user assistant]).order(id: :desc).limit(30).reverse : []
    response.headers["Content-Security-Policy"] = "frame-src blob:; object-src 'none'; base-uri 'self'"
    render :index
  end
end
