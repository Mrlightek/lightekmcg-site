require "tempfile"

# File operations for already authorized workspace and temporary roots.
module ManagedStorage
  module_function

  def child(root, name)
    value = name.to_s
    raise ArgumentError, "Invalid file name" unless /\A[a-zA-Z0-9_.-]{1,255}\z/.match?(value) && !%w[. ..].include?(value)
    directory = Pathname.new(root).realpath
    path = directory.join(value)
    raise ArgumentError, "Symbolic link not allowed" if path.symlink?
    path
  end

  def download(root, file)
    path = Pathname.new(file)
    raise ActiveRecord::RecordNotFound if path.symlink? || !path.file?
    resolved = path.realpath
    raise ActiveRecord::RecordNotFound unless resolved.dirname == Pathname.new(root).realpath
    resolved
  end

  def write_new(root, name, &block)
    path = child(root, name)
    File.open(path, File::WRONLY | File::CREAT | File::EXCL | File::NOFOLLOW, 0o600, &block)
    path
  end

  def publish_json(directory, name, payload)
    destination = child(directory, name)
    Tempfile.create([ ".studio-", ".tmp" ], destination.dirname.to_s) do |io|
      io.write(JSON.generate(payload))
      io.close
      File.rename(io.path, destination)
    end
  end

  def create_directory(root, name)
    path = child(root, name)
    Dir.mkdir(path, 0o700) unless path.directory?
    raise ArgumentError unless path.realpath == path
    path
  end

  def workstation(session, create: false)
    root = Studio::Workstations::Runtime.root
    FileUtils.mkdir_p(root, mode: 0o700) if create
    [ "sessions", session.session_key, "work" ].reduce(root) do |dir, part|
      create ? create_directory(dir, part) : child(dir, part)
    end
  end
end
