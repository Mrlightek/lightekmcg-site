# Nevaeh Coding Assistant

Open **Coding assistant** in Nevaeh to write, explain, debug, or revise code. Choose a conversation to reopen its recent messages and generated files. **View files** opens a reply’s code. **Preview page** displays generated HTML and CSS in an isolated browser frame. Copy or download JavaScript, Ruby, Python, and other code for use in your own tools.

Coding is powered by the existing self-hosted LLM configuration. Set `LLM_ENABLED=true` and use an OpenAI-compatible model that supports JSON responses and streaming. Run the Rails migration before using the coding workspace.

- `CodingSession` belongs to a user and keeps its title, detected language stack, and active or archived state.
- `CodingMessage` belongs to a coding session. It stores typed messages, generated files and model metadata. User and assistant turns are committed together.
- Action Cable checks session ownership before subscribing to the signed Turbo Stream. Turbo appends committed messages and updates the in-progress response with streamed text. The HTTP response reconciles the transcript if the live connection is unavailable.
- Browser previews allow HTML and CSS with embedded image data. They disable scripts, form submission, and network requests. Other source files remain available to inspect and download.
