# frozen_string_literal: true

require "minitest/autorun"
require_relative "../../app/services/ai_coder/local_stream_service"
require_relative "../../app/services/ai_coder/syntax_checker"
require_relative "../../app/services/ai_coder/rules"

class NevaehCodingSyntaxTest < Minitest::Test
  Checker = AiCoder::SyntaxChecker
  Stream = AiCoder::LocalStreamService

  def test_valid_mixed_language_files
    files = [
      artifact("App.swift", "swift", "func greet(_ name: String) -> String { \"Hello, \\(name)\" }"),
      artifact("Views/Home.swift", "swiftui", <<~SWIFT),
        import SwiftUI
        struct Home: View {
          var body: some View {
            VStack {
              Text("Welcome").font(.headline)
              Button("Continue") { print("Continue") }
            }
          }
        }
      SWIFT
      artifact("src/Hello.cs", "c#", "namespace Greeting; public record Message(string Text);"),
      artifact("src/main.cpp", "cpp", "#include <iostream>\nint main() { std::cout << 42; return 0; }"),
      artifact("tool.py", "python", "raise RuntimeError('This source must never execute')\n")
    ]
    assert_empty Checker.new.lint(files)
  end

  def test_reports_syntax_locations_and_integrates_with_architecture_rules
    files = [
      artifact("App.swift", "swift", "func broken( {"),
      artifact("View.swift", "swiftui", "import SwiftUI\nstruct Home: View { var body: some View { Text( } }"),
      artifact("Hello.cs", "csharp", "class Hello { int Number = ; }"),
      artifact("main.cpp", "c++", "int main() { return 42 }"),
      artifact("tool.py", "python", "def greet():\nreturn 1\n")
    ]
    rules = AiCoder::Rules.new(path: File.expand_path("../../config/ai_coder_rules.yml", __dir__))
    findings = rules.lint(files)
    assert_equal 5, findings.size
    files.zip(findings).each do |file, finding|
      assert_match(/\A#{Regexp.escape(file.fetch(:filename))}:\d+:\d+: invalid source syntax\z/, finding)
    end
  end

  def test_fence_aliases_and_qualified_paths
    [ [ "swiftui", "Views/Home.swift" ], [ "c#", "App/Hello.cs" ], [ "c++", "src/widget.hpp" ], [ "python", "tools/lint.py" ] ].each do |label, filename|
      content = Stream.qualify_fences("```#{label}\nexample\n```", prompt: "Write #{filename}")
      assert_equal filename, Stream.extract_artifacts(content).first.fetch(:filename)
    end
  end

  def test_missing_parser_runtime_does_not_pass_unchecked_source
    checker = Checker.new(python: "/missing/nevaeh/python")
    assert_raises(Stream::Error) { checker.lint([ artifact("App.swift", "swift", "let x = 1") ]) }
  end

  private

  def artifact(filename, language, code)
    { filename: filename, language: language, code: code }
  end
end
