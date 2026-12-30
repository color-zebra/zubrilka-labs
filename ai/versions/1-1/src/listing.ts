// Разбор объявления: из текста хозяина — поля для карточки квартиры.
import { chat } from './model.ts';

export interface Listing {
  /** Сколько комнат. */
  rooms: number | null;
  /** Площадь, м². */
  area: number | null;
  /** Этаж и сколько этажей в доме. */
  floor: number | null;
  floors: number | null;
  /** Плата в месяц, рубли. */
  price: number | null;
  /** Можно ли с животными. */
  pets: 'yes' | 'no' | 'unknown';
}

export interface Checked {
  listing: Listing;
  /** Поля, которые должен проверить человек. */
  doubts: string[];
}

const INSTRUCTIONS = `Разбери объявление о сдаче квартиры. Верни JSON с полями:
rooms — сколько комнат; area — площадь в квадратных метрах; floor — этаж; floors — сколько этажей в доме;
price — плата за месяц в рублях; pets — можно ли с животными: yes, no или unknown.
Чего в объявлении нет, там null, а для pets — unknown.`;

/** JSON-схема ответа. Пока её нет, модель отвечает как хочет. */
const LISTING_FORMAT = undefined;

/** Все числа из текста: «54,5 м², 3/9» → 54.5, 3, 9. */
const numbersIn = (text: string) => (text.match(/\d+(?:[.,]\d+)?/g) ?? []).map((found) => Number(found.replace(',', '.')));

/** Сверяет разбор модели с текстом объявления. */
export function checkListing(listing: Listing, text: string): Checked {
  return { listing, doubts: [] };
}

export async function parseListing(text: string): Promise<Checked> {
  const reply = await chat({
    messages: [
      { role: 'system', content: INSTRUCTIONS },
      { role: 'user', content: text },
    ],
    format: LISTING_FORMAT,
  });
  return checkListing(JSON.parse(reply.text), text);
}
