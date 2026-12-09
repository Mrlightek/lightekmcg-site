# frozen_string_literal: true

require_relative "../../app/services/ai_coder/local_stream_service"
require_relative "../../app/services/ai_coder/sandbox_runner"

runner = AiCoder::SandboxRunner.new
snippets = {
  "main.rb" => 'puts "sandbox-ok"',
  "main.js" => 'console.log("sandbox-ok")',
  "main.swift" => 'print("sandbox-ok")',
  "main.swiftui" => "#if canImport(SwiftUI)\nimport SwiftUI\n#endif\nprint(\"sandbox-ok\")\n",
  "main.cs" => 'System.Console.WriteLine("sandbox-ok");',
  "main.cpp" => "#include <iostream>\nint main() { std::cout << \"sandbox-ok\\n\"; }",
  "main.py" => 'print("sandbox-ok")'
}

snippets.each do |filename, source|
  result = runner.call(filename: filename, source: source)
  unless result.fetch("exit_code").zero? && result.fetch("stdout").strip == "sandbox-ok"
    abort "#{filename} failed: #{result.inspect}"
  end

  puts "#{filename} passed (#{result.fetch('duration_ms')} ms)"
end
