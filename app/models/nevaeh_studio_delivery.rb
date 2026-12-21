# frozen_string_literal: true

class NevaehStudioDelivery < ApplicationRecord
  belongs_to :user
  belongs_to :studio_scene

  validates :delivery_on, presence: true
  validates :team, presence: true, length: { maximum: 80 }
end
