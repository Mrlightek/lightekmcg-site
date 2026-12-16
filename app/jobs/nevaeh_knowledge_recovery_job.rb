# frozen_string_literal: true

class NevaehKnowledgeRecoveryJob < ApplicationJob
  queue_as :default

  def perform
    NevaehKnowledge::Contribution.where(status: "queued").where("queued_at < ?", 2.minutes.ago).order(:id).limit(100).pluck(:id).each do |id|
      NevaehKnowledgeContributionJob.perform_later(id)
    end
  end
end
