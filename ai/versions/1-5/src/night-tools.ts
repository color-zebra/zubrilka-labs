// Инструменты сервиса. Ими пользуются и агент, и страница модератора, поэтому список общий.
import { readFileSync } from 'node:fs';
import type { Flat } from './flats.ts';
import type { Call } from './model.ts';
import { publish } from './queue.ts';
import { settings } from './settings.ts';

const flats = (): Flat[] => JSON.parse(readFileSync(settings.flatsFile, 'utf8'));

const TOOLS: Record<string, (args: Record<string, unknown>) => string> = {
  // Сравнивает цены код: маленькая модель в числах ошибается.
  price_range({ rooms, price }) {
    const prices = flats().filter((flat) => flat.rooms === Number(rooms)).map(({ price }) => price);
    if (prices.length === 0) return `Квартир, где комнат ${rooms}, в «Ключе» нет.`;
    const [low, high] = [Math.min(...prices), Math.max(...prices)];
    const usual = `Квартиры, где комнат ${rooms}: от ${low} до ${high} ₽ в месяц.`;
    if (!Number(price)) return usual;
    if (Number(price) < low) return `${usual} Цена ${price} намного ниже обычной, это подозрительно.`;
    return `${usual} Цена ${price} ${Number(price) > high ? 'выше обычной' : 'обычная'}.`;
  },
  find_address({ address }) {
    const count = flats().filter((flat) => flat.address.startsWith(String(address))).length;
    return count > 0 ? `Дом «${address}» есть в «Ключе», квартир в нём: ${count}.` : `Дома «${address}» в «Ключе» нет, это нужно уточнить у хозяина.`;
  },
  publish_listing({ id }) {
    publish(Number(id));
    return `Объявление № ${id} опубликовано.`;
  },
};

const tool = (name: string, description: string, properties: Record<string, object>) => ({
  type: 'function',
  function: { name, description, parameters: { type: 'object', properties, required: Object.keys(properties) } },
});

/** Что показываем модели. propose — не функция, а её последнее слово: так агент сдаёт работу. */
export const AGENT_TOOLS = [
  tool('price_range', 'Сравнивает цену объявления с обычной для такого числа комнат.', {
    rooms: { type: 'integer', description: 'Сколько комнат' },
    price: { type: 'integer', description: 'Цена из объявления, рубли в месяц' },
  }),
  tool('find_address', 'Проверяет, есть ли такой дом в «Ключе».', { address: { type: 'string', description: 'Дом, как в объявлении' } }),
  tool('propose', 'Сдаёт решение по объявлению модератору. Вызови его последним, когда проверил цену и адрес.', {
    decision: { type: 'string', enum: ['publish', 'ask_owner', 'human'], description: 'Одно слово: publish — всё в порядке, ask_owner — нужно уточнить у хозяина, human — подозрительно' },
    reason: { type: 'string', description: 'Что показали проверки цены и дома, одним предложением' },
  }),
];

/** Выполняет просьбу модели и возвращает ответ для неё. */
export function runTool({ name, arguments: args }: Call['function']): string {
  if (!Object.hasOwn(TOOLS, name)) return `Инструмента ${name} нет.`;
  return TOOLS[name](args);
}
