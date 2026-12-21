# Be sure to restart your server when you modify this file.

# Configure parameters to be partially matched (e.g. passw matches password) and filtered from the log file.
# Use this to limit dissemination of sensitive information.
# See the ActiveSupport::ParameterFilter documentation for supported notations and behaviors.
Rails.application.config.filter_parameters += [
  :key, :api_key, :file, :pasted_statement, :mapping, :entry, :account, :tax, :value, :otp, :recovery_codes, :state, :code, :id_token, :join_password, :account_number, :routing_number, :iban, :sender, :statement, :passw, :email, :mixamo_credentials, :secret, :token, :_key, :crypt, :salt, :certificate, :otp, :ssn, :cvv, :cvc
]

Rails.application.config.filter_redirect += [ %r{/passwords/}, %r{/account/setup/} ]

# Single-use provider onboarding URLs must not appear in redirect logs.
Rails.application.config.filter_redirect += [ "accounts.stripe.com", "connect.stripe.com" ]

Rails.application.config.filter_redirect += [ %r{/identity/sso/callback}, %r{[?&](?:code|state|nonce)=} ]

# Embedded financial sessions are bearer credentials, never request-log data.
Rails.application.config.filter_parameters += [ :credentials, :client_secret, :account_session, :identity_document, :date_of_birth, :dob ]

# Member sign-in tickets are short-lived bearer credentials.
Rails.application.config.filter_parameters += [ :ticket ]
Rails.application.config.filter_redirect += [ %r{/pwa/member-session} ]

Rails.application.config.filter_parameters += [ :sales_submission, :outreach_text, :contact_permission, :selection ]
Rails.application.config.filter_redirect += [ %r{[?&](?:code_challenge|state)=} ]

Rails.application.config.filter_parameters += [ :view_session ]

Rails.application.config.filter_parameters += [ :vast_tag, :decision_key, :viewing_code, :executive_item, :team_message, :network_team_message, :installation_message, /\Aq\z/ ]

Rails.application.config.filter_parameters += [ /\A(?:actor_name|body|text|subject_line)\z/ ]

Rails.application.config.filter_parameters += [ :calendar_delivery, :executive_case, :executive_delivery, :executive_phone,
  :office_file, :signing_secret, /\A(?:caller|summary|review_note)\z/ ]

Rails.application.config.filter_parameters += [ :travel_person, :dcp_delivery, :network_office_file, /\Acontent\z/ ]
# Customer support messages may contain sensitive account details.
Rails.application.config.filter_parameters += [ :support_case, :support_reply, :phone_number, :starting_amount, :ending_amount ]
Rails.application.config.filter_parameters += [ "show.brief" ]
Rails.application.config.filter_parameters += %w[brief.recipient brief.email brief.contact_basis brief.facts brief.response brief.notes]

Rails.application.config.filter_parameters += [ :carrier_order ]

Rails.application.config.filter_parameters += [ :voice_setup ]
Rails.application.config.filter_parameters += [ :lpa_activation_code, :qr_png_base64 ]

Rails.application.config.filter_parameters += [ :mail_discovery_query, :mail_matter_name, :drive_discovery_query, :chat_discovery_query ]

Rails.application.config.filter_parameters += [ :screen_sdp, :offer_sdp, :answer_sdp, :support_file, :support_recording ]

Rails.application.config.filter_parameters += [ :beta_feedback ]
Rails.application.config.filter_parameters += [ :package_base64 ]
Rails.application.config.filter_parameters += [ :record_values ]

Rails.application.config.filter_parameters += [ :merchant_dispute_evidence ]

Rails.application.config.filter_parameters += [ :gift_code, :gift_address, :encrypted_code, :code_digest ]

Rails.application.config.filter_parameters += [ /\Alookup\z/ ]

Rails.application.config.filter_parameters += [ :envelope, :capsule, :private_box, :signing_box, :problem ]

Rails.application.config.filter_parameters += [ :current_progress, :target_objective, :avg_reward_per_unit, :eligibility_key ]

# Brain scenario amounts are private caller inputs, not booked accounting records.
Rails.application.config.filter_parameters += %i[starting_cash other_monthly_income other_monthly_expenses monthly_ad_spend monthly_ad_revenue monthly_cloud_cost]

Rails.application.config.filter_parameters += [ /\Aprompt\z/ ]
