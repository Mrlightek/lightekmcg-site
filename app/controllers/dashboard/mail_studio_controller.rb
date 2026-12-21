require "zlib"
require "base64"

class Dashboard::MailStudioController < DymondDash::ApplicationController
  protect_from_forgery with: :exception
  before_action :mail_access
  before_action :set_account, except: %i[index create_domain verify_domain create_account create_group update_group destroy_group]
  rescue_from LightekMail::Access::Denied, with: :denied
  rescue_from ArgumentError, ActiveRecord::RecordInvalid, LightekMail::Submission::Unavailable, ActiveRecord::StaleObjectError, with: :invalid

  def index
    @accounts = LightekMail::Access.accounts(current_user).includes(:domain).order(:address)
    @domains = LightekMail::Access.domains(current_user).order(:name)
    @groups = LightekMail::Access.groups(current_user).includes(:members, :domain).order(:address)
    @account = params[:account_id].present? ? @accounts.find(params[:account_id]) : @accounts.first
    @folder = LightekMail::MessageFolder::NAMES.include?(params[:folder]) ? params[:folder] : "inbox"
    return unless @account
    @folder_counts = LightekMail::MessageFolder::NAMES.index_with { |folder| LightekMail::MessageFolder.scope(@account, folder).count }
    @unread_count = @folder_counts.fetch("unread")
    @storage_used = @account.messages.sum(:bytesize)
    @last_received_at = @account.messages.where(direction: "inbound").maximum(:created_at)
    @templates = @account.templates.order(:name)
    @messages = LightekMail::Search.apply(LightekMail::MessageFolder.scope(@account, @folder), params[:q])
    @result_count = @messages.count
    @page = params[:page].to_i.clamp(1, [ (@result_count / 40.0).ceil, 1 ].max)
    @messages = @messages.order(created_at: :desc, id: :desc).offset((@page - 1) * 40).limit(40).with_attached_attachments
    @settings = params[:view] == "settings"
  end

  def check_receiving
    result = LightekMail::ReceivingStatus.check(@account)
    flash[result.fetch(:ok) ? :notice : :alert] = result.fetch(:message)
    redirect_to dashboard_mail_path(account_id: @account.id)
  end

  def create_domain
    branded_only = LightekMail::Account.mailboxes.where(user: current_user, brand_member: true).exists? && !current_user.can_access_feature?("mail")
    if branded_only && !LightekPwa::Purchase.where(user: current_user, plan_key: "business").any?(&:entitled?)
      raise LightekMail::Access::Denied, "Custom-domain mail requires Business / Agency. Your Lightek inbox remains available."
    end
    LightekMail::Domain.create!(user: current_user, name: params[:name])
    redirect_to dashboard_mail_path, notice: "Domain added. Publish its ownership TXT record, then verify."
  end

  def verify_domain
    domain = LightekMail::Access.domains(current_user).find(params[:id])
    LightekMail::DomainVerifier.verify!(domain)
    redirect_to dashboard_mail_path, notice: "Domain ownership verified. Mail routing and sending must also be configured on the server."
  end

  def create_account
    domain = LightekMail::Access.domains(current_user).find(params[:domain_id])
    account = LightekMail::MailboxManagement.create!(user: current_user, domain: domain, local_part: params[:local_part], display_name: params[:display_name])
    account.templates.create!(name: "Thank you / acknowledgment", subject: "We received your message", document: { heading: "Thanks for reaching out.", body: "Hi {{name}},\n\nWe received your message about {{subject}}. Our team will get back to you shortly.", footer: account.display_name })
    account.templates.create!(name: "Away / vacation", subject: "Thanks — I’m currently away", document: { heading: "I’m away from my inbox.", body: "Hi {{name}},\n\nThank you for your message. I’ll respond when I return. For urgent requests, please use our usual support channel.", footer: account.display_name })
    redirect_to dashboard_mail_path(account_id: account.id), notice: "Mailbox created, sending paused until the mail administrator enables it."
  end

  def destroy_account
    raise ArgumentError, "Type the mailbox address to confirm deletion." unless params[:confirmation].to_s.strip.downcase == @account.address
    @account.retire!
    redirect_to dashboard_mail_path(view: "settings"), notice: "Mailbox deleted. Incoming routes and application keys are disabled; retained message history is preserved."
  end

  def create_group
    domain = LightekMail::Access.domains(current_user).find(params[:domain_id])
    LightekMail::MailboxManagement.save_group!(domain: domain, local_part: params[:local_part], display_name: params[:display_name], member_ids: params[:member_ids])
    redirect_to dashboard_mail_path(view: "settings"), notice: "Distribution group created. Receiving routes synchronize automatically within a minute."
  end

  def update_group
    group = LightekMail::Access.groups(current_user).find(params[:group_id])
    LightekMail::MailboxManagement.save_group!(group: group, domain: group.domain, local_part: group.address.split("@").first, display_name: params[:display_name], member_ids: params[:member_ids])
    redirect_to dashboard_mail_path(view: "settings"), notice: "Distribution group updated."
  end

  def destroy_group
    group = LightekMail::Access.groups(current_user).find(params[:group_id])
    raise ArgumentError, "Type the group address to confirm deletion." unless params[:confirmation].to_s.strip.downcase == group.address
    group.retire!
    redirect_to dashboard_mail_path(view: "settings"), notice: "Distribution group deleted."
  end

  def configure_account
    attributes = params.permit(:display_name).to_h
    attributes[:auto_reply_enabled] = params[:auto_reply_enabled] == "1" if params.key?(:auto_reply_enabled)
    attributes[:auto_template_id] = params[:auto_template_id].presence if params.key?(:auto_template_id)
    if current_user.role == "super_admin"
      attributes[:enabled] = params[:enabled] == "1" if params.key?(:enabled)
      attributes.merge!(params.permit(:daily_limit, :storage_limit, :minute_limit, :hour_limit).to_h)
    end
    attributes[:spam_filter_level] = params[:spam_filter_level] if params.key?(:spam_filter_level)
    %i[allowed_senders blocked_senders].each do |field|
      attributes[field] = params[field].to_s.downcase.split(/[\s,]+/).reject(&:blank?).uniq if params.key?(field)
    end
    @account.update!(attributes)
    redirect_to dashboard_mail_path(account_id: @account.id), notice: "Mailbox settings saved."
  end

  def token
    @token = @account.rotate_token!
    render :token
  end

  def compose
    @idempotency_key = "web_#{SecureRandom.hex(24)}"
    @templates = @account.templates.order(:name)
    @draft = @account.messages.where(state: "draft").find(params[:draft_id]) if params[:draft_id].present?
    prepare_reply
    @reply ||= LightekMail::Conversation.parent(@account, @draft) if @draft
    @reply_content = LightekMail::MessageContent.new(@reply) if @reply
    @include_original = @reply.present? && @draft.nil?
    @initial_html = @draft&.html_body
    render layout: false if params[:workspace] == "1"
  end

  def create_message
    prepare_reply
    supplied = params.permit(:to, :cc, :bcc, :from, :subject, :text, :html, :template_id, :in_reply_to, variables: {}).to_h
    supplied["html"] = "" unless params[:rich_text_enabled] == "1"
    attributes = LightekMail::ComposeMessage.attributes(account: @account,
      attributes: supplied,
      original: @reply, mode: @compose_mode, include_original: params[:include_original] == "1")
    message = LightekMail::Submission.create!(account: @account, idempotency_key: params[:idempotency_key].presence || "web_#{SecureRandom.hex(24)}", attributes: attributes, draft: params[:commit_action] == "draft",
      uploads: LightekMail::ComposeMessage.uploads(account: @account, original: @reply, mode: @compose_mode,
        include_attachments: params[:include_attachments] == "1", uploads: params[:attachments]))
    redirect_to dashboard_mail_message_path(id: message.id, account_id: @account.id, workspace: params[:workspace].presence, composed: params[:workspace] == "1" ? params[:commit_action] : nil)
  end

  def show_message
    @message = @account.messages.find(params[:id])
    @conversation = LightekMail::Conversation.messages(@account, @message)
    @content = LightekMail::MessageContent.new(@message)
    @images_enabled = params[:images] == "1"
    if @account.user_id == current_user.id && !@message.junk? && !@message.trashed? &&
        @message.calendar_notice["attendee"] == @account.address
      @calendar_notice = @message.calendar_notice
      @calendar_invitation = LightekMail::CalendarInvitation.for_notice(@account, @calendar_notice)
      version = [ @calendar_notice.fetch("sequence"), Time.iso8601(@calendar_notice.fetch("stamp")) ]
      @calendar_notice_superseded = @calendar_invitation && @calendar_invitation.source_message_id != @message.id &&
        (@calendar_invitation.version <=> version) >= 0
    end
    @message.update!(read_at: Time.current) if @message.direction == "inbound" && !@message.read_at
    render layout: false if params[:workspace] == "1"
  end

  def calendar
    raise LightekMail::Access::Denied, "Open the calendar for a mailbox you own." unless @account.user_id == current_user.id

    @date = params[:date].present? ? Date.iso8601(params[:date]) : Date.current
    start = @date.in_time_zone
    finish = (@date + 7).in_time_zone
    dates = @date.to_time(:utc)..(@date + 7).to_time(:utc)
    @history = LightekMail::CalendarHistory.week(@account, @date)
    @invitations = LightekMail::CalendarInvitation.for_mailbox(@account)
      .where(cancelled: false, response: %w[accepted tentative])
      .where("(all_day = ? AND starts_at < ? AND (ends_at > ? OR starts_at >= ?)) OR " \
        "(all_day = ? AND starts_at < ? AND (ends_at > ? OR starts_at >= ?))",
        false, finish, start, start, true, dates.end, dates.begin, dates.begin)
      .includes(:source_message).order(:starts_at, :id).limit(150)
  end

  def respond_to_calendar
    raise LightekMail::Access::Denied, "Respond from a mailbox you own." unless @account.user_id == current_user.id

    message = @account.messages.find(params[:id])
    choice = params.require(:choice)
    LightekMail::IncomingCalendar.review!(@account, message, choice: choice)
    redirect_to calendar_message_path, notice: choice == "apply" ? "Calendar updated." : "Calendar response queued.", status: :see_other
  rescue ArgumentError, LightekMail::Submission::Unavailable, ActiveRecord::RecordInvalid => error
    redirect_to calendar_message_path, alert: error.message, status: :see_other
  end

  def send_draft
    message = @account.messages.find(params[:id])
    LightekMail::Submission.send_draft!(@account, message)
    redirect_to dashboard_mail_message_path(id: message.id, account_id: @account.id)
  end

  def flag_message
    message = @account.messages.find(params[:id])
    LightekMail::MessageFlag.update!(message, flag: params[:flag].to_s, value: params[:value] == "1")
    if params[:return_to] == "message" && params[:flag] == "starred"
      redirect_to dashboard_mail_message_path(account_id: @account.id, id: message.id, workspace: params[:workspace].presence)
    else
      redirect_to dashboard_mail_path(account_id: @account.id)
    end
  end

  def bulk_messages
    ids = Array(params[:message_ids]).map(&:to_s).reject(&:blank?).uniq
    raise ArgumentError, "Select between 1 and 100 messages." unless ids.size.between?(1, 100)
    changes = { "archive" => { archived: true }, "inbox" => { archived: false, trashed: false, junk: false }, "spam" => { junk: true, archived: false }, "not_spam" => { junk: false, archived: false }, "trash" => { trashed: true },
      "read" => { read_at: Time.current }, "unread" => { read_at: nil }, "star" => { starred: true }, "unstar" => { starred: false } }.fetch(params[:operation].to_s) { raise ArgumentError, "Choose a message action." }
    previous = []
    @account.with_lock do
      records = @account.messages.where(id: ids).lock.to_a
      raise ActiveRecord::RecordNotFound unless records.size == ids.size
      if params[:operation].to_s.in?(%w[spam not_spam]) && records.any? { |record| record.direction != "inbound" }
        raise ArgumentError, "Junk actions apply to received messages."
      end
      records.each do |record|
        previous << { id: record.id, before: record.attributes.slice(*changes.keys.map(&:to_s)) }
        record.update!(changes)
      end
    end
    payload = Base64.strict_encode64(Zlib::Deflate.deflate({ account: @account.id, changes: changes, records: previous }.to_json))
    token = Rails.application.message_verifier("mail-undo").generate(payload, expires_in: 10.minutes)
    flash[:mail_undo] = token
    redirect_to dashboard_mail_path(account_id: @account.id, folder: params[:folder], q: params[:q]), notice: "Updated #{ids.size} #{ids.size == 1 ? 'message' : 'messages'}."
  end

  def undo_messages
    payload = Rails.application.message_verifier("mail-undo").verified(params[:undo_token].to_s)
    payload = JSON.parse(Zlib::Inflate.inflate(Base64.strict_decode64(payload))).deep_symbolize_keys if payload
    raise ArgumentError, "This undo has expired. Your messages are unchanged." unless payload && payload[:account] == @account.id
    @account.with_lock do
      payload[:records].each do |entry|
        record = @account.messages.find(entry[:id])
        expected = payload[:changes].stringify_keys
        # Do not overwrite a later action taken in another tab.
        raise ArgumentError, "A message changed since that action. Undo was not applied." unless expected.all? { |key, value| record.public_send(key).to_s == record.class.type_for_attribute(key).cast(value).to_s }
      end
      payload[:records].each { |entry| @account.messages.find(entry[:id]).update!(entry[:before]) }
    end
    redirect_to dashboard_mail_path(account_id: @account.id, folder: params[:folder], q: params[:q]), notice: "Action undone."
  end

  def purge_message
    LightekMail::Retention.remove!(account: @account, message_id: params[:id], actor: current_user)
    redirect_to dashboard_mail_path(account_id: @account.id, folder: "trash"), notice: "Message removed from your mailbox.", status: :see_other
  rescue ActiveRecord::InvalidForeignKey
    redirect_to dashboard_mail_path(account_id: @account.id, folder: "trash"),
      alert: "This message is linked to an existing workflow and remains in Trash.", status: :see_other
  end

  def attachment
    message = @account.messages.find(params[:id])
    file = params[:attachment_id] == "source" ? message.source : message.attachments.find(params[:attachment_id])
    raise ActiveRecord::RecordNotFound unless file.respond_to?(:attached?) ? file.attached? : file.present?
    if params[:preview] == "1" && %w[image/png image/jpeg image/gif image/webp application/pdf text/plain].include?(file.content_type)
      response.set_header("Content-Security-Policy", "sandbox; default-src 'none'; style-src 'unsafe-inline'")
      response.set_header("X-Content-Type-Options", "nosniff")
      return send_data file.download, type: file.content_type, disposition: "inline", filename: file.filename.to_s
    end
    send_data file.download, type: "application/octet-stream", disposition: "attachment", filename: params[:attachment_id] == "source" ? "message.eml" : file.filename.to_s
  end

  def edit_template
    @template = params[:id] ? @account.templates.find(params[:id]) : @account.templates.new(name: "New email template", subject: "Hello {{name}}", document: { "heading" => "A message from our team", "body" => "Hi {{name}},\n\nWrite your message here.", "color" => "#284f40" })
  end

  def export_template
    template = @account.templates.find(params[:id])
    content = LightekMail::TemplateRenderer.render(template.document, LightekMail::TemplateRenderer::VARIABLES.to_h { |key| [ key, "{{#{key}}}" ] })
    part = params[:part] == "text" ? :text : :html
    send_data content.fetch(part), type: "application/octet-stream", disposition: "attachment", filename: "lightek-email-#{template.id}.#{part == :text ? 'txt' : 'html'}"
  end

  def save_template
    template = params[:id] ? @account.templates.find(params[:id]) : @account.templates.new
    template.assign_attributes(name: params[:name], subject: params[:subject], document: template_document)
    template.lock_version = params[:lock_version].to_i if template.persisted?
    template.save!
    redirect_to dashboard_mail_path(account_id: @account.id), notice: "Email template saved."
  end

  def preview_template
    document = template_document
    render json: LightekMail::TemplateRenderer.render(document, { "name" => "Tiff", "email" => "preview@example.test", "company" => @account.display_name, "subject" => "Your recent message" })
  end

  private

  def mail_access
    response.set_header("Cache-Control", "private, no-store")
    LightekMail::Access.authorize!(current_user)
  end

  def prepare_reply
    @compose_mode = params[:mode].to_s.in?(LightekMail::ComposeMessage::MODES) ? params[:mode].to_s : "reply"
    @reply = @account.messages.find(params[:reply_id]) if params[:reply_id].present?
    @reply_recipients = LightekMail::ComposeMessage.recipients(@account, @reply, @compose_mode) if @reply
  end

  def template_document
    data = params[:document]
    raise ArgumentError, "Supply an email template document." unless data.is_a?(ActionController::Parameters)
    data.permit(*%w[heading body color button_label button_url footer html text]).to_h
  end

  def calendar_message_path
    dashboard_mail_message_path(account_id: @account.id, id: params[:id], workspace: params[:workspace].presence)
  end

  def set_account
    acc_id = params[:account_id].presence || params[:id]
    @account = LightekMail::Access.accounts(current_user).find(acc_id)
  end

  def denied(error) = render(plain: error.message, status: :forbidden)

  def invalid(error)
    text = error.is_a?(ActiveRecord::RecordInvalid) ? error.record.errors.full_messages.join(", ") : error.message
    text = "This template changed in another tab. Reload before saving." if error.is_a?(ActiveRecord::StaleObjectError)
    if action_name == "create_message" && @account && !request.format.json?
      @templates = @account.templates.order(:name)
      @idempotency_key = params[:idempotency_key].presence || "web_#{SecureRandom.hex(24)}"
      prepare_reply
      @reply_content = LightekMail::MessageContent.new(@reply) if @reply
      @include_original = params[:include_original] == "1"
      @initial_html = LightekMail::TemplateRenderer.clean_html(params[:html]) if params[:rich_text_enabled] == "1"
      @draft = @account.messages.new(subject: params[:subject], text_body: params[:text], in_reply_to: params[:in_reply_to],
        to_addresses: params[:to].to_s.split(",").map(&:strip), cc_addresses: params[:cc].to_s.split(",").map(&:strip), bcc_addresses: params[:bcc].to_s.split(",").map(&:strip))
      @compose_error = "#{text} Your message is preserved below. Select attachments again before retrying."
      flash.now[:alert] = @compose_error
      render :compose, status: :unprocessable_entity, layout: params[:workspace] == "1" ? false : nil
    elsif request.format.json?
      render json: { error: text }, status: :unprocessable_entity
    else
      redirect_to dashboard_mail_path(account_id: @account&.id), alert: text, status: :see_other
    end
  end
end
