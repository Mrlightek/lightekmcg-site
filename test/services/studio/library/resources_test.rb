# frozen_string_literal: true

require "test_helper"

class StudioLibraryResourcesTest < ActiveSupport::TestCase
  FIXTURE = Rails.root.join("studio-desktop/test/fixtures/chibi-cpu-benchmark")
  STILL_UUID = "48dcd11e-9bf7-5669-ac5b-d00c35cbaa08"

  setup do
    @owner, @other = 2.times.map do
      User.create!(first_name: "Studio", last_name: "Creator", email_address: "studio-resource-#{SecureRandom.hex(6)}@example.com",
        password: "studio-test-password", role: "client")
    end
  end

  test "workspace capabilities enforce read and owner scope and persist revisioned assembly snapshots" do
    assert_equal "library_lookup", NevaehOrchestration::NativeContracts.workspace_action("studio.workspace.library.lookup")
    assert_equal "library_resources", NevaehOrchestration::NativeContracts.workspace_action("studio.workspace.library.resources")
    item = request("put", name: "Afro", kind: "hairstyle", data: { key: "natural_afro" })
    assert_equal [ item["id"] ], request("search", kind: "hairstyle", query: "natural_afro")["items"].pluck("id")
    assert_empty request("search", user: @other)["items"]
    assert_raises(ActiveRecord::RecordNotFound) { request("get", id: item["id"], user: @other) }
    assert_raises(ArgumentError) do
      Studio::Workers::Workspace.perform("library_lookup", action: "put", user_id: @owner.id)
    end

    original = request("combine", name: "Original character", parts: { hair: item["id"] })
    revised = request("put", id: item["id"], name: "Braids", kind: "hairstyle", revision: 1, data: { key: "braids" })
    variant = request("combine", name: "Variant", parts: { hair: item["id"] })
    assert_equal 2, revised["revision"]
    assert_equal item, request("get", id: original["id"]).dig("data", "parts", "hair")
    assert_equal revised, request("get", id: variant["id"]).dig("data", "parts", "hair")
    assert_raises(ArgumentError) do
      request("put", id: item["id"], name: "Stale", kind: "hairstyle", revision: 1, data: {})
    end
    assert_empty StudioAsset.shared_studio_library.where(id: [ item["id"], original["id"], variant["id"] ])
  end

  test "real CPU fixture imports idempotently, keeps sidecars, and retrieves through a fresh workspace" do
    record = JSON.parse(FIXTURE.join("export/manifest.ndjson").read)
    directory = FIXTURE.join(record.delete("base_dir"))
    files = Studio::Library::Resources.file_entries(record).to_h do |entry|
      [ entry["path"], Base64.strict_encode64(directory.join(entry["path"]).binread) ]
    end
    assert_raises(ArgumentError) do
      request("import_still", manifest: record, files: files.merge("final.png" => Base64.strict_encode64("bad")))
    end
    second_digest = "b" * 64
    still = nil
    assert_difference -> { StudioAsset.count }, 1 do
      still = request("import_still", manifest: record, files: files)
      assert_equal still["id"], request("import_still", manifest: record, files: files)["id"]
      assert_equal still["id"], request("import_still", manifest: record.merge("request_hash" => second_digest), files: files)["id"]
    end
    assert_equal STILL_UUID, still["uuid"]
    assert_equal second_digest, request("get", id: second_digest).dig("manifest", "request_hash")
    fetched = request("get", id: record["request_hash"], include_image: true)
    assert_equal files["final.png"], fetched["png_base64"]
    assert_equal record, fetched["manifest"]
    assert_raises(ActiveRecord::RecordNotFound) { request("get", id: STILL_UUID, user: @other) }
    asset = StudioAsset.find(still["id"])
    assert_equal asset.file.blob.id, asset.proxy.blob.id
    assert_equal [ "#{second_digest}-generation.log", "generation.log" ].sort,
      asset.pipeline_sidecars.map { |attachment| attachment.filename.to_s }.sort
  end

  private

  def request(action, user: @owner, **payload)
    capability = %w[search get].include?(action) ? "library_lookup" : "library_resources"
    Studio::Workers::Workspace.perform(capability, payload.merge(user_id: user.id, action: action))
  end
end
