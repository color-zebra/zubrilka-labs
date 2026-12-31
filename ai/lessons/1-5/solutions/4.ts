/** Что агенту можно вызывать самому. */
const ALLOWED = ['price_range', 'find_address'];

/** Выполняет просьбу модели и возвращает ответ для неё. */
export function runTool({ name, arguments: args }: Call['function']): string {
  if (!ALLOWED.includes(name)) return `Инструмент ${name} агенту недоступен. Проверь цену и адрес и сдай решение через propose.`;
  return TOOLS[name](args);
}
