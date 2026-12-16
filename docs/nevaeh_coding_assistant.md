# Nevaeh Coding Assistant

Open **Coding assistant** in Nevaeh to launch the split-pane workspace. The conversation displays Markdown and highlighted code. **Cmd/Ctrl+Enter** submits the prompt. The model menu queries the configured local Ollama server and Rails verifies the selection against its installed model list. The separate **Quick coding** launcher retains the compact dialog.

Choose a conversation to reopen recent messages and generated files. **View files** restores an earlier reply's files. The artifact tabs support arrow keys, Home and End. Copy or download a file, run a standalone snippet in the configured Docker sandbox, or toggle **Live Preview** for HTML, CSS and browser scripts. The preview loads project-local artifact references inside an iframe with only the `allow-scripts` sandbox permission. The preview does not install packages or bundle module imports.

Run the Rails migration and set `LLM_ENABLED=true`. Coding connects to Ollama's native streaming chat endpoint using the following deployment settings.

| Setting | Default |
| --- | --- |
| `OLLAMA_BASE_URL` | `LLM_BASE_URL` if set, otherwise `http://localhost:11434`. The legacy `/v1` suffix is stripped. |
| `NEVAEH_CODER_MODEL` | `LLM_MODEL` if set, otherwise `qwen3:1.7b` |
| `NEVAEH_CODER_TIMEOUT` | 120 seconds |
| `NEVAEH_CODER_RULES_PATH` | `config/ai_coder_rules.yml` in the application |
| `NEVAEH_CODER_PYTHON` | `python3` on native installs. The Docker image sets its bundled virtual environment. |

Pull the configured model into the local Ollama server before opening the workspace. The native request uses NDJSON and sends no API key. Models can return prose alone or fenced files such as `ruby:app/services/report.rb`. A bare language fence can be assigned a filename when the prompt gives one matching path or the language has a standard web filename. Ambiguous paths fail validation. Nevaeh streams partial text into the draft message approximately every 100 ms. The completed exchange stores the validated reply text and parsed file paths, languages, and code. Turbo appends committed messages to the account-owned conversation.

## Configure architecture rules

Edit the deployment-owned YAML to add your patterns. Each rule has a unique `id`, a path glob in `match`, and one `require` or `forbid` literal.

```yaml
rules:
  - id: controller-delegates-to-a-service
    match: app/controllers/**/*_controller.rb
    require: "Service.call"
  - id: no-controller-direct-sql
    match: app/controllers/**/*.rb
    forbid: "ActiveRecord::Base.connection"
```

The linter checks Ruby, JSON, Swift, SwiftUI source, C#, C++, and Python syntax and rejects placeholder comments. Syntax findings for Swift, SwiftUI, C#, C++, and Python include file, line, and column when available. It parses generated source without executing it. A failed check sends the findings back to the model for one targeted correction, then the same rules run again. A second failure returns the findings and leaves the rejected turn out of the transcript. Accepted replies store the model, policy fingerprint, and correction count. Review and version changes to the policy in Git. Generated code and chat prompts have no authority to modify the policy or model.

SwiftUI views use the Swift parser. These checks cover source syntax. Framework APIs, types, package resolution, and full project builds are separate checks. Architecture rules match literal source text against file paths.

For a native install, provision the parser environment and point the Rails process at it.

```bash
python3 -m venv /path/to/nevaeh-syntax
/path/to/nevaeh-syntax/bin/pip install -r script/ai_coder/requirements.txt
export NEVAEH_CODER_PYTHON=/path/to/nevaeh-syntax/bin/python
```

The syntax fixtures in `test/standalone/nevaeh_coding_syntax_test.rb` use that same environment. A missing parser dependency fails the syntax check before the assistant stores the generated reply.

## Acceptance

`test/standalone/nevaeh_coding_assistant_test.rb` covers the native stream parser, response batching, file extraction and bounded correction. `test/standalone/nevaeh_coding_browser.cjs` covers preview isolation and Turbo rendering. `test/standalone/nevaeh_coding_live.cjs` exercises real model writing, explanation, preview, live Turbo broadcasts and chat reopening against a running Rails workspace.

```bash
NEVAEH_CODING_URL=http://localhost:3000/dashboard/nevaeh \
  NEVAEH_BROWSER_STATE=/path/to/local/playwright-state.json \
  node test/standalone/nevaeh_coding_live.cjs
```

Use an authenticated test account for the live check. The compact-dialog live check starts at `/dashboard/nevaeh`. The split-pane browser contract is `test/standalone/nevaeh_coding_workspace_browser.cjs` and uses the installed Stimulus and Turbo assets. Keep browser state outside the repository.

## Run generated snippets locally

**Run in Sandbox** sends the selected filename to Rails. Rails loads the source from the signed-in user's saved assistant message. The UI displays the latest stdout, stderr, exit code, and elapsed time for that file. Those results are stored in the message's metadata and reopen with the conversation.

Supported standalone files are Ruby, JavaScript including ES modules, Swift, C#, C++, and Python. SwiftUI-labeled files follow the Swift path. Code importing Apple's SwiftUI framework requires the Apple SDK and returns a compiler diagnostic in the Linux sandbox. A standalone Swift fallback guarded by `canImport(SwiftUI)` can run there.

Use a dedicated local rootless Docker daemon on a Linux host with cgroup v2, seccomp, and resource limits enabled. Configure the Rails process with `NEVAEH_SANDBOX_ENABLED=true` and `NEVAEH_SANDBOX_DOCKER_HOST=unix:///run/user/<uid>/docker.sock`. `NEVAEH_SANDBOX_DOCKER` optionally selects the local Docker executable. The rootless socket is used by the local runner and is never attached to a snippet container.

Preload these runtime images on that daemon through your normal image provisioning process.

| Language | Runtime image |
| --- | --- |
| Ruby | `ruby:3.3-slim` |
| JavaScript | `node:22-slim` |
| Swift | `swift:6.0-jammy` |
| C# | `mcr.microsoft.com/dotnet/sdk:8.0` |
| C++ | `gcc:14` |
| Python | `python:3.12-slim` |

Runs use a fresh auto-removed container, a read-only root filesystem, a temporary workspace, no network, a non-root UID, dropped capabilities, and CPU, memory, PID, time and output limits. Source travels over stdin. Pulls, host project mounts, environment inheritance, and package installation are excluded from the run. The verification path refuses images that declare volumes.

Run `ruby test/standalone/nevaeh_sandbox_runner_test.rb` to check the Docker invocation, rejected runtime configuration, output cap, and timeout cleanup. Those checks use a disposable Docker CLI double.

After provisioning the real daemon and images, run `ruby script/ai_coder/sandbox_smoke.rb` with the same environment as Rails to verify the runtimes.
