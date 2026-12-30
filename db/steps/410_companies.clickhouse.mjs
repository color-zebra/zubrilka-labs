// «Ключ для компаний», декабрь 2029 — март 2030: кто оставил запрос, кто подписал договор, кто и сколько бронировал,
// что записали события раздела. Плюс расписание по дням для обычных гостей: сколько открыли форму и сколько забронировали.
//
// Числа курса «Продуктовая аналитика» заданы здесь явно. «Случайность» — из хеша, поэтому данные у всех одинаковые.
import { createHash } from "node:crypto";

const DAY = 86_400;
const hash = (...keys) => createHash("sha256").update(keys.join("|")).digest().readUInt32BE(0);
const pick = (list, ...keys) => list[hash(...keys) % list.length];
const sum = (list) => list.reduce((a, b) => a + b, 0);
/** Секунды от 1970 года для московского времени. */
const msk = (date, seconds = 0) => Date.parse(`${date}T00:00:00+03:00`) / 1000 + seconds;
const dateOf = (at) => new Date((at + 3 * 3600) * 1000).toISOString().slice(0, 10);
const addDays = (date, days) => dateOf(msk(date) + days * DAY);
const dayOf = (month, day) => `${month}-${String(day).padStart(2, "0")}`;

function ensure(condition, message) {
  if (!condition) throw new Error(`Данные практикума не сошлись: ${message}`);
}

/** Поделить total на целые части по весам: сумма точная, каждая часть не меньше least. */
function share(total, weights, least = 0) {
  const free = total - least * weights.length;
  const all = sum(weights);
  const exact = weights.map((weight) => (free * weight) / all);
  const parts = exact.map(Math.floor);
  const order = exact.map((value, i) => [value - parts[i], i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (let i = 0; i < free - sum(exact.map(Math.floor)); i++) parts[order[i][1]] += 1;
  return parts.map((part) => part + least);
}

// ---------- Компании

const MONTHS = ["2029-09", "2029-10", "2029-11", "2029-12", "2030-01", "2030-02", "2030-03"];
const DAYS_IN = [30, 31, 30, 31, 31, 28, 31];
const [DEC, JAN, FEB, MAR] = [3, 4, 5, 6];
const OPORA = 0;
const LINZA = 15;
const EMPTY = 39; // единственная бронь отменена до заезда

/** Сорок подключённых: месяц первой брони и месяц запроса. */
const cohortOf = (i) => (i < 6 ? DEC : i < 15 ? JAN : i < 27 ? FEB : MAR);
const requestMonthOf = (i) => (i < 11 ? DEC : i < 15 ? JAN : i === LINZA ? DEC : i < 25 ? JAN : i < 27 ? FEB : i < 30 ? JAN : i < 38 ? FEB : MAR);
/** Когда компания, уже начав, пропускала месяц. */
const SKIPS = { 5: [FEB, MAR], 10: [MAR], 11: [MAR], 12: [MAR], 13: [FEB], 14: [FEB], 24: [MAR], 25: [MAR], 26: [MAR] };
const isActive = (i, month) => month >= cohortOf(i) && !SKIPS[i]?.includes(month);
const ADVISED = new Set([0, 1, 2, 6, 7, 8, 15, 16, 17, 18, 19, 28, 31, 33, 36]);

/** Ночи людей сорока компаний по месяцам, сентябрь — март. */
function nightsOfConnected() {
  const totals = [680, 640, 600, 1000, 1300, 1800, 2400];
  const march = Array(40).fill(null);
  Object.assign(march, { [OPORA]: 600, [LINZA]: 140, [EMPTY]: 0 });
  // Шесть компаний, которые бронируют с зимы, и семь, которые в марте мимо раздела.
  Object.assign(march, { 1: 60, 2: 50, 3: 45, 4: 40, 6: 32, 7: 30 }, { 5: 15, 10: 12, 11: 10, 12: 8, 24: 6, 25: 5, 26: 3 });
  const rest = [124, 114, 100, 95, 90, 85, 80, 75, 65, 60, 55, 50, 45, 40, 36, 35, 30, 28, 26, 25, 24, 24, 20, 18];
  const places = march.flatMap((value, i) => (value === null ? [i] : [])).sort((a, b) => hash(a, "март") - hash(b, "март"));
  ensure(places.length === rest.length, "мартовский ряд");
  places.forEach((i, n) => (march[i] = rest[n]));

  const fixed = {
    [OPORA]: [40, 38, 36, 240, 360, 600, 600],
    [LINZA]: [134, 126, 118, 106, 112, 124, 140],
  };
  const february = { 1: 60, 2: 45, 3: 40, 4: 38, 6: 30, 7: 27 };
  const byMonth = totals.map((total, month) => {
    if (month === MAR) return march;
    const known = Array.from({ length: 40 }, (_, i) => fixed[i]?.[month] ?? (month === FEB ? february[i] : undefined));
    const open = known.flatMap((value, i) => (value === undefined ? [i] : []));
    const weights = open.map((i) => (march[i] + 12) * (month >= cohortOf(i) ? 2.4 : 1) * (0.7 + (hash(i, month) % 60) / 100));
    const parts = share(total - sum(known.filter((value) => value !== undefined)), weights, 2);
    open.forEach((i, n) => (known[i] = parts[n]));
    return known;
  });
  byMonth.forEach((row, month) => ensure(sum(row) === totals[month], `ночи за ${MONTHS[month]}`));
  return byMonth;
}

const spread = (totals, count, salt) =>
  totals.map((total, month) => share(total, Array.from({ length: count }, (_, i) => (4 + (hash(i, salt) % 30)) * (0.7 + (hash(i, month, salt) % 60) / 100))));

const WAITING = [565, 535, 500, 450, 475, 525, 600];
const SIGNED = [225, 215, 200, 180, 190, 210, 240];
const TRADES = ["Монтаж", "Север", "Каркас", "Вектор", "Контур", "Причал", "Маяк", "Гранит", "Ротор", "Берег", "Сфера", "Парус"];

/** id компаний перемешаны: по номеру не видно, кто подключён. */
const companyId = (n) => 1 + ((n * 37) % 98);

function buildCompanies() {
  const companies = [];
  const add = (fields) => companies.push({ ...fields, n: companies.length, id: companyId(companies.length), name: `${TRADES[companies.length % 12]}-${companies.length + 1}` });

  // Когда подписан договор: у первых быстро, у остальных недели через три-четыре, но не позже 45 дней.
  const signDay = (i) => {
    if (i < 6) return `2029-12-${String([3, 7, 11, 14, 18, 20][i]).padStart(2, "0")}`;
    if (i === LINZA) return "2030-01-22";
    if (i < 11) return addDays("2029-12-30", (i - 6) * 3);
    if (i < 15) return addDays("2030-01-21", (i - 11) * 2);
    if (i < 27) return addDays("2030-01-31", (i - 16) * 2);
    return addDays("2030-02-14", Math.floor((i - 27) * 2.5));
  };
  for (let i = 0; i < 40; i++) {
    const signed = signDay(i);
    const month = requestMonthOf(i);
    // Запрос — за две-четыре недели до договора, но в своём месяце; у первой шестёрки ждать было нечего.
    const wanted = addDays(signed, i < 6 ? -Math.min(i, 4) : -(14 + (hash(i, "ждали") % 15)));
    const first = month === DEC ? "2029-12-03" : dayOf(MONTHS[month], 1);
    const last = dayOf(MONTHS[month], DAYS_IN[month]);
    const requested = wanted < first ? first : wanted > last ? last : wanted;
    companies.push({ requested, signed, group: "connected", heard: ADVISED.has(i) ? "посоветовали коллеги" : "нашли сами" });
  }
  // Подписали и не начали: 3, 2, 8 и 5 по месяцам запроса. Ждут договора: 5, 6, 8 и 19.
  [[3, 5], [2, 6], [8, 8], [5, 19]].forEach(([signed, waiting], n) => {
    const month = DEC + n;
    for (let k = 0; k < signed + waiting; k++) {
      const from = month === DEC ? 5 : 1;
      const width = month === MAR && k < signed ? 10 : DAYS_IN[month] - from;
      const requested = dayOf(MONTHS[month], from + (hash(month, k, "запрос") % width));
      const done = k < signed ? addDays(requested, month === MAR ? 12 + (hash(k, "мар") % 7) : 18 + (hash(month, k, "договор") % 25)) : null;
      companies.push({ requested, signed: done > "2030-03-31" ? "2030-03-29" : done, group: k < signed ? "signed" : "waiting", heard: hash(month, k) % 3 ? "нашли сами" : "посоветовали коллеги" });
    }
  });
  // Две компании Кира привела с выставки: договор есть, запроса на сайте не было, списка сотрудников они не присылали.
  companies.push({ requested: null, signed: "2030-02-20", group: "fair", heard: "выставка" }, { requested: null, signed: "2030-03-05", group: "fair", heard: "выставка" });

  const made = companies.splice(0);
  for (const company of made) {
    add({
      ...company,
      requestedAt: company.requested && msk(company.requested, 9 * 3600 + (hash(company.requested, companies.length) % 18_000)),
      signedAt: company.signed && msk(company.signed, 15 * 3600 + (hash(company.signed, companies.length) % 7000)),
    });
  }
  Object.assign(companies[OPORA], { name: "Опора" });
  Object.assign(companies[LINZA], { name: "Линза" });
  ensure(companies.length === 98 && new Set(companies.map(({ id }) => id)).size === 98, "номера компаний");
  return companies;
}

// ---------- Брони компаний

/** Московское время суток для дела в рабочий день. */
const officeTime = (...keys) => 9 * 3600 + (hash("час", ...keys) % (9 * 3600));

/** Цена ночи: у броней разная, а в среднем по месяцу ровно 4250 рублей. */
function setPrices(bookings) {
  const byMonth = Map.groupBy(bookings.filter(({ status }) => status !== "cancelled"), ({ guest, check_in, owner }) => `${owner ?? guest}|${check_in.slice(0, 7)}`);
  for (const list of byMonth.values()) {
    // Пары броней одинаковой длины: одной прибавили, у другой столько же отняли.
    for (const same of Map.groupBy(list, ({ nights }) => nights).values()) {
      same.forEach((booking, i) => {
        const pair = i ^ 1;
        const shift = 50 * (hash(booking.owner, booking.check_in.slice(0, 7), booking.nights, i >> 1) % 25);
        booking.price = 4250 + (pair < same.length ? (i % 2 ? shift : -shift) : 0);
      });
    }
  }
  for (const booking of bookings) booking.price ??= 4250;
}

function buildCompanyBookings(companies, people) {
  const nights = nightsOfConnected();
  const waiting = spread(WAITING, 38, "ждут");
  const signed = spread(SIGNED, 18, "подписали");
  const bookings = [];

  const addOwn = (company, month, total) => {
    let left = total;
    for (let k = 0; left > 0; k++) {
      const size = company.n === OPORA ? Math.min(left, month === 0 ? 20 : 24) : Math.min(left, 2 + (hash(company.n, month, k, "сами") % 4));
      const firstDay = month === 0 ? 11 : 1;
      const checkIn = dayOf(MONTHS[month], firstDay + (hash(company.n, month, k, "заезд") % (DAYS_IN[month] - size + 2 - firstDay)));
      const before = 1 + (hash(company.n, month, k, "заранее") % 6);
      const day = addDays(checkIn, -before) < "2029-09-11" ? "2029-09-11" : addDays(checkIn, -before);
      bookings.push({ owner: company.n, company_id: 0, guest: pick(people.get(company.n), company.n, month, k, "кто"), created: msk(day, officeTime(company.n, month, k, "сам") + 4 * 3600), check_in: checkIn, nights: size, status: "confirmed", device: "компьютер" });
      left -= size;
    }
  };
  /** Бронь через раздел: в день day, на size ночей; месяц у неё один. */
  const addSection = (company, month, day, size, cancelled = false) => {
    const last = DAYS_IN[month];
    const checkInDay = day + 1 + size - 1 <= last ? day + 1 : day;
    bookings.push({ owner: company.n, company_id: company.id, day: dayOf(MONTHS[month], day), check_in: dayOf(MONTHS[month], Math.min(checkInDay, last)), nights: size, status: cancelled ? "cancelled" : "confirmed" });
  };
  /** Разложить ночи компании по её дням; что не влезло до конца месяца, люди бронировали сами. */
  const fill = (company, month, days, total) => {
    const caps = days.map((day) => Math.min(27, DAYS_IN[month] + 1 - day));
    const room = Math.min(total, sum(caps));
    let sizes = share(room, caps, 1).map((size, i) => Math.min(size, caps[i]));
    for (let i = 0, lack = room - sum(sizes); lack > 0; i = (i + 1) % sizes.length) if (sizes[i] < caps[i]) [sizes[i], lack] = [sizes[i] + 1, lack - 1];
    days.forEach((day, i) => addSection(company, month, day, sizes[i]));
    addOwn(company, month, total - room);
  };

  for (const company of companies.slice(0, 40)) {
    for (const [month] of MONTHS.entries()) {
      const total = nights[month][company.n];
      if (!isActive(company.n, month)) addOwn(company, month, total);
      else if (month === MAR) continue;
      else {
        const signedDay = company.signed.slice(0, 7) === MONTHS[month] ? Number(company.signed.slice(8)) : 0;
        if (company.n === OPORA) {
          // Бригады Раи: 24 ночи каждая. В феврале четыре брони бригадиры сделали сами, мимо раздела.
          const count = { [DEC]: 10, [JAN]: 15, [FEB]: 21 }[month];
          for (let k = 0; k < count; k++) addSection(company, month, month === FEB ? 1 + (k % 4) : 3 + (k % 5), 24);
          addOwn(company, month, total - count * 24);
          continue;
        }
        const from = Math.max(1, signedDay);
        const count = Math.min(total, Math.max(1, Math.round(total / 11)));
        const width = Math.max(1, DAYS_IN[month] - 3 - from);
        const days = Array.from({ length: count }, (_, k) => from + Math.floor((width * (k + (hash(company.n, month, k, "день") % 80) / 100)) / count));
        fill(company, month, days, total);
      }
    }
  }

  // Март: 190 броней раздела, из них 40 до 6-го, 36 за неделю 6–12 и 114 после. Восемь потом отменили.
  const slots = [];
  const addSlots = (count, from, to) => {
    const days = Array.from({ length: to - from + 1 }, (_, i) => from + i);
    const parts = share(count, days.map((day) => (new Date(`${dayOf("2030-03", day)}T12:00:00Z`).getUTCDay() % 6 ? 5 : 1)));
    days.forEach((day, i) => slots.push(...Array(parts[i]).fill(day)));
  };
  addSlots(18, 1, 5);
  addSlots(34, 6, 12);
  addSlots(114, 13, 31);
  for (const [day, count] of [[1, 8], [2, 2], [4, 7], [5, 5], [6, 1], [7, 1]]) for (let k = 0; k < count; k++) addSection(companies[OPORA], MAR, day, 24);
  addOwn(companies[OPORA], MAR, 24);

  const active = companies.slice(1, 40).filter(({ n }) => isActive(n, MAR) && n !== EMPTY);
  const startOf = (company) => (company.signed > "2030-02-28" ? Number(company.signed.slice(8)) : 0);
  const counts = share(158, active.map(({ n }) => nights[MAR][n]), 1);
  const extra = new Map([[LINZA, 2], ...active.filter(({ n }) => n !== LINZA && nights[MAR][n] > 60).slice(0, 5).map(({ n }) => [n, 1])]);
  const queue = active.flatMap((company, i) => {
    const count = counts[i] + (extra.get(company.n) ?? 0);
    const from = slots.filter((day) => day <= startOf(company)).length / slots.length;
    return Array.from({ length: count }, (_, k) => ({ company, pos: from + 0.01 + ((1 - from) * (k + 0.2 + (hash(company.n, k, "место") % 60) / 100)) / count }));
  });
  queue.push({ company: companies[EMPTY], pos: 0.8 });
  queue.sort((a, b) => a.pos - b.pos);
  ensure(queue.length === slots.length, `мартовские брони: ${queue.length} на ${slots.length} мест`);
  const daysOf = Map.groupBy(queue.map(({ company }, i) => ({ company, day: slots[i] })), ({ company }) => company.n);
  for (const [n, list] of daysOf) {
    const company = companies[n];
    const days = list.map(({ day }) => day);
    ensure(days.every((day) => day >= startOf(company)), `${company.name}: бронь раньше договора`);
    if (n === EMPTY) {
      addSection(company, MAR, days[0], 3, true);
      continue;
    }
    // Отменённые — последние по счёту, чтобы первая бронь компании осталась настоящей.
    const cancelled = days.splice(days.length - (extra.get(n) ?? 0));
    fill(company, MAR, days, nights[MAR][n]);
    for (const day of cancelled) addSection(company, MAR, day, Math.min(3, 32 - day), true);
  }
  // Ещё по одной отменённой брони зимой, у тех, кто уже бронировал.
  addSection(companies[1], JAN, 20, 4, true);
  for (const n of [2, 6, LINZA]) addSection(companies[n], FEB, 20, 3, true);

  const quiet = companies.filter(({ group }) => group === "waiting");
  const unstarted = companies.filter(({ group }) => group === "signed");
  ensure(quiet.length === 38 && unstarted.length === 18, "ждущие и подписавшие");
  for (const [month] of MONTHS.entries()) {
    quiet.forEach((company, i) => addOwn(company, month, waiting[month][i]));
    unstarted.forEach((company, i) => addOwn(company, month, signed[month][i]));
  }
  setPrices(bookings);
  return bookings;
}

// ---------- События раздела

const FIRST = msk("2030-03-06");
const END = msk("2030-04-01");
const TUESDAY = "2030-03-12";
const isTuesday = (at) => dateOf(at) === TUESDAY;
const STAFF = [900_001, 900_002, 900_003, 900_004, 900_005, 900_006];

function buildSection(companies, people, bookings) {
  const events = [];
  const drafts = [];
  let eventNo = 0;
  const nextId = () => 1 + ((++eventNo * 7919) % 1_000_003);
  const personOf = new Map(companies.flatMap(({ n }) => (people.get(n) ?? []).map((user, k) => [user, { n, k }])));
  const visitorNo = new Map();
  /** Браузер человека: 0 — компьютер, 1 — телефон, 2 — планшет. */
  const browserOf = (user, device) => {
    if (!visitorNo.has(user)) visitorNo.set(user, visitorNo.size + 1);
    return 30_000_000 + visitorNo.get(user) * 10 + device;
  };
  const DEVICES = ["компьютер", "телефон", "планшет"];
  const add = (at, name, visitor, device, fields = {}) => {
    const event = { event_id: nextId(), occurred_at: at, name, visitor_id: visitor, user_id: 0, company_id: 0, draft_id: 0, ref: 0, step: "", device, sent_by: "браузер", version: 1, ...fields };
    events.push(event);
    return event;
  };
  const who = (user) => ({ user_id: user, company_id: companies[personOf.get(user).n].id });

  const section = bookings.filter(({ company_id }) => company_id > 0);
  for (const [i, booking] of section.entries()) booking.no = i;
  const march = section.filter(({ day }) => day >= "2030-03-06").sort((a, b) => a.day.localeCompare(b.day) || a.no - b.no);
  ensure(march.length === 150, `броней с 6 марта: ${march.length}`);
  const week = march.filter(({ day }) => day <= TUESDAY);
  ensure(week.length === 36, `броней за первую неделю: ${week.length}`);

  // Кто бронирует. В «Опоре» — одна Рая, в «Линзе» — инженеры по очереди.
  const anton = people.get(LINZA)[0];
  const antons = week.find(({ owner, day }) => owner === LINZA && day === TUESDAY);
  ensure(antons, "у «Линзы» нет брони во вторник");
  const turn = new Map();
  for (const booking of section.toSorted((a, b) => a.day.localeCompare(b.day) || a.no - b.no)) {
    const list = people.get(booking.owner);
    const k = turn.get(booking.owner) ?? 0;
    turn.set(booking.owner, k + 1);
    booking.guest = booking === antons ? anton : booking.owner === OPORA ? list[0] : list[booking.owner === LINZA ? 1 + (k % (list.length - 1)) : k % Math.min(list.length, 3)];
    // В день договора бронируют после подписи.
    booking.created = Math.max(msk(booking.day, officeTime(booking.no, "раздел")), companies[booking.owner].signedAt + 3600);
  }
  antons.created = msk(TUESDAY, 10 * 3600 + 20 * 60);
  // Ночные брони: по Гринвичу это ещё вчера.
  const first = week.filter(({ day }) => day === "2030-03-06");
  first[0].created = msk("2030-03-06", 3000);
  first[1].created = msk("2030-03-06", 7100);
  march.find(({ day }) => day === "2030-03-13").created = msk("2030-03-13", 4800);
  for (const booking of section.filter(({ status }) => status === "cancelled")) booking.cancelled = Math.min(booking.created + 20_000 + (hash(booking.no) % 40_000), END - 600);

  // Черновики: 240 начатых, 150 дошли до брони. На телефоне почти все остаются на шаге «жильцы».
  const phones = new Set(march.filter((b) => !week.includes(b) && b.owner !== OPORA).toSorted((a, b) => hash(a.no, "телефон") - hash(b.no, "телефон")).slice(0, 20));
  const late = new Set(march.filter((b) => !phones.has(b) && b.day >= "2030-03-18").toSorted((a, b) => hash(a.no, "поздно") - hash(b.no, "поздно")).slice(0, 9));
  for (const booking of march) {
    const spent = 240 + (hash(booking.no, "заполнял") % 600);
    const started = late.has(booking) ? booking.created - DAY - 7200 - (hash(booking.no, "думал") % (1.5 * DAY)) : booking.created - spent;
    booking.device = phones.has(booking) ? "телефон" : "компьютер";
    drafts.push({ user: booking.guest, device: phones.has(booking) ? 1 : 0, started, booking, late: late.has(booking), stop: 4 });
  }
  for (const booking of section) booking.device ??= "компьютер";
  const mayEnter = companies.filter(({ group, n, signed }) => (group === "connected" || group === "signed") && signed && signed <= "2030-03-10" && n !== OPORA);
  const abandoned = [...Array(5).fill([0, 1]), ...Array(12).fill([0, 2]), ...Array(8).fill([0, 3]), ...Array(5).fill([1, 1]), ...Array(58).fill([1, 2]), ...Array(2).fill([1, 3])];
  for (const [i, [device, stop]] of abandoned.entries()) {
    const company = pick(mayEnter, i, "бросил");
    let day = 13 + (hash(i, "когда") % 18);
    if (i % 6 === 0) day = 6 + (hash(i, "рано") % 5);
    drafts.push({ user: pick(people.get(company.n), i, "кто бросил"), device, started: msk(dayOf("2030-03", day), officeTime(i, "черновик")), stop });
  }
  drafts.sort((a, b) => a.started - b.started);
  const logged = new Set();
  const logIn = (user, device, at) => {
    const visitor = browserOf(user, device);
    logged.add(visitor);
    add(at, "user_logged_in", visitor, DEVICES[device], { ...who(user), sent_by: "сервер" });
  };
  for (const [i, draft] of drafts.entries()) {
    draft.id = 1001 + i;
    const { user, device, started, stop, booking } = draft;
    const visitor = browserOf(user, device);
    const base = { ...who(user), draft_id: draft.id };
    logIn(user, device, started - 60 - (hash(i, "вход") % 200));
    add(started, "company_booking_started", visitor, DEVICES[device], { ...base, sent_by: "сервер" });
    // Время шагов: у опоздавших между «жильцами» и оплатой проходят сутки.
    const finish = booking?.created ?? started + 400 + (hash(i, "шаги") % 500);
    const pay = draft.late ? finish - 90 : started + Math.floor((finish - started) * 0.7);
    const residents = draft.late ? started + 120 : started + Math.floor((finish - started) * 0.3);
    const shown = [["apartment", started + 3], ["residents", residents], ["payment", pay]];
    for (const [k, [step, at]] of shown.slice(0, stop === 4 ? 3 : stop).entries()) {
      add(at, "company_booking_step_shown", visitor, DEVICES[device], { ...base, step });
      // Вернулся на шаг назад или обновил страницу: шаг показан ещё раз.
      if (hash(i, k, "ещё раз") % 10 < 3) add(at + 7 + (hash(i, k) % 20), "company_booking_step_shown", visitor, DEVICES[device], { ...base, step });
    }
    if (!booking) continue;
    const made = { ...base, ref: booking.no + 1 };
    add(booking.created, "company_booking_created", visitor, DEVICES[device], { ...made, sent_by: "сервер", version: 2 });
    if (booking.created + 1200 < END) add(booking.created + 600 + (hash(i, "согласовали") % 500), "company_booking_approved", visitor, DEVICES[device], { ...made, sent_by: "сервер" });
    if (booking.cancelled) add(booking.cancelled, "company_booking_cancelled", visitor, DEVICES[device], { ...made, sent_by: "сервер" });
  }

  // Первая неделя: создание брони писал ещё и браузер, со страницы «Готово». Пять потеряны, четыре отправлены дважды,
  // а у двух обновили страницу, и событие получило новый номер.
  const mixed = week.toSorted((a, b) => hash(a.no, "потери") - hash(b.no, "потери")).filter((b) => b !== antons && b.day < "2030-03-11");
  const lost = new Set(mixed.slice(0, 5));
  const resent = new Set(mixed.slice(5, 9));
  const reloaded = new Set(mixed.slice(9, 11));
  for (const booking of week) {
    if (lost.has(booking)) continue;
    const draft = drafts.find((one) => one.booking === booking);
    const fields = { ...who(booking.guest), draft_id: draft.id, ref: booking.no + 1 };
    const event = add(booking.created + 2, "company_booking_created", browserOf(booking.guest, 0), "компьютер", fields);
    if (resent.has(booking)) events.push({ ...event, occurred_at: event.occurred_at });
    if (reloaded.has(booking)) add(booking.created + 5000, "company_booking_created", browserOf(booking.guest, 0), "компьютер", fields);
  }

  // Смотрели ли квартиру до брони, и с того ли браузера: 11 — с того же, 18 — с другого, 3 — с общего компьютера, 4 — нет.
  const view = (user, visitor, device, at, known = false) => add(at, "apartment_viewed", visitor, DEVICES[device], known ? who(user) : {});
  const perPerson = [...Map.groupBy(week, ({ guest }) => guest)].sort(([a, x], [b, y]) => y.length - x.length || a - b);
  const left = { same: 11, other: 18, shared: 3, none: 4 };
  const kindOf = new Map([[anton, "other"]]);
  left.other -= perPerson.find(([user]) => user === anton)[1].length;
  for (const [user, list] of perPerson) {
    if (user === anton) continue;
    const kind = Object.keys(left).filter((key) => left[key] >= list.length).sort((a, b) => left[b] - left[a])[0];
    ensure(kind, "разложить брони недели по видам");
    left[kind] -= list.length;
    kindOf.set(user, kind);
  }
  ensure(Object.values(left).every((n) => n === 0), "виды броней первой недели");
  let sharedNo = 0;
  for (const [user, list] of perPerson) {
    const kind = kindOf.get(user);
    const start = Math.max(FIRST + 60, Math.min(...list.map(({ created }) => created)) - 3000);
    if (kind === "same") view(user, browserOf(user, 0), 0, start);
    if (kind === "other" && user !== anton) {
      // Смотрел с телефона, не входя; вошёл с него позже.
      view(user, browserOf(user, 1), 1, start);
      const later = Math.max(...list.map(({ created }) => created)) + 9000;
      logIn(user, 1, isTuesday(later) ? msk("2030-03-13", 70_000) : later);
    }
    if (kind === "shared") {
      // Общий компьютер: на нём входили двое, и чьи просмотры без входа, неизвестно.
      const visitor = 30_900_000 + ++sharedNo;
      const mate = people.get(personOf.get(user).n).find((one) => one !== user && !kindOf.has(one)) ?? people.get(personOf.get(user).n).at(-1);
      add(start - 500, "user_logged_in", visitor, "компьютер", { ...who(mate), sent_by: "сервер" });
      view(user, visitor, 0, start);
      add(start + 900, "user_logged_in", visitor, "компьютер", { ...who(user), sent_by: "сервер" });
    }
  }

  // Антон во вторник: утром телефон, на работе ноутбук, вечером планшет и снова телефон.
  view(anton, browserOf(anton, 1), 1, msk(TUESDAY, 8 * 3600 + 40 * 60));
  view(anton, browserOf(anton, 2), 2, msk(TUESDAY, 18 * 3600 + 16 * 60), true);
  logIn(anton, 2, msk(TUESDAY, 18 * 3600 + 15 * 60));
  logIn(anton, 1, msk(TUESDAY, 18 * 3600 + 20 * 60));
  const laptop = 30_950_000; // вагончик «Опоры», на нём шестеро бригадиров
  const foremen = people.get(OPORA).slice(1);
  foremen.slice(0, 3).forEach((user, k) => add(msk(TUESDAY, 30_000 + k * 9000), "user_logged_in", laptop, "компьютер", { ...who(user), sent_by: "сервер" }));

  // Остальные заходы раздела по дням.
  const enter = (user, device, day, salt) => {
    const at = msk(day, 8 * 3600 + (hash(user, day, salt) % (11 * 3600)));
    logIn(user, device, at);
    add(at + 20, "company_page_opened", browserOf(user, device), DEVICES[device], who(user));
  };
  const allowed = (day) => companies.filter(({ group, signed }) => (group === "connected" || group === "signed") && signed < day);
  const robots = [31_000_001, 31_000_002, 31_000_003, 31_000_004];
  const staffBrowsers = STAFF.flatMap((user, k) => (k < 3 ? [[user, 0], [user, 1]] : [[user, 0]]));
  let unknown = 31_100_000;
  for (let day = "2030-03-06"; day <= "2030-03-31"; day = addDays(day, 1)) {
    const weekend = [0, 6].includes(new Date(`${day}T12:00:00Z`).getUTCDay());
    for (let t = 0; t < DAY; t += 300) add(msk(day, t + 11), "company_page_opened", robots[0], "компьютер");
    for (const robot of robots.slice(1)) add(msk(day, 5000 + (hash(robot, day) % 70_000)), "company_page_opened", robot, "компьютер");
    for (const [user, device] of weekend ? staffBrowsers.slice(0, 2) : staffBrowsers) {
      const at = msk(day, 9 * 3600 + (hash(user, device, day) % 30_000));
      add(at, "user_logged_in", 31_200_000 + (user % 100) * 10 + device, DEVICES[device], { user_id: user, sent_by: "сервер" });
      add(at + 30, "company_page_opened", 31_200_000 + (user % 100) * 10 + device, DEVICES[device], { user_id: user });
    }
    const strangers = day === TUESDAY ? 16 : weekend ? 5 : 11 + (hash(day, "чужие") % 6);
    for (let k = 0; k < strangers; k++) add(msk(day, 9 * 3600 + (hash(day, k, "чужой") % 40_000)), k % 2 ? "apartment_viewed" : "company_page_opened", ++unknown, k % 3 ? "телефон" : "компьютер");
    if (day === TUESDAY) continue;
    const guests = allowed(day).flatMap(({ n }) => people.get(n));
    for (let k = 0; k < (weekend ? 8 : 34); k++) enter(guests[hash(day, k, "зашёл") % guests.length], hash(day, k, "чем") % 5 === 0 ? 1 : 0, day, k);
  }

  // Вторник: сто браузеров — 13 своих и роботов, 71 вошедший (48 человек из 22 компаний), 16 неизвестных.
  const own = new Set([...robots, ...staffBrowsers.map(([user, device]) => 31_200_000 + (user % 100) * 10 + device)]);
  const seen = () => {
    const today = events.filter(({ occurred_at, visitor_id }) => isTuesday(occurred_at) && !own.has(visitor_id));
    const known = new Set(today.filter(({ user_id }) => user_id).map(({ visitor_id }) => visitor_id));
    return { users: new Set(today.map(({ user_id }) => user_id).filter(Boolean)), firms: new Set(today.map(({ company_id }) => company_id).filter(Boolean)), browsers: known, all: new Set(today.map(({ visitor_id }) => visitor_id)) };
  };
  for (const { n, id } of allowed(TUESDAY)) if (seen().firms.size < 22 && !seen().firms.has(id)) enter(people.get(n).at(-1), 0, TUESDAY, "вторник");
  for (const { n, id } of [...allowed(TUESDAY), ...allowed(TUESDAY), ...allowed(TUESDAY)]) {
    const { users, firms } = seen();
    const next = n !== OPORA && firms.has(id) && people.get(n).find((user) => !users.has(user));
    if (users.size < 48 && next) enter(next, 0, TUESDAY, "вторник");
  }
  for (const device of [1, 0, 2]) {
    for (const user of seen().users) if (!foremen.includes(user) && seen().browsers.size < 71 && !seen().browsers.has(browserOf(user, device))) enter(user, device, TUESDAY, "ещё");
  }
  const tuesday = seen();
  ensure(tuesday.users.size === 48 && tuesday.firms.size === 22 && tuesday.browsers.size === 71 && tuesday.all.size === 87, `вторник: ${tuesday.users.size}, ${tuesday.firms.size}, ${tuesday.browsers.size}, ${tuesday.all.size}`);

  ensure(events.every(({ occurred_at }) => occurred_at >= FIRST - DAY && occurred_at < END), "событие вне марта");
  return { events: events.filter(({ occurred_at }) => occurred_at >= FIRST).sort((a, b) => a.occurred_at - b.occurred_at || a.event_id - b.event_id), robots };
}

// ---------- Расписание для обычных гостей

/** Во сколько раз поток в этот день меньше мартовского. */
const season = (date) => ({ "09": 0.86, 10: 0.8, 11: 0.75, 12: 0.75, "01": 0.8, "02": 0.9, "03": 1 })[date.slice(5, 7)] * ([0, 6].includes(new Date(`${date}T12:00:00Z`).getUTCDay()) ? 0.96 : 1.015);

function buildDays(ownBookings) {
  const phone = [];
  const computer = [];
  let phoneStart = 0;
  let computerStart = 0;
  const cell = (day, fields) => {
    phone.push({ day, start: phoneStart, grp: 0, old: 0, opens: 0, booked: 0, late: 0, lost: 0, test: "", ...fields });
    phoneStart += fields.opens;
  };
  const ownOn = Map.groupBy(ownBookings, ({ created }) => dateOf(created));

  // Неделя наблюдения за старой формой: доли по дням из курса.
  const watched = [52.4, 50.9, 53.6, 51.2, 54.1, 50.3, 51.5];
  // Первый запуск: по 820 человек в день на группу, из новой пропали 480 со старыми телефонами.
  const run1 = {
    booked: [share(2985 - 230, [101, 99, 103, 98, 102, 97, 100]), share(3051 - 14, [99, 102, 100, 103, 98, 101, 97])],
    old: [share(520, [1, 1, 1, 1, 1, 1, 1]), share(40, [1, 1, 1, 1, 1, 1, 1])],
    oldBooked: [share(230, [1, 1, 1, 1, 1, 1, 1]), share(14, [1, 1, 1, 1, 1, 1, 1])],
    lost: share(480, [1, 1, 1, 1, 1, 1, 1]),
  };
  // Второй запуск: на третий день 52 против 56 %, за первую неделю 4 пункта прибавки, за вторую 2.
  const even = (total, n) => share(total, Array(n).fill(1));
  const run2 = {
    opens: [[767, 767, 766, ...even(3220, 4), ...even(5520, 7)], [767, 767, 766, ...even(3180, 4), ...even(5480, 7)]],
    booked: [[395, 404, 397, 424, 411, 422, 417, ...share(2871, [99, 103, 98, 101, 102, 97, 100])], [436, 419, 433, 440, 452, 441, 448, ...share(2959, [102, 98, 101, 99, 97, 103, 100])]],
    old: [even(900, 14), even(900, 14)],
    oldBooked: [even(441, 14), even(369, 14)],
  };
  ensure(sum(run2.opens[0]) === 11_040 && sum(run2.opens[1]) === 10_960 && sum(run2.booked[0]) === 5741 && sum(run2.booked[1]) === 6028, "второй запуск");

  const week = [1215, 1230, 1198, 1190, 1205, 1120, 1142];
  for (let day = "2029-09-10", n = 0; day <= "2030-03-31"; day = addDays(day, 1), n++) {
    const scale = season(day) * (day === "2029-09-10" ? 0.75 : 1);
    const wobble = 0.97 + (hash(day, "поток") % 60) / 1000;
    const late = day === "2030-03-31" ? 0 : day >= "2030-03-03" && day <= "2030-03-09" ? (day === "2030-03-09" ? 10 : 9) : Math.round(9 * scale);
    const lates = share(late, [1, 1]);
    const a = Math.round((msk(day) - msk("2030-03-04")) / DAY);
    const b = a - 7;
    for (const grp of [0, 1]) {
      if (a >= 0 && a < 7) {
        const test = "форма, запуск 1";
        const old = run1.old[grp][a];
        const lost = grp ? run1.lost[a] : 0;
        cell(day, { grp, test, opens: 820 - old - lost, booked: run1.booked[grp][a], late: lates[grp] });
        cell(day, { grp, test, old: 1, opens: old, booked: run1.oldBooked[grp][a] });
        if (lost) cell(day, { grp, test, old: 1, opens: lost, lost: 1 });
      } else if (b >= 0 && b < 14) {
        const test = "форма, запуск 2";
        const [old, oldBooked] = [run2.old[grp][b], run2.oldBooked[grp][b]];
        cell(day, { grp, test, opens: run2.opens[grp][b] - old, booked: run2.booked[grp][b] - oldBooked, late: lates[grp] + 1 });
        cell(day, { grp, test, old: 1, opens: old, booked: oldBooked });
      } else {
        const seven = a + 7;
        const opens = Math.round(785 * scale * wobble);
        const rate = seven >= 0 && seven < 7 ? watched[seven] / 100 : day >= "2030-03-25" ? 0.548 : 0.507 + (hash(day, "доля") % 26) / 1000;
        const total = share(Math.round(opens * 2 * rate), [1, 1])[grp];
        const old = Math.round(opens * 0.08);
        const oldBooked = Math.round(old * 0.48);
        cell(day, { grp, opens: opens - old, booked: total - oldBooked, late: lates[grp] });
        cell(day, { grp, old: 1, opens: old, booked: oldBooked });
      }
    }
    const inWeek = a >= 0 && a < 7;
    const own = ownOn.get(day)?.length ?? 0;
    const active = (inWeek ? week[a] : Math.round(1186 * scale * wobble)) - own;
    const cancelled = inWeek ? share(460, [1, 1, 1, 1, 1, 1, 1])[a] : Math.round(active * 0.055);
    const tests = inWeek ? share(40, [1, 1, 1, 1, 1, 0.5, 0.5])[a] : 5;
    const refusedPhone = inWeek ? share(200, [1, 1, 1, 1, 1, 1, 1])[a] : Math.round(28 * scale);
    computer.push({ day, start: computerStart, active, cancelled, tests, refused_phone: refusedPhone });
    computerStart += active + cancelled + tests + refusedPhone;
  }
  return { phone, computer };
}

// ---------- Сборка

/** Всё сразу, без базы: так же данные строит проверка раскладки. guests — номера гостей, которых можно взять в сотрудники. */
export function build(guests) {
  const companies = buildCompanies();
  const people = new Map();
  let taken = 0;
  for (const company of companies) {
    if (company.group === "fair") continue;
    const count = company.n === LINZA ? 35 : company.n === OPORA ? 7 : 4 + (hash(company.n, "люди") % 9);
    people.set(company.n, guests.slice(taken, taken + count));
    taken += count;
  }
  ensure(guests.length >= taken, "не хватило гостей для сотрудников");
  const bookings = buildCompanyBookings(companies, people);
  const { events, robots } = buildSection(companies, people, bookings);
  const { phone, computer } = buildDays(bookings.filter(({ company_id }) => company_id === 0));
  return { companies, people, bookings, events, robots, phone, computer };
}

export const GUESTS = `
  SELECT 1 + (number * 7919) % 400000 AS guest
  FROM numbers(390000, 10000)
  WHERE guest NOT IN (SELECT guest_id FROM bookings WHERE check_in + nights >= '2029-09-01')
  ORDER BY number
  LIMIT 1500`;

export default async function apply({ clickhouse }) {
  const guests = (await (await clickhouse.query({ query: GUESTS, format: "JSONCompact" })).json()).data.map(([guest]) => Number(guest));
  const { companies, people, bookings, events, robots, phone, computer } = build(guests);
  const create = async (table, columns, order, rows) => {
    await clickhouse.command({ query: `CREATE TABLE ${table} (${columns}) ENGINE = MergeTree ORDER BY ${order}` });
    await clickhouse.insert({ table, values: rows, format: "JSONEachRow" });
  };
  await create("companies", "id UInt32, name String, heard LowCardinality(String), requested_at Nullable(DateTime), signed_at Nullable(DateTime)", "id",
    companies.map(({ id, name, heard, requestedAt, signedAt }) => ({ id, name, heard, requested_at: requestedAt ?? null, signed_at: signedAt ?? null })));
  await create("company_people", "user_id UInt32, company_id UInt32", "user_id",
    [...people].flatMap(([n, users]) => users.map((user_id) => ({ user_id, company_id: companies[n].id }))));
  await create("staff", "user_id UInt32", "user_id", STAFF.map((user_id) => ({ user_id })));
  await create("raw_robots", "visitor_id UInt32", "visitor_id", robots.map((visitor_id) => ({ visitor_id })));
  await create("raw_company_bookings",
    "ref UInt32, created_at DateTime, guest_id UInt32, company_id UInt32, device String, check_in Date, nights UInt16, price UInt32, status String, cancelled_at Nullable(DateTime)", "created_at",
    bookings.map((b) => ({ ref: b.no === undefined ? 0 : b.no + 1, created_at: b.created, guest_id: b.guest, company_id: b.company_id, device: b.device, check_in: b.check_in, nights: b.nights, price: b.price, status: b.status, cancelled_at: b.cancelled ?? null })));
  await create("raw_section_events",
    "event_id UInt32, occurred_at DateTime, name String, visitor_id UInt32, user_id UInt32, company_id UInt32, draft_id UInt32, ref UInt32, step String, device String, sent_by String, version UInt8", "occurred_at", events);
  await create("raw_phone_days", "day Date, start UInt32, grp UInt8, old UInt8, opens UInt32, booked UInt32, late UInt32, lost UInt8, test String", "start", phone);
  await create("raw_computer_days", "day Date, start UInt32, active UInt32, cancelled UInt32, tests UInt32, refused_phone UInt32", "start", computer);
}
