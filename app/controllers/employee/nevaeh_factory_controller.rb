# frozen_string_literal: true

module Employee
  class NevaehFactoryController < Employee::ApplicationController
    before_action do
      authorize! :manage, NevaehWorkflow
      response.set_header("Cache-Control", "private, no-store")
    end
    rescue_from ArgumentError, JSON::ParserError, ActiveRecord::RecordInvalid, ActiveRecord::StaleObjectError, NevaehIntelligences::WorkOrder::Invalid, Gatekeeper::LessonService::KnowledgeBaseUnavailable do |error|
      redirect_back fallback_location: employee_nevaeh_factory_path, alert: error.is_a?(ActiveRecord::StaleObjectError) ? "This record changed in another editor. Reload before saving." : error.message
    end
    rescue_from NevaehIntelligences::SoftwareLibrary::Missing do
      head :not_found
    end
    def index
      @tab = %w[tasks construction training conversation islamic study manuals].include?(params[:tab]) ? params[:tab] : "construction"
      @constructions = NevaehConstruction.includes(:active_release).order(updated_at: :desc).limit(100)
      @construction = params[:construction_id].present? ? NevaehConstruction.find(params[:construction_id]) : NevaehConstruction.new(definition: default_definition, sample_tests: default_tests)
      @datasets = NevaehTrainingDataset.order(updated_at: :desc, id: :desc).offset([ params[:dataset_page].to_i, 0 ].max * 100).limit(100)
      @dataset = params[:dataset_id].present? ? NevaehTrainingDataset.find(params[:dataset_id]) : NevaehTrainingDataset.new(examples: [])
      @models = NevaehLanguageModel.order(:name).limit(100)
      @language_model = params[:language_model_id].present? ? NevaehLanguageModel.find(params[:language_model_id]) : NevaehLanguageModel.new(hidden_size: 16, vocabulary_limit: 256, visibility: "internal")
      @training_runs = NevaehTrainingRun.includes(:checkpoint, :nevaeh_language_model, :nevaeh_training_dataset).order(id: :desc).limit(10)
      @conversations = NevaehConversation.where(user: current_user).order(updated_at: :desc).limit(30)
      @conversation = @conversations.find(params[:conversation_id]) if params[:conversation_id].present?
      @documents = NevaehIntelligences::SoftwareLibrary.new.documents.map { |doc| doc.slice(:id, :title, :path) }
      if @tab == "tasks"
        @task_extensions = NevaehOs::TaskBuilder.scope(current_user).order(id: :desc).limit(100)
        @task_extension = @task_extensions.find(params[:extension_id]) if params[:extension_id].present?
        @task_templates = NevaehOs::TaskBuilder.templates(current_user)
        selected = params[:template_key].presence || @task_extension&.builder_spec&.fetch("template_key") || "website_page"
        @task_template = @task_templates.find { |row| row[:key] == selected } || @task_templates.first
        @task_workers = NevaehOs::TaskBuilder.eligible_workers(current_user, @task_template[:key])
      end
      if @tab == "manuals"
        @manual_builds = NevaehManualBuild.order(id: :desc).limit(20)
        @manual_build = params[:manual_build_id].present? ? NevaehManualBuild.find(params[:manual_build_id]) : @manual_builds.first
        @language_bindings = (@manual_build ? @manual_build.bindings : NevaehLanguageBinding.all).order(:id).limit(1000)
        @language_binding = params[:binding_id].present? ? NevaehLanguageBinding.find(params[:binding_id]) : NevaehLanguageBinding.new(patterns: [ "make a studio project called {name}" ], slots: { "name"=>"string" }, command_template: { "kind"=>"project", "name"=>"{name}" })
        @learning_plans = NevaehLearningPlan.includes(:language_model, :active_training_run).order(id: :desc).limit(20)
      end
      if @tab == "islamic"
        authorize! :manage, NevaehLanguageModel
        @islamic_sources = NevaehIslamicSource.order(:name, :id).limit(200)
        @islamic_passages = params[:q].present? ? NevaehIntelligences::Islamic::Library.search(query: params[:q], source_id: params[:source_id]) : []
      end
      if @tab == "study"
        authorize! :manage, NevaehLanguageModel
        @study_routines = NevaehStudyRoutine.includes(:source, :language_model).order(:id).limit(100)
        @study_routine = params[:study_routine_id].present? ? NevaehStudyRoutine.find(params[:study_routine_id]) : NevaehStudyRoutine.new(daily_times: NevaehStudyRoutine::SLOTS.index_with { "" })
        @study_sources = NevaehIslamicSource.where(kind: "quran", status: "reviewed").order(:id)
        @study_datasets = NevaehTrainingDataset.where(status: "approved").where("provenance ->> 'source' = ?", "islamic_library")
          .select("id, name, provenance ->> 'source_id' AS islamic_source_id").order(:id).limit(1000)
        @study_sessions = NevaehStudySession.includes(:nevaeh_study_routine, :nevaeh_training_run).order(id: :desc).limit(30)
        @study_windows = @study_routine.persisted? ? NevaehIntelligences::Islamic::StudyClock.windows(@study_routine, date: Time.current.in_time_zone(NevaehIntelligences::Islamic::StudyClock.zone).to_date) : []
      end
    end
    def save_task_extension
      fields = params.require(:extension).permit(:name, :template_key, :worker_id, :patterns, :sample_phrase, fixed: {}, expected: {}).to_h
      binding = NevaehOs::TaskBuilder.save!(actor: current_user, attributes: fields, document_id: params.require(:document_id), previous_id: params[:previous_id])
      redirect_to employee_nevaeh_factory_path(tab: "tasks", extension_id: binding.id), notice: "Task revision saved as a draft. Test its routing and permissions, then activate it."
    end
    def control_task_extension
      binding = NevaehOs::TaskBuilder.scope(current_user).find(params[:id])
      case params[:operation]
      when "test" then NevaehOs::TaskBuilder.verify!(binding: binding, actor: current_user)
      when "activate" then NevaehOs::TaskBuilder.activate!(binding: binding, actor: current_user)
      when "pause" then binding.update!(status: "paused")
      else raise ArgumentError, "Choose test, activate or pause"
      end
      redirect_to employee_nevaeh_factory_path(tab: "tasks", extension_id: binding.id), notice: "Task revision #{binding.reload.status}."
    end
    def export_task_extension
      binding = NevaehOs::TaskBuilder.scope(current_user).find(params[:id])
      send_data JSON.pretty_generate(NevaehOs::TaskBuilder.export(binding)), filename: "nevaeh-task-#{binding.id}.json", type: "application/json", disposition: "attachment"
    end
    def save_construction
      record = params[:id].present? ? NevaehConstruction.find(params[:id]) : NevaehConstruction.new(creator: current_user)
      record.assign_attributes(params.require(:construction).permit(:name, :key, :description, :lock_version))
      record.definition = parse_json(:definition_json, 100000)
      record.sample_tests = parse_json(:tests_json, 100000)
      record.save!
      redirect_to employee_nevaeh_factory_path(construction_id: record.id), notice: "Construction draft saved. Build to generate and verify its implementation."
    end
    def build
      release = NevaehIntelligences::Factory::Compiler.build!(construction: NevaehConstruction.find(params[:id]), actor: current_user)
      redirect_to employee_nevaeh_factory_path(construction_id: release.nevaeh_construction_id), notice: "Release v#{release.version}: #{release.status}."
    end
    def activate
      release = NevaehConstructionRelease.find(params[:id])
      NevaehIntelligences::Factory::Compiler.activate!(release: release, actor: current_user)
      redirect_to employee_nevaeh_factory_path(construction_id: release.nevaeh_construction_id), notice: "Capability connected and active. Its worker and verifier are ready."
    end
    def pause
      record = NevaehConstruction.find(params[:id])
      record.with_lock do
        record.update!(status: "paused")
        NevaehCapability.where(slug: record.capability_key).update_all(enabled: false)
      end
      redirect_to employee_nevaeh_factory_path(construction_id: record.id), notice: "Construction paused. Reactivate a verified release to resume."
    end
    def create_worker
      release = NevaehConstructionRelease.find(params[:id])
      raise ArgumentError, "Activate this construction before creating a worker" unless release.status == "active" && release.nevaeh_construction.status == "active"
      data = parse_json(:inputs_json, 16000)
      NevaehIntelligences::Factory::Contract.inputs!(release.definition.fetch("input_schema"), data)
      worker = NevaehWorkflow.create!(creator: current_user, name: params[:worker_name].presence || release.nevaeh_construction.name,
        status: "active", interval_minutes: params[:interval_minutes].presence,
        sections: [ { "id" => "constructed_service", "action" => "factory.construct.execute", "inputs" => { "release_id" => release.id, "data" => data }, "depends_on" => [] } ])
      if params[:run_now] == "1"
        run = NevaehIntelligences::WorkflowRunner.request!(workflow: worker, actor: current_user, request_key: SecureRandom.uuid)
        NevaehIntelligences::WorkflowRunJob.perform_later(run.id)
      end
      redirect_to employee_nevaeh_control_center_path(tab: "workers", workflow_id: worker.id), notice: "Constructed worker saved in Nevaeh’s workforce."
    end
    def artifacts
      release = NevaehConstructionRelease.find(params[:id])
      send_data JSON.pretty_generate({ capability: release.nevaeh_construction.capability_key, release: release.version, fingerprint: release.fingerprint, files: release.artifacts, verification: release.verification }), type: "application/json", disposition: "attachment", filename: "nevaeh-#{release.nevaeh_construction.key}-v#{release.version}.json"
    end
    def save_dataset
      dataset = params[:id].present? ? NevaehTrainingDataset.find(params[:id]) : NevaehTrainingDataset.new(creator: current_user)
      dataset.assign_attributes(params.require(:dataset).permit(:name, :lock_version))
      dataset.examples = parse_json(:examples_json, 262144)
      dataset.status = "draft"
      dataset.save!
      redirect_to employee_nevaeh_factory_path(tab: "training", dataset_id: dataset.id), notice: "Dataset saved for review. Approve it before training."
    end
    def generate_dataset
      result = if params[:document_id].present?
        doc = NevaehIntelligences::SoftwareLibrary.new.find(params[:document_id])
        NevaehIntelligences::Neural::CorpusFactory.from_document(doc)
      else
        NevaehIntelligences::Neural::CorpusFactory.generate(count: params[:count].presence || 40, topic: params[:topic].presence || "Studio")
      end
      dataset = NevaehTrainingDataset.create!(creator: current_user, name: params[:name].presence || "Generated conversation examples", examples: result[:examples], provenance: result[:provenance])
      redirect_to employee_nevaeh_factory_path(tab: "training", dataset_id: dataset.id), notice: "Examples generated. Review their text and provenance, then approve."
    end
    def approve_dataset
      dataset = NevaehTrainingDataset.find(params[:id])
      NevaehIntelligences::Islamic::Corpus.verify_dataset!(dataset)
      NevaehIntelligences::Manuals.verify_dataset!(dataset) if dataset.provenance["source"] == "installed_manuals"
      dataset.update!(status: "approved")
      redirect_to employee_nevaeh_factory_path(tab: "training", dataset_id: dataset.id), notice: "Dataset approved for explicit training requests."
    end
    def import_islamic_source
      authorize! :manage, NevaehLanguageModel
      upload = params.require(:source_file)
      raise ArgumentError, "Choose a source file under 16 MB" unless upload.respond_to?(:read) && upload.size <= NevaehIntelligences::Islamic::Importer::MAX_BYTES
      raw = upload.read(NevaehIntelligences::Islamic::Importer::MAX_BYTES + 1).force_encoding(Encoding::UTF_8)
      if params[:source_format] == "tanzil"
        raw = JSON.generate(NevaehIntelligences::Islamic::Importer.tanzil_document(text: raw,
          license: NevaehIntelligences::Islamic::Tanzil::LICENSE, training_permitted: params[:training_permitted] == "1", permission_evidence: params[:permission_evidence].to_s))
      end
      source = NevaehIntelligences::Islamic::Importer.import!(raw: raw, actor: current_user)
      redirect_to employee_nevaeh_factory_path(tab: "islamic"), notice: "Imported #{source.name}: #{source.passages_count} passages. Review the edition before using it."
    end
    def download_quran
      source = NevaehIntelligences::Islamic::Tanzil.import!(actor: current_user,
        training_permitted: params[:training_permitted] == "1", permission_evidence: params[:permission_evidence].to_s)
      redirect_to employee_nevaeh_factory_path(tab: "islamic"), notice: "Imported the Arabic Quran: #{source.passages_count} verses. Review its source and license below."
    end
    def review_islamic_source
      source = NevaehIslamicSource.find(params[:id])
      NevaehIntelligences::Islamic::Importer.review!(source: source, actor: current_user)
      redirect_to employee_nevaeh_factory_path(tab: "islamic"), notice: "Source reviewed. Exact passages are now searchable with attribution."
    end
    def export_islamic_source
      authorize! :manage, NevaehLanguageModel
      source = NevaehIslamicSource.find(params[:id])
      document = { "source" => source.attributes.slice(*NevaehIntelligences::Islamic::Importer::METADATA).compact,
        "source_sha256" => source.sha256,
        "records" => source.passages.order(:id).map { |passage| { "reference" => passage.reference, "text" => passage.body, "narrator" => passage.narrator, "assessments" => passage.assessments }.compact } }
      send_data JSON.pretty_generate(document), type: "application/json", disposition: "attachment", filename: "nevaeh-islamic-source-#{source.id}.json"
    end
    def islamic_datasets
      source = NevaehIslamicSource.find(params[:id])
      datasets = NevaehIntelligences::Islamic::Corpus.build!(source: source, actor: current_user)
      redirect_to employee_nevaeh_factory_path(tab: "training", dataset_id: datasets.first.id), notice: "Created #{datasets.length} draft training batches. Review and approve each batch, then train and activate sequentially to retain earlier learning."
    end
    def islamic_ethics
      dataset = NevaehIntelligences::Islamic::Ethics.build!(source: NevaehIslamicSource.find(params[:id]), actor: current_user)
      redirect_to employee_nevaeh_factory_path(tab: "training", dataset_id: dataset.id), notice: "Draft ethical conduct lessons created with Quran references. Review these authored applications before approval; they are not quotations or religious rulings."
    end
    def save_study_routine
      NevaehIntelligences::Islamic::Importer.authorize!(current_user)
      routine = params[:id].present? ? NevaehStudyRoutine.find(params[:id]) : NevaehStudyRoutine.new(creator: current_user)
      attributes = params.require(:study_routine).permit(:name, :source_id, :language_model_id, :enabled, :training_enabled,
        :auto_activate, :window_minutes, :passages_per_session, :training_epochs, :lock_version,
        daily_times: NevaehStudyRoutine::SLOTS, dataset_ids: [])
      attributes[:dataset_ids] = Array(attributes[:dataset_ids]).reject(&:blank?).map { |id| Integer(id) }.uniq
      routine.update!(attributes)
      redirect_to employee_nevaeh_factory_path(tab: "study", study_routine_id: routine.id), notice: "Study routine saved. Enabled periods follow the application server clock; each period runs once per server-local date."
    end
    def pause_study_routine
      NevaehIntelligences::Islamic::Importer.authorize!(current_user)
      routine = NevaehStudyRoutine.find(params[:id])
      routine.with_lock { routine.update_columns(enabled: false, lock_version: routine.lock_version + 1) }
      redirect_to employee_nevaeh_factory_path(tab: "study", study_routine_id: routine.id), notice: "Study routine paused. Pending work will be blocked; active scheduled training checks the pause during its next guard interval."
    end
    def learn_manuals
      build = NevaehIntelligences::Manuals.request!(actor: current_user, name: params[:name].presence || "Installed Lightek manuals")
      redirect_to employee_nevaeh_factory_path(tab: "manuals", manual_build_id: build.id), notice: "Manual import queued. It will create versioned source batches, draft conversational phrases and a capability coverage report."
    end
    def approve_manuals
      build = NevaehManualBuild.find(params[:id])
      NevaehIntelligences::Manuals.approve!(build: build, actor: current_user)
      redirect_to employee_nevaeh_factory_path(tab: "manuals", manual_build_id: build.id), notice: "Source training batches approved. Conversational phrase activation is separate."
    end
    def activate_manual_phrases
      build = NevaehManualBuild.find(params[:id])
      NevaehOs::Language.authorize!(current_user)
      documents = NevaehIntelligences::SoftwareLibrary.new.documents
      catalog = NevaehOs::Guide.catalog(actor: current_user)
      NevaehLanguageBinding.transaction do
        build.bindings.each { |binding| NevaehOs::Language.activate!(binding: binding, actor: current_user, documents: documents, catalog: catalog) }
      end
      redirect_to employee_nevaeh_factory_path(tab: "manuals", manual_build_id: build.id), notice: "Reviewed conversational phrases activated. Tasks still use the signed-in account, agent restrictions and Gatekeeper."
    end
    def save_language_binding
      NevaehOs::Language.authorize!(current_user)
      binding = params[:id].present? ? NevaehLanguageBinding.find(params[:id]) : NevaehLanguageBinding.new(creator: current_user)
      raise ArgumentError, "Edit this task through Task builder to preserve its tested revision" if NevaehOs::TaskBuilder.built?(binding)
      binding.assign_attributes(params.require(:binding).permit(:name, :lock_version))
      binding.nevaeh_manual_build = NevaehManualBuild.find(params[:manual_build_id]) if params[:manual_build_id].present?
      binding.patterns = parse_json(:patterns_json, 16000)
      binding.slots = parse_json(:slots_json, 8000)
      binding.command_template = parse_json(:command_json, 8000)
      doc = NevaehIntelligences::SoftwareLibrary.new.find(params.require(:document_id))
      binding.source_refs = [ { "path"=>doc[:path], "sha256"=>doc[:sha256], "title"=>doc[:title] } ]
      binding.status = "draft"
      binding.save!
      redirect_to employee_nevaeh_factory_path(tab: "manuals", manual_build_id: binding.nevaeh_manual_build_id, binding_id: binding.id), notice: "Conversational phrase saved as a draft. Inspect its typed action and activate it when ready."
    end
    def control_language_binding
      NevaehOs::Language.authorize!(current_user)
      binding = NevaehLanguageBinding.find(params[:id])
      raise ArgumentError, "Control this task through Task builder" if NevaehOs::TaskBuilder.built?(binding)
      if params[:operation] == "activate"
        NevaehOs::Language.activate!(binding: binding, actor: current_user)
      elsif params[:operation] == "pause"
        binding.with_lock { binding.update_columns(status: "paused", lock_version: binding.lock_version + 1) }
      else
        raise ArgumentError, "Choose activate or pause"
      end
      redirect_to employee_nevaeh_factory_path(tab: "manuals", manual_build_id: binding.nevaeh_manual_build_id, binding_id: binding.id)
    end
    def start_manual_training
      build = NevaehManualBuild.find(params[:id])
      plan = NevaehIntelligences::LearningPlans.request!(build: build, model: NevaehLanguageModel.find(params.require(:language_model_id)), actor: current_user, epochs: params.require(:epochs))
      redirect_to employee_nevaeh_factory_path(tab: "manuals", manual_build_id: build.id), notice: "Learning plan ##{plan.id} started. The existing trainer will process approved batches sequentially and activate only passing checkpoints."
    end
    def control_learning_plan
      plan = NevaehLearningPlan.find(params[:id])
      if params[:operation] == "pause"
        NevaehIntelligences::LearningPlans.pause!(plan: plan, actor: current_user)
      elsif params[:operation] == "resume"
        NevaehIntelligences::LearningPlans.resume!(plan: plan, actor: current_user)
      else
        raise ArgumentError, "Choose pause or resume"
      end
      redirect_to employee_nevaeh_factory_path(tab: "manuals", manual_build_id: plan.nevaeh_manual_build_id)
    end
    def save_language_model
      model = params[:id].present? ? NevaehLanguageModel.find(params[:id]) : NevaehLanguageModel.new
      model.assign_attributes(params.require(:language_model).permit(:name, :description, :hidden_size, :vocabulary_limit, :visibility, :enabled, :lock_version))
      model.save!
      redirect_to employee_nevaeh_factory_path(tab: "training", language_model_id: model.id), notice: "Native language model saved."
    end
    def train
      model = NevaehLanguageModel.find(params[:id])
      run = NevaehIntelligences::Neural::Training.request!(model: model, dataset: NevaehTrainingDataset.find(params.require(:dataset_id)), actor: current_user,
        epochs: params.require(:epochs), request_key: params.require(:request_key))
      NevaehIntelligences::Neural::TrainingJob.perform_later(run.id)
      redirect_to employee_nevaeh_factory_path(tab: "training", language_model_id: model.id), notice: "Training run ##{run.id} queued. Refresh to inspect its loss and checkpoint."
    end
    def cancel_training
      run = NevaehTrainingRun.find(params[:id])
      run.with_lock { run.update!(status: "cancelled", lease_token: nil) if run.status.in?(%w[queued running]) }
      redirect_to employee_nevaeh_factory_path(tab: "training"), notice: "Training cancellation recorded. The worker stops at its next epoch boundary."
    end
    def activate_checkpoint
      checkpoint = NevaehLanguageCheckpoint.find(params[:id])
      NevaehIntelligences::Neural::Training.activate!(checkpoint: checkpoint, actor: current_user, rollback: params[:rollback] == "1")
      redirect_to employee_nevaeh_factory_path(tab: "training", language_model_id: checkpoint.nevaeh_language_model_id), notice: "Checkpoint activated. Conversation and neural writing services now use these weights."
    end
    def conversation
      model = NevaehLanguageModel.find(params.require(:language_model_id))
      raise ArgumentError, "Activate a checkpoint before opening a conversation" unless model.enabled? && model.active_checkpoint
      record = NevaehConversation.create!(user: current_user, nevaeh_language_model: model, title: params[:title].presence || "Conversation")
      redirect_to employee_nevaeh_factory_path(tab: "conversation", conversation_id: record.id)
    end
    def reply
      conversation = NevaehConversation.where(user: current_user).find(params[:id])
      conversation.reply!(actor: current_user, prompt: params.require(:prompt), request_key: params.require(:request_key))
      redirect_to employee_nevaeh_factory_path(tab: "conversation", conversation_id: conversation.id)
    end
    private
    def parse_json(key, max)
      raw = params.require(key).to_s
      raise ArgumentError, "Submitted definition is too large" if raw.bytesize > max
      JSON.parse(raw)
    end
    def default_definition
      { "input_schema" => { "name" => "string" }, "steps" => [ { "op" => "normalize", "field" => "name", "mode" => "strip" }, { "op" => "template", "field" => "greeting", "text" => "Welcome, {name}." }, { "op" => "require", "fields" => %w[name greeting] } ] }
    end
    def default_tests = [ { "inputs" => { "name" => "  Marlon  " }, "expected" => { "name" => "Marlon", "greeting" => "Welcome, Marlon." } } ]
  end
end
