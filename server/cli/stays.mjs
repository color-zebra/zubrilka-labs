// Урок 3-6: операция «поселить гостя». Проверка сверяет три стороны: базу «Ключа», книгу банка и коды сервиса замков.
import { query } from "./db.mjs";
import { rub } from "./design.mjs";
import { get, neighbors, post } from "./http.mjs";
import { until } from "./measure.mjs";
import { ledger } from "./queues.mjs";

export const setLocks = (settings) => neighbors("locks", settings);
export const lockBook = () => neighbors("locks");

/** Гость бронирует квартиру на одну ночь, с пятницы на субботу. */
export const bookStay = (flatId, card = `card-${flatId}`, night = 13) => post("/stays", {
  flatId, guestName: "Полина", guestEmail: `late${flatId}@example.com`, card,
  checkIn: `2032-02-${night}`, checkOut: `2032-02-${night + 1}`, price: 9000,
});
export const stayRow = async (id) => (await query("SELECT * FROM stays WHERE id = $1", [id]))[0];
/** Ждёт, пока операция придёт в одно из состояний. Возвращает последнее, которое видел. */
export async function reaches(id, states, ms = 6000) {
  let state;
  await until(async () => states.includes(state = (await stayRow(id)).state), ms, 40);
  return state;
}
export const over = (id, ms) => reaches(id, ["done", "cancelled"], ms);
export const lateCount = async () => (await get("/health/stays")).body?.late;
export const chargesOf = async (id) => {
  const { card } = await stayRow(id);
  return (await ledger()).charges.filter(({ payment }) => payment === card);
};
export const liveCodes = async (id) => (await lockBook()).codes.filter(({ ref, live }) => live && ref === `stay-${id}`);

const HELD = { "new": "ничего не сделано", "dates-held": "даты заняты", "paid": "деньги списаны", "undo-code": "гасим код", "undo-money": "возвращаем деньги", "undo-dates": "отпускаем даты", "done": "код выдан", "cancelled": "отменена" };
export const named = (state) => `«${HELD[state] ?? state}» (${state})`;

/** Всё ли сошлось по законченным операциям: у поселённого одна оплата и один код, у остальных ни денег, ни кода, ни дат. */
export async function stayProblem(ids) {
  const [rows, { charges }, { codes }, nights] = await Promise.all([
    query("SELECT * FROM stays WHERE id = ANY($1) ORDER BY id", [ids]), ledger(), lockBook(), query("SELECT * FROM nights"),
  ]);
  for (const { id, state, code, card } of rows) {
    const mine = charges.filter(({ payment }) => payment === card);
    const live = codes.filter((one) => one.live && one.ref === `stay-${id}`);
    const kept = mine.filter(({ returned }) => returned === 0);
    const who = `  Операция ${id}`;
    if (mine.length > 1) return `${who}: с гостя списали деньги ${mine.length} раза вместо одного, всего ${rub(mine.reduce((sum, { amount }) => sum + amount, 0))}.`;
    if (state === "done") {
      if (kept.length === 0) return `${who}: гостя поселили, а денег с него не взяли.`;
      if (live.length === 0) return `${who}: гостя поселили, а его код дверь не открывает.`;
      if (live.length > 1) return `${who}: гостя поселили, а действующих кодов от его двери ${live.length}. Лишний код — это ещё чей-то ключ.`;
      if (live[0].code !== code) return `${who}: гостю назвали код ${code}, а дверь открывает ${live[0].code}.`;
      if (!nights.some(({ stay_id }) => stay_id === id)) return `${who}: гостя поселили, а даты свободны, и квартиру отдадут другому.`;
      continue;
    }
    if (state !== "cancelled") return `${who} не закончилась: состояние ${named(state)}.`;
    if (live.length) return `${who} отменена, а код от двери действует.${kept.length ? "" : " Деньги при этом вернули: гость живёт бесплатно."}`;
    if (kept.length) return `${who} отменена, а ${rub(kept[0].amount)} гостю не вернули.`;
    if (nights.some(({ stay_id }) => stay_id === id)) return `${who} отменена, а даты остались заняты: квартиру больше никто не забронирует.`;
  }
  return null;
}
