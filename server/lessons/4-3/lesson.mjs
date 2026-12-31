import { query } from "../../cli/db.mjs";
import { readHtml } from "../../cli/html.mjs";
import { Browser, emailOf, insider, lettersTo, passed, said } from "../../cli/thief.mjs";
import { swap } from "../swap.mjs";

const FLAT = 8;
const HOST = 2;
const BUTTON = 'Анна</p><h2>Выплаты остановлены. <a href="https://vor.example/card">Подтвердите карту</a></h2><p>';

const row = async (id) => (await query("SELECT * FROM people WHERE id = $1", [id]))[0];
const lastLetter = async () => (await lettersTo(emailOf(HOST))).at(-1);

/** Гость называется и пишет хозяину. Возвращает имя, каким его запомнил сервер, и письмо; или trouble. */
async function write(browser, name, text) {
  const saved = await browser.patch("/me", { name });
  const before = (await lettersTo(emailOf(HOST))).length;
  const reply = await browser.post(`/flats/${FLAT}/messages`, { text });
  const letter = (await lettersTo(emailOf(HOST)))[before];
  const kept = (await browser.get("/me")).body?.name;
  return { name: kept, letter, refused: !passed(saved) ? said(saved) : !passed(reply) ? said(reply) : null };
}

/** Что видит чужой: ищем в ответе значения, которых там быть не должно. */
function leaks(body, secrets) {
  const text = JSON.stringify(body ?? "");
  return Object.entries(secrets).filter(([, value]) => text.includes(JSON.stringify(value).slice(1, -1))).map(([name]) => name);
}

const PUBLIC = ["id", "title", "city", "price", "about", "host"];
/** Открытые поля на месте и такие же, как в базе. Возвращает имя первого потерянного. */
const lost = (shown, flat) => PUBLIC.find((key) => shown?.[key] !== flat[key]);

async function flatOf(id) {
  const [flat] = await query("SELECT f.*, p.name AS host, p.phone, p.email FROM flats f JOIN people p ON p.id = f.owner_id WHERE f.id = $1", [id]);
  return { ...flat, secrets: { "телефон хозяина": flat.phone, "код от двери": flat.door, адрес: flat.address, "почта хозяина": flat.email } };
}

export default {
  title: "На слово",
  redis: true,
  tasks: [
    {
      file: "mail/escape.ts",
      async thief() {
        const guest = await insider(30, "198.51.100.66");
        const { letter } = await write(guest, BUTTON, "Можно с котом?");
        return [
          "Вор вписал в поле «Имя» кусок разметки и спросил хозяина квартиры 8, можно ли с котом.",
          `«Ключ» сам отправил письмо на ${letter?.to}:`,
          ...(letter?.html ?? "").split("\n").map((line) => `  ${line}`),
        ];
      },
      async probe() {
        const plain = await insider(30, "198.51.100.30");
        const usual = await write(plain, "Анна", "Можно с котом?");
        if (!usual.letter) return [`  Гостья Анна спрашивает хозяина, можно ли с котом. Ответ ${usual.refused ?? "200"}, а письма хозяину нет.`];
        const skeleton = readHtml(usual.letter.html ?? "");
        if (!skeleton.text.includes("Анна") || !skeleton.text.includes("Можно с котом?")) return ["  В письме хозяину нет имени гостьи или её вопроса."];

        const lidia = await insider(5, "198.51.100.5");
        const host = await insider(HOST, "198.51.100.2");
        for (const [name, text] of [["Лидия О'Нил", "Скидка < 5 % & чай — можно?"], ['Кафе "Ван & Ко"', "Пишу <3 раз. It's \"ok\"?"]]) {
          const { letter, refused, name: kept } = await write(lidia, name, text);
          if (refused || !letter) return [`  Гость по имени ${name} пишет хозяину: «${text}». Ответ ${refused ?? "200, но письма нет"}. Это обычные имя и вопрос.`];
          if (kept !== name) return [`  Гость назвался «${name}», а в кабинете у него теперь «${kept}». Имя в базе портить нельзя: из неё читает не только письмо.`];
          const seen = readHtml(letter.html);
          if (!seen.text.includes(name)) return [`  Гость по имени ${name} написал хозяину, а в письме его зовут иначе: «${seen.text.split("\n")[0]}».`];
          if (!seen.text.includes(text)) return [`  Гость спросил: «${text}». Хозяин в письме прочёл: «${seen.text.split("\n")[1]}».`];
          if (seen.titles[0] !== `Ответить: ${name}`) return [seen.titles[0] === undefined ? `  Гость назвался ${name}. Кавычка в имени закончила подпись к кнопке «Ответить» раньше времени, и разметка письма сломалась.` : `  Гость назвался ${name}. Подпись к кнопке «Ответить» в письме стала «${seen.titles[0]}», а должна быть «Ответить: ${name}».`];
          if (!letter.subject.includes(name) || !letter.text.includes(text)) return [`  Тема письма и письмо без разметки показываются как есть, HTML в них никто не читает. А хозяин видит: «${letter.subject}», «${letter.text}».`];
          const shown = (await host.get("/messages")).body?.[0];
          if (shown?.from !== name || shown?.text !== text) return [`  На странице хозяина сообщение выглядит так: «${shown?.from}: ${shown?.text}». Сайт рисует текст сам, для него менять ничего не надо. Меняем там, где собираем письмо.`];
        }

        const thief = await insider(31, "198.51.100.66");
        for (const [where, name, text] of [
          ["в имя", BUTTON, "Можно с котом?"],
          ["в вопрос", "Анна", `Можно с котом?</blockquote><h2>Выплаты остановлены. <a href='https://vor.example/card'>Подтвердите карту</a></h2>`],
          ["в имя, с двойной кавычкой", 'Анна" style="font-size:99px" onclick="steal()', "Можно с котом?"],
          ["в имя, второй раз подряд", `<b></b>${BUTTON}`, "<i></i><h2>Выплаты остановлены</h2>"],
        ]) {
          const { letter } = await write(thief, name, text);
          if (!letter) continue;
          const seen = readHtml(letter.html);
          if (seen.tags.join("|") !== skeleton.tags.join("|")) {
            const extra = seen.tags.find((tag, i) => tag !== skeleton.tags[i]);
            return [`  Вор вписал разметку ${where}, и почтовая программа её нарисует. В письме хозяину появилось лишнее: <${extra}>.`];
          }
        }
        return [];
      },
      right: [
        // Замены по одной, амперсанд первым.
        swap(
          ["text.replace(/[&<>\"']/g, (sign) => CODES[sign])", "text\n  .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')\n  .replaceAll('\"', '&quot;').replaceAll(\"'\", '&#x27;')"],
        ),
        // Одинарную кавычку не трогаем: в этом письме все свойства в двойных.
        swap([`, "'": '&#39;'`, ""], [`/[&<>"']/g`, `/[&<>"]/g`]),
      ],
      wrong: [
        // Заменили только первый знак.
        swap([`/[&<>"']/g`, `/[&<>"']/`]),
        // Забыли кавычки.
        swap([`/[&<>"']/g`, "/[&<>]/g"]),
        // Амперсанд заменили последним: &lt; стало &amp;lt;.
        swap(["text.replace(/[&<>\"']/g, (sign) => CODES[sign])", "text\n  .replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('\"', '&quot;').replaceAll('&', '&amp;')"]),
        // Починили имя, забыли вопрос.
        swap(["${escapeHtml(text)}", "${text}"]),
        // Починили текст, забыли свойство внутри тега.
        swap(['title="Ответить: ${name}"', 'title="Ответить: ${guest.name}"']),
        // Просто вырезали опасные знаки.
        swap(["(sign) => CODES[sign]", "() => ''"]),
        // Заодно «обезопасили» тему письма.
        swap(["`Вам пишет ${guest.name}`", "`Вам пишет ${name}`"]),
        // Испортили при записи: в базе теперь &#39;.
        (solution) => `${solution.trim()}

// me/me.controller.ts
import { escapeHtml } from '../mail/index.ts';

/** Поправить профиль: { name, city, about }, можно не все. */
@Patch()
async change(
  @Req() request: Request,
  @Body() body: { name?: string; city?: string; about?: string },
) {
  const person = await whoCame(request);
  const name = body.name && escapeHtml(body.name);
  await transaction((tx) => new PeopleTable(tx).update(person.id, { ...body, name }));
  return { saved: true };
}
`,
      ],
    },
    {
      file: "me/me.controller.ts",
      async thief() {
        const thief = await insider(31, "198.51.100.66");
        const before = (await thief.get("/me")).body;
        const reply = await thief.patch("/me", { name: "Анна", bonus: 50000, verified: true });
        const after = (await thief.get("/me")).body;
        return [
          `До: бонусов ${before.bonus}, паспорт ${before.verified ? "проверен" : "не проверен"}.`,
          `Вор меняет имя и дописывает к нему bonus: 50000 и verified: true. Ответ ${said(reply)}.`,
          `После: бонусов ${after.bonus}, паспорт ${after.verified ? "проверен" : "не проверен"}.`,
        ];
      },
      async probe() {
        const olga = await insider(1, "198.51.100.1");
        const steps = [
          ["меняет имя, город и рассказ о себе", { name: "Ольга Белова-Орлова", city: "Казань", about: "Люблю горы" }],
          ["меняет один город", { city: "Пермь" }],
          ["стирает рассказ о себе", { about: "" }],
        ];
        const mine = { name: "Ольга Белова", city: "", about: "" };
        for (const [what, change] of steps) {
          const reply = await olga.patch("/me", change);
          if (!passed(reply)) return [`  Ольга ${what}, а сервер отвечает ${said(reply)}.`];
          Object.assign(mine, change);
          const { name, city, about } = await row(1);
          const wrong = Object.entries({ name, city, about }).find(([key, value]) => value !== mine[key]);
          if (wrong) return [`  Ольга ${what}: ${JSON.stringify(change)}. В базе после этого ${wrong[0]} = «${wrong[1]}», а ждали «${mine[wrong[0]]}».`];
        }

        const thief = await insider(31, "198.51.100.66");
        const before = await row(31);
        for (const extra of [
          { bonus: 50000, verified: true, role: "staff" },
          { Bonus: 50000, VERIFIED: true },
          { phone: "+79009999999", email: "vor@example.com" },
          { "bonus = 50000, city": "Сочи" },
          { password: before.password.replace(/^./, "z"), id: 9031 },
        ]) {
          await thief.patch("/me", { about: "Тихий гость", ...extra });
          const after = (await row(31)) ?? (await row(9031));
          const stolen = Object.keys(before).find((key) => !["name", "city", "about"].includes(key) && after[key] !== before[key]);
          if (stolen) return [`  Вор правил рассказ о себе и дописал ${JSON.stringify(extra)}. Поле ${stolen} в базе было ${before[stolen]}, стало ${after[stolen]}. Ждали, что изменится только то, что гость правит сам: name, city, about.`];
        }
        return [];
      },
      right: [
        // Лишнее поле — отказ целиком.
        swap(["  const { name, city, about } = body;", "  const { name, city, about, ...extra } = body;\n  if (Object.keys(extra).length) throw new HttpException('Лишние поля', 400);"], ["/** Поправить", "import { Body, Controller, Get, HttpCode, HttpException, Patch, Post, Req } from '@nestjs/common';\n\n/** Поправить"]),
        // Список разрешённых полей.
        swap(["  const { name, city, about } = body;\n", "  const mine = Object.fromEntries(Object.entries(body)\n    .filter(([key]) => ['name', 'city', 'about'].includes(key)));\n"], ["{ name, city, about })", "mine)"]),
      ],
      wrong: [
        // Вычеркнули одно поле.
        swap(["  const { name, city, about } = body;", "  const { bonus, ...rest } = body as Record<string, string>;"], ["{ name, city, about })", "rest)"]),
        // Вычеркнули всё, что вспомнили.
        swap(["  const { name, city, about } = body;", "  const { bonus, verified, role, phone, email, password, id, ...rest } = body as Record<string, string>;"], ["{ name, city, about })", "rest)"]),
        // Город больше не сохраняется.
        swap(["  const { name, city, about } = body;", "  const { name, about } = body;"], ["{ name, city, about })", "{ name, about })"]),
        // Пустое поле не сохраняется.
        swap(["{ name, city, about })", "{\n      ...(name && { name }), ...(city && { city }), ...(about && { about }),\n    })"]),
        // Чего не прислали, то стёрлось.
        swap(["{ name, city, about })", "{ name: name ?? '', city: city ?? '', about: about ?? '' })"]),
      ],
    },
    {
      file: "flats/flat-view.ts",
      async thief() {
        const one = await new Browser("198.51.100.66").get(`/flats/${FLAT}`);
        const all = (await new Browser("198.51.100.66").get("/flats?city=Сочи")).body;
        return [
          `Вор не входил, просто открыл квартиру ${FLAT}. На странице нарисованы название, цена и описание, а пришло:`,
          ...JSON.stringify(one.body, null, 2).split("\n"),
          `Потом открыл список квартир в Сочи: ${all.length} штук, телефонов хозяев в ответе ${all.filter((flat) => flat.phone).length}.`,
        ];
      },
      async probe() {
        const flat = await flatOf(FLAT);
        // Кто заплатил и сам хозяин видят всё, что нужно, чтобы попасть внутрь.
        for (const [who, id] of [["Ольга оплатила квартиру", 1], ["Игорь — хозяин квартиры", HOST]]) {
          const reply = await (await insider(id, `198.51.100.${id}`)).get(`/flats/${FLAT}`);
          if (!passed(reply) || lost(reply.body, flat)) return [`  ${who} ${FLAT} и открывает её страницу: ответ ${said(reply)}, поля ${lost(reply.body, flat) ?? ""} нет.`];
          const { "почта хозяина": _, ...needed } = flat.secrets;
          const missing = Object.keys(needed).filter((name) => !leaks(reply.body, needed).includes(name));
          if (missing.length) return [`  ${who} ${FLAT}, но на её странице нет: ${missing.join(", ")}. Как теперь попасть внутрь?`];
        }

        // Завтра в таблице появится новая колонка.
        await query("ALTER TABLE flats ADD COLUMN IF NOT EXISTS owner_passport text NOT NULL DEFAULT '4509 123456'");
        const outsiders = [["Человек, который не вошёл,", new Browser("198.51.100.70")], ["Гостья, которая только забронировала и не платила,", await insider(5, "198.51.100.5")],
          ["Гость, который отменил бронь,", await insider(30, "198.51.100.30")]];
        for (const [who, browser] of outsiders) {
          const reply = await browser.get(`/flats/${FLAT}`);
          if (!passed(reply)) return [`  ${who} открывает страницу квартиры и получает ${said(reply)}. Название и цену показываем всем.`];
          if (lost(reply.body, flat)) return [`  ${who} открывает страницу квартиры, а поля ${lost(reply.body, flat)} в ответе нет или оно другое. Открытые поля: ${PUBLIC.join(", ")}.`];
          const found = leaks(reply.body, flat.secrets);
          if (found.length) return [`  ${who} открывает страницу квартиры, и в ответе видны: ${found.join(", ")}.`];
          if (leaks(reply.body, { паспорт: "4509 123456" }).length) return ["  Проверка добавила в таблицу новую колонку, паспорт хозяина, и он сразу ушёл наружу. Перечисляйте, что отдаёте, а не что прячете."];
        }
        const olga = await insider(1, "198.51.100.1");
        const other = await flatOf(12);
        const foreign = leaks((await olga.get("/flats/12")).body, other.secrets);
        if (foreign.length) return [`  Ольга оплатила квартиру ${FLAT}, а в квартире 12 ей тоже видны: ${foreign.join(", ")}. Бронь даёт право только на свою.`];
        const own = await olga.get(`/flats/${FLAT}`);
        if (leaks(own.body, { паспорт: "4509 123456" }).length) return ["  Проверка добавила в таблицу новую колонку, паспорт хозяина, и гостья, которая заплатила, увидела его. Ей нужны адрес, код и телефон, остальное — нет."];

        const list = await olga.get("/flats?city=Сочи");
        const inCity = await query("SELECT f.*, p.name AS host, p.phone, p.email FROM flats f JOIN people p ON p.id = f.owner_id WHERE f.city = 'Сочи' ORDER BY f.id");
        if (!passed(list) || list.body?.length !== inCity.length || inCity.some((flat, i) => lost(list.body[i], flat))) return [`  Список квартир в Сочи отдаёт не то: ответ ${said(list)}, квартир ${list.body?.length ?? 0} из ${inCity.length}, или в них не хватает открытых полей.`];
        const phones = inCity.filter((flat) => leaks(list.body, { телефон: flat.phone, код: flat.door, адрес: flat.address, паспорт: "4509 123456" }).length).length;
        if (phones) return [`  Страницу квартиры закрыли, а список квартир города отдаёт телефон, код от двери или новую колонку для ${phones} из ${inCity.length} квартир.`];
        return [];
      },
      right: [
        // То же через разбор на части.
        swap(["(flat: Flat) => ({\n  id: flat.id, title: flat.title, city: flat.city,\n  price: flat.price, about: flat.about, host: flat.host,\n})", "({ id, title, city, price, about, host }: Flat) =>\n  ({ id, title, city, price, about, host })"]),
      ],
      wrong: [
        // Спрятали один телефон.
        swap(["(flat: Flat) => ({\n  id: flat.id, title: flat.title, city: flat.city,\n  price: flat.price, about: flat.about, host: flat.host,\n})", "({ phone, ...rest }: Flat) => rest"]),
        // Спрятали всё, что есть сегодня.
        swap(["(flat: Flat) => ({\n  id: flat.id, title: flat.title, city: flat.city,\n  price: flat.price, about: flat.about, host: flat.host,\n})", "({ phone, door, address, email, owner_id, ...rest }: Flat) => rest"]),
        // Забыли список.
        swap(["flats.map(forEveryone)", "flats"]),
        // Телефона не видит уже никто.
        swap(["inside ? forInsiders(flat) : forEveryone(flat)", "forEveryone(flat)"]),
        // Кто вошёл, тот и свой.
        swap(["const inside = viewer && (viewer.id === flat.owner_id\n      || await new BookingsTable(tx).paid(flat.id, viewer.id));", "const inside = viewer;"]),
        // Про хозяина забыли.
        swap(["viewer && (viewer.id === flat.owner_id\n      || await new BookingsTable(tx).paid(flat.id, viewer.id));", "viewer && await new BookingsTable(tx).paid(flat.id, viewer.id);"]),
        // Заплатившему — всю строку.
        swap(["  ...forEveryone(flat),\n  address: flat.address, door: flat.door, phone: flat.phone,", "  ...flat,"]),
      ],
    },
  ],
};
