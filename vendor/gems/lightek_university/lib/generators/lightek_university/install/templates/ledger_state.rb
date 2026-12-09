# frozen_string_literal: true

module LightekUniversityHost
  class LedgerState < ::ApplicationRecord
    self.table_name = "lightek_university_ledgers"
    self.primary_key = "name"
  end
end
