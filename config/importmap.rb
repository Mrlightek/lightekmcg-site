# Pin npm packages by running ./bin/importmap

pin "application"
pin "@hotwired/turbo-rails", to: "turbo.min.js"
pin "@hotwired/stimulus", to: "stimulus.min.js"
pin "@hotwired/stimulus-loading", to: "stimulus-loading.js"
pin_all_from "app/javascript/controllers", under: "controllers"

pin "@rails/actioncable", to: "actioncable.esm.js"
pin_all_from "app/javascript/channels", under: "channels"

pin "macro_maker/form_values", to: "macro_maker/form_values.js"

pin "nevaeh_coding_streams"
pin "nevaeh_coding_workspace"
pin_all_from "app/javascript/ai_coder", under: "ai_coder"
