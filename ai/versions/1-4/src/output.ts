// Что инструменты отвечают ассистенту.
import type { Flat } from './flats.ts';

/** Ответ инструмента. isError — признак «не получилось»: по нему ассистент понимает, что это не данные. */
export interface ToolResult {
  [key: string]: unknown;
  content: { type: 'text'; text: string }[];
  isError?: boolean;
}

/** Обычный ответ и ответ «не получилось». */
export const say = (text: string): ToolResult => ({ content: [{ type: 'text', text }] });
export const refuse = (text: string): ToolResult => ({ content: [{ type: 'text', text }], isError: true });

const rowOf = ({ id, address, rooms, area, floor, price, pets }: Flat) =>
  `№ ${id}: ${address}, комнат ${rooms}, ${area} м², этаж ${floor}, ${price} ₽ в месяц, ${pets ? 'можно с животными' : 'без животных'}`;

/** Сколько квартир показываем за раз. */
const LIMIT = 10;

/** Список квартир для ассистента. */
export function listOf(flats: Flat[]): string {
  if (flats.length === 0) return 'Ничего не нашлось.';
  return flats.map(rowOf).join('\n');
}

/** Запускает инструмент. Всё, что он бросит, попадёт сюда. */
export async function safely(run: () => ToolResult | Promise<ToolResult>): Promise<ToolResult> {
  return run();
}
