# frozen_string_literal: true

Rails.application.config.x.llm.base_url = ENV.fetch("LLM_BASE_URL", "http://localhost:11434/v1")
Rails.application.config.x.llm.model = ENV.fetch("LLM_MODEL", "qwen3:1.7b")
Rails.application.config.x.llm.api_key = ENV.fetch("LLM_API_KEY", "ollama")
Rails.application.config.x.llm.timeout = ENV.fetch("LLM_TIMEOUT", "60")
