import assert from "node:assert/strict"
export function scripted(steps, inspect = () => {}) {
  let i = 0
  return async (url, { body, headers }) => {
    const request = JSON.parse(body)
    assert(!headers.Authorization)
    const remote = url.endsWith("/responses")
    assert(remote ? request.store === false : request.stream === false)
    const messages = remote ? request.input : request.messages
    const packet = JSON.parse(messages.at(-1).content)
    inspect(packet, i)
    assert(!packet.feedback.error, JSON.stringify(packet.feedback))
    const text = JSON.stringify(steps[i++])
    assert(text, "Unexpected extra call")
    const model = request.model
    const input = messages.reduce(
      (n, m) => n + Math.ceil(m.content.length / 4),
      0,
    )
    const output = Math.ceil(text.length / 4)
    return globalThis.Response.json(
      remote
        ? {
            model,
            status: "completed",
            output: [
              { type: "message", content: [{ type: "output_text", text }] },
            ],
            usage: {
              input_tokens: input,
              input_tokens_details: { cached_tokens: 0 },
              output_tokens: output,
              output_tokens_details: { reasoning_tokens: 0 },
            },
          }
        : {
            model,
            done: true,
            done_reason: "stop",
            message: { content: text },
            prompt_eval_count: input,
            prompt_eval_cached_count: 0,
            eval_count: output,
          },
    )
  }
}
