# frozen_string_literal: true

module LightekPwa
  # The incubator reads native service state. Checkout and settlement remain owned by their respective services.
  class VentureMoneyReadiness
    def initialize(user:, site:)
      @user = user
      @site = site
    end

    def summary(susu_linked:)
      {
        creator_subscription: creator_subscription,
        infrastructure_fee: Plans.current(@user, @site)&.plan_key || "no_verified_plan",
        monthly_card_balance_load: "unavailable",
        susu_ledger: susu_ledger(susu_linked)
      }
    end

    private

    def creator_subscription
      return "unavailable" unless CreatorSupport.enabled?(@site)

      if CreatorOffer.exists?(site: @site, creator: @user, enabled: true)
        "offer_enabled"
      else
        "offer_not_enabled"
      end
    end

    def susu_ledger(linked)
      return "unlinked" unless linked

      # Use this member's own settled contributions in groups they currently belong to.
      groups = SusuMembership.where(user: @user).select(:susu_group_id)
      if SusuContribution.succeeded.where(user: @user, susu_group_id: groups).where.not(paid_at: nil).exists?
        "settled_contribution_on_record"
      else
        "no_settled_contribution"
      end
    end
  end
end
