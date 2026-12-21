require "test_helper"

class ManagedStorageTest < ActiveSupport::TestCase
  test "rejects traversal, links and clobbering another upload" do
    Dir.mktmpdir do |root|
      path = ManagedStorage.write_new(root, "asset-1") { |io| io.write("saved") }
      assert_equal path, ManagedStorage.download(root, path)
      assert_raises(Errno::EEXIST) { ManagedStorage.write_new(root, "asset-1") { |io| io.write("changed") } }
      assert_equal "saved", path.read
      [ "..", ".", "/tmp/example", "../example", "asset/child" ].each do |name|
        assert_raises(ArgumentError) { ManagedStorage.child(root, name) }
      end
      link = File.join(root, "link")
      File.symlink(path, link)
      assert_raises(ArgumentError) { ManagedStorage.child(root, "link") }
      assert_raises(ActiveRecord::RecordNotFound) { ManagedStorage.download(root, link) }
      Dir.mktmpdir do |other|
        assert_raises(ActiveRecord::RecordNotFound) { ManagedStorage.download(other, path) }
      end
    end
  end

  test "publishes complete JSON and removes staging files" do
    Dir.mktmpdir do |root|
      2.times { |n| ManagedStorage.publish_json(root, ".request.json", { revision: n }) }
      assert_equal [ ".request.json" ], Dir.children(root)
      assert_equal({ "revision" => 1 }, JSON.parse(File.read(File.join(root, ".request.json"))))
    end
  end
end
