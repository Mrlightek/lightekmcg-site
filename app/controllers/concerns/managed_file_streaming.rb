# frozen_string_literal: true

# Shared authenticated delivery boundary for files in managed storage.
module ManagedFileStreaming
  private

  def send_managed_file(root, file, **options)
    resolved = ManagedStorage.download(root, file)
    response.headers["X-Content-Type-Options"] = "nosniff"
    send_file resolved, **options
  end
end
