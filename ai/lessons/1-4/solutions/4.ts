/** Список квартир для ассистента. */
export function listOf(flats: Flat[]): string {
  if (flats.length === 0) return 'Ничего не нашлось.';
  const rows = flats.slice(0, LIMIT).map(rowOf);
  const rest = flats.length - rows.length;
  if (rest > 0) rows.push(`И ещё ${rest}. Уточните цену, чтобы список стал короче.`);
  return rows.join('\n');
}

/** Запускает инструмент. Всё, что он бросит, попадёт сюда. */
export async function safely(run: () => ToolResult | Promise<ToolResult>): Promise<ToolResult> {
  try {
    return await run();
  } catch (error) {
    console.error(error);
    return refuse('Инструмент сейчас не работает. Попробуйте позже.');
  }
}
