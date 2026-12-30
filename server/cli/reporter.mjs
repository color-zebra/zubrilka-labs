// Что сказали тесты, строками JSON: имя, прошёл ли, вложенность и текст ошибки. Для человека это печатает cli/tests.mjs.
export default async function* report(source) {
  for await (const { type, data } of source) {
    if ((type !== "test:pass" && type !== "test:fail") || data.details?.type === "suite" || data.skip || data.todo) continue;
    const error = data.details?.error;
    yield `${JSON.stringify({ name: data.name, nesting: data.nesting, ok: type === "test:pass", error: error && (error.cause?.message ?? String(error.cause ?? error.message)) })}\n`;
  }
}
