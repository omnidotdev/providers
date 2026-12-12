---
"@omnidotdev/providers": minor
---

The Synapse client can now drive an agent loop with tools. Pass `tools` (`name`, `description`, `input_schema`) to `messages()` and the model decides whether to call one (`tool_choice` is always `auto`, since current models reject a forced choice). Each result now carries `content`, the response's text and `tool_use` blocks in order, next to the existing `text`, `stopReason`, `usage`, and `chargeIds`. When `stopReason` is `tool_use`, run the tools, then call again with `{ role: "assistant", content: result.content }` followed by a user turn of `tool_result` blocks. `SynapseMessage` accepts these `tool_use` and `tool_result` blocks, and new types `SynapseTool`, `SynapseToolUseBlock`, `SynapseToolResultBlock`, `SynapseMessageBlock`, and `SynapseResponseBlock` describe them.

A user turn holding several tool results is sent as one turn per result, because the gateway keeps only one result per turn; the model still sees a single turn. A tool result's `content` must be a string, and the gateway does not yet pass `is_error` on to the model, so a failed call should say so in its text. Text-only calls send exactly the same request as before.
