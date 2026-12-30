import { query } from "../../cli/db.mjs";
import { keeper, neighbors } from "../../cli/http.mjs";
import { until } from "../../cli/measure.mjs";
import {
  address, ageSms, askCode, from, hourLater, inBatches, login, nextHour, OLGA, passed, post, range, said, sms, smsTo, withinHour,
} from "../../cli/thief.mjs";
import { sleep } from "../../cli/world.mjs";
import { swap } from "../swap.mjs";

const codes = (n) => `${n} ${n % 10 === 1 && n % 100 !== 11 ? "код" : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? "кода" : "кодов"}`;
const home = (n) => `+7911${String(n).padStart(7, "0")}`;
const far = (n) => `+88210${String(n).padStart(7, "0")}`;

/** Человек просит код и входит с ним. Возвращает замечание или null. */
async function entersByCode(who, phone, where) {
  const before = (await smsTo(phone)).length;
  const reply = await askCode(phone, where);
  if (!passed(reply)) return `  ${who} просит код и получает отказ: ${said(reply)}.`;
  const message = (await smsTo(phone))[before];
  if (!message) return `  ${who} просит код, сервер отвечает ${said(reply)}, а сообщение не ушло.`;
  const entered = await post("/codes/check", { phone, code: message.text.match(/\d{6}/)[0] }, { headers: from(where) });
  return passed(entered) ? null : `  ${who} вводит код из сообщения, а сервер отвечает ${said(entered)}.`;
}

const restart = async () => {
  await keeper("POST /restart-server");
  await until(async () => (await keeper("GET /state")).status === "running", 15_000, 50);
};

/** Вор просит count кодов: номер и адрес для каждого — свои функции. Возвращает, сколько сообщений ушло и за сколько рублей. */
async function steal(count, phoneOf, headersOf, size = 50) {
  const before = await sms();
  await inBatches(range(count), size, (n) => post("/codes", { phone: phoneOf(n) }, { headers: headersOf(n) }));
  const after = await sms();
  return { sent: after.count - before.count, rubles: after.rubles - before.rubles };
}
const bill = ({ sent, rubles }) => `ушло ${codes(sent)}, ${rubles} ₽`;

const VICTIM = "+79001000077";
/** Один номер, записанный по-разному. */
const SPELLINGS = ["+79001000077", "89001000077", "8 (900) 100-00-77", "+7 900 100 00 77"];

const SPENT_FIRST = `  const { rows } = await this.tx.query(
    \`SELECT coalesce(sum(rubles), 0)::integer AS spent FROM sms_log
     WHERE sent_at > now() - interval '24 hours'\`,
  );
  if (rows[0].spent + rubles > RUBLES_PER_DAY) return false;
  await this.add(phone, rubles);
  return true;`;

export default {
  title: "Сорок тысяч кодов",
  redis: true,
  tasks: [
    {
      file: "codes/send-code.ts",
      async thief() {
        const got = await steal(200, () => VICTIM, () => from("198.51.100.9"));
        return [`Вор 200 раз попросил код на один и тот же номер, ${VICTIM}: ${bill(got)}.`, "Телефон этого человека звенит, а платим за это мы."];
      },
      async probe() {
        await nextHour();
        // Ошибся номером дважды: три кода подряд на разные номера, потом ещё два на верный.
        for (const phone of ["+79001000091", "+79001000019", OLGA.phone, OLGA.phone]) {
          const reply = await askCode(phone, "198.51.100.1");
          if (!passed(reply)) return [`  Ольга дважды ошиблась номером, а потом дважды попросила код на свой: первый не дошёл. На номер ${phone} сервер ответил ${said(reply)}. Это обычный человек, его пускаем.`];
        }

        // Пять можно, шестой уже нет, даже если сервер за это время выкатили заново.
        const more = await withinHour(async () => {
          for (const n of range(5)) {
            const reply = await askCode(VICTIM, "198.51.100.9");
            if (!passed(reply)) return `  На один номер за час можно пять кодов, а сервер отказал уже на ${n + 1}-м: ${said(reply)}.`;
          }
          await restart();
          const sixth = await steal(1, () => VICTIM, () => from("198.51.100.9"));
          if (sixth.sent > 0) return `  Вор получил пять кодов на номер ${VICTIM}. Сервер перезапустили, и вор получил шестой. О первых пяти сервер забыл: счётчик не должен жить в памяти программы.`;
          const spelled = await steal(20, (n) => SPELLINGS[n % 4], () => from("198.51.100.9"));
          if (spelled.sent > 0) return `  Кодов на номер ${VICTIM} больше нет. Вор просит ещё 20 раз и пишет номер по-разному: ${bill(spelled)}. Для счётчика «${SPELLINGS[2]}» и «${SPELLINGS[0]}» — разные люди.`;
        });
        if (more) return [more];
        const neighbor = await entersByCode("Человек с другим номером, пока вор занят чужим,", "+79001000033", "198.51.100.2");
        if (neighbor) return [neighbor];

        // Отказ не навсегда. И все просьбы разом.
        await hourLater();
        const later = await entersByCode("Прошёл час (HOUR, шесть секунд). Хозяин номера, на который приходил вор,", VICTIM, "198.51.100.3");
        if (later) return [later];
        const rushed = await withinHour(async () => {
          const race = await steal(60, () => "+79001000055", () => from("198.51.100.9"), 60);
          if (race.sent > 5) return `  Вор попросил 60 кодов на один номер одновременно: ${bill(race)}. Каждая просьба успела увидеть маленькое число до того, как соседняя его увеличила.`;
          const refusal = await askCode("+79001000055", "198.51.100.9");
          if (passed(refusal) || refusal.status >= 500) return `  Кодов на этот номер больше нет, а сервер отвечает ${said(refusal)}. Ждали 429: «слишком часто».`;
        });
        return [rushed];
      },
      right: [
        // Срок ставят от первого раза, а не по часам: имя без номера часа.
        swap(["  const name = `${key}:${Math.floor(Date.now() / 1000 / seconds)}`;\n  const count = await this.redis.incr(name);\n  if (count === 1) await this.redis.expire(name, seconds);", "  const count = await this.redis.incr(key);\n  if (count === 1) await this.redis.expire(key, seconds);"]),
        // Скользящее окно: помним время каждого раза.
        swap(["  const name = `${key}:${Math.floor(Date.now() / 1000 / seconds)}`;\n  const count = await this.redis.incr(name);\n  if (count === 1) await this.redis.expire(name, seconds);\n  return count;", "  const now = Date.now();\n  const answers = await this.redis.multi()\n    .zremrangebyscore(key, 0, now - seconds * 1000)\n    .zadd(key, now, `${now}-${Math.random()}`)\n    .zcard(key)\n    .expire(key, seconds)\n    .exec();\n  return answers![2][1] as number;"]),
      ],
      wrong: [
        // Счётчик в памяти: предел есть, но до первого перезапуска.
        swap(["await this.redis.incr(name)", "(this.counts.get(name) ?? 0) + 1;\n  this.counts.set(name, count)"], ["  if (count === 1) await this.redis.expire(name, seconds);\n", ""]),
        // Прочитали, потом записали.
        swap(["await this.redis.incr(name);", "Number(await this.redis.get(name)) + 1;\n  await this.redis.set(name, count);"]),
        // Срока нет: отказали навсегда.
        swap(["`${key}:${Math.floor(Date.now() / 1000 / seconds)}`", "key"], ["  if (count === 1) await this.redis.expire(name, seconds);\n", ""]),
        // Один счётчик на всех.
        swap(["`code:phone:${phone}`", "'code'"]),
        // Считают номер, как его написали.
        swap(["`code:phone:${phone}`", "`code:phone:${input}`"]),
        // Предел в один код: закрыли и человека.
        swap(["> CODES_PER_PHONE", "> 1"]),
      ],
    },
    {
      file: "codes/send-code.ts",
      async thief() {
        const got = await steal(300, home, () => from("198.51.100.9"));
        const forged = await steal(300, (n) => home(1000 + n), (n) => from("198.51.100.9", address(n)));
        return [
          `Вор с одного адреса попросил коды на 300 разных номеров: ${bill(got)}.`,
          `Потом столько же, и к каждой просьбе приписал выдуманный адрес: ${bill(forged)}.`,
        ];
      },
      async probe() {
        await nextHour();
        const office = await inBatches(range(50), 10, (n) => askCode(home(5000 + n), "203.0.113.50"));
        const refused = office.filter((reply) => !passed(reply));
        if (refused.length) return [`  Девять утра, пятьдесят сотрудников одного офиса просят по коду. Адрес у них один на всех. Отказов ${refused.length} из 50: ${said(refused[0])}.`];

        const many = await withinHour(async () => {
          const got = await steal(300, home, () => from("198.51.100.9"));
          if (got.sent > 60) return `  Вор с одного адреса попросил коды на 300 разных номеров: ${bill(got)}. Ждали не больше 60 кодов на адрес.`;
        });
        if (many) return [many];
        const visitor = await entersByCode("Гостья с другого адреса, пока вору отказывают,", OLGA.phone, "198.51.100.1");
        if (visitor) return [`${visitor} Похоже, для сервера все пришли с одного адреса.`];

        const disguised = await withinHour(async () => {
          const forged = await steal(300, (n) => home(1000 + n), (n) => from("198.51.100.8", address(n)));
          if (forged.sent > 60) return `  Вор приписывает к каждой просьбе новый адрес в заголовке X-Forwarded-For: ${bill(forged)}. Настоящий адрес в этом списке один, последний: его дописал наш прокси.`;
        });
        if (disguised) return [disguised];

        // Предел на номер, который уже есть, должен остаться.
        const spread = await withinHour(async () => {
          const phone = await steal(40, () => VICTIM, (n) => from(address(n)));
          if (phone.sent > 5) return `  Вор пришёл с сорока адресов за кодами на один номер: ${bill(phone)}. Предел на номер был верный, а теперь не работает.`;
        });
        return [spread];
      },
      right: [
        // Адрес берут у Express: перед сервером один свой прокси. Здесь — то же правило, разобранное вручную с конца.
        swap(["line.split(',').at(-1)!.trim()", "line.slice(line.lastIndexOf(',') + 1).trim()"]),
        // Оба счётчика увеличивают разом.
        swap(["  const byAddress = await this.counters.hit(`code:address:${address}`, HOUR);\n  if (byAddress > CODES_PER_ADDRESS) throw tooMany(HOUR);\n\n  const phone = toPhone(input);\n  const byPhone = await this.counters.hit(`code:phone:${phone}`, HOUR);\n  if (byPhone > CODES_PER_PHONE) throw tooMany(HOUR);", "  const phone = toPhone(input);\n  const [byAddress, byPhone] = await Promise.all([\n    this.counters.hit(`code:address:${address}`, HOUR),\n    this.counters.hit(`code:phone:${phone}`, HOUR),\n  ]);\n  if (byAddress > CODES_PER_ADDRESS || byPhone > CODES_PER_PHONE) throw tooMany(HOUR);"]),
      ],
      wrong: [
        // Номер и адрес одним счётчиком: у вора каждая пара новая.
        swap(["`code:address:${address}`", "`code:address:${address}:${input}`"]),
        // Предел тесен для офиса.
        swap(["> CODES_PER_ADDRESS", "> 20"]),
        // Адрес по-прежнему берут слева.
        swap([".at(-1)!", "[0]"]),
        // Заголовку не верят вовсе: у всех адрес прокси.
        swap(["String(request.headers['x-forwarded-for'] ?? request.socket.remoteAddress)", "String(request.socket.remoteAddress)"]),
        // Предел на адрес поставили вместо предела на номер.
        swap(["  if (byPhone > CODES_PER_PHONE) throw tooMany(HOUR);\n", ""]),
      ],
    },
    {
      file: "sms/sms-log.table.ts",
      async thief() {
        const got = await steal(200, far, (n) => from(address(n)));
        return [`Вор приходит с двухсот адресов, номера каждый раз новые, страна далёкая: ${bill(got)}.`, got.rubles > 2000
          ? "Ни один адрес и ни один номер не повторился, поэтому пределы молчат."
          : "Ни один адрес и ни один номер не повторился, и всё-таки вора остановили: кончились деньги на сутки."];
      },
      async probe() {
        await nextHour();
        const first = await entersByCode("Утром, пока вора ещё нет, Ольга", OLGA.phone, "198.51.100.1");
        if (first) return [first];
        const got = await steal(150, far, (n) => from(address(n)));
        const total = (await sms()).rubles;
        if (total > 2000) return [`  Вор приходит с новых адресов, просит коды на новые номера в далёкой стране: ${bill(got)}. За сутки можно потратить 2000 ₽.`];
        if (total < 1900) return [`  На день дано 2000 ₽, а сервер перестал отправлять коды, потратив ${total} ₽.`];

        // Денег нет, а войти можно.
        const byPassword = await login(OLGA.email, OLGA.password, "198.51.100.1");
        if (!passed(byPassword)) return [`  Деньги на коды кончились. Ольга входит по паролю, и сервер отвечает ${said(byPassword)}. Коды тут ни при чём.`];
        const late = await askCode(far(900), "198.51.100.4");
        if (passed(late) || ![503, 429].includes(late.status)) return [`  Деньги на коды кончились, а на просьбу о коде сервер отвечает ${said(late)}. Ждали 503 «Код сейчас не отправить. Войдите по паролю».`];

        // Полночь: по календарю день новый, а деньги потрачены несколько часов назад.
        await query("UPDATE sms_log SET sent_at = greatest(date_trunc('day', now()) - interval '1 minute', now() - interval '23 hours 50 minutes')");
        await nextHour();
        const midnight = await steal(100, (n) => far(1000 + n), (n) => from(address(500 + n)));
        if (midnight.sent > 0) return [`  Вор потратил дневной предел до полуночи, а после полуночи получил его снова: ${bill(midnight)}. Считать надо любые 24 часа подряд, а не день по календарю.`];

        // Сутки прошли.
        await ageSms("25 hours");
        const tomorrow = await entersByCode("Сутки прошли. Ольга", OLGA.phone, "198.51.100.1");
        if (tomorrow) return [tomorrow];

        // Осталось на три кода, а просят сорок человек разом.
        await query("INSERT INTO sms_log (phone, rubles) SELECT '+79990000000', 2000 - 95 - (SELECT coalesce(sum(rubles), 0)::integer FROM sms_log WHERE sent_at > now() - interval '24 hours')");
        const race = await steal(40, (n) => far(2000 + n), (n) => from(address(700 + n)), 40);
        if (race.sent > 3) return [`  Денег осталось на три кода, а просят сорок человек в один миг: ${bill(race)}. Каждая просьба посчитала остаток раньше, чем соседняя записала свою трату.`];
        if (race.sent < 3) return [`  Денег осталось на три кода, просят сорок человек в один миг, а ${race.sent ? `ушло только ${codes(race.sent)}` : "не ушло ни одного"}.`];
        return [];
      },
      right: [
        // Одним запросом, под тем же замком.
        swap([SPENT_FIRST, `  const { rowCount } = await this.tx.query(
    \`INSERT INTO sms_log (phone, rubles)
     SELECT $1, $2::integer
     WHERE $2::integer + (
       SELECT coalesce(sum(rubles), 0) FROM sms_log
       WHERE sent_at > now() - interval '24 hours'
     ) <= $3::integer\`,
    [phone, rubles, RUBLES_PER_DAY],
  );
  return rowCount === 1;`]),
      ],
      wrong: [
        // Предел в штуках: домашний код и далёкий стоят по-разному.
        swap(["sum(rubles)", "4 * count(*)"], ["rows[0].spent + rubles", "rows[0].spent + 4"]),
        // Сутки по календарю.
        swap(["now() - interval '24 hours'", "date_trunc('day', now())"]),
        // Без замка: сложили, потом записали.
        swap(["  await alone(this.tx, 'sms');\n", ""]),
        // Счёт с начала времён: завтра не наступит.
        swap(["\n     WHERE sent_at > now() - interval '24 hours'", ""]),
        // Трату посчитали, а отказ потеряли.
        swap(["    if (!(await new SmsLog(tx).spend(phone, priceOf(phone)))) throw noCodes();", "    await new SmsLog(tx).spend(phone, priceOf(phone));"]),
      ],
    },
    {
      file: "counters/redis.ts",
      async thief() {
        await neighbors("redis", { works: false });
        const reply = await askCode(home(1), "198.51.100.9", { timeout: 4000 });
        const guest = await login(OLGA.email, OLGA.password, "198.51.100.1", { timeout: 4000 });
        await neighbors("redis", { works: true });
        return [`Redis упал. Вор просит код: ${said(reply)}.`, `Ольга входит по паролю: ${said(guest)}.`];
      },
      async probe() {
        await nextHour();
        const before = await entersByCode("Пока всё исправно, Ольга", OLGA.phone, "198.51.100.1");
        if (before) return [before];
        await neighbors("redis", { works: false });
        await sleep(300);
        try {
          const guest = await login(OLGA.email, OLGA.password, "198.51.100.1", { timeout: 3000 });
          if (!passed(guest)) return [`  Redis не отвечает. Ольга входит по паролю, и сервер отвечает ${said(guest)}. Пароль проверяет база, Redis для этого не нужен.`];
          if (guest.ms > 1000) return [`  Redis не отвечает. Ольга вошла по паролю, но ждала ${(guest.ms / 1000).toFixed(1).replace(".", ",")} с. Ждали не больше секунды.`];
          const wrong = await login(OLGA.email, "чужой пароль", "198.51.100.1", { timeout: 3000 });
          if (passed(wrong)) return ["  Redis не отвечает, и сервер впустил с неверным паролем."];
          const got = await steal(30, home, (n) => from(address(n)), 30);
          if (got.sent > 0) return [`  Redis не отвечает, считать некому. Вор попросил 30 кодов: ${bill(got)}. Пока счётчик молчит, коды не отправляем.`];
          const reply = await askCode(home(77), "198.51.100.5", { timeout: 3000 });
          if (reply.status !== 503) return [`  Redis не отвечает, человек просит код и видит: ${said(reply)}. Ждали быстрый и понятный отказ, 503 «Код сейчас не отправить. Войдите по паролю».`];
          if (reply.ms > 1000) return [`  Redis не отвечает. Человек ждал отказа ${(reply.ms / 1000).toFixed(1).replace(".", ",")} с. Ждали не больше секунды.`];
        } finally {
          await neighbors("redis", { works: true });
        }
        await sleep(600);
        const after = await entersByCode("Redis вернулся. Ольга", OLGA.phone, "198.51.100.1");
        return [after];
      },
      right: [
        // Срок ставят в самом счётчике, а не в настройке пакета.
      ],
      wrong: [
        // Счётчик молчит — отправляем без счёта.
        swap(["  throw noCodes();\n};", "  return 0;\n};"]),
        // Срока нет: все ждут.
        swap(["    commandTimeout: COUNTER_LIMIT,\n", ""]),
        // Вход тоже закрыли.
        swap([".catch(() => 0)", ""]),
        // Ошибку не перевели на человеческий: 500.
        swap(["`code:address:${address}`, HOUR).catch(refuse)", "`code:address:${address}`, HOUR)"]),
      ],
    },
  ],
};
