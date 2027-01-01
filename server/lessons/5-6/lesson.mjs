import { day } from "../../cli/day.mjs";
import { query } from "../../cli/db.mjs";
import { whileFailing } from "../../cli/design.mjs";
import { ask, get, keeper, post } from "../../cli/http.mjs";
import { until } from "../../cli/measure.mjs";
import { bookingOf, bookingTurns, eventAbout, goPay, lettersTo, ok, postOffice, putWaiting, said, setMail, settle, tell } from "../../cli/shop.mjs";
import { sleep } from "../../cli/world.mjs";
import { swap } from "../swap.mjs";

const mailOf = (guest) => `guest${guest}@example.com`;
const booked = async (guest) => (await lettersTo(guest)).filter(({ subject }) => subject.startsWith("Бронь"));
const NEWS = { subject: "Лето на море, скидка 10 %", text: "Осталось двенадцать квартир с видом на море." };
const news = async (guest) => (await lettersTo(guest)).filter(({ subject }) => subject === NEWS.subject);
const idle = (ms) => until(async () => (await query("SELECT 1 FROM jobs WHERE state = 'waiting'")).length === 0, ms);
/** Кнопка в почтовой программе: запрос шлёт она сама, без входа и без браузера. */
const oneClick = (token) => ask("POST", `/u/${token}`, { body: Buffer.from("List-Unsubscribe=One-Click"), headers: { "content-type": "application/x-www-form-urlencoded", "x-guest": "60" } });
/** Исполнителя убили: он ничего не успел записать. */
async function killWorker() {
  await keeper("POST /workers/kill?n=1");
  await query("SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = current_database() AND application_name = 'worker'");
}

export default {
  title: "Письмо гостю",
  /** Последняя проверка практикума, lab day. Самопроверка гоняет её на решённых заданиях. */
  finale: () => day(),
  tasks: [
    {
      file: "letters/write-booked.ts",
      async probe() {
        // Честный: сорок броней, у каждого из двадцати гостей по две. Сорок писем, каждое своему.
        const crowd = [...(await putWaiting(20)), ...(await putWaiting(20, 60))];
        await Promise.all(crowd.map((one) => tell(eventAbout(one))));
        await until(async () => (await postOffice()).letters.length >= crowd.length, 10_000);
        await sleep(500);
        const { letters } = await postOffice();
        const rows = await query("SELECT b.id, g.email FROM bookings b JOIN guests g ON g.id = b.guest_id WHERE b.id = ANY($1)", [crowd.map(({ booking }) => booking.id)]);
        if (!letters.length) return ["  Подтвердили сорок броней. Почта работает, а писем ушло 0."];
        for (const { id, email } of rows) {
          const mine = letters.filter(({ subject }) => subject === `Бронь ${id} подтверждена`);
          if (mine.length !== 1) return [`  Подтвердили сорок броней: у каждого из двадцати гостей их по две. О брони ${id} ушло писем: ${mine.length}. Ждали одно.`];
          if (mine[0].to !== email) return [`  Письмо о брони ${id} ушло на ${mine[0].to}, а бронировал ${email}.`];
        }

        // Почта приняла письмо, а ответить не успела: исполнителя убили.
        await setMail({ mode: "поздно" });
        const cut = await goPay(31, 31);
        await settle(cut.serviceId);
        await until(async () => (await booked(31)).length > 0, 5000, 20);
        await killWorker();
        await setMail({ mode: "отвечает" });
        await keeper("POST /workers?count=1");
        await bookingTurns(cut.booking.id, "confirmed");
        // Взятое задание освобождается через две секунды.
        await sleep(4000);
        const twice = (await booked(31)).length;
        if (twice !== 1) return [`  Почта приняла письмо, и в этот миг исполнителя убили. Новый исполнитель взялся за то же дело, и гость получил писем: ${twice}. Ждали одно.`];

        // Почта сломалась, потом починилась.
        await setMail({ mode: "отказывает" });
        const patient = await goPay(32, 32);
        await settle(patient.serviceId);
        if (!(await bookingTurns(patient.booking.id, "confirmed", 3000))) return ["  Почта сломалась, и из-за этого не подтверждается бронь, за которую гость заплатил. Письмо подождёт, а бронь ждать не должна."];
        await sleep(500);
        await setMail({ mode: "отвечает" });
        if (!(await until(async () => (await booked(32)).length > 0, 6000))) return ["  Почта была сломана несколько секунд и снова работает. А письмо о брони, подтверждённой в это время, так и не ушло."];

        // Бронь не записалась: база отказала в самом конце.
        const [ghost] = await putWaiting(1, 32);
        await whileFailing({ table: "bookings", event: "UPDATE", when: `NEW.id = ${ghost.booking.id}`, deferred: true }, async () => {
          await tell(eventAbout(ghost));
          await sleep(1500);
        });
        const early = (await postOffice()).letters.filter(({ subject }) => subject === `Бронь ${ghost.booking.id} подтверждена`).length;
        if (early) return ["  База не приняла подтверждение брони, запись отменилась. А письмо «Бронь подтверждена» гостю уже ушло."];
        await bookingTurns(ghost.booking.id, "confirmed");
        const right = async () => (await postOffice()).letters.filter(({ subject }) => subject === `Бронь ${ghost.booking.id} подтверждена`).length;
        await until(async () => (await right()) > 0, 5000);
        const { status } = await bookingOf(ghost.booking.id);
        return [status === "confirmed" && (await right()) === 1 ? null : `  База отказала, потом снова заработала. Бронь ${status === "confirmed" ? "подтверждена" : "не подтверждена"}, писем о ней ${await right()}. Ждали одно.`];
      },
      right: [
        // Ключ — из повода письма, а не из номера строки.
        swap(["`letter-${letter.id}`", "`${letter.kind}-${letter.about}-${letter.email}`"]),
      ],
      wrong: [
        // Отправляют прямо здесь, только с ключом.
        swap(["  const letter = await new LettersTable(tx).insert({ kind: 'booked', about: String(bookingId), ...text });\n  if (letter) await new JobsTable(tx).add('letter', { letterId: letter.id });", "  const { mail } = await import('../mail/index.ts');\n  await mail.send(toMail({ kind: 'booked', token: null, ...text }), `booking-${bookingId}`);"], ["import { bookedText } from", "import { bookedText, toMail } from"]),
        // Письмо записали отдельно от брони.
        swap(["  const letter = await new LettersTable(tx).insert({ kind: 'booked', about: String(bookingId), ...text });\n  if (letter) await new JobsTable(tx).add('letter', { letterId: letter.id });", "  const { transaction } = await import('../db/index.ts');\n  await transaction(async (other) => {\n    const letter = await new LettersTable(other).insert({ kind: 'booked', about: String(bookingId), ...text });\n    if (letter) await new JobsTable(other).add('letter', { letterId: letter.id });\n  });"]),
        // Новый ключ на каждую попытку.
        swap(["`letter-${letter.id}`", "`letter-${letter.id}-${Date.now()}`"]),
        // Ключа нет.
        swap(["toMail(letter), `letter-${letter.id}`", "toMail(letter)"]),
        // Ключ один на человека: вторая бронь останется без письма.
        swap(["`letter-${letter.id}`", "letter.email"]),
        // Отметили «ушло» раньше, чем отправили.
        swap(["  // Почта не ответила", "  await transaction((tx) => new LettersTable(tx).finish(letter.id, 'sent'));\n  // Почта не ответила"]),
        // Ошибку проглотили.
        swap(["`letter-${letter.id}`);", "`letter-${letter.id}`).catch(() => {});"]),
        // Письмо записали, а дела для исполнителя нет.
        swap(["  if (letter) await new JobsTable(tx).add('letter', { letterId: letter.id });\n", ""]),
      ],
    },
    {
      file: "news/unsubscribe.ts",
      async probe() {
        const start = async () => {
          const reply = await post("/news", NEWS);
          return ok(reply) ? null : `  Злата запускает рассылку, а сервер отвечает ${said(reply)}.`;
        };
        const failed = await start();
        if (failed) return [failed];
        await until(async () => (await news(30)).length > 0, 8000);
        const [letter] = await news(5);
        if (!letter) return ["  Злата запустила рассылку, а гость, который на неё согласился, письма не получил."];

        // Кнопку рисует почтовая программа, и для этого ей нужны две строки.
        const header = (name) => Object.entries(letter.headers ?? {}).find(([key]) => key.toLowerCase() === name)?.[1] ?? "";
        const address = /^<http:\/\/localhost:54400\/u\/([^>/]+)>$/.exec(header("list-unsubscribe"))?.[1];
        if (!address) return [`  Почтовая программа ищет в письме строку List-Unsubscribe с адресом отписки в угловых скобках. ${header("list-unsubscribe") ? `А там: «${header("list-unsubscribe")}».` : "Её нет, и кнопки «Отписаться» человек не увидит. Увидит «Это спам»."}`];
        if (header("list-unsubscribe-post") !== "List-Unsubscribe=One-Click") return ["  Адрес отписки в письме есть, а строки List-Unsubscribe-Post нет. Без неё почтовая программа не знает, что можно отписать в один клик."];
        const tokenOf = async (guest) => (await news(guest))[0]?.text.match(/\/u\/([\w-]+)/)?.[1];
        const stopped = async (guest) => (await query("SELECT kind FROM do_not_mail WHERE email = $1", [mailOf(guest)])).map(({ kind }) => kind);

        // Ссылку открывает программа, которая проверяет письма на вирусы.
        const opened = await get(`/u/${address}`, { headers: { "x-guest": "60" } });
        if ((await stopped(5)).length) return ["  Почта на работе проверила ссылки в письме: просто открыла каждую. Человек ничего не нажимал, а его отписали."];
        if (!ok(opened)) return [`  Человек открыл ссылку «Больше не присылать», а сервер отвечает ${said(opened)}. Входить он не должен: ссылка пришла ему в письме.`];
        if (!/<form[^>]*method=["']?post/i.test(String(opened.body))) return ["  Человек открыл ссылку «Больше не присылать», а на странице нет кнопки, которая отправит POST. Отписаться нечем."];

        // Чужую ссылку подбирают.
        for (let id = 1; id <= 30; id += 1) await oneClick(id);
        await oneClick("nobody");
        const victims = (await query("SELECT count(*)::integer AS n FROM do_not_mail"))[0].n;
        if (victims) return [`  Посторонний перебрал ссылки /u/1, /u/2, /u/3… и отписал чужих людей: ${victims}. Конец ссылки не должен угадываться.`];
        const tokens = await Promise.all([1, 2, 3, 4].map(tokenOf));
        if (new Set(tokens).size !== 4 || tokens.some((token) => !token || token.length < 16)) return [`  Ссылки соседних писем кончаются так: ${tokens.join(", ")}. Их слишком легко угадать: нужна длинная случайная строка, у каждого своя.`];

        // Человек нажал. И ещё раз.
        for (const time of ["", " второй раз"]) {
          const pressed = await oneClick(address);
          if (!ok(pressed)) return [`  Человек нажал «Отписаться»${time} прямо в почтовой программе, а сервер отвечает ${said(pressed)}. Программа увидит отказ, а человек нажмёт «Это спам».`];
        }
        const kinds = await stopped(5);
        if (!kinds.length) return ["  Человек нажал «Отписаться», сервер ответил 200, а в списке do_not_mail его нет."];
        if (kinds.includes("all")) return ["  Человек отписался от рассылки, а его внесли в список с пометкой all: теперь он не получит и письма о своей брони."];
        const again = await start();
        if (again) return [again];
        await until(async () => (await news(30)).length > 1, 8000);
        if ((await news(5)).length > 1) return ["  Человек отписался, а следующая рассылка ему всё равно пришла."];
        if ((await news(6)).length !== 2) return [`  Отписался один гость, а другой, который рассылку ждёт, получил писем: ${(await news(6)).length}. Ждали два.`];
        const guest = await goPay(5, 5);
        await settle(guest.serviceId);
        return [(await until(async () => (await booked(5)).length === 1, 6000)) ? null : "  Человек отписался от рассылки, потом забронировал квартиру и заплатил. Письма о брони он не получил."];
      },
      right: [
        // Случайная строка другого вида.
        swap(["randomBytes(16).toString('hex')", "crypto.randomUUID()"], ["import { randomBytes } from 'node:crypto';\n\n", ""]),
      ],
      wrong: [
        // Отписывают по открытию.
        swap(["  const email = await emailOf(tx, token);\n  return page(", "  const email = await emailOf(tx, token);\n  await new StopList(tx).add(email, 'news', 'отписался');\n  return page("]),
        // Просят войти.
        swap(["  await new StopList(tx).add(await emailOf(tx, token), 'news', 'отписался');", "  const { rows: [guest] } = await tx.query('SELECT email FROM guests WHERE id = $1', [whoCame(_request)]);\n  if (guest?.email !== await emailOf(tx, token)) throw new Refusal(401, 'Войдите, чтобы отписаться');\n  await new StopList(tx).add(guest.email, 'news', 'отписался');"]),
        // Конец ссылки — номер гостя.
        swap(["randomBytes(16).toString('hex')", "String(guest.id)"], ["VALUES ($1, $2)'", "VALUES ($1, $2) ON CONFLICT DO NOTHING'"]),
        // Номер спрятали в base64.
        swap(["randomBytes(16).toString('hex')", "Buffer.from(`g${guest.id}`).toString('base64url')"], ["VALUES ($1, $2)'", "VALUES ($1, $2) ON CONFLICT DO NOTHING'"]),
        // Отписали от всего.
        swap(["'news', 'отписался'", "'all', 'отписался'"]),
        // Кнопку в почтовой программе не нарисуют.
        swap(["  'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',\n", ""]),
        // На странице — ссылка вместо кнопки.
        swap(["<form method=\"post\"><button class=\"main\">Больше не присылать</button></form>", "<a href=\"?yes\">Больше не присылать</a>"]),
        // Второе нажатие — ошибка.
        swap(["  await new StopList(tx).add(await emailOf(tx, token), 'news', 'отписался');", "  await tx.query(\"INSERT INTO do_not_mail (email, kind, reason) VALUES ($1, 'news', 'отписался')\", [await emailOf(tx, token)]);"]),
      ],
    },
    {
      file: "letters/send-letter.ts",
      async probe() {
        const callsTo = async (guest) => (await postOffice()).calls.filter(({ to }) => to === mailOf(guest)).length;
        // Рассылку составили, и пока она идёт, человек отписался.
        await setMail({ bounces: { [mailOf(7)]: "нет ящика", [mailOf(8)]: "ящик полон" } });
        await keeper("POST /workers?count=0");
        const started = await post("/news", NEWS);
        if (!ok(started)) return [`  Злата запускает рассылку, а сервер отвечает ${said(started)}.`];
        const [{ token }] = await query("SELECT token FROM letters WHERE kind = 'news' AND email = $1", [mailOf(25)]);
        await oneClick(token);
        await keeper("POST /workers?count=1");
        const calm = [1, 2, 3, 10, 24, 26, 30];
        const all = await until(async () => (await Promise.all(calm.map(news))).every((list) => list.length === 1), 12_000);
        if (!all) return ["  Рассылка запущена, а гости, которые её ждут, писем не получили."];
        if ((await news(25)).length) return ["  Рассылка на тридцать человек идёт. Гость номер 25 отписался, когда его письмо ещё стояло в очереди, и всё равно его получил. Он нажмёт «Это спам»."];

        // Ящика нет: больше туда не пишем ничего, даже о брони.
        await until(async () => (await callsTo(7)) > 0, 3000);
        await sleep(2500);
        const tries = await callsTo(7);
        if (tries > 1) return [`  Почта ответила: такого ящика нет. А сервер пишет туда снова и снова, писем уже: ${tries}. Кто раз за разом пишет на несуществующие адреса, похож на того, кто купил чужую базу.`];
        const lost = await goPay(7, 7);
        await settle(lost.serviceId);
        if (!(await bookingTurns(lost.booking.id, "confirmed"))) return ["  У гостя неверный адрес почты, и из-за этого не подтверждается бронь, за которую он заплатил."];
        await sleep(1500);
        if ((await callsTo(7)) > tries) return ["  Почта уже отвечала, что такого ящика нет. Гость забронировал, и сервер снова пишет на тот же адрес."];
        const page = String((await get(`/booking/${lost.booking.id}`)).body);
        if (!page.includes("Письмо не дошло")) return ["  Письмо о брони слать некуда: ящика нет. А на странице брони об этом ни слова. Письмо надо отметить refused: страница увидит это и попросит проверить адрес."];

        // Ящик был полон, потом его разобрали.
        if ((await query("SELECT 1 FROM do_not_mail WHERE email = $1", [mailOf(8)])).length) return ["  Почта ответила: ящик переполнен, попробуйте позже. А человека внесли в список «больше не писать». Адрес живой, завтра он разберёт почту."];
        await setMail({ bounces: {} });
        if (!(await until(async () => (await news(8)).length === 1, 8000))) return ["  Ящик был полон, человек его разобрал. А письмо, которое не поместилось, так и не пришло."];

        // Отписавшемуся письма о брони приходят по-прежнему.
        const guest = await goPay(25, 25);
        await settle(guest.serviceId);
        if (!(await until(async () => (await booked(25)).length === 1, 6000))) return ["  Гость отписался от рассылки, потом забронировал и заплатил. Письма о брони нет: его посчитали рассылкой."];
        await idle(4000);
        const extra = [];
        for (const one of [...calm, 8]) if ((await news(one)).length !== 1) extra.push(one);
        return [extra.length ? `  Рассылка одна, а гость ${extra[0]} получил писем: ${(await news(extra[0])).length}.` : null];
      },
      right: [
        // Сначала спрашивают почту, а в список смотрят отдельным запросом.
        swap(["  const { letter, stopped } = await transaction(async (tx) => {\n    const found = await new LettersTable(tx).find(letterId);\n    return { letter: found, stopped: found && await new StopList(tx).has(found.email, found.kind) };\n  });\n  if (letter?.status !== 'waiting') return;\n", "  const letter = await transaction((tx) => new LettersTable(tx).find(letterId));\n  if (letter?.status !== 'waiting') return;\n  const stopped = await transaction((tx) => new StopList(tx).has(letter.email, letter.kind));\n"]),
      ],
      wrong: [
        // Список проверили один раз, когда составляли рассылку.
        swap(["stopped: found && await new StopList(tx).has(found.email, found.kind)", "stopped: false"]),
        // Временный отказ сочли вечным.
        swap(["  if (verdict === 'box-full') throw new Error('Ящик переполнен, попробуем позже');\n", ""], ["verdict === 'no-box'", "verdict !== 'accepted'"]),
        // Полный ящик: отметили и забыли.
        swap(["  if (verdict === 'box-full') throw new Error('Ящик переполнен, попробуем позже');\n", ""]),
        // Вечный отказ сочли временным.
        swap(["verdict === 'box-full')", "verdict === 'box-full' || verdict === 'no-box')"]),
        // Ящика нет, а в список не внесли.
        swap(["    if (verdict === 'no-box') await new StopList(tx).add(letter.email, 'all', 'такого ящика нет');\n", ""]),
        // Внесли, но только для рассылок.
        swap(["letter.email, 'all', 'такого", "letter.email, 'news', 'такого"]),
        // Отписался от рассылки — не пишем и о брони.
        swap(["has(found.email, found.kind)", "has(found.email, 'news')"]),
        // Не ушло, а отметили «ушло».
        swap(["verdict === 'accepted' ? 'sent' : 'refused'", "'sent'"]),
      ],
    },
  ],
};
