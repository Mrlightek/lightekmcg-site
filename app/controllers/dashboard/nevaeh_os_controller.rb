# frozen_string_literal: true
class Dashboard::NevaehOsController < ::ApplicationController
  # Available to signed-in clients too; every operation has its own resource policy.
  protect_from_forgery with: :exception
  helper NevaehHelpHelper
  before_action do
    response.set_header('Cache-Control','private, no-store')
  end
  rate_limit to: 12, within: 1.minute, only: :speech
  rate_limit to: 60, within: 1.minute, only: :ask
  rate_limit to: 8, within: 1.minute, only: :coding, by: -> { current_user.id }
  rate_limit to: 10, within: 1.minute, only: :create_coding_session, by: -> { current_user.id }
  rate_limit to: 4, within: 1.minute, only: :run_coding_artifact, by: -> { current_user.id }
  rate_limit to: 12, within: 1.minute, only: :stage_script_draft
  rescue_from ArgumentError, ActiveRecord::RecordInvalid, ActiveRecord::StaleObjectError, ActiveRecord::RecordNotDestroyed do |error|
    render json: {error:error.message}, status: :unprocessable_entity
  end
  rescue_from Gatekeeper::AuthorizationDenied, CanCan::AccessDenied, LightekPwa::Policy::Denied do |error|
    render json: {error:error.message}, status: :forbidden
  end
  rescue_from ActiveRecord::RecordNotFound do
    render json: {error:'Record not found'}, status: :not_found
  end
  def index
    render layout: false
  end

  def page_help
    context = NevaehOs::PageContext.normalize('path' => params[:page])
    area = NevaehOs::PageContext.area(context)
    topic = NevaehOs::Guide.topics(actor: current_user).any? { |guide| guide[:id] == area[3] } ? area[3] : 'commands'
    guide = NevaehOs::Guide.tutorial(topic, actor: current_user)
    field = params[:field].to_s.first(120).presence
    terms = field.to_s.downcase.scan(/[[:alnum:]]{3,}/).uniq.first(12)
    sections = guide[:body].split(/^## /).map { |section| section.sub(/\A#\s+[^\n]+\n/, '').strip }.reject(&:blank?)
    excerpt = sections.max_by { |section| terms.count { |term| section.downcase.include?(term) } }

    render json: {
      title: field || area[2],
      body: [guide[:title], excerpt&.first(1200)].compact.join("\n\n"),
      document_url: dashboard_nevaeh_guide_path(topic: topic)
    }
  end

  def guide
    @topics=NevaehOs::Guide.topics(actor:current_user)
    @catalog=NevaehOs::Guide.catalog(actor:current_user)
    @coverage={total:@catalog.size,documented:@catalog.count { |row| row[:coverage]!='schema_needed' },missing:@catalog.count { |row| row[:coverage]=='schema_needed' }}
    @query=params[:q].to_s[0,200]
    words=@query.downcase.split.first(10)
    @matches=@catalog.select { |row| words.all? { |word| "#{row[:key]} #{row[:title]} #{row[:topic]} #{row[:coverage]} #{row[:availability]}".downcase.include?(word) } }
    @manuals=NevaehOs::Guide.allowed?('admin',current_user) ? NevaehIntelligences::SoftwareLibrary.new.documents.select { |doc| doc[:path].start_with?('docs/') && !doc[:path].start_with?('docs/nevaeh/tutorials/') }.map { |doc| doc.slice(:id,:title,:path) } : []
    @tutorial_matches=@topics.select { |topic| words.empty? || words.all? { |word| NevaehOs::Guide.tutorial(topic[:id],actor:current_user)[:body].downcase.include?(word) } }
    @reference=NevaehOs::Guide.capability(params[:capability],actor:current_user) if params[:capability].present?
    @tutorial=NevaehOs::Guide.tutorial(params[:topic].presence || @reference&.fetch(:topic) || 'start',actor:current_user)
    respond_to do |format|
      format.html { render :guide,layout:false }
      format.json { render json:{topics:@topics,coverage:@coverage,capabilities:@matches,tutorial:@tutorial,reference:@reference} }
    end
  end
  def social_connections
    project=StudioProject.find(params.require(:project_id))
    Studio::Broadcasting::Access.authorize!(current_user,project.site)
    Studio::PwaAccess.new('user_id'=>current_user.id,'site_id'=>project.site_id).projects.find(project.id)
    Studio::Broadcasting::Access.authorize!(current_user,project.site)
    render json:{connections:LightekMarketing::SocialConnection.where(site_id:project.site_id,enabled:true,provider:%w[tiktok instagram]).map { |row| {id:row.id,provider:row.provider,label:row.account_label} }}
  end
  def social_options
    project=StudioProject.find(params.require(:project_id))
    Studio::Broadcasting::Access.authorize!(current_user,project.site)
    Studio::PwaAccess.new('user_id'=>current_user.id,'site_id'=>project.site_id).projects.find(project.id)
    connection=Studio::Publishers::SocialTransport.connection!(params.require(:connection_id),actor:current_user,project:project)
    options=connection.provider=='tiktok' ? Studio::Publishers::TikTok.options!(connection:connection,actor:current_user,project:project) : {account:connection.account_label,format:'Instagram Reel'}
    render json:{connection_id:connection.id,provider:connection.provider,options:options}
  end
  def stage
    service=NevaehOs::Stage.new(current_user)
    if request.patch?
      render json:service.update!(params.to_unsafe_h.slice('operation','lock_version','panel','key','scene_id'))
    else
      render json:service.read
    end
  end
  def stage_scene
    args = params.permit(:production_id, :site_id, :production_name, :scene_name, :request_key).to_h
    render json: NevaehOs::Stage.new(current_user).create_scene!(args), status: :created
  end

  def stage_script_draft
    args = params.permit(:production_id, :scene_id, :direction, :script).to_h
    render json: NevaehOs::Stage.new(current_user).draft_script!(args)
  end

  def stage_script
    render json:NevaehOs::Stage.new(current_user).save_script!(params.to_unsafe_h.slice('production_id','scene_id','lock_version','script'))
  end
  def assistant
    render json:NevaehOs::Presence.for(current_user)
  end
  def speech
    value=NevaehOs::Speech.request!(actor:current_user,text:params.require(:text),request_key:params.require(:request_key),voice:params.fetch(:voice,'nevaeh-natural'),speed:Integer(params.fetch(:speed,170)))
    render json:NevaehOs::Speech.receipt(value)
  end
  def speech_status
    value=NevaehOs::Speech.owned!(current_user,params[:id])
    render json:NevaehOs::Speech.receipt(value)
  end
  def speech_cancel
    render json:NevaehOs::Speech.receipt(NevaehOs::Speech.cancel!(current_user,params[:id]))
  end
  def speech_audio
    value=NevaehOs::Speech.owned!(current_user,params[:id])
    raise ArgumentError,'Finish speech preparation before playback' unless value.status=='ready' && value.audio.attached?
    send_data value.audio.download,type:'audio/wav',disposition:'inline',filename:'nevaeh-reply.wav'
  end
  def speech_playlist
    value=NevaehOs::Speech.owned!(current_user,params[:id])
    render plain:NevaehOs::SpeechPlaylist.manifest(value),content_type:'application/vnd.apple.mpegurl'
  end
  def speech_segment
    value=NevaehOs::Speech.owned!(current_user,params[:id])
    segment=value.segments.where(status:'ready').find_by!(position:params[:position])
    send_data segment.stream.download,type:'video/mp2t',disposition:'inline',filename:"part-#{segment.position}.ts"
  end
  def page_context
    context=NevaehOs::PageContext.normalize(params.require(:page_context).to_unsafe_h)
    render json:NevaehOs::PageContext.help(current_user,context)
  end
  def workforce
    render json:{roles:NevaehOs::Workforce.rows(current_user),tasks:NevaehOs::Workforce.tasks(current_user),goals:NevaehGoal.where(user:current_user).order(id: :desc).limit(30).map { |goal| NevaehOs::Goals.receipt(goal) }}
  end
  def worker_reports
    NevaehOs::WorkerReports.sweep!(actor:current_user,limit:30)
    render json:NevaehOs::WorkerReports.list(actor:current_user,agent_id:params[:agent_id])
  end
  def review_worker_report
    render json:NevaehOs::WorkerReports.review!(actor:current_user,id:params[:id],verdict:params.require(:verdict),
      lesson:params.fetch(:lesson,''),receipt_sha256:params.require(:receipt_sha256))
  end
  def goals
    goal=NevaehOs::Goals.create!(actor:current_user,values:params.require(:goal).to_unsafe_h,request_key:params.require(:request_key),host:request.host,origin:request.base_url)
    render json:NevaehOs::Goals.receipt(goal)
  end
  def state
    NevaehOs::Workforce.install!(current_user)
    render json: {
      user: {id:current_user.id,name:current_user.respond_to?(:first_name) ? current_user.first_name : 'Operator'},
      resources: NevaehOs::Resources.catalog(current_user),
      agents: NevaehOsAgent.where(user:current_user,deleted_at:nil).order(:id).map { |a| a.attributes.slice('id','name','role','system_key','enabled','autonomy','allowed_capabilities') },
      host_control: current_user.role=='super_admin',
      agent_workers: NevaehAgentWorker.where(user:current_user,deleted_at:nil).includes(:nevaeh_os_agent).order(id: :desc).limit(30).map { |worker| {id:worker.id,agent_id:worker.nevaeh_os_agent_id,agent:worker.nevaeh_os_agent.name,name:worker.name,enabled:worker.enabled?,interval_minutes:worker.interval_minutes,next_run_at:worker.next_run_at,last_status:worker.runs.order(id: :desc).first&.execution_status} },
      watchers:current_user.role=='super_admin' ? NevaehWatcher.where(user:current_user).order(id: :desc).limit(8).map { |w| {id:w.id,name:w.name,status:w.status,initialized:w.initialized?,error:w.error,last_polled_at:w.last_polled_at} } : [],
      memory: memory_state,
      actions: NevaehOsAction.where(user:current_user).order(id: :desc).limit(12).map { |a| receipt(a) },
      kernel: {language_models: NevaehLanguageModel.where(enabled:true).where.not(active_checkpoint_id:nil).count, execution_evidence:'receipts'}
    }
  end
  def ask
    stream=NevaehOs::ReplyStream.publisher(current_user,params[:request_key]) if params[:stream]==true
    render json: NevaehOs::Conversation.new(actor:current_user,host:request.host,origin:request.base_url).ask(text:NevaehOs::Stage.new(current_user).instruction(params.require(:q)),request_key:params.require(:request_key),agent:params[:agent],mode:params[:mode],
      page_context:params[:page_context].respond_to?(:to_unsafe_h) ? params[:page_context].to_unsafe_h : nil,page_action:params[:page_action].respond_to?(:to_unsafe_h) ? params[:page_action].to_unsafe_h : nil,binding_id:params[:binding_id],binding_fingerprint:params[:binding_fingerprint],language_slots:params[:language_slots].respond_to?(:to_unsafe_h) ? params[:language_slots].to_unsafe_h : params[:language_slots],interval_minutes:params[:interval_minutes],dialogue_id:params[:dialogue_id],dialogue_action:params[:dialogue_action],dialogue_values:params[:dialogue_values].respond_to?(:to_unsafe_h) ? params[:dialogue_values].to_unsafe_h : (params[:dialogue_values] || {}),
      chat_history: params[:chat_history].is_a?(Array) ? params[:chat_history].last(3) : nil, &stream)
  end
  def coding_sessions
    render json: { sessions: current_user.coding_sessions.order(updated_at: :desc, id: :desc).limit(30)
      .map { |session| NevaehOs::CodingConversation.summary(session) } }
  end

  def create_coding_session
    session = current_user.coding_sessions.create!(title: "New coding conversation")
    render json: NevaehOs::CodingConversation.transcript(session), status: :created
  end

  def coding_session
    session = current_user.coding_sessions.find(params[:id])
    render json: NevaehOs::CodingConversation.transcript(session)
  end

  def run_coding_artifact
    session = current_user.coding_sessions.find(params[:id])
    message = session.coding_messages.where(role: "assistant").find(params[:message_id])
    render json: { execution: message.run_artifact!(params.require(:filename)) }
  rescue AiCoder::SandboxRunner::Unavailable => error
    render json: { error: error.message }, status: :service_unavailable
  end

  def coding
    if ENV["LLM_ENABLED"] != "true"
      return render json: { error: "Nevaeh’s coding model is currently unavailable." }, status: :service_unavailable
    end

    session = current_user.coding_sessions.find(params.require(:session_id))
    result = NevaehOs::CodingConversation.call(user: current_user, session: session,
      prompt: params.require(:prompt), request_id: params.require(:request_id))
    render json: result
  rescue CodingSession::Changed => error
    render json: { error: error.message }, status: :conflict
  rescue AiCoder::LocalStreamService::Error => error
    Rails.logger.warn("Nevaeh coding assistant unavailable (#{error.class})")
    render json: { error: "Nevaeh couldn’t finish this coding reply. Try a shorter request or try again." },
      status: :service_unavailable
  end

  def download
    NevaehOs::UbuntuPackages.authorize!(current_user)
    path=NevaehOs::Applications.checked_path(NevaehOs::Applications.workspace(current_user),params.require(:filename),existing:true)
    send_file path,type:'application/octet-stream',disposition:'attachment'
  end
  def upload
    NevaehOs::UbuntuPackages.authorize!(current_user)
    file=params.require(:file)
    raise ArgumentError,'Choose a file up to 100 MB' unless file.respond_to?(:tempfile) && file.size.between?(1,100.megabytes)
    name=File.basename(file.original_filename.to_s).gsub(/[^a-zA-Z0-9_.-]/,'_')[0,100]
    name="#{SecureRandom.hex(6)}-#{name}"
    path=NevaehOs::Applications.workspace(current_user).join(name)
    File.open(path,File::WRONLY|File::CREAT|File::EXCL,0o600) { |target| IO.copy_stream(file.tempfile,target) }
    render json:{file:name,bytes:File.size(path)}
  end
  def action
    render json: receipt(NevaehOsAction.where(user:current_user).find(params[:id]))
  end
  def consent
    category = params.require(:category).to_s
    raise ArgumentError, 'Unknown memory category' unless NevaehOsConsent::CATEGORIES.include?(category)
    NevaehOsConsent.transaction do
      row = NevaehOsConsent.find_or_create_by!(user:current_user,category:category)
      row.with_lock do
        row.update!(enabled:ActiveModel::Type::Boolean.new.cast(params.require(:enabled)))
        NevaehOsMemory.where(user:current_user,category:category).destroy_all unless row.enabled?
      end
    end
    render json: memory_state
  end
  def remember
    row = NevaehOsConsent.where(user:current_user,category:params.require(:category),enabled:true).first!
    row.with_lock do
      raise ArgumentError, 'Memory category is disabled' unless row.enabled?
      NevaehOsMemory.create!(user:current_user,category:row.category,text:params.require(:text))
    end
    render json: memory_state
  end
  def forget
    NevaehOsMemory.where(user:current_user).find(params[:id]).destroy!
    render json: memory_state
  end
  private
  def memory_state
    consent = NevaehOsConsent.where(user:current_user).pluck(:category,:enabled).to_h
    {categories:NevaehOsConsent::CATEGORIES.index_with { |key| consent.fetch(key,false) },items:NevaehOsMemory.where(user:current_user).order(:id).map { |m| {id:m.id,c:m.category,t:m.text} }}
  end
  def receipt(action)
    NevaehOs::Receipts.for(action)
  end
end
