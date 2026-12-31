// 29 апреля 2032 года в банке «Отрог». Сотрудники заказывают поездки, руководители согласуют, Инга (3217) переходит из расчётного
// отдела в ипотечный. Перевод в каталоге банка отметили в 11:08.
import { writeFileSync } from "node:fs";
import pg from "pg";
import { joins, leaves, renames, runCatalog, stops } from "../catalog.mjs";
import { ask, at, end, numbersFrom, scenario, start, until } from "../people.mjs";

const INGA = 3217;
const db = new pg.Client();
await db.connect();
const { rows: people } = await db.query(
  "SELECT p.id, p.company_id AS company, p.scim_id AS scim, p.email, p.role, d.department_id AS dept FROM people AS p JOIN people_departments AS d ON d.person_id = p.id ORDER BY p.id, d.added_at DESC");
const { rows: groups } = await db.query("SELECT code, scim_id FROM departments");
const groupOf = Object.fromEntries(groups.map((group) => [group.code, group.scim_id]));
const byId = new Map(people.map((person) => [person.id, person]));
const SETTLEMENTS = byId.get(INGA).dept;

const login = async (id) => (await ask("POST", "/login/company", { body: { email: byId.get(id).email } })).data.session;
const waiting = async (session) => (await ask("GET", "/company/trips/waiting", { session })).data;
const approve = (session, id) => ask("POST", `/company/trips/${id}/approve`, { session, kind: "POST approve", note: { trip: id } });
const CITIES = ["Казань", "Самара", "Тверь", "Псков", "Екатеринбург"];
const day = (n) => new Date(Date.parse("2032-04-29") + n * 86_400_000).toISOString().slice(0, 10);

/** Руководитель заглядывает в список, читает каждую поездку и обычно согласует. */
async function approver({ id, dept, company }) {
  const { gap, between, random } = numbersFrom(scenario.seed + id);
  await until(start - between(1000, 20_000));
  const session = await login(id);
  for (;;) {
    const next = Date.now() + gap(50 * 60_000);
    // Остальные руководители расчётного отдела до обеда на совещании.
    if (next > end || (company === 1 && dept === SETTLEMENTS)) return;
    await until(next);
    for (const trip of await waiting(session)) {
      await until(Date.now() + between(8000, 70_000));
      if (random() < 0.7) await approve(session, trip.id);
    }
  }
}

/** Сотрудник заказывает поездку. */
async function order(id, { city, from, nights, total }) {
  const session = await login(id);
  await until(Date.now() + 4000);
  return (await ask("POST", "/company/trips", { session, body: { city, checkIn: day(from), checkOut: day(from + nights), total }, kind: "POST trip" })).data.id;
}
async function travelers() {
  const { gap, one, between, random } = numbersFrom(scenario.seed);
  const others = people.filter(({ id }) => id !== INGA);
  for (;;) {
    await until(Date.now() + gap(9000));
    if (Date.now() > end) return;
    const { id } = one(others);
    if (random() < 0.02) {
      const nights = 1 + Math.floor(between(0, 4));
      order(id, { city: one(CITIES), from: Math.floor(between(5, 25)), nights, total: nights * Math.round(between(38, 125)) * 100 });
    } else login(id).then((session) => ask("GET", "/company/trips", { session }));
  }
}

async function inga() {
  await until(start - 5000);
  const morning = await login(INGA);
  await until(at("11:26:40"));
  await waiting(morning);
  // Пересела на новое место: другой компьютер, вход заново.
  await until(at("11:52:10"));
  const session = await login(INGA);
  await until(at("11:52:24"));
  await waiting(session);
  const first = byId.get(3213);
  await until(at("11:57:48"));
  const target = order(first.id, { city: "Тверь", from: 12, nights: 3, total: 38_400 });
  await until(at("12:05:30"));
  const mortgage = (await waiting(session)).find((trip) => trip.departmentId !== SETTLEMENTS);
  await until(at("12:06:12"));
  if (mortgage) await approve(session, mortgage.id);
  await until(at("12:15:20"));
  await waiting(session);
  await until(at("12:16:07"));
  const answer = await approve(session, await target);
  await until(at("12:27:15"));
  await order(3135, { city: "Псков", from: 18, nights: 2, total: 14_800 });
  await until(at("12:38:30"));
  writeFileSync("/out/waiting.json", JSON.stringify(await waiting(session)));
  writeFileSync("/out/about.json", JSON.stringify({ session, target: await target, status: answer.status }));
}

export default async function play() {
  const scim = byId.get(INGA).scim;
  const [renamed, gone] = [byId.get(3341), byId.get(3098)];
  const move = [joins(scim, groupOf.mortgage), leaves(scim, groupOf.settlements)];
  const rounds = scenario.quick
    ? [["11:30:10", move]]
    : [["11:31:06", [renames(renamed.scim, renamed.email, "user3341b@otrog.example"), ...move]], ["12:11:07", [stops(gone.scim, gone.email)]]];
  for (const person of people) if (person.role === "approver" && person.id !== INGA) approver(person);
  travelers();
  if (scenario.quick) {
    await runCatalog(rounds);
    const session = await login(INGA);
    const id = await order(3213, { city: "Тверь", from: 12, nights: 3, total: 38_400 });
    await approve(session, id);
    writeFileSync("/out/waiting.json", JSON.stringify(await waiting(session)));
    writeFileSync("/out/about.json", JSON.stringify({ session, target: id }));
    return;
  }
  await Promise.all([inga(), runCatalog(rounds)]);
}
