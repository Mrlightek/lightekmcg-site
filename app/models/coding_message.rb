# frozen_string_literal: true

class CodingMessage < ApplicationRecord
  belongs_to :coding_session

  validates :role, inclusion: { in: %w[user assistant system tool] }
  validates :content, presence: true, length: { maximum: 12_000 }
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
    unless metadata.is_a?(Hash) && JSON.generate(metadata).bytesize <= 8_192
      errors.add(:metadata, "must be an object up to 8 KB")
    end
  end

  def valid_artifact?(artifact)
    return false unless artifact.is_a?(Hash) && artifact.keys.sort == %w[content language name]

    name, language, code = artifact.values_at("name", "language", "content")
    name.is_a?(String) && NevaehOs::CodingAssistant::FILENAME.match?(name) &&
      language.is_a?(String) && language.length.between?(1, 32) &&
      code.is_a?(String) && code.bytesize <= 32_000 && !code.include?("\0")
  end
end
