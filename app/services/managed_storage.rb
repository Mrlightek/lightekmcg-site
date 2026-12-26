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
    File.open(path, File::WRONLY | File::CREAT | File::EXCL | File::NOFOLLOW, 0o600) do |io|
      io.binmode
      block.call(io)
    end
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

  def read_receipt(directory, name)
    File.open(child(directory, name), File::RDONLY | File::NOFOLLOW) do |io|
      raise ArgumentError unless io.stat.file? && io.size <= 8192
      data = JSON.parse(io.read(8193))
      raise ArgumentError unless data.is_a?(Hash)
      data
    end
  end

  def with_exclusive_lock(directory, name)
    File.open(child(directory, name), File::RDWR | File::CREAT | File::NOFOLLOW, 0o600) do |io|
      raise "Invalid lock file" unless io.stat.file?
      raise "Node deployment/recovery already running" unless io.flock(File::LOCK_EX | File::LOCK_NB)
      yield
    end
  end

  def copy_workspace(source, destination)
    source = Pathname.new(source).realpath
    source.each_child do |entry|
      next if entry.basename.to_s.start_with?(".")
      raise ArgumentError, "Linked workspace entry" if entry.symlink?
      if entry.directory?
        copy_workspace(entry, create_directory(destination, entry.basename.to_s))
      elsif entry.file?
        write_new(destination, entry.basename.to_s) do |io|
          File.open(entry, File::RDONLY | File::NOFOLLOW) { |input| IO.copy_stream(input, io) }
        end
      else
        raise ArgumentError, "Invalid workspace entry"
      end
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
