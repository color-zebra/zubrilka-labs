import { query } from "../../cli/db.mjs";
import { ask, get, listen } from "../../cli/http.mjs";
import { growth, until } from "../../cli/measure.mjs";
import { askQuote, openAndLeave, quotePath, search } from "../../cli/rounds.mjs";
import { sleep } from "../../cli/world.mjs";
import { swap } from "../swap.mjs";

/** Здоровый сервер прибавляет сотые доли мегабайта, больной — единицы. */
const ENOUGH = 0.7;
const complain = (mb, what) => (mb > ENOUGH ? `  ${what}. Куча после уборки мусора выросла на ${mb.toFixed(1)} МБ, а должна остаться прежней.` : null);

const setPrice = (id, price) => ask("PUT", `/flats/${id}/price`, { body: { price } });

export default {
  title: "Падает каждую ночь",
  tasks: [
    {
      file: "prices.ts",
      async probe(debug) {
        const stays = await listen("/flats/20/live");
        const other = await listen("/flats/21/live");
        const leaves = await listen("/flats/20/live");
        await setPrice(20, 5000);
        leaves.leave();
        await sleep(200);
        await setPrice(20, 5100);
        await until(() => stays.news.length >= 2, 1500);
        if (stays.news.join() !== "5000,5100") return [`  Цену квартиры поменяли дважды: 5000 и 5100. Между этим один гость ушёл, а другой остался. До оставшегося дошло: ${stays.news.join(", ") || "ничего"}.`];
        if (other.news.length > 0) return [`  Гостю на странице квартиры 21 пришла цена квартиры 20: ${other.news.join(", ")}.`];
        if (stays.closed) return ["  Сервер закрыл соединение гостя, который никуда не уходил."];
        stays.leave();
        other.leave();
        return [complain(await growth(debug, openAndLeave), "Тысяча гостей открыла страницу с живой ценой и ушла")];
      },
      right: [
        // Один подписчик на весь сервер и список открытых страниц.
        `const guests = new Set<{ id: number; res: Response }>();

changes.on('change', ({ flatId, price }: Change) => {
  for (const { id, res } of guests) if (id === flatId) res.write(\`data: \${price}\\n\\n\`);
});

@Get(':id/live')
live(@Param('id', ParseIntPipe) id: number, @Res() res: Response) {
  res.writeHead(200, { 'content-type': 'text/event-stream' });
  res.write(': соединение открыто\\n\\n');
  const guest = { id, res };
  guests.add(guest);
  const timer = setInterval(() => res.write(': я здесь\\n\\n'), 15_000);
  res.once('close', () => {
    guests.delete(guest);
    clearInterval(timer);
  });
}`,
      ],
      wrong: [
        swap(["    clearInterval(timer);\n", ""]),
        swap(["    changes.off('change', send);\n", ""]),
        swap(["changes.on('change', send);", "changes.once('change', send);"]),
        swap(["changes.off('change', send);", "changes.removeAllListeners('change');"]),
        // Снимают другую функцию, похожую на подписанную.
        swap(["changes.off('change', send);", "changes.off('change', () => send);"]),
        swap(["res.on('close'", "res.on('finish'"]),
      ],
    },
    {
      file: "searches.ts",
      async probe(debug) {
        const grown = complain(await growth(debug, search), "Тысяча поисков");
        if (grown) return [grown];
        for (let n = 1; n <= 130; n += 1) await get(`/flats?city=${n % 2 ? "Тверь" : "Псков"}`);
        const cities = ["Сочи", "Казань", "Тверь", "Псков"];
        for (let n = 0; n < 23; n += 1) {
          await get(`/flats?city=${cities[n % 4]}`);
          const { body } = await get("/searches");
          if (!Array.isArray(body) || body.length !== 10) return [`  На полке «Недавно искали» поисков ${body?.length}, а должно быть десять.`];
          if (body[0].city !== cities[n % 4]) return [`  Последним искали «${cities[n % 4]}», а сверху на полке — «${body[0].city}».`];
          if (n >= 9 && body[9].city !== cities[(n - 9) % 4]) return ["  На полке не десять последних поисков, а какие-то другие."];
          if (!(body[0].flats?.length > 0)) return ["  У поиска на полке пропали карточки квартир."];
        }
        return [];
      },
      right: [
        swap(["if (searches.length > 10) searches.shift();", "searches.splice(0, searches.length - 10);"]),
        swap(["if (searches.length > 10) searches.shift();", "if (searches.length >= 100) searches.splice(0, 50);"]),
      ],
      wrong: [
        swap(["if (searches.length > 10) searches.shift();", "if (searches.length > 100) searches.length = 0;"]),
        swap(["searches.length > 10)", "searches.length > 100_000)"]),
        swap(["searches.shift()", "searches.pop()"]),
        swap(["if (searches.length > 10)", "if (searches.length > 9)"]),
      ],
    },
    {
      file: "prices.ts",
      async probe(debug) {
        const total = async (n) => (await askQuote(n)).body?.total;
        /** Цену меняем прямо в базе: по ответу видно, вспомнил сервер расчёт или посчитал заново. */
        const cheapen = (n) => query("UPDATE flats SET price_per_night = price_per_night + 1000 WHERE id = $1", [1 + (n % 400)]);
        let next = 1000;
        const answers = new Map();
        const fill = async (count) => {
          for (let i = 0; i < count; i += 1) answers.set((next += 1), await total(next));
        };
        /** Помнит ли сервер расчёт n: цену с тех пор подняли, и новый счёт дал бы другой ответ. */
        const remembers = async (n, was = answers.get(n)) => {
          await cheapen(n);
          return (await total(n)) === was;
        };
        // Расчёт A, за ним 499 других: всего 500, A ещё помнят.
        const first = await total(0);
        await fill(499);
        if (!(await remembers(0, first))) return ["  Сервер запомнил расчёт, потом ещё 499 других, и первый уже забыл. А помнить должен 500."];
        // Расчёт B, за ним 500 других: B вытеснен, самый свежий — нет.
        const second = await total(1);
        await fill(500);
        if (!(await remembers(next))) return ["  Кэш полон, и новый расчёт не запомнился: тот же вопрос заставил считать заново. Уходить должна самая старая запись, а не новая."];
        // Уйти должна одна запись, а не все разом. Чистка могла прийтись и на этот расчёт, и на следующий.
        const cleared = ["  Кэш полон, пришёл новый расчёт, и сервер забыл не только самый старый, а и те, что посчитал совсем недавно."];
        if (!(await remembers(next - 100))) return cleared;
        if (await remembers(1, second)) return ["  После расчёта прошло ещё 500 других, а сервер его всё ещё помнит. Записей в кэше больше пятисот."];
        await fill(1);
        if (!(await remembers(next - 102))) return cleared;
        const rows = (await get(quotePath(5))).body?.nights?.length;
        if (rows !== 20) return [`  В расчёте на 20 ночей их теперь ${rows}.`];
        return [complain(await growth(debug, (n) => askQuote(5000 + n)), "Тысяча расчётов на новые даты")];
      },
      right: [
        // Уходит та запись, которую дольше всех не спрашивали.
        swap(["if (saved) return saved;", "if (saved) {\n    quotes.delete(key);\n    quotes.set(key, saved);\n    return saved;\n  }"]),
        swap(["  quotes.set(key, quote);\n  if (quotes.size > 500) {\n    const [oldest] = quotes.keys();\n    quotes.delete(oldest);\n  }", "  if (quotes.size >= 500) quotes.delete(quotes.keys().next().value!);\n  quotes.set(key, quote);"]),
      ],
      wrong: [
        swap(["  if (saved) return saved;\n", ""]),
        swap(["  quotes.set(key, quote);\n  if (quotes.size > 500) {\n    const [oldest] = quotes.keys();\n    quotes.delete(oldest);\n  }", "  if (quotes.size < 500) quotes.set(key, quote);"]),
        swap(["quotes.size > 500", "quotes.size > 5000"]),
        swap(["quotes.size > 500", "quotes.size > 50"]),
        swap(["    const [oldest] = quotes.keys();\n    quotes.delete(oldest);", "    quotes.clear();"]),
        // То же, но чистят до записи.
        swap(["  quotes.set(key, quote);\n  if (quotes.size > 500) {\n    const [oldest] = quotes.keys();\n    quotes.delete(oldest);\n  }", "  if (quotes.size >= 500) quotes.clear();\n  quotes.set(key, quote);"]),
        // Пятьсот одна запись.
        swap(["  quotes.set(key, quote);\n  if (quotes.size > 500) {\n    const [oldest] = quotes.keys();\n    quotes.delete(oldest);\n  }", "  if (quotes.size > 500) quotes.delete(quotes.keys().next().value!);\n  quotes.set(key, quote);"]),
      ],
    },
  ],
};
