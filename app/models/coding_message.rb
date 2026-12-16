# frozen_string_literal: true

class CodingMessage < ApplicationRecord
  belongs_to :coding_session

  validates :role, inclusion: { in: %w[user assistant system tool] }
  validates :content, presence: true, length: { maximum: 12_000 }, unless: -> { role == "assistant" }
  validates :content, presence: true, length: { maximum: AiCoder::LocalStreamService::MAX_RESPONSE }, if: -> { role == "assistant" }
  validate :valid_json_fields

  REQUEST_ID = /\A[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\z/

  after_create_commit :broadcast_to_session, if: -> { role.in?(%w[user assistant]) }

  def self.broadcast_chunk(session, request_id, text)
    raise ArgumentError, "Invalid coding request ID" unless REQUEST_ID.match?(request_id.to_s)

    Turbo::StreamsChannel.broadcast_update_to(session.stream_name, target: "coding-chunk-#{request_id}",
      html: ERB::Util.html_escape(text))
  rescue StandardError => error
    handle_broadcast_error(error)
  end

  def self.handle_broadcast_error(error)
    raise error unless error.is_a?(IOError) || error.is_a?(SystemCallError) ||
      (defined?(Redis::BaseError) && error.is_a?(Redis::BaseError)) ||
      (defined?(RedisClient::Error) && error.is_a?(RedisClient::Error))

    Rails.logger.warn("Coding stream delivery unavailable (#{error.class})")
  end

  def stream_content(request_id, partial)
    self.content = partial
    self.class.broadcast_chunk(coding_session, request_id, content)
  end

  def display_content
    return content unless role == "assistant" && code_artifacts.present?

    prose = AiCoder::LocalStreamService.prose(content)
    prose.presence || "Generated files are ready."
  end

  def display_artifacts
    executions = metadata.fetch("executions", {})
    code_artifacts.map do |artifact|
      file = if artifact.key?("filename")
        artifact
      else
        { "filename" => artifact.fetch("name"), "language" => artifact.fetch("language"), "code" => artifact.fetch("content") }
      end
      name = file.fetch("filename")
      file.merge("execution" => executions[name], "runnable" => AiCoder::SandboxRunner.enabled? &&
        role == "assistant" && AiCoder::SandboxRunner.runtime_for(name).present?)
    end
  end

  def run_artifact!(filename, runner: AiCoder::SandboxRunner.new)
    artifact = display_artifacts.find { |file| file.fetch("filename") == filename }
    raise ActiveRecord::RecordNotFound unless role == "assistant" && artifact

    result = runner.call(filename: filename, source: artifact.fetch("code"))
    with_lock do
      executions = metadata.fetch("executions", {}).merge(filename => result)
      observations = metadata.fetch("engineering_executions", {}).merge(filename =>
        AiCoder::Engineering.execution(filename: filename, source: artifact.fetch("code"), result: result))
      update!(metadata: metadata.merge("executions" => executions, "engineering_executions" => observations))
    end
    result
  end

  private

  def broadcast_to_session
    broadcast_append_to(coding_session.stream_name, target: "coding-transcript-#{coding_session_id}",
      partial: "dashboard/nevaeh_os/coding_message", locals: { message: self })
  rescue StandardError => error
    self.class.handle_broadcast_error(error)
  end

  def valid_json_fields
    if !code_artifacts.is_a?(Array) || code_artifacts.length > 8 || !code_artifacts.all? { |artifact| valid_artifact?(artifact) }
      errors.add(:code_artifacts, "must contain up to eight valid code files")
    end
    unless metadata.is_a?(Hash) && JSON.generate(metadata).bytesize <= 65_536
      errors.add(:metadata, "must be an object up to 64 KB")
    end
  end

  def valid_artifact?(artifact)
    return false unless artifact.is_a?(Hash)

    case artifact.keys.sort
    when %w[code filename language]
      name, language, code = artifact.values_at("filename", "language", "code")
    when %w[content language name]
      name, language, code = artifact.values_at("name", "language", "content")
    else
      return false
    end
    AiCoder::LocalStreamService.filename_valid?(name) &&
      language.is_a?(String) && AiCoder::LocalStreamService::LANGUAGE.match?(language) &&
      code.is_a?(String) && code.bytesize <= AiCoder::LocalStreamService::MAX_FILE && !code.include?("\0")
  end
end
