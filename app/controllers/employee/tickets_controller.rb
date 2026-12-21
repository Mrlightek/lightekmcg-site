# frozen_string_literal: true

module Employee
  class TicketsController < Employee::ApplicationController
    include LightekIdentity::SensitiveSession

    before_action :require_sensitive_session!, only: :approve_refund
    before_action :set_ticket, only: %i[show reply resolve approve_refund execute_nevaeh resume_nevaeh edit_nevaeh revise_nevaeh]

    def index
      authorize! :read, Marlon::Ticket
      @tickets = Marlon::Ticket.open_first
      @tickets = @tickets.merge(NevaehCustomerService::Cases.scope) if params[:queue] == "customer_service"
      @tickets = @tickets.where(status: params[:status]) if params[:status].present?
      @tickets = @tickets.where(category: params[:category]) if params[:category].present?
    end

    def show
      @events = @ticket.events.order(:created_at)
    end

    def new
      @structured_sites = LightekSettings::WebsiteIdentity.sites_for(current_user).order(:name).limit(200)
      authorize! :create, Marlon::Ticket
      @ticket = Marlon::Ticket.new(category: Marlon::TicketCategories.ids.first, priority: "medium", urgency: 5)
    end

    def create
      authorize! :create, Marlon::Ticket
      @ticket = Marlon::Ticket.new(ticket_params)
      @ticket.submitted_by = current_user
      @structured_sites = LightekSettings::WebsiteIdentity.sites_for(current_user).order(:name).limit(200)
      @work_order_values = work_order_params.to_h
      @structured_values = structured_ticket_params.to_h

      begin
        Marlon::Ticket.transaction do
          @ticket.save!
          if @structured_values["enabled"] == "1"
            raise NevaehIntelligences::WorkOrder::Invalid, "Choose structured sections or an advanced work order" if @work_order_values["enabled"] == "1"
            authorize! :execute_nevaeh, @ticket
            NevaehIntelligences::StructuredTicket.attach!(ticket: @ticket, actor: current_user,
              sections: @structured_values.fetch("sections", {}), automatic: @structured_values["automatic"] == "1")
          elsif @work_order_values["enabled"] == "1"
            NevaehIntelligences::WorkOrder.attach!(
              ticket: @ticket,
              attributes: build_work_order(@work_order_values)
            )
          end
          @ticket.log!(action: "Ticket submitted", actor: current_user)
        end
      rescue ActiveRecord::RecordInvalid
        return render :new, status: :unprocessable_entity
      rescue NevaehIntelligences::WorkOrder::Invalid, JSON::ParserError => error
        @ticket.errors.add(:base, "Work order: #{error.message}")
        return render :new, status: :unprocessable_entity
      end

      redirect_to employee_ticket_path(@ticket), notice: "Ticket #{@ticket.number} created."
    end

    # Explicit operator-initiated execution; never run during GET or ticket creation.
    def execute_nevaeh
      authorize! :execute_nevaeh, @ticket
      receipt = NevaehIntelligences::WorkOrder.dispatch!(ticket: @ticket, actor: current_user)
      redirect_to employee_ticket_path(@ticket), notice: receipt.is_a?(Hash) ? "Nevaeh dispatched work item #{receipt.fetch('work_item_id')}." : "Nevaeh status: #{receipt}"
    rescue NevaehIntelligences::WorkOrder::Invalid,
           NevaehIntelligences::TicketExecution::InvalidTicket,
           NevaehIntelligences::Dispatch::Unavailable => error
      redirect_to employee_ticket_path(@ticket), alert: "Nevaeh execution blocked: #{error.message}"
    end

    def resume_nevaeh
      authorize! :execute_nevaeh, @ticket
      if @ticket.extra_fields.to_h.dig("nevaeh_work_order", "intent_key") == "ticket.structured.execute"
        NevaehIntelligences::StructuredExecution.resume!(ticket: @ticket, actor: current_user, explicit: true)
      else
        NevaehIntelligences::TicketBacklog.resume!(ticket: @ticket)
      end
      redirect_to employee_ticket_path(@ticket), notice: "Nevaeh processing queued; existing reservations and approvals are preserved."
    rescue NevaehIntelligences::WorkOrder::Invalid => error
      redirect_to employee_ticket_path(@ticket), alert: error.message
    end

    def edit_nevaeh
      authorize! :execute_nevaeh, @ticket
      order = NevaehIntelligences::WorkOrder.read!(ticket: @ticket)
      raise NevaehIntelligences::WorkOrder::Invalid, "Structured ticket required" unless order["intent_key"] == "ticket.structured.execute"
      @structured_sites = LightekSettings::WebsiteIdentity.sites_for(current_user).order(:name).limit(200)
      @structured_values = { "enabled" => "1", "sections" => order.fetch("inputs").fetch("sections").each_with_index.to_h { |step, index| [ index.to_s, step ] } }
    end

    def revise_nevaeh
      authorize! :execute_nevaeh, @ticket
      values = structured_ticket_params.to_h
      NevaehIntelligences::StructuredTicket.revise!(ticket: @ticket, actor: current_user,
        sections: values.fetch("sections", {}), automatic: values["automatic"] == "1")
      redirect_to employee_ticket_path(@ticket), notice: "Revision saved. Verified sections were preserved."
    rescue NevaehIntelligences::WorkOrder::Invalid => error
      @structured_sites = LightekSettings::WebsiteIdentity.sites_for(current_user).order(:name).limit(200)
      @structured_values = values
      @ticket.errors.add(:base, error.message)
      render :edit_nevaeh, status: :unprocessable_entity
    end

    def reply
      authorize! :reply, @ticket
      detail = NevaehCustomerService::Cases.customer_case?(@ticket) ? params[:support_reply] : params[:detail]
      if params[:customer_visible] == "1"
        NevaehCustomerService::Cases.staff_reply!(ticket: @ticket, actor: current_user, message: detail)
      else
        @ticket.log!(action: "#{current_user.full_name} replied", detail: detail, actor: current_user)
        @ticket.update!(status: "in_progress") if @ticket.status == "open"
      end
      redirect_to employee_ticket_path(@ticket), notice: "Reply logged."
    rescue NevaehCustomerService::Cases::Invalid => error
      redirect_to employee_ticket_path(@ticket), alert: error.message
    end

    def approve_refund
      authorize! :resolve, @ticket
      NevaehCustomerService::Refunds.approve!(ticket: @ticket, actor: current_user, amount_cents: params[:amount_cents])
      redirect_to employee_ticket_path(@ticket), notice: "Refund approved. Nevaeh will submit it and check the receipt."
    rescue NevaehCustomerService::Cases::Invalid, ActiveRecord::RecordNotFound => error
      message = error.is_a?(ActiveRecord::RecordNotFound) ? "Refund order unavailable to this operator." : error.message
      redirect_to employee_ticket_path(@ticket), alert: message
    end

    def resolve
      authorize! :resolve, @ticket
      if @ticket.extra_fields.to_h.dig("nevaeh_work_order", "intent_key") == "ticket.structured.execute" && @ticket.extra_fields.to_h.dig("nevaeh", "execution_status") != "verified"
        return redirect_to employee_ticket_path(@ticket), alert: "Nevaeh acceptance must pass before this work order can be resolved."
      end
      @ticket.resolve!(actor: current_user)
      redirect_to employee_ticket_path(@ticket), notice: "Ticket resolved."
    end

    private

    def set_ticket
      @ticket = Marlon::Ticket.find(params[:id])
      authorize! :read, @ticket
    end

    def structured_ticket_params
      params.fetch(:structured_ticket, ActionController::Parameters.new).permit(:enabled, :automatic, sections: {})
    end

    def work_order_params
      params.fetch(:work_order, ActionController::Parameters.new).permit(
        :enabled, :work_type, :intent_key, :objective, :inputs_json,
        :acceptance_criteria, :environment, :approval
      )
    end

    def build_work_order(values)
      inputs = JSON.parse(values.fetch("inputs_json", "{}"))
      NevaehIntelligences::WorkOrder.validate!(
        "version" => NevaehIntelligences::WorkOrder::VERSION,
        "work_type" => values.fetch("work_type", "create"),
        "intent_key" => values.fetch("intent_key", "studio.project.create").strip,
        "objective" => values.fetch("objective", "").strip,
        "inputs" => inputs,
        "acceptance_criteria" => values.fetch("acceptance_criteria", "").lines.map(&:strip).reject(&:empty?),
        "execution_policy" => {
          "environment" => values.fetch("environment", "development"),
          "approval" => values.fetch("approval", "gatekeeper")
        }
      )
    end

    def ticket_params
      params.require(:ticket).permit(:category, :title, :description, :priority, :urgency,
                                      :organization_name, :reseller_id, :related_type, :related_id)
    end
  end
end
