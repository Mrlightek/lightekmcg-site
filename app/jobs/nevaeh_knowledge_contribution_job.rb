# frozen_string_literal: true

class NevaehKnowledgeContributionJob < ApplicationJob
  queue_as :default
  self.enqueue_after_transaction_commit = true

  def perform(id)
    NevaehKnowledge::Exchange.process!(id)
  end
end
