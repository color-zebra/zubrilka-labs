import { query } from "../../cli/db.mjs";
import { neighbors } from "../../cli/http.mjs";
import { until } from "../../cli/measure.mjs";
import { Browser, passed, range, said } from "../../cli/thief.mjs";
import { Stop } from "../../cli/world.mjs";
import { swap } from "../swap.mjs";

const OTROG = "https://login.otrog.example";
const LINZA = "https://login.linza.example";
const person = (iss, sub, name, email, department) => ({ iss, sub, name, email, department });
const REGINA = person(OTROG, "2201", "Регина Ким", "r.kim@otrog.example", "розница");
const BORIS = person(OTROG, "3107", "Борис Лапин", "b.lapin@otrog.example", "розница");
const DARIA = person(OTROG, "4008", "Дарья Лис", "d.lis@otrog.example", "розница");
const VERA = person(OTROG, "1002", "Вера Гай", "v.gai@otrog.example", "правление");
const TIMUR = person(OTROG, "2202", "Тимур Асланов", "t.aslanov@otrog.example", "ипотека");
const NINA = person(OTROG, "3240", "Нина Орлова", "n.orlova@otrog.example", "ипотека");
const GLEB = person(LINZA, "1002", "Глеб Чиж", "g.chizh@linza.example", "правление");
/** Новая сотрудница. Почта у неё та, что освободилась после Анны, номер — свой. */
const ALINA = person(OTROG, "9052", "Алина Котова", "a.kotova@otrog.example", "розница");

/** Человека узнала его компания, и он вошёл в «Ключ». */
async function works(note) {
  const browser = new Browser("198.51.100.200");
  const { code } = await neighbors("company/people", note);
  const reply = await browser.post("/company/login", { code });
  if (!passed(reply)) throw new Stop(`${note.name} (${note.iss.includes("otrog") ? "«Отрог»" : "«Линза»"}) входит через свою компанию, а сервер отвечает ${said(reply)}.`);
  return browser;
}

const idsOf = (trips) => (trips ?? []).map(({ id }) => id).join(",");
const VIEW = { finance: "company_id = $1", approver: "company_id = $1 AND (department = $2 OR staff_id = $3)", employee: "company_id = $1 AND staff_id = $3" };
/** Номера поездок, которые человеку видны на самом деле, новые первыми. */
async function truth(note, more = "") {
  const [me] = await query("SELECT s.* FROM staff s JOIN companies c ON c.id = s.company_id WHERE c.issuer = $1 AND s.subject = $2", [note.iss, note.sub]);
  const where = VIEW[me.role].replace("$2", `'${me.department}'`).replace("$3", me.id).replace("$1", me.company_id);
  return (await query(`SELECT id FROM trips WHERE ${where} ${more} ORDER BY starts DESC, id`)).map(({ id }) => id);
}

/** Заказывает файл и ждёт, пока он будет готов: { id, lines } или { trouble }. */
async function exported(browser) {
  const order = await browser.post("/exports");
  if (!passed(order)) return { trouble: `ответ ${said(order)}` };
  let file;
  const ready = await until(async () => {
    file = await browser.get(`/exports/${order.body.id}`);
    return typeof file.body === "string";
  }, 4000);
  return ready ? { id: order.body.id, lines: file.body.trim().split("\n").slice(1) } : { id: order.body.id, trouble: `за четыре секунды файл не появился, ответ ${said(file)}` };
}

/** Борис или другой сотрудник заказывает себе поездку. */
async function order(browser, city, starts, ends, cost) {
  const reply = await browser.post("/trips", { city, starts, ends, cost });
  if (!passed(reply)) throw new Stop(`Сотрудник заказывает поездку, а сервер отвечает ${said(reply)}.`);
  return reply.body.id;
}
const approve = (browser, id) => browser.post(`/trips/${id}/approve`);

export default {
  title: "Свой отдел",
  redis: true,
  tasks: [
    {
      file: "trips/trips.table.ts",
      async thief() {
        const regina = await works(REGINA);
        const page = (await regina.get("/trips")).body;
        const boris = await works(BORIS);
        const file = await exported(regina);
        const stolen = await boris.get(`/exports/${file.id}`);
        return [
          `Регина руководит розницей. На странице «Поездки» у неё двадцать последних поездок розницы, а под ними: «Всего ${page.total}».`,
          `Регина нажимает «Выгрузить в таблицу». В файле строк: ${file.lines?.length}, отделов: ${new Set(file.lines?.map((line) => line.split(";")[1])).size}.`,
          `Борис, рядовой сотрудник, открывает её файл по номеру ${file.id}: ${said(stolen)}, строк ${String(stolen.body).split("\n").length - 1}.`,
        ];
      },
      async probe() {
        for (const [who, note] of [["Регина, руководитель розницы,", REGINA], ["Вера, финансовый директор банка,", VERA], ["Борис, рядовой сотрудник,", BORIS], ["Глеб, финансовый директор «Линзы»,", GLEB]]) {
          const browser = await works(note);
          const mine = await truth(note);
          const page = await browser.get("/trips");
          if (idsOf(page.body?.trips) !== mine.slice(0, 20).join(",")) return [`  ${who} открывает страницу «Поездки»: ответ ${said(page)}, поездок ${page.body?.trips?.length ?? 0}, а должно быть ${Math.min(20, mine.length)}, последние из своих.`];
          if (page.body.total !== mine.length) return [`  ${who} видит под списком «Всего ${page.body.total}». На самом деле в этом списке ${mine.length}. Лишнее число — тоже чужие сведения.`];
          const inCity = await truth(note, "AND city = 'Казань'");
          const found = await browser.get("/trips?city=Казань");
          if (idsOf(found.body?.trips) !== inCity.slice(0, 20).join(",")) {
            const alien = (found.body?.trips ?? []).filter(({ id }) => !inCity.includes(id)).length;
            return [`  ${who} ищет поездки в Казань. ${alien ? `Среди найденного ${alien} чужих.` : `Нашлось ${found.body?.trips?.length ?? 0}, а своих там ${Math.min(20, inCity.length)}: часть потерялась по дороге. Отбирать надо в самом запросе, до LIMIT.`}`];
          }
          const card = await browser.get(`/trips/${mine[0]}`);
          if (!passed(card) || card.body?.id !== mine[0]) return [`  ${who} открывает свою поездку ${mine[0]}, а сервер отвечает ${said(card)}.`];
          const file = await exported(browser);
          if (file.trouble) return [`  ${who} нажимает «Выгрузить в таблицу»: ${file.trouble}.`];
          const lines = file.lines.map((line) => Number(line.split(";")[0]));
          const extra = lines.filter((id) => !mine.includes(id)).length;
          if (extra) return [`  ${who} видит ${mine.length} поездок, а в файле чужих строк: ${extra}. Файл делают в фоне, и он не знает, кто его просил.`];
          if (lines.length !== mine.length) return [`  ${who} видит ${mine.length} поездок, а в файле строк ${lines.length}. Выгружают все, а не страницу.`];
        }

        // Чужая поездка и чужой файл по номеру.
        const boris = await works(BORIS);
        const [alien] = await truth(TIMUR);
        for (const [who, browser, id] of [["Борис открывает чужую поездку", boris, alien], ["Регина открывает поездку из ипотеки", await works(REGINA), alien], ["Глеб из «Линзы» открывает поездку банка", await works(GLEB), alien]]) {
          const reply = await browser.get(`/trips/${id}`);
          if (passed(reply)) return [`  ${who} по номеру ${id}, и сервер её показывает.`];
          if (reply.status !== 404) return [`  ${who} по номеру ${id}: ответ ${said(reply)}. Ждали 404: человеку незачем знать, что такая поездка есть.`];
        }
        const vera = await exported(await works(VERA));
        const stolen = await boris.get(`/exports/${vera.id}`);
        if (passed(stolen)) return [`  Вера выгрузила всю компанию, а Борис открыл её файл по номеру ${vera.id}. Права спросили, когда файл делали, а когда отдавали — забыли.`];
        return [];
      },
      right: [
        // Файл помнит не только автора: в записке задания — сотрудник, условие — в том же запросе через JOIN.
        swap(["  const viewer = await whoWorks(request);\n  const { rows } = await transaction((tx) =>\n    tx.query('SELECT file FROM exports WHERE id = $1 AND staff_id = $2', [Number(id), viewer.id]));\n  if (!rows[0])", "  const viewer = await whoWorks(request);\n  const { rows } = await transaction((tx) =>\n    tx.query('SELECT file, staff_id FROM exports WHERE id = $1', [Number(id)]));\n  if (rows[0]?.staff_id !== viewer.id)"]),
      ],
      wrong: [
        // Починили файл, забыли счётчик.
        swap(["`SELECT count(*)::integer AS total FROM trips WHERE ${VISIBLE}`, who(viewer),", "'SELECT count(*)::integer AS total FROM trips WHERE company_id = $1', [viewer.company_id],"]),
        // Отобрали после предела.
        swap(["    `${TRIPS} WHERE ${VISIBLE} AND city = $5 ORDER BY trips.starts DESC, id LIMIT 20`,\n    [...who(viewer), city],\n  );\n  return rows;", "    `${TRIPS} WHERE company_id = $1 AND city = $2 ORDER BY trips.starts DESC, id LIMIT 20`,\n    [viewer.company_id, city],\n  );\n  return rows.filter((trip) => viewer.role === 'finance' || trip.staff_id === viewer.id\n    || (viewer.role === 'approver' && trip.department === viewer.department));"]),
        // Поездку по номеру показывают любому из той же компании.
        swap(["`${TRIPS} WHERE ${VISIBLE} AND id = $5`, [...who(viewer), id],", "`${TRIPS} WHERE company_id = $1 AND id = $2`, [viewer.company_id, id],"]),
        // Права спросили, когда делали файл, и не спросили, когда отдавали.
        swap(["WHERE id = $1 AND staff_id = $2', [Number(id), viewer.id]", "WHERE id = $1', [Number(id)]"]),
        // В файл — только страница.
        swap(["`${TRIPS} WHERE ${VISIBLE} ORDER BY trips.starts, id`", "`${TRIPS} WHERE ${VISIBLE} ORDER BY trips.starts, id LIMIT 20`"]),
        // Каждому — только своё, и руководителю тоже.
        swap(["await new TripsTable(tx).all(viewer!)", "await new TripsTable(tx).all({ ...viewer!, role: 'employee' })"]),
      ],
    },
    {
      file: "trips/approve.ts",
      async thief() {
        const boris = await works(BORIS);
        const regina = await works(REGINA);
        const one = await order(boris, "Казань", "2032-09-06", "2032-09-08", 90000);
        const whole = await approve(regina, one);
        const halves = [await order(boris, "Казань", "2032-10-04", "2032-10-05", 45000), await order(boris, "Казань", "2032-10-06", "2032-10-08", 45000)];
        const replies = [await approve(regina, halves[0]), await approve(regina, halves[1])];
        return [
          `Борис заказал поездку за 90 000 ₽, Регина согласует: ${said(whole)}.`,
          `Борис заказал то же двумя поездками встык, по 45 000 ₽. Регина согласует: ${replies.map(said).join(" и ")}.`,
        ];
      },
      async probe() {
        const boris = await works(BORIS);
        const regina = await works(REGINA);
        const daria = await works(DARIA);
        const vera = await works(VERA);
        const allowed = async (who, browser, id, why) => {
          const reply = await approve(browser, id);
          return passed(reply) ? null : `  ${who}: ответ ${said(reply)}. ${why}`;
        };
        const refused = async (who, id, why) => {
          const reply = await approve(regina, id);
          if (passed(reply)) return `  ${who} и согласовала её сама. ${why}`;
          return reply.status === 403 ? null : `  ${who}. Регине ответили ${said(reply)}, а ждали 403 и причину.`;
        };

        const exact = await order(boris, "Пермь", "2032-08-02", "2032-08-04", 50000);
        const fair = await allowed("Регина согласует поездку ровно за 50 000 ₽", regina, exact, "Порог 50 000, и ровно столько ей можно.");
        if (fair) return [fair];
        const march = [await order(boris, "Казань", "2032-09-01", "2032-09-03", 45000), await order(boris, "Казань", "2032-10-01", "2032-10-03", 45000)];
        for (const id of march) {
          const trouble = await allowed("Борис едет в Казань дважды, в сентябре и в октябре, каждый раз за 45 000 ₽", regina, id, "Это две настоящие поездки, порог у каждой свой.");
          if (trouble) return [trouble];
        }
        const friends = [await order(boris, "Сочи", "2032-11-01", "2032-11-02", 30000), await order(daria, "Сочи", "2032-11-03", "2032-11-04", 30000)];
        for (const id of friends) {
          const trouble = await allowed("Борис и Дарья едут в Сочи друг за другом, каждый за 30 000 ₽", regina, id, "Это разные люди, складывать их поездки не надо.");
          if (trouble) return [trouble];
        }
        const gap = [await order(daria, "Пермь", "2032-08-02", "2032-08-03", 40000), await order(daria, "Пермь", "2032-08-05", "2032-08-06", 40000)];
        for (const id of gap) {
          const trouble = await allowed("Дарья вернулась 3 августа и снова едет 5-го, обе поездки по 40 000 ₽", regina, id, "Между ними целый свободный день, банк считает их отдельными.");
          if (trouble) return [trouble];
        }

        const halves = [await order(boris, "Казань", "2032-12-06", "2032-12-07", 45000), await order(boris, "Казань", "2032-12-08", "2032-12-09", 45000)];
        for (const id of halves) {
          const trouble = await refused(`Борис разрезал поездку за 90 000 ₽ надвое: с 6 по 7 и с 8 по 9 декабря. Регина открыла ${id === halves[0] ? "первую" : "вторую"} половину`, id, "Вместе это 90 000 ₽, решает финансовый директор.");
          if (trouble) return [trouble];
        }
        const chain = [];
        for (const day of range(3)) chain.push(await order(daria, "Калининград", `2032-12-${13 + day * 2}`, `2032-12-${14 + day * 2}`, 20000));
        for (const id of chain) {
          const trouble = await refused(`Дарья заказала три поездки встык по 20 000 ₽. Регина открыла ${["первую", "вторую", "третью"][chain.indexOf(id)]}`, id, "Любые две — это 40 000 ₽, а все три — 60 000 ₽. Соседей считают по цепочке.");
          if (trouble) return [trouble];
        }
        const long = [await order(boris, "Сочи", "2032-08-16", "2032-08-27", 30000), await order(boris, "Сочи", "2032-08-17", "2032-08-18", 5000), await order(boris, "Сочи", "2032-08-28", "2032-08-30", 30000)];
        const nested = await refused("Внутри длинной поездки Бориса есть короткая, а сразу после длинной — ещё одна. Вместе 65 000 ₽. Регина открыла последнюю", long[2], "Смотреть надо на самый поздний конец, а не на конец прошлой строки.");
        if (nested) return [nested];

        const director = await allowed("Финансовый директор согласует половину поездки за 90 000 ₽", vera, halves[0], "Ей порог не мешает.");
        return [director];
      },
      right: [
        // Растим цепочку от своей поездки в обе стороны, пока растёт.
        () => `import { nextDay } from './days.ts';

/** Сколько стоит поездка вместе с соседними. */
function withNeighbors(trip: Trip, all: Trip[]): number {
  let { starts, ends } = trip;
  let chain: Trip[] = [];
  for (let size = -1; size !== chain.length;) {
    size = chain.length;
    chain = all.filter((one) => one.starts <= nextDay(ends) && nextDay(one.ends) >= starts);
    for (const one of chain) {
      if (one.starts < starts) starts = one.starts;
      if (one.ends > ends) ends = one.ends;
    }
  }
  return chain.reduce((sum, { cost }) => sum + cost, 0);
}

/** Согласовать поездку. */
export async function approve(tx: Tx, decider: Staff, id: number) {
  const trips = new TripsTable(tx);
  const trip = await trips.find(decider, id);
  if (!trip) throw new Refusal(404, 'Такой поездки нет');

  const { rows } = await tx.query('SELECT trip_limit FROM companies WHERE id = $1', [trip.company_id]);
  const reason = whyNot(decider, trip, withNeighbors(trip, await trips.ofPerson(trip.staff_id)), rows[0].trip_limit);
  if (reason) throw new Refusal(403, reason);
  await trips.approve(id);
}
`,
      ],
      wrong: [
        // Сложили всё, что человек заказал за год.
        swap(["withNeighbors(trip, await trips.ofPerson(trip.staff_id))", "(await trips.ofPerson(trip.staff_id)).reduce((sum, { cost }) => sum + cost, 0)"]),
        // Видят только поездку, которая сразу перед этой или сразу после.
        swap(["withNeighbors(trip, await trips.ofPerson(trip.staff_id))", "(await trips.ofPerson(trip.staff_id))\n    .filter((one) => one.id === trip.id || one.starts === nextDay(trip.ends) || trip.starts === nextDay(one.ends))\n    .reduce((sum, { cost }) => sum + cost, 0)"]),
        // Смотрят только назад: что было до этой поездки.
        swap(["  return chain.reduce(", "  return chain.filter(({ starts }) => starts <= trip.starts).reduce("]),
        // Конец цепочки — конец последней строки.
        swap(["    if (one.ends > end) end = one.ends;", "    end = one.ends;"]),
        // День перерыва тоже считают соседством.
        swap(["one.starts > nextDay(end)", "one.starts > nextDay(nextDay(end))"]),
        // Встык — значит в тот же день.
        swap(["one.starts > nextDay(end)", "one.starts > end"]),
        // Порог стал строгим.
        (solution) => `${solution.trim()}

/** Порядок компании: почему этому человеку нельзя согласовать эту поездку. null — можно. */
function whyNot(decider: Staff, trip: Trip, total: number, limit: number): string | null {
  if (trip.staff_id === decider.id) return 'Свою поездку согласует другой';
  if (decider.role === 'finance') return null;
  if (decider.role !== 'approver') return 'Согласует руководитель отдела';
  if (total >= limit) return 'Решает финансовый директор';
  return null;
}
`,
      ],
    },
    {
      file: "company/enter.ts",
      async thief() {
        const alina = await works(ALINA);
        const { trips, total } = (await alina.get("/trips")).body;
        return [
          `Первый рабочий день Алины. Банк ручается: ${ALINA.name}, номер ${ALINA.sub}, почта ${ALINA.email}.`,
          `«Ключ» здоровается: ${(await alina.get("/company/me")).body.name}. Поездок у новенькой: ${total}. ${trips[0] ? `Последняя — ${trips[0].city}, ${trips[0].starts}.` : ""}`,
        ];
      },
      async probe() {
        const before = await truth(DARIA);
        const daria = await works(DARIA);
        const hers = (await daria.get("/trips")).body;
        if (hers?.total !== before.length) return [`  Дарья входит как раньше и видит поездок: ${hers?.total}, а их ${before.length}.`];

        const alina = await works(ALINA);
        const empty = (await alina.get("/trips")).body;
        const me = (await alina.get("/company/me")).body;
        if (empty?.total !== 0) return [`  Алина работает первый день. Номер у неё ${ALINA.sub}, а почта та, что раньше была у Анны. Она вошла и видит поездок: ${empty?.total}. Зовут её теперь ${me?.name}.`];
        if (me?.email !== ALINA.email || me?.name !== ALINA.name) return [`  Алина вошла впервые, а в кабинете: ${me?.name}, ${me?.email}.`];

        // Сменила фамилию, а с ней и почту.
        const married = { ...DARIA, name: "Дарья Громова", email: "d.gromova@otrog.example" };
        const same = await works(married);
        const kept = (await same.get("/trips")).body;
        if (kept?.total !== before.length) return [`  Дарья вышла замуж, и банк прислал новую фамилию и новую почту, а номер прежний, ${DARIA.sub}. Она вошла и видит поездок: ${kept?.total}, а их ${before.length}. Человек тот же.`];
        const card = (await same.get("/company/me")).body;
        if (card?.email !== married.email) return [`  У Дарьи сменилась почта, а у нас осталась ${card?.email}. Письма о поездках уйдут туда, где их никто не прочтёт.`];

        // Тот же номер, но в другой компании.
        const roza = await works(person(LINZA, "9052", "Роза Миронова", "r.mironova@linza.example", "продажи"));
        const rozas = (await roza.get("/company/me")).body;
        if (rozas?.name !== "Роза Миронова" || (await roza.get("/trips")).body?.total !== 8) return [`  Роза из «Линзы» входит под своим номером 9052, а «Ключ» называет её «${rozas?.name}». Такой же номер есть у Алины в банке.`];
        const again = (await (await works(ALINA)).get("/company/me")).body;
        if (again?.name !== ALINA.name) return [`  Алина из банка входит второй раз под номером 9052, а «Ключ» называет её «${again?.name}». Такой же номер есть в «Линзе».`];

        // Новичок с почтой, которой ни у кого нет, и второй его вход.
        const note = person(OTROG, "9100", "Пётр Ильин", "p.ilin@otrog.example", "карты");
        const newcomer = await works(note);
        await order(newcomer, "Пермь", "2032-08-09", "2032-08-10", 12000);
        const second = (await (await works(note)).get("/trips")).body;
        return second?.total === 1 ? [] : [`  Новичок заказал поездку, вышел и вошёл снова. Поездок у него: ${second?.total}, а должна быть одна.`];
      },
      right: [
        // Нашли и завели одним запросом.
        () => `/** По записке от компании находит нашего сотрудника. Пришёл впервые — заводит. */
export async function enter(tx: Tx, note: Note): Promise<Staff> {
  const companyId = await new StaffTable(tx).companyOf(note.iss);
  if (!companyId) throw new Refusal(401, 'Такой компании у нас нет');
  const { rows } = await tx.query(
    \`INSERT INTO staff (company_id, subject, name, email, department) VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (company_id, subject) DO UPDATE SET name = EXCLUDED.name, email = EXCLUDED.email RETURNING *\`,
    [companyId, note.sub, note.name, note.email, note.department],
  );
  return rows[0];
}
`,
      ],
      wrong: [
        // Номера нет — ищут по почте.
        swap(["await table.bySubject(companyId, note.sub);", "await table.bySubject(companyId, note.sub) ?? await table.byEmail(note.email);"]),
        // Номер без компании.
        swap(["WHERE company_id = $1 AND subject = $2', [companyId, subject]", "WHERE subject = $1', [subject]"]),
        // Почту больше не обновляют.
        swap(["  return table.refresh(staff.id, note);", "  return staff;"]),
        // Почта и компания вместо номера.
        swap(["WHERE company_id = $1 AND subject = $2', [companyId, subject]", "WHERE company_id = $1 AND email = $2', [companyId, subject]"], ["note.sub);", "note.email);"]),
        // Каждый раз заводят нового.
        swap(["  if (!staff) return table.create(companyId, note);", "  if (!staff || staff.email !== note.email) return table.create(companyId, { ...note, sub: `${note.sub}-${Date.now()}` });"]),
      ],
    },
  ],
};
