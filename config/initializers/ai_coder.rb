# frozen_string_literal: true

Rails.application.config.x.ai_coder.base_url = ENV.fetch("OLLAMA_BASE_URL") { ENV.fetch("LLM_BASE_URL", "http://localhost:11434") }
Rails.application.config.x.ai_coder.model = ENV.fetch("NEVAEH_CODER_MODEL") { ENV.fetch("LLM_MODEL", "qwen3:1.7b") }
Rails.application.config.x.ai_coder.timeout = ENV.fetch("NEVAEH_CODER_TIMEOUT", "120")
Rails.application.config.x.ai_coder.rules_path = ENV.fetch("NEVAEH_CODER_RULES_PATH") { Rails.root.join("config/ai_coder_rules.yml") }
