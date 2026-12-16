# frozen_string_literal: true

module LightekUniversityHost
  class LedgerState < ApplicationRecord
    self.table_name = "university_ledger_states"
    self.primary_key = "name"
  end
end
