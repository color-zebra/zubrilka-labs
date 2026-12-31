// Один день «Ключа», в конце урока 5-6: сорок гостей, и ломается всё, что ломалось в шести уроках. Вечером — сверка двух книг и писем.
// День идёт секунд пятнадцать. Проверка чинит чужие системы сама, поэтому после дня можно смотреть lab books и lab mail.
import { query } from "./db.mjs";
import { ask, get, keeper, post } from "./http.mjs";
import { until } from "./measure.mjs";
import {
  age, book, BOOKING, bookingOf, bookingTurns, eventAbout, goPay, money, ok, postOffice, pressPay, serviceBook, service, setMail, settle, tell,
} from "./shop.mjs";
import { putFile, storage, upload } from "./storage.mjs";
import { sleep } from "./world.mjs";

const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
const mailOf = (guest) => `guest${guest}@example.com`;
const kopecks = (list) => list.reduce((sum, { amount }) => sum + Math.round(Number(amount) * 100), 0);
const NEWS = "Лето на море, скидка 10 %";
const today = () => new Date(Date.now() + 3 * 3_600_000).toISOString().slice(0, 10);

/** Прожить день. say печатает, что происходит. Возвращает, что не сошлось: пусто — всё на месте. */
export async function day(say = () => {}) {
  /** Чем день должен кончиться для гостя: { guest, booking, lesson, story, status, back, letters }. back — сколько вернуть, копейки. */
  const people = [];
  const expect = (guest, booking, lesson, story, more = {}) => people.push({ guest, booking, lesson, story, status: "confirmed", back: 0, letters: 1, ...more });

  say("Утро. Восемь гостей бронируют и платят, всё работает.");
  await Promise.all(range(1, 8).map(async (guest) => {
    const { booking, serviceId } = await goPay(guest, guest);
    await settle(serviceId);
    expect(guest, booking, "5-1", "забронировал и заплатил");
  }));

  say("Платёжный сервис присылает каждое сообщение дважды, потом — раньше, чем ответит на просьбу.");
  await service("set", { mode: "дважды" });
  await Promise.all(range(9, 12).map(async (guest) => {
    const { booking, serviceId } = await goPay(guest, guest);
    await settle(serviceId);
    expect(guest, booking, "5-2", "заплатил, а сообщение пришло дважды");
  }));
  await service("set", { mode: "раньше" });
  await Promise.all(range(13, 16).map(async (guest) => {
    const { booking } = await goPay(guest, guest);
    expect(guest, booking, "5-2", "заплатил, а сообщение обогнало ответ сервиса");
  }));

  say("Сервис заводит платежи, а ответить не успевает. Гости нажимают «Оплатить» ещё раз.");
  await service("set", { mode: "поздно" });
  const again = await Promise.all(range(17, 20).map((guest) => book(guest, guest)));
  await Promise.all(again.map((booking) => pressPay(booking)));
  await service("set", { mode: "отвечает" });
  await Promise.all(again.map(async (booking) => {
    const reply = await pressPay(booking);
    if (ok(reply)) await settle(reply.body.page.split("/").at(-1));
    expect(booking.guest, booking, "5-2", "нажал «Оплатить» дважды: в первый раз ответ потерялся");
  }));

  say("Пять гостей платят, а сообщения об этом не доходят.");
  await service("set", { mode: "молчит" });
  const unheard = await Promise.all(range(21, 25).map(async (guest) => {
    const { booking, serviceId } = await goPay(guest, guest);
    await settle(serviceId);
    expect(guest, booking, "5-3", "заплатил, а сообщение не дошло");
    return booking.id;
  }));
  await service("set", { mode: "отвечает" });
  await age(5, unheard);

  say("Кто-то присылает поддельное «оплачено». Трое бронируют и не платят. Проходит час.");
  const forged = await goPay(26, 26);
  await tell(eventAbout(forged), { header: "" });
  expect(26, forged.booking, "5-1", "не платил, об оплате пришло поддельное сообщение", { status: "cancelled", letters: 0 });
  const lazy = await book(27, 27);
  const gone = await goPay(28, 28);
  for (const [guest, booking] of [[27, lazy], [28, gone.booking]]) expect(guest, booking, "5-3", "забронировал и не заплатил", { status: "cancelled", letters: 0 });
  const [lateFree, lateTaken] = [await goPay(29, 29), await goPay(30, 30)];
  const hour = [forged.booking, lazy, gone.booking, lateFree.booking, lateTaken.booking].map(({ id }) => id);
  await age(61, hour);
  await Promise.all(hour.map((id) => bookingTurns(id, "cancelled", 6000)));

  say("Деньги приходят, когда бронь уже снята. У одного даты свободны, у другого на них уже новый гость.");
  await settle(lateFree.serviceId);
  expect(29, lateFree.booking, "5-3", "заплатил через час, даты были свободны");
  const next = await post("/bookings", { flatId: 30, day: "2033-07-04", nights: 3 }, { headers: { "x-guest": "41" } });
  if (ok(next)) {
    const paid = await pressPay({ ...next.body, guest: 41 });
    if (ok(paid)) await settle(paid.body.page.split("/").at(-1));
    expect(41, next.body, "5-1", "занял освободившиеся даты и заплатил");
  }
  await settle(lateTaken.serviceId);
  expect(30, lateTaken.booking, "5-3", "заплатил через час, а даты уже заняты", { status: "cancelled", letters: 0, back: lateTaken.booking.total });

  say("В четырёх квартирах нет горячей воды. Поддержка возвращает половину и нажимает на кнопку дважды.");
  const cold = await Promise.all(range(31, 34).map((guest) => goPay(guest, guest)));
  await Promise.all(cold.map(({ serviceId }) => settle(serviceId)));
  await Promise.all(cold.map(({ booking }) => bookingTurns(booking.id, "confirmed")));
  await service("set", { refundPlan: ["поздно", "отвечает", "поздно"] });
  await Promise.all(cold.map(async ({ booking }, i) => {
    const half = Math.floor(booking.total / 200) * 100;
    const form = (await get(`/bookings/${booking.id}/refund-form`)).body?.id;
    const press = () => post("/refunds", { id: form, bookingId: booking.id, amount: half, way: "service", reason: "нет горячей воды" });
    await Promise.all([press(), press()]);
    expect(31 + i, booking, "5-4", "просил вернуть половину", { back: half });
  }));

  say("Хозяйка загружает фото квартиры и вместе с ним — переименованную программу.");
  const picture = Buffer.concat([Buffer.from("ffd8ffe000104a464946", "hex"), Buffer.alloc(3000, "d")]);
  await putFile("inspections/7/kitchen", picture);
  await query("INSERT INTO inspection_photos (booking_id, key) VALUES (7, 'inspections/7/kitchen') ON CONFLICT DO NOTHING");
  for (const bytes of [picture, Buffer.from("MZ this is a program, not a picture at all")]) {
    const link = await post("/flats/1/photos", { name: "IMG_0001.jpg", type: "image/jpeg", size: bytes.length });
    if (!ok(link)) continue;
    await upload(link.body.url, bytes);
    await post(`/photos/${link.body.id}/ready`, {});
  }

  say("Почта сломалась, у одного гостя нет ящика, у другого он полон. Исполнителя убили посреди дела.");
  await setMail({ mode: "отказывает", bounces: { [mailOf(36)]: "нет ящика", [mailOf(37)]: "ящик полон" } });
  const evening = await Promise.all(range(35, 40).map((guest) => goPay(guest, guest)));
  await Promise.all(evening.map(({ serviceId }) => settle(serviceId, "succeeded", true)));
  evening.forEach(({ booking }, i) => expect(35 + i, booking, "5-6", i === 1 ? "заплатил, а его почтового ящика нет" : i === 2 ? "заплатил, а его почтовый ящик полон" : "заплатил, когда почта не работала", { letters: i === 1 ? 0 : 1 }));
  await sleep(700);
  await keeper("POST /workers/kill?n=1");
  await query("SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = current_database() AND application_name = 'worker'");
  await setMail({ mode: "отвечает" });

  say("Злата запускает рассылку. Пока она идёт, гость номер 5 отписывается.");
  await keeper("POST /workers?count=0");
  await post("/news", { subject: NEWS, text: "Осталось двенадцать квартир с видом на море." });
  const [news] = await query("SELECT token FROM letters WHERE kind = 'news' AND email = $1", [mailOf(5)]);
  if (news) await ask("POST", `/u/${news.token}`, { body: Buffer.from("List-Unsubscribe=One-Click"), headers: { "content-type": "application/x-www-form-urlencoded" } });
  await keeper("POST /workers?count=1");
  await sleep(2500);
  await setMail({ bounces: { [mailOf(36)]: "нет ящика" } });

  say("Вечер. Ждём, пока сервер доделает дела, и сверяем две книги.\n");
  await until(async () => {
    const [{ left }] = await query("SELECT (SELECT count(*) FROM jobs WHERE state = 'waiting') + (SELECT count(*) FROM payment_events WHERE done = false) AS left");
    return Number(left) === 0;
  }, 20_000);
  await sleep(500);

  const wrong = [];
  const { payments, refunds } = await serviceBook();
  const { letters } = await postOffice();
  for (const { guest, booking, lesson, story, status, back, letters: wanted } of people.sort((a, b) => a.guest - b.guest)) {
    const tell = (what) => wrong.push(`  Гость ${guest} ${story}. ${what} Это урок ${lesson}.`);
    const now = await bookingOf(booking.id);
    if (now.status !== status) {
      tell(`Бронь «${BOOKING[now.status]}», а ждали «${BOOKING[status]}».`);
      continue;
    }
    const ours = await query("SELECT id FROM payments WHERE booking_id = $1", [booking.id]);
    const theirs = payments.filter(({ order, status: state }) => state === "succeeded" && ours.some(({ id }) => id === order));
    const returned = kopecks(refunds.filter(({ payment, status: state }) => state === "succeeded" && theirs.some(({ id }) => id === payment)));
    if (theirs.length > 1) tell(`Платежей у сервиса ${theirs.length}, а бронь одна.`);
    if (returned !== back) tell(`Вернули ${money(returned)}, а ждали ${money(back)}.`);
    const got = letters.filter(({ to, subject }) => to === mailOf(guest) && subject === `Бронь ${booking.id} подтверждена`).length;
    if (got !== wanted) wrong.push(`  Гость ${guest} ${story}. Писем о брони ${got}, а ждали ${wanted}. Это урок 5-6.`);
  }
  const readers = (await query("SELECT id FROM guests WHERE news ORDER BY id")).map(({ id }) => id);
  const newsTo = (guest) => letters.filter(({ to, subject }) => to === mailOf(guest) && subject === NEWS).length;
  if (newsTo(5)) wrong.push("  Гость 5 отписался, пока рассылка шла, и всё равно её получил. Это урок 5-6.");
  const waiting = readers.filter((guest) => guest !== 5);
  const missed = waiting.filter((guest) => newsTo(guest) !== 1);
  if (missed.length) wrong.push(`  Рассылку ждут гостей: ${waiting.length}. По одному письму получили ${waiting.length - missed.length}, а, например, гость ${missed[0]} получил писем: ${newsTo(missed[0])}. Это урок 5-6.`);

  const shown = (await get("/flats/1/photos")).body;
  if (shown?.length !== 1) wrong.push(`  Хозяйка загрузила фото и программу. Гости видят файлов: ${shown?.length ?? 0}, а ждали одно фото. Это урок 5-5.`);
  await post("/photos/sweep", { now: Date.now() + 72 * 3_600_000, remove: "yes" });
  if (!(await storage.find("inspections/7/kitchen"))) wrong.push("  Уборка удалила фото из «Осмотра». Это урок 5-5.");

  const check = await post(`/books/${today()}`, {});
  const differences = check.body?.differences;
  if (!ok(check) || differences?.length) wrong.push(`  Утренняя сверка нашла расхождений: ${differences?.length ?? "не ответила"}. Это уроки 5-3 и 5-4. Посмотрите lab books.`);

  const [our] = await query("SELECT (SELECT coalesce(sum(amount), 0) FROM payments WHERE status = 'succeeded') AS paid, (SELECT coalesce(sum(amount), 0) FROM refunds WHERE status = 'done' AND way = 'service') AS back");
  const paid = kopecks(payments.filter(({ status }) => status === "succeeded"));
  const back = kopecks(refunds.filter(({ status }) => status === "succeeded"));
  const line = (name, plus, minus) => say(`  ${name.padEnd(15)} заплатили ${money(plus)}, вернули ${money(minus)}, осталось ${money(plus - minus)}`);
  line("Наша книга:", Number(our.paid), Number(our.back));
  line("Книга сервиса:", paid, back);
  say(`  ${"Письма:".padEnd(15)} о бронях ${letters.filter(({ subject }) => subject.startsWith("Бронь")).length}, о возвратах ${letters.filter(({ subject }) => subject.startsWith("Возвращаем")).length}, рассылка ${letters.filter(({ subject }) => subject === NEWS).length}`);
  if (Number(our.paid) !== paid || Number(our.back) !== back) wrong.push("  Две книги не сошлись. Это уроки 5-3 и 5-4. Посмотрите lab books.");
  return wrong;
}
