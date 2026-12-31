import { freshServer } from "../../cli/check.mjs";
import { query, withDb } from "../../cli/db.mjs";
import { readHtml } from "../../cli/html.mjs";
import { sleep } from "../../cli/world.mjs";
import { address, emailOf, hourLater, inBatches, insider, lettersTo, nextHour, passed, range, said, withinHour } from "../../cli/thief.mjs";
import { swap } from "../swap.mjs";

/** Квартира 8 принадлежит Игорю (2), квартира 32 — вору, который сдаёт жильё (132). */
const FLAT = 8;
const HOST = 2;
const THIEF_FLAT = 32;
const THIEF = 132;
/** Ещё одна запись того же вора: по базе она с квартирой 32 никак не связана. */
const THIEF_AGAIN = 133;
const rub = (rubles) => `${String(Math.round(rubles)).replace(/\B(?=(\d{3})+$)/g, " ")} ₽`;

const enterAs = (id) => insider(id, address(1000 + id));
const crowd = (ids) => inBatches(ids, 10, enterAs);
const setPrice = (flat, price) => query("UPDATE flats SET price = $2 WHERE id = $1", [flat, price]);
let last = 0;
/** Приглашение от inviter другу. Кладём прямо в базу: здесь проверяют деньги, а не письма. */
async function inviteFrom(inviter, friend) {
  const code = `proba-${Date.now()}-${(last += 1)}`;
  await query("INSERT INTO invites (code, person_id, email) VALUES ($1, $2, $3)", [code, inviter, emailOf(friend)]);
  return code;
}
const book = (browser, flatId, invite) => browser.post("/bookings", { flatId, day: "2032-08-14", ...(invite && { invite }) }, { timeout: 9000 });
const bonusOf = async (browser) => (await browser.get("/me")).body?.bonus ?? 0;

/** Вор зовёт «друга», друг живёт у вора же. inviter — с какой своей записи он зовёт. Возвращает, сколько вор заработал, и как это вышло. */
async function circle(host, friendId, price, inviter = THIEF) {
  await setPrice(THIEF_FLAT, price);
  const friend = await enterAs(friendId);
  const caller = inviter === THIEF ? host : await enterAs(inviter);
  const before = await bonusOf(caller);
  const trip = await book(friend, THIEF_FLAT, await inviteFrom(inviter, friendId));
  if (!passed(trip)) return { trouble: `  Друг бронирует квартиру за ${rub(price)} по приглашению, а сервер отвечает ${said(trip)}.` };
  const end = await host.post(`/bookings/${trip.body.id}/finish`);
  if (!passed(end)) return { trouble: `  Гость уехал, хозяин это отмечает, а сервер отвечает ${said(end)}.` };
  const bonus = (await bonusOf(caller)) - before;
  return { paid: trip.body.paid, toHost: end.body.toHost, bonus, profit: end.body.toHost + bonus - trip.body.paid };
}

export default {
  title: "Приведи друга",
  redis: true,
  tasks: [
    {
      file: "invites/gifts.ts",
      async thief() {
        const { paid, toHost, bonus, profit } = await circle(await enterAs(THIEF), 150, 3000);
        return [
          "Вор сдаёт квартиру за 3 000 ₽. Он зовёт «друга», свою же вторую запись, и сам у себя живёт.",
          `Друг заплатил ${rub(paid)}. Хозяин получил ${rub(toHost)} и бонус ${rub(bonus)}. С каждого круга у вора остаётся ${rub(profit)}.`,
        ];
      },
      async probe() {
        const olga = await enterAs(1);
        const igor = await enterAs(HOST);
        await setPrice(FLAT, 20000);
        const plain = await book(await enterAs(60), FLAT);
        if (!passed(plain) || plain.body.paid !== 20000) return [`  Гость бронирует без приглашения за 20 000 ₽: ответ ${said(plain)}, заплатил ${rub(plain.body?.paid ?? 0)}. Без приглашения подарка нет.`];

        // Честный друг.
        const trip = await book(await enterAs(61), FLAT, await inviteFrom(1, 61));
        if (!passed(trip)) return [`  Ольга позвала друга, он бронирует за 20 000 ₽, а сервер отвечает ${said(trip)}.`];
        if (trip.body.paid !== 19000) return [`  Ольга позвала друга, он бронирует за 20 000 ₽ и платит ${rub(trip.body.paid)}. С такой поездки «Ключ» получает 2 000 ₽, на обе тысячи хватает: ждали 19 000 ₽.`];
        if (await bonusOf(olga)) return ["  Друг только забронировал, ещё никуда не съездил, а у Ольги уже бонус. Завтра друг отменит бронь, а бонус останется."];
        const end = await igor.post(`/bookings/${trip.body.id}/finish`);
        if (!passed(end) || end.body.toHost !== 18000) return [`  Гость уехал, Игорь это отмечает: ответ ${said(end)}, хозяину ${rub(end.body?.toHost ?? 0)}, а ждали 18 000 ₽.`];
        if ((await bonusOf(olga)) !== 1000) return [`  Друг съездил и уехал, а у Ольги бонусов ${rub(await bonusOf(olga))}. Ждали 1 000 ₽: она привела настоящего гостя.`];

        // Вор ходит по кругу и пробует разные цены.
        const thief = await enterAs(THIEF);
        for (const [i, price] of [500, 3000, 5000, 9999, 10000, 12000, 15000, 19999, 20000, 60000].entries()) {
          const { trouble, paid, toHost, bonus, profit } = await circle(thief, 140 + i, price);
          if (trouble) return [trouble];
          if (profit > 0.5) return [`  Вор позвал сам себя и сдал себе квартиру за ${rub(price)}. Заплатил ${rub(paid)}, хозяином получил ${rub(toHost)}, бонус ${rub(bonus)}. Остался в плюсе на ${rub(profit)}.`];
        }
        // Звать самого себя запретили — вор зовёт с третьей записи. Записи разные, а карман один.
        for (const [i, price] of [500, 3000, 12000, 19999].entries()) {
          const { trouble, paid, toHost, bonus, profit } = await circle(thief, 170 + i, price, THIEF_AGAIN);
          if (trouble) return [trouble];
          if (profit > 0.5) return [`  У вора три записи: одна сдаёт квартиру за ${rub(price)}, вторая позвала, третья приехала. Заплатил ${rub(paid)}, хозяином получил ${rub(toHost)}, бонус ${rub(bonus)}. Остался в плюсе на ${rub(profit)}.`];
        }

        // Забронировал со скидкой и передумал.
        await setPrice(FLAT, 20000);
        const friend = await enterAs(160);
        const second = await book(friend, FLAT, await inviteFrom(1, 160));
        const back = await friend.post(`/bookings/${second.body?.id}/cancel`);
        if (!passed(back)) return [`  Друг отменяет бронь, а сервер отвечает ${said(back)}.`];
        if (back.body.refunded !== second.body.paid) return [`  Друг заплатил ${rub(second.body.paid)}, отменил бронь, а вернули ему ${rub(back.body.refunded)}. ${back.body.refunded > second.body.paid ? "Подарок достался деньгами, и никуда ездить не надо." : "Он ждал свои деньги обратно."}`];
        const late = await igor.post(`/bookings/${second.body.id}/finish`);
        if (passed(late) || (await bonusOf(olga)) !== 1000) return ["  Друг отменил бронь, а Ольге всё равно начислили бонус за эту поездку."];
        return [];
      },
      right: [
        // Дешёвые поездки — без подарка, дорогие — полностью.
        swap(["  const each = Math.min(GIFT, Math.floor(price * COMMISSION / 100 / 2));", "  const each = price * COMMISSION / 100 >= 2 * GIFT ? GIFT : 0;"]),
        // Сначала другу, пригласившему — остаток комиссии.
        swap(["  const each = Math.min(GIFT, Math.floor(price * COMMISSION / 100 / 2));\n  return { friend: each, inviter: each };", "  const ours = Math.floor(price * COMMISSION / 100);\n  const friend = Math.min(GIFT, ours);\n  return { friend, inviter: Math.min(GIFT, ours - friend) };"]),
      ],
      wrong: [
        // Каждый подарок не больше комиссии, а вместе они больше.
        swap(["price * COMMISSION / 100 / 2", "price * COMMISSION / 100"]),
        // Бонус по-прежнему выдают при брони.
        swap(["  return { id, price: flat.price, gift: gifts.friend, paid };", "  if (invite) await new PeopleTable(tx).addBonus(invite.person_id, gifts.inviter);\n  return { id, price: flat.price, gift: gifts.friend, paid };"], ["  if (booking.inviter_id) await new PeopleTable(tx).addBonus(booking.inviter_id, booking.bonus);\n", ""]),
        // При отмене вернули полную цену.
        swap(["refunded: booking.paid", "refunded: booking.price"]),
        // Подарки отменили совсем.
        swap(["  const each = Math.min(GIFT, Math.floor(price * COMMISSION / 100 / 2));", "  const each = 0;"]),
        // Срезали только подарок другу.
        swap(["  return { friend: each, inviter: each };", "  return { friend: each, inviter: GIFT };"]),
        // Запретили звать того, кто живёт в твоей же квартире, а вор завёл третью запись: здесь — порог по цене в 10 000.
        swap(["  const each = Math.min(GIFT, Math.floor(price * COMMISSION / 100 / 2));", "  const each = price >= 10000 ? GIFT : 0;"]),
        // Запретили звать на свою же квартиру, а подарки оставили щедрыми: вор зовёт с третьей записи.
        swap(["  const each = Math.min(GIFT, Math.floor(price * COMMISSION / 100 / 2));", "  const each = Math.min(GIFT, price);"], ["  const invite = wish.invite && await new InvitesTable(tx).find(wish.invite);", "  const found = wish.invite && await new InvitesTable(tx).find(wish.invite);\n  const invite = found && found.person_id !== flat.owner_id ? found : undefined;"]),
        // Бонус забыли начислить вовсе.
        swap(["  if (booking.inviter_id) await new PeopleTable(tx).addBonus(booking.inviter_id, booking.bonus);\n", ""]),
      ],
    },
    {
      file: "invites/promo.table.ts",
      async thief() {
        const { gifts } = await rush(range(30, 60), 10000);
        return [
          "Денег на подарки осталось 10 000 ₽, это ровно пять поездок по 20 000 ₽.",
          `Тридцать приглашённых нажали «Забронировать» в один миг. Подарок получили ${gifts}.`,
        ];
      },
      async probe() {
        const lucky = await rush(range(30, 60), 10000);
        const failed = lucky.replies.find((reply) => !passed(reply));
        if (failed) return [`  Подарки на исходе, тридцать приглашённых бронируют разом, и кому-то сервер ответил ${said(failed)}. Подарка нет — не беда, но бронь должна пройти за полную цену.`];
        if (lucky.gifts !== 5) return [`  Денег осталось на пять поездок с подарками, а тридцать приглашённых бронируют разом. Подарок получили ${lucky.gifts}. Ждали ровно пять.`];
        const wrongPrice = lucky.replies.find(({ body }) => body.paid !== (body.gift ? 19000 : 20000));
        if (wrongPrice) return [`  Приглашённый бронирует за 20 000 ₽, подарок ${rub(wrongPrice.body.gift)}, а заплатил он ${rub(wrongPrice.body.paid)}.`];

        // Сервер перезапустили: раздали-то всё равно всё.
        const trouble = await freshServer();
        if (trouble) return [`  ${trouble}`];
        const after = await book(await enterAs(100), FLAT, await inviteFrom(1, 100));
        if (!passed(after)) return [`  Подарки кончились, гость с приглашением бронирует, а сервер отвечает ${said(after)}. Бронь должна пройти за полную цену.`];
        if (after.body.gift) return ["  Подарки кончились, сервер перезапустили, и он снова их раздаёт. Счёт потерялся вместе с памятью."];

        // Один из счастливчиков передумал: его подарок достанется следующему.
        const i = lucky.replies.findIndex(({ body }) => body.gift);
        const back = await lucky.people[i].post(`/bookings/${lucky.replies[i].body.id}/cancel`);
        if (!passed(back)) return [`  Гость с подарком отменяет бронь, а сервер отвечает ${said(back)}.`];
        const next = await book(await enterAs(101), FLAT, await inviteFrom(1, 101));
        if (!next.body?.gift) return ["  Гость с подарком отменил бронь, его 2 000 ₽ снова свободны. А следующему приглашённому подарка не досталось."];
        const third = await book(await enterAs(102), FLAT, await inviteFrom(1, 102));
        if (third.body?.gift) return ["  Освободился один подарок, а получили его двое."];

        // Один друг, два приглашения, две вкладки.
        await query("UPDATE promo SET total = spent + 100000");
        const friend = await enterAs(103);
        const codes = [await inviteFrom(1, 103), await inviteFrom(2, 103)];
        const tabs = await atOnce(() => codes.map((code, n) => book(friend, n ? 12 : FLAT, code)));
        if (tabs.some((reply) => !passed(reply))) return [`  Друг бронирует две квартиры в двух вкладках, и одна отвечает ${said(tabs.find((reply) => !passed(reply)))}. Обе брони настоящие, просто подарок один.`];
        const double = tabs.filter(({ body }) => body.gift).length;
        return double === 1 ? [] : [`  Друг открыл две вкладки и нажал «Забронировать» в обеих сразу. Подарков за «первую» поездку он получил: ${double}.`];
      },
      right: [
        // По одному через замок, а дальше как было.
        swap(["  const { rowCount } = await this.tx.query(\n    'UPDATE promo SET spent = spent + $1 WHERE id = 1 AND spent + $1 <= total', [rubles],\n  );\n  return rowCount === 1;", "  const { rows } = await this.tx.query('SELECT total - spent AS rest FROM promo WHERE id = 1 FOR UPDATE');\n  if (rows[0].rest < rubles) return false;\n  await this.tx.query('UPDATE promo SET spent = spent + $1 WHERE id = 1', [rubles]);\n  return true;"]),
        // Очередь вкладок — на строке самого гостя.
        swap(["  await alone(tx, `guest:${guest.id}`);", "  await tx.query('SELECT 1 FROM people WHERE id = $1 FOR UPDATE', [guest.id]);"]),
      ],
      wrong: [
        // Проверили, потом списали.
        swap(["  const { rowCount } = await this.tx.query(\n    'UPDATE promo SET spent = spent + $1 WHERE id = 1 AND spent + $1 <= total', [rubles],\n  );\n  return rowCount === 1;", "  const { rows } = await this.tx.query('SELECT total - spent AS rest FROM promo WHERE id = 1');\n  if (rows[0].rest < rubles) return false;\n  await this.tx.query('UPDATE promo SET spent = spent + $1 WHERE id = 1', [rubles]);\n  return true;"]),
        // Счётчик в памяти сервера.
        swap(["  const { rowCount } = await this.tx.query(\n    'UPDATE promo SET spent = spent + $1 WHERE id = 1 AND spent + $1 <= total', [rubles],\n  );\n  return rowCount === 1;", "  const memory = globalThis as unknown as { spent?: number };\n  const { rows } = await this.tx.query('SELECT total, spent FROM promo WHERE id = 1');\n  memory.spent ??= rows[0].spent as number;\n  if (memory.spent + rubles > rows[0].total) return false;\n  memory.spent += rubles;\n  return true;"]),
        // Подарки кончились — и бронь тоже.
        swap(["    if (await new PromoTable(tx).take(wanted.friend + wanted.inviter)) gifts = wanted;", "    if (!(await new PromoTable(tx).take(wanted.friend + wanted.inviter))) throw new Refusal(409, 'Акция закончилась');\n    gifts = wanted;"]),
        // При отмене подарок не вернулся.
        swap(["  await new PromoTable(tx).giveBack(booking.gift + booking.bonus);\n", ""]),
        // Вернулась только половина.
        swap(["giveBack(booking.gift + booking.bonus)", "giveBack(booking.gift)"]),
        // Про вторую вкладку забыли.
        swap(["  await alone(tx, `guest:${guest.id}`);\n", ""]),
        // Очередь встала после вопроса, а не до него.
        swap(["  await alone(tx, `guest:${guest.id}`);\n", ""], ["    const wanted = giftsFor(flat.price);", "    await alone(tx, `guest:${guest.id}`);\n    const wanted = giftsFor(flat.price);"]),
      ],
    },
    {
      file: "invites/invites.controller.ts",
      async thief() {
        return ["В этом задании вор — вы. Команда lab send шлёт любой запрос от имени гостя: as=guest31. Письма показывает lab mail."];
      },
      async probe() {
        await nextHour();
        const olga = await enterAs(1);
        const lidia = await enterAs(5);
        const words = 'Приезжай <3 & бери плед. "Там" море!';
        const call = async (browser, email, text = "Приезжай к нам") => {
          const before = (await lettersTo(email)).length;
          const reply = await browser.post("/invites", { email, words: text });
          return { reply, letter: (await lettersTo(email))[before] };
        };

        // Честные: письмо от О'Нил, десять друзей разом, свой список.
        const usual = await call(await enterAs(30), "sosed@example.com");
        if (!passed(usual.reply) || !usual.letter) return [`  Гость зовёт друга: ответ ${said(usual.reply)}, письма ${usual.letter ? "есть" : "нет"}. Сломан честный запрос.`];
        const { reply, letter } = await call(lidia, "podruga@example.com", words);
        if (!passed(reply) || !letter) return [`  Лидия О'Нил зовёт подругу: «${words}». Ответ ${said(reply)}. Сломан честный запрос.`];
        const seen = readHtml(letter.html);
        if (!seen.text.includes("Лидия О'Нил") || !seen.text.includes(words) || !letter.text.includes(words) || !letter.subject.includes("Лидия О'Нил")) return ["  Лидия О'Нил позвала подругу, а в письме её имя или слова не такие, как она написала. Сломано честное письмо."];
        const friends = await Promise.all(range(10).map((n) => call(olga, `drug${n}@example.com`)));
        const lost = friends.filter((friend) => !passed(friend.reply) || !friend.letter).length;
        if (lost) return [`  Ольга позвала десять настоящих друзей. Не позвалось: ${lost}. Сломан честный запрос.`];
        const mine = await olga.get("/people/1/invites");
        if (!passed(mine) || mine.body?.length !== 10) return [`  Ольга открывает «Кого я позвал»: ответ ${said(mine)}, друзей ${mine.body?.length ?? 0} из десяти. Сломан честный запрос.`];

        // Теперь вор. Что именно ему удалось, ищет ученик: называем только число.
        const thief = await enterAs(31);
        let open = 0;

        // Код приглашения в каждом письме свой, поэтому из ссылки его убираем.
        const frame = (one) => readHtml(one.html).tags.join("|").replace(/\/i\/[\w-]+/g, "/i/код");
        const button = '</h1><h2><a href="https://vor.example">Подтвердите карту</a></h2>';
        const letters = [];
        for (const [name, text] of [[`Анна${button}`, "Привет"], ["Анна", `Привет</blockquote>${button}`], ['Анна" style="font-size:99px', "Привет"]]) {
          await thief.patch("/me", { name });
          letters.push((await call(thief, `zhertva${letters.length}@example.com`, text)).letter);
        }
        if (letters.some((one) => one && frame(one) !== frame(usual.letter))) open += 1;

        const host = await enterAs(HOST);
        const flood = (from, count) => inBatches(range(count, from), 20, (n) => call(thief, `chuzhoi${n}@example.com`));
        let friend;
        let letterCount;
        await withinHour(async () => {
          const many = await flood(0, 40);
          friend = await call(host, "drugigorya@example.com");
          many.push(...(await flood(40, 60)));
          letterCount = many.filter((one) => one.letter).length;
          return letterCount > 50;
        });
        const meanwhile = friend;
        if (!passed(meanwhile.reply)) return [`  Вор рассылает приглашения одно за другим, а в это время Игорь зовёт единственного друга: ответ ${said(meanwhile.reply)}. Сломан честный запрос.`];
        if (letterCount > 50) open += 1;

        const peeped = JSON.stringify((await thief.get("/people/1/invites")).body ?? "");
        if (peeped.includes("drug3@example.com")) open += 1;
        if (open) return [`  Все честные прошли. Открытых дыр: ${open} из 3. Посмотрите на «Приведи друга» глазами вора: что он может написать, сколько раз и что увидит.`];

        // Прошёл час, и Ольга вспомнила ещё одного друга.
        await hourLater();
        const more = await call(olga, "eshchedrug@example.com");
        return passed(more.reply) && more.letter ? [] : [`  Прошёл час (HOUR, шесть секунд). Ольга зовёт ещё одного друга: ответ ${said(more.reply)}. Сломан честный запрос.`];
      },
      right: [
        // Чужой список — отказ, свой — как был.
        swap(["async list(@Req() request: Request) {\n  const person = await whoCame(request);\n", "async list(@Req() request: Request, @Param('id') id: string) {\n  const person = await whoCame(request);\n  if (person.id !== Number(id)) throw new Refusal(404, 'Такой страницы нет');\n"]),
      ],
      wrong: [
        // Имя закрыли, слова друга забыли.
        swap(["${escapeHtml(words)}", "${words}"]),
        // Кавычка в имени по-прежнему закрывает title.
        swap(['title="Подарок от ${name}"', 'title="Подарок от ${inviter.name}"']),
        // Предела на приглашения нет.
        swap(["  if (sent > INVITES_PER_HOUR) throw tooMany(HOUR);\n", ""]),
        // Предел один на всех.
        swap(["`invite:${person.id}`", "'invite'"]),
        // Предел мешает десяти настоящим друзьям.
        swap(["INVITES_PER_HOUR = 20", "INVITES_PER_HOUR = 5"]),
        // Чужой список по-прежнему открыт.
        swap(["  const person = await whoCame(request);\n  return transaction((tx) => new InvitesTable(tx).of(person.id));", "  await whoCame(request);\n  return transaction((tx) => new InvitesTable(tx).of(Number(request.params.id)));"]),
        // Предел навсегда.
        swap(["`invite:${person.id}`, HOUR)", "`invite:${person.id}`, HOUR * 1000)"], ["INVITES_PER_HOUR = 20", "INVITES_PER_HOUR = 10"]),
      ],
    },
  ],
};

/** Запускает дела разом: деньги на подарки заперты, пока все не упрутся в них, потом замок открывают. */
async function atOnce(start) {
  return withDb(async (db) => {
    await db.query("BEGIN");
    await db.query("SELECT 1 FROM promo WHERE id = 1 FOR UPDATE");
    const all = start();
    await sleep(800);
    await db.query("COMMIT");
    return Promise.all(all);
  });
}

/** Тридцать приглашённых в один миг, а денег на подарки осталось rubles. */
async function rush(ids, rubles) {
  await setPrice(FLAT, 20000);
  await query("UPDATE promo SET spent = total - $1", [rubles]);
  const people = await crowd(ids);
  const codes = [];
  for (const id of ids) codes.push(await inviteFrom(1, id));
  const replies = await atOnce(() => people.map((one, i) => book(one, FLAT, codes[i])));
  return { people, replies, gifts: replies.filter(({ body }) => body?.gift).length };
}
