// Разбор объявления: из текста хозяина — поля для карточки квартиры.
import { chat } from './model.ts';
import { settings } from './settings.ts';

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
rooms — сколько комнат, однушка — 1, двушка — 2, трёшка — 3; area — площадь в квадратных метрах; floor — этаж; floors — сколько этажей в доме;
price — плата за месяц в рублях; pets — можно ли с животными: yes, no или unknown.
Чего в объявлении нет, там null, а для pets — unknown.`;

/** JSON-схема ответа. */
const LISTING_FORMAT = {
  type: 'object',
  properties: {
    rooms: { type: ['integer', 'null'] },
    area: { type: ['number', 'null'] },
    floor: { type: ['integer', 'null'] },
    floors: { type: ['integer', 'null'] },
    price: { type: ['integer', 'null'] },
    pets: { enum: ['yes', 'no', 'unknown'] },
  },
  required: ['rooms', 'area', 'floor', 'floors', 'price', 'pets'],
};

/** Все числа из текста: «54,5 м², 3/9» → 54.5, 3, 9. */
const numbersIn = (text: string) => (text.match(/\d+(?:[.,]\d+)?/g) ?? []).map((found) => Number(found.replace(',', '.')));

/** Сверяет разбор модели с текстом объявления. */
export function checkListing(listing: Listing, text: string): Checked {
  const checked = { ...listing };
  const doubts: string[] = [];
  if (listing.area !== null && (listing.area > 500 || !numbersIn(text).includes(listing.area))) {
    checked.area = null;
    doubts.push('area');
  }
  if (listing.floor !== null && listing.floors !== null && listing.floor > listing.floors) {
    checked.floor = null;
    checked.floors = null;
    doubts.push('floor');
  }
  return { listing: checked, doubts };
}

/** Разбирает объявление моделью model. Модель сломалась — бросает ошибку. */
export async function parseListing(text: string, model: string): Promise<Checked> {
  const reply = await chat({
    model,
    messages: [
      { role: 'system', content: INSTRUCTIONS },
      { role: 'user', content: text },
    ],
    format: LISTING_FORMAT,
    signal: AbortSignal.timeout(settings.timeoutMs),
  });
  return checkListing(JSON.parse(reply.text), text);
}

/** Почему этому разбору нельзя верить. null — всё в порядке. */
export function troubleWith({ listing, doubts }: Checked): string | null {
  if (doubts.length > 0) return `не сходится с текстом: ${doubts.join(', ')}`;
  if (listing.rooms === null || listing.price === null) return 'не найдены комнаты или цена';
  return null;
}
