# frozen_string_literal: true

# Signed Active Storage IDs are bearer capabilities, not tenant authorization.
# New private Studio objects must use the existing authenticated Studio routes.
# Never disable this guard when rolling back cloud queue routing.
Rails.application.config.to_prepare do
  guard = Module.new do
    def deny_private_studio_blob
      head :not_found if @blob&.service_name == "studio_minio"
    end
  end
  [ ActiveStorage::Blobs::RedirectController, ActiveStorage::Blobs::ProxyController,
   ActiveStorage::Representations::RedirectController, ActiveStorage::Representations::ProxyController ].each do |controller|
    next if controller.method_defined?(:deny_private_studio_blob)
    controller.include(guard)
    controller.before_action :deny_private_studio_blob
  end
end
