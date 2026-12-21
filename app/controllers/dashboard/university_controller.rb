# frozen_string_literal: true

class Dashboard::UniversityController < ApplicationController
  protect_from_forgery with: :exception
  before_action { response.set_header("Cache-Control", "private, no-store") }
  rate_limit to: 12, within: 1.minute, only: :create

  rescue_from CanCan::AccessDenied do |error|
    render json: { error: error.message }, status: :forbidden
  end
  rescue_from LightekUniversity::ValidationError do |error|
    render json: { error: error.message }, status: :unprocessable_entity
  end
  rescue_from LightekUniversity::ConfigurationError do |error|
    render json: { error: error.message }, status: :service_unavailable
  end
  rescue_from ActiveRecord::RecordNotFound do
    head :not_found
  end

  def workspace
    @learner_type = learner_type
    LightekUniversityHost::Submissions.authorize!(current_user, @learner_type)
    @engine_access = Ability.new(current_user).can?(:manage, NevaehTrainingDataset)
    render layout: false
  rescue CanCan::AccessDenied => error
    @access_error = error.message
    render layout: false, status: :forbidden
  end

  def lab
    LightekUniversityHost::Submissions.authorize!(current_user, learner_type)
    manifest = LightekUniversity::Curriculum.default.fetch(params[:lab_id])
    starters = manifest.data.fetch("inputs").select { |input| input["source"] == "submission" }.to_h do |input|
      path = input.fetch("path")
      bytes = LightekUniversity::Files.read(manifest.root, path, limit: LightekUniversityHost::Submissions::LIMIT)
      unless LightekUniversity::Canonical.sha256(bytes) == input.fetch("sha256")
        raise LightekUniversity::ConfigurationError, "The starter file for #{path} does not match the lab manifest"
      end
      [ path, bytes.force_encoding(Encoding::UTF_8) ]
    end
    render json: manifest.data.slice("lab_id", "lab_version", "rubric", "telemetry_gates").merge(
      starter_inputs: starters, pass_score: LightekUniversity::Rubric::PASS_SCORE,
      criterion_limits: LightekUniversity::Rubric::LIMITS
    )
  end

  def index
    render json: {
      catalog: LightekUniversity::Curriculum.default.catalog,
      assessments: assessment_scope.order(id: :desc).limit(25).map(&:receipt)
    }
  end

  def show
    render json: assessment_scope.find(params[:id]).receipt
  end

  def create
    files = params.require(:inputs)
    unless files.is_a?(ActionController::Parameters)
      raise LightekUniversity::ValidationError, "Provide input files by manifest path"
    end

    record = LightekUniversityHost::Submissions.enqueue!(
      actor: current_user, lab_id: params.require(:lab_id), learner_type: learner_type,
      inputs: files.to_unsafe_h.to_h, request_key: params.require(:request_key)
    )
    render json: record.reload.receipt, status: :accepted
  end

  def evidence
    assessment = assessment_scope.find(params[:id])
    return head :not_found unless assessment.telemetry_sha256

    file = LightekUniversityHost::EvidenceFile.find_by!(
      telemetry_sha256: assessment.telemetry_sha256, path: params.require(:path)
    )
    send_data file.bytes, filename: File.basename(file.path), type: "application/octet-stream"
  end

  private

  def assessment_scope
    NevaehIntelligences::UniversityFeedback.history(actor: current_user, learner_type: learner_type)
  end

  def learner_type
    params.fetch(:learner_type, "human")
  end
end
