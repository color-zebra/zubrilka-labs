/** Что уходит в Ollama. */
export function chatBody({ messages, format }: Ask) {
  return {
    model: settings.model,
    messages,
    format,
    stream: false,
    think: false,
    truncate: false,
    options: {
      num_ctx: settings.window,
      temperature: 0,
      num_predict: 400,
      num_thread: settings.threads,
    },
  };
}
