Gem::Specification.new do |spec|
  spec.name = "lightek"
  spec.version = "0.1.0"
  spec.summary = "Installer for the Lightek business operating system"
  spec.authors = [ "Lightek Media & Communications Group" ]
  spec.homepage = "https://lightekmcg.com"
  spec.metadata["allowed_push_host"] = "https://rubygems.org"
  spec.required_ruby_version = ">= 3.3"
  spec.files = Dir.chdir(__dir__) { Dir["exe/lightek", "lib/**/*.rb", "README.md"] }
  spec.files += [ "lib/lightek_installer/release-public-key.pem" ]
  spec.bindir = "exe"
  spec.executables = [ "lightek" ]
end
