import "@hotwired/turbo-rails"
import { Application } from "@hotwired/stimulus"
import CodingSessionController from "controllers/coding_session_controller"
import CodingArtifactsController from "controllers/coding_artifacts_controller"

window.Turbo.session.drive = false
const application = Application.start()
application.register("coding-session", CodingSessionController)
application.register("coding-artifacts", CodingArtifactsController)
