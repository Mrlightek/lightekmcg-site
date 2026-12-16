# frozen_string_literal: true

class StudioVoiceProfile < ApplicationRecord
  belongs_to :owner, class_name: "User"
  belongs_to :site, class_name: "DymondSite::Site"
  has_one_attached :reference
end
