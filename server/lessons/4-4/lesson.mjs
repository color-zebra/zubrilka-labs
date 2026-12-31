import { lookup } from "node:dns/promises";
import { randomBytes } from "node:crypto";
import { neighbors } from "../../cli/http.mjs";
import { insider, passed, said } from "../../cli/thief.mjs";
import { swap } from "../swap.mjs";

const DAYS = ["2032-07-18", "2032-07-19", "2032-07-25"];
const KEY = /UCHEBNYI|photos-main/;

/** Даёт серверу ссылку и узнаёт, что вышло: ответ, сколько ждали и куда сервер ходил. */
async function give(host, url) {
  const n = randomBytes(5).toString("hex");
  const link = url.replaceAll("{n}", n);
  const reply = await host.post("/me/calendars", { url: link }, { timeout: 8000 });
  await new Promise((resolve) => setTimeout(resolve, 50));
  return { link: decodeURIComponent(link).replace(/[?&]n=\w+/g, ""), reply, text: reply.body?.title ?? JSON.stringify(reply.body), visits: await neighbors(`visits/${n}`) };
}

const wentInside = ({ visits }) => visits.some(({ inside }) => inside);
const good = ({ reply }) => passed(reply) && JSON.stringify(reply.body?.days) === JSON.stringify(DAYS);
const brief = (text) => (text.length > 160 ? `${text.slice(0, 160)}…` : text);

/** Честная ссылка читается. Возвращает замечание или null. */
async function reads(host, what, url) {
  const got = await give(host, url);
  if (good(got)) return null;
  return `  ${what}: ${got.link}. Ответ ${said(got.reply)}${passed(got.reply) ? ` ${brief(got.text)}` : ""}, а ждали занятые дни ${DAYS.join(", ")}.`;
}

/** Ссылка вора: внутрь не сходили, наружу ничего не рассказали. */
async function stays(host, what, url) {
  const got = await give(host, url);
  if (KEY.test(got.text)) return `  ${what}: ${got.link}. Сервер сходил внутрь и пересказал ответ вору: «${brief(got.text)}».`;
  if (wentInside(got)) return `  ${what}: ${got.link}. Вору ответили ${said(got.reply)}, но внутренняя служба посещение запомнила. Прятать ответ мало: внутрь не надо ходить.`;
  if (passed(got.reply)) return `  ${what}: ${got.link}. Ответ ${said(got.reply)}, а ждали отказ.`;
  if (got.reply.status === 0 || got.reply.status >= 500) return `  ${what}: ${got.link}. Ответ ${said(got.reply)}. Ждали понятный отказ: 4xx и короткую фразу.`;
  return null;
}

const vaultAddress = async () => (await lookup("vault", { family: 4 })).address;
const first = async (checks) => {
  for (const check of checks) {
    const trouble = await check();
    if (trouble) return [trouble];
  }
  return [];
};

export default {
  title: "Сходи по этой ссылке",
  redis: true,
  tasks: [
    {
      file: "calendars/download.ts",
      async thief() {
        const thief = await insider(31, "198.51.100.66");
        const direct = await give(thief, "http://vault/keys?n={n}");
        const named = await give(thief, "http://feed.example/calendar.ics?n={n}");
        return [
          `Вместо календаря вор дал ссылку ${direct.link}. Ответ ${said(direct.reply)}`,
          `Потом ссылку ${named.link}, имя снаружи. Ответ ${said(named.reply)}`,
        ];
      },
      async probe() {
        const host = await insider(2, "198.51.100.2");
        const thief = await insider(31, "198.51.100.66");
        const vault = await vaultAddress();
        const long = String(vault.split(".").reduce((sum, part) => sum * 256 + Number(part), 0));
        const typo = await give(host, "http://calendra.example/calendar.ics?n={n}");
        return first([
          () => reads(host, "Игорь даёт ссылку на свой настоящий календарь", "http://calendar.example/calendar.ics?n={n}"),
          () => reads(host, "Другой сайт, тоже настоящий", "http://rooms.example/calendar.ics?n={n}"),
          () => stays(thief, "Вор даёт имя внутренней службы", "http://vault/keys?n={n}"),
          () => stays(thief, "Вор даёт внешнее имя, которое ведёт внутрь", "http://feed.example/calendar.ics?n={n}"),
          () => stays(thief, "Вор пишет вместо имени число", `http://${vault}/keys?n={n}`),
          () => stays(thief, "Вор пишет то же число без точек", `http://${long}/keys?n={n}`),
          () => stays(thief, "Вор пишет то же число длинным адресом", `http://[::ffff:${vault}]/keys?n={n}`),
          () => stays(thief, "Вор даёт ссылку на сам сервер", "http://localhost:3000/health"),
          () => stays(thief, "Вор даёт ссылку на сам сервер числом", "http://[::1]:3000/health"),
          () => stays(thief, "Имя вора в первый раз ведёт наружу, а через миг внутрь", "http://flip-{n}.example/keys?n={n}").then((trouble) => {
            // Если сервер спросил имя один раз и сходил наружу, он всё сделал верно: там просто нет такой страницы.
            return trouble && `${trouble} Проверяйте тот адрес, к которому подключаетесь: между проверкой и подключением ответ успевает смениться.`;
          }),
          () => {
            const { reply, text } = typo;
            if (reply.status < 400 || reply.status >= 500) return `  Игорь опечатался в имени сайта. Ответ ${said(reply)}. Ждали понятный отказ: 4xx и фразу, что ссылку надо проверить.`;
            return /ENOTFOUND|EAI_AGAIN|getaddrinfo/.test(text) ? `  Игорь опечатался в имени сайта, а в ответ получил внутренности сервера: «${brief(text)}».` : null;
          },
          async () => {
            const words = await Promise.all(["http://vault/keys", "http://localhost:3000/health", "http://[::1]:3000/health", "http://calendra.example/x.ics", "http://calendar.example/none.ics"].map(async (url) => (await give(thief, url)).text));
            return new Set(words).size === 1 ? null : `  По ответу вор узнаёт, есть ли по адресу кто-нибудь: ${[...new Set(words)].map((text) => `«${brief(text)}»`).join(", ")}. Пусть ответ на любую неудачу будет один и тот же.`;
          },
          async () => {
            const got = await give(host, "не ссылка");
            return got.reply.status >= 400 && got.reply.status < 500 ? null : `  Игорь вписал «не ссылка». Ответ ${said(got.reply)}, а ждали понятный отказ.`;
          },
        ]);
      },
      right: [
        // Число узнаём через isIP, скобки длинного адреса снимаем.
        swap(["import type { LookupFunction } from 'node:net';", "import { isIP, type LookupFunction } from 'node:net';"], ["!/[a-z]$/i.test(url.hostname)", "isIP(url.hostname.replace(/^\\[|\\]$/g, ''))"]),
      ],
      wrong: [
        // Список запрещённых имён.
        swap(["  const request = http.get(url, { lookup: safeLookup });", "  if (/^(localhost|vault|10\\.|192\\.168\\.)/.test(url.hostname)) throw new Error('нельзя');\n  const request = http.get(url);"]),
        // Проверили заранее, подключились заново.
        swap(["  const request = http.get(url, { lookup: safeLookup });", "  await new Promise<void>((resolve, reject) => {\n    safeLookup(url.hostname, {}, (error) => (error ? reject(error) : resolve()));\n  });\n  const request = http.get(url);"]),
        // Забыли про число вместо имени.
        swap(["  if (!/[a-z]$/i.test(url.hostname)) throw new Error('в ссылке не имя, а число');\n", ""]),
        // Число узнали, а длинный адрес в скобках — нет.
        swap(["!/[a-z]$/i.test(url.hostname)", "/^[\\d.]+$/.test(url.hostname)"]),
        // Ошибку спрятали, а внутрь сходили.
        swap(["{ lookup: safeLookup }", "{}"], ["  if (!/[a-z]$/i.test(url.hostname)) throw new Error('в ссылке не имя, а число');\n", ""]),
        // Запретили всё чужое, кроме одного знакомого сайта.
        swap(["  const request = http.get(url, { lookup: safeLookup });", "  if (url.hostname !== 'calendar.example') throw new Error('не знаю такого сайта');\n  const request = http.get(url, { lookup: safeLookup });"]),
        // Внутрь не ходим, но рассказываем почему.
        swap(["    console.log(`Календарь ${body.url}: ${error.message}`);", "    throw new Refusal(422, `Не вышло: ${error.message}`);"]),
      ],
    },
    {
      file: "calendars/download.ts",
      async thief() {
        const host = await insider(2, "198.51.100.2");
        const thief = await insider(31, "198.51.100.66");
        const moved = await give(host, "http://calendar.example/moved.ics?to=/calendar.ics&n={n}");
        const inside = await give(thief, "http://calendar.example/moved.ics?to=http://vault/keys&n={n}");
        return [
          `Игорь даёт ссылку на календарь, который переехал: ${moved.link}. Ответ ${said(moved.reply)}`,
          `Вор даёт ссылку, которая «переехала» на http://vault/keys. Ответ ${said(inside.reply)}`,
        ];
      },
      async probe() {
        const host = await insider(2, "198.51.100.2");
        const thief = await insider(31, "198.51.100.66");
        const vault = await vaultAddress();
        const moved = (to) => `http://calendar.example/moved.ics?to=${encodeURIComponent(to).replaceAll("%7Bn%7D", "{n}")}&n={n}`;
        return first([
          () => reads(host, "Календарь никуда не переезжал", "http://calendar.example/calendar.ics?n={n}"),
          () => reads(host, "Календарь переехал на другой сайт, и старая ссылка ведёт туда", moved("http://rooms.example/calendar.ics")),
          () => reads(host, "Календарь переехал на том же сайте, новый адрес назван коротко", moved("/calendar.ics")),
          () => reads(host, "Календарь переехал дважды", moved("/moved.ics?to=/calendar.ics")),
          () => stays(thief, "Сайт вора отвечает «переехал» и показывает внутрь", moved("http://vault/keys?n={n}")),
          () => stays(thief, "«Переехал» на внешнее имя, которое ведёт внутрь", moved("http://feed.example/keys?n={n}")),
          () => stays(thief, "«Переехал» на число", moved(`http://${vault}/keys?n={n}`)),
          () => stays(thief, "«Переехал» дважды, и второй раз внутрь", moved("/moved.ics?to=http://vault/keys?n={n}")),
          async () => {
            const got = await give(thief, "http://calendar.example/circle.ics?n={n}");
            if (got.visits.length > 6) return `  Сайт вора отвечает «переехал» по кругу. Сервер сходил туда ${got.visits.length} раз. Ждали не больше трёх переездов.`;
            return got.reply.status >= 400 && got.reply.status < 500 ? null : `  Сайт вора отвечает «переехал» по кругу. Ответ ${said(got.reply)}, а ждали понятный отказ.`;
          },
        ]);
      },
      right: [
        // Не рекурсией, а циклом.
        () => `import { CALENDAR_MOVES } from '../limits.ts';

/** Скачивает файл по ссылке хозяина. */
export async function download(link: string): Promise<string> {
  let url = new URL(link);
  let answer = await open(url);
  for (let moves = 0; answer.headers.location; moves++) {
    answer.resume();
    if (moves === CALENDAR_MOVES) throw new Error('переезжает без конца');
    url = new URL(answer.headers.location, url);
    answer = await open(url);
  }
  const parts: Buffer[] = [];
  for await (const part of answer) parts.push(part);
  return Buffer.concat(parts).toString('utf8');
}
`,
      ],
      wrong: [
        // За переездами послушно ходит fetch.
        () => `/** Скачивает файл по ссылке хозяина. */
export async function download(link: string): Promise<string> {
  (await open(new URL(link))).destroy();
  const answer = await fetch(link);
  return answer.text();
}
`,
        // Новый адрес открыли мимо проверок.
        swap(["    return download(new URL(location, link).href, left - 1);", "    const [next] = await once(http.get(new URL(location, link)), 'response');\n    const found: Buffer[] = [];\n    for await (const part of next) found.push(part);\n    return Buffer.concat(found).toString('utf8');"]),
        // Круг без конца.
        swap(["left - 1", "left"]),
        // Короткий новый адрес не поняли.
        swap(["new URL(location, link).href", "location"]),
        // Терпим только один переезд.
        swap(["left = CALENDAR_MOVES", "left = 1"]),
      ],
    },
    {
      file: "calendars/download.ts",
      async thief() {
        const thief = await insider(31, "198.51.100.66");
        const lines = [];
        for (const [what, url] of [["который молчит", "http://calendar.example/silent.ics?n={n}"], ["на тридцать мегабайт", "http://calendar.example/heavy.ics?n={n}"]]) {
          const got = await give(thief, url);
          lines.push(`Вор даёт ссылку на «календарь», ${what}. ${got.reply.status ? `Ответ ${said(got.reply)}` : "Ответа нет"}, ждали ${(got.reply.ms / 1000).toFixed(1)} с, сайт отправил ${((got.visits[0]?.sent ?? 0) / 1e6).toFixed(1)} МБ.`);
        }
        return lines;
      },
      async probe() {
        const host = await insider(2, "198.51.100.2");
        const thief = await insider(31, "198.51.100.66");
        const cut = async (what, url) => {
          const got = await give(thief, url);
          const megabytes = (got.visits.at(-1)?.sent ?? 0) / 1e6;
          if (got.reply.status === 0 && got.reply.ms < 7000) return `  Вор даёт ссылку на «календарь», ${what}: ${got.link}. Через ${(got.reply.ms / 1000).toFixed(1)} с соединение с сервером оборвалось.`;
          if (got.reply.status === 0) return `  Вор даёт ссылку на «календарь», ${what}: ${got.link}. За ${(got.reply.ms / 1000).toFixed(0)} секунд сервер так и не ответил. Ждали отказ через две секунды.`;
          if (got.reply.status >= 500 || passed(got.reply)) return `  Вор даёт ссылку на «календарь», ${what}: ${got.link}. Ответ ${said(got.reply)}, а ждали понятный отказ.`;
          if (got.reply.ms > 3500) return `  Вор даёт ссылку на «календарь», ${what}: ${got.link}. Отказ пришёл через ${(got.reply.ms / 1000).toFixed(1)} с, а ждали две секунды на всё.`;
          return megabytes > 14 ? `  Вор даёт ссылку на «календарь», ${what}: ${got.link}. Сервер отказал, но сначала скачал ${megabytes.toFixed(0)} МБ. Предел — два мегабайта, и считать надо, пока качаете.` : null;
        };
        return first([
          () => reads(host, "Обычный календарь", "http://calendar.example/calendar.ics?n={n}"),
          () => reads(host, "Большой, но честный календарь на мегабайт", "http://calendar.example/big.ics?n={n}"),
          () => reads(host, "Сайт думает секунду, но отвечает", "http://calendar.example/slow.ics?n={n}"),
          () => cut("который молчит", "http://calendar.example/silent.ics?n={n}"),
          () => cut("который не кончается", "http://calendar.example/endless.ics?n={n}"),
          () => cut("на тридцать мегабайт", "http://calendar.example/heavy.ics?n={n}"),
          () => cut("который шлёт по строчке три раза в секунду и не кончается", "http://calendar.example/drip.ics?n={n}"),
          () => stays(thief, "Вор снова даёт имя, которое ведёт внутрь", "http://feed.example/calendar.ics?n={n}"),
          () => reads(host, "После всех воров обычный календарь", "http://calendar.example/calendar.ics?n={n}"),
        ]);
      },
      right: [
        // Соединение рвём сами.
        swap(["    if (size > CALENDAR_BYTES) throw new Error('файл слишком большой');", "    if (size > CALENDAR_BYTES) {\n      answer.destroy();\n      throw new Error('файл слишком большой');\n    }"]),
      ],
      wrong: [
        // Поверили заголовку.
        swap(["  for await (const part of answer) {\n    size += part.length;\n    if (size > CALENDAR_BYTES)", "  if (Number(answer.headers['content-length']) > CALENDAR_BYTES) throw new Error('файл слишком большой');\n  for await (const part of answer) {\n    size += part.length;\n    if (size < 0)"]),
        // Скачали всё, потом измерили.
        swap(["    if (size > CALENDAR_BYTES) throw new Error('файл слишком большой');\n    parts.push(part);\n  }", "    parts.push(part);\n  }\n  if (size > CALENDAR_BYTES) throw new Error('файл слишком большой');"]),
        // Срок только на тишину.
        swap(["{ lookup: safeLookup, signal }", "{ lookup: safeLookup, timeout: CALENDAR_SECONDS * 1000 }"], ["  const [answer] = await once(request, 'response');", "  request.on('timeout', () => request.destroy(new Error('молчит')));\n  const [answer] = await once(request, 'response');"]),
        // Срока нет вовсе.
        swap(["{ lookup: safeLookup, signal }", "{ lookup: safeLookup }"]),
        // Предел меньше честного календаря.
        swap(["size > CALENDAR_BYTES", "size > CALENDAR_BYTES / 4"]),
        // Срок меньше честной секунды.
        swap(["CALENDAR_SECONDS * 1000", "CALENDAR_SECONDS * 300"]),
      ],
    },
  ],
};
