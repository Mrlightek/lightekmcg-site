# Run in isolation with ruby test/standalone/studio_ticket_checks.rb
abort "Standalone only" unless __FILE__ == $PROGRAM_NAME
class ApplicationRecord
  def self.table_name=(value); end
  def self.belongs_to(*) = nil
  def self.has_many(*) = nil
  def self.validates(*) = nil
end
class Object
  def present? = !!self
end
require_relative "../../app/models/lightek_pwa/creator_payment"
require_relative "../../app/services/studio/live/sessions"

class Rows < Array
  def where(**query)
    self.class.new(select { |r| query.all? { |k,v| (v.is_a?(Array) ? v : [v]).include?(r.public_send(k)) } })
  end
  def includes(*) = self
  def exists? = !empty?
end
class LightekPwa::CreatorPayment
  attr_accessor :kind, :site, :creator, :supporter, :post_id, :order, :order_id, :principal_cents, :fee_cents, :earnings
  DATA = Rows.new
  def self.where(**q) = DATA.where(**q)
end
actor = Struct.new(:id)
creator, viewer = actor.new(1), actor.new(2)
event = Struct.new(:status,:metadata).new("live", {"ticket_cents"=>2499,"post_id"=>123})
payment = LightekPwa::CreatorPayment.new
payment.kind, payment.site, payment.creator, payment.supporter = "ticket", 9, creator, viewer
payment.post_id, payment.order_id, payment.principal_cents, payment.fee_cents = 123, 7, 2499, 100
payment.order = Struct.new(:status,:subtotal_cents,:refunds,:paid_at?).new("paid",2599,Rows.new,true)
earning = Struct.new(:state,:order_id,:hold_reason).new("held",7,nil)
payment.earnings = Rows.new([earning])
check = lambda do |expected, user = viewer|
  raise "Playback mismatch" unless Studio::Live::Sessions.playback_allowed?(event,9,creator,user) == expected
end
check.call(false)
LightekPwa::CreatorPayment::DATA << payment
check.call(true)
check.call(false, nil)
check.call(false, actor.new(3))
event.metadata["post_id"] = 124
check.call(false)
event.metadata["post_id"] = 123
payment.principal_cents = 100
check.call(false)
payment.principal_cents = 2499
payment.order.status = "pending"
check.call(false)
payment.order.status = "paid"
earning.hold_reason = "Refund or dispute under review"
check.call(false)
earning.hold_reason = nil
%w[pending succeeded].each do |status|
  payment.order.refunds.replace([Struct.new(:status).new(status)])
  check.call(false)
end
payment.order.refunds.clear
check.call(true)
event.status = "ended"
check.call(false)
puts "Ticket playback checks passed"
