# frozen_string_literal: true

class CodingSession < ApplicationRecord
  class Changed < StandardError; end

  belongs_to :user
  has_many :coding_messages, dependent: :delete_all

  validates :title, presence: true, length: { maximum: 160 }
  validates :status, inclusion: { in: %w[active archived] }
  validate :valid_language_stack

  def stream_name
    "coding-session:#{id}"
  end

  private

  def valid_language_stack
    return if language_stack.is_a?(Array) && language_stack.length <= 20 &&
      language_stack.uniq == language_stack &&
      language_stack.all? { |entry| entry.is_a?(String) && entry.length.between?(1, 32) }

    errors.add(:language_stack, "must contain up to 20 distinct language names")
  end
end
