// Банк для уроков 3-*: у него своя книга. По ней проверка и считает рубли, а не по тому, что думает сервер.
// Живёт рядом с прежним банком из neighbors.mjs и ничего у него не меняет: тот отвечает на /bank, этот — на /bank/refunds.

/** Как ведёт себя банк. «Поздно» — самое коварное: деньги ушли, а ответа не будет. */
export const BANK_MODES = ["отвечает", "молчит", "отказывает", "поздно"];

export const newBank = () => ({
  mode: "отвечает", delay: 100,
  /** Сколько запросов в секунду принимает; 0 — сколько угодно. */
  limit: 0,
  /** Карты, на которые деньги уже не вернуть: номера платежей. */
  closed: new Set(),
  /** Как ответить на ближайшие запросы, по одному; потом — как обычно. */
  plan: [],
  /** Придержать все ответы, пока не отпустят: так проверка застаёт исполнителя посреди звонка. */
  gate: null, open: null,
  calls: [], entries: [],
});

const send = (response, status, body, headers = {}) =>
  response.writeHead(status, { "content-type": "application/json; charset=utf-8", ...headers }).end(JSON.stringify(body));

export function setBank(bank, { mode, delay, limit, closed, plan, hold }) {
  if (mode) bank.mode = mode;
  if (delay !== undefined) bank.delay = delay;
  if (limit !== undefined) bank.limit = limit;
  if (closed) bank.closed = new Set(closed);
  if (plan) bank.plan = [...plan];
  if (hold && !bank.gate) bank.gate = new Promise((resolve) => (bank.open = resolve));
  if (hold === false && bank.gate) {
    bank.open();
    bank.gate = null;
  }
}

export const showBank = ({ mode, delay, limit, calls, entries }) => ({
  mode, delay, limit, entries,
  calls: calls.map(({ response, ...call }) => call),
  open: calls.filter(({ ended }) => !ended).length,
});

export function closeBank(bank) {
  bank.open?.();
  for (const { response } of bank.calls) response.destroy();
}

/** Деньги ушли: строка в книге. Знакомый ключ второй раз ничего не двигает. */
function move(bank, { payment, amount, key }) {
  const known = key && bank.entries.find((entry) => entry.key === key);
  if (known) return { ...known, repeat: true };
  const entry = { id: `r-${bank.entries.length + 1}`, payment, amount, key, at: Date.now() };
  bank.entries.push(entry);
  return entry;
}

/** POST /bank/refunds — вернуть деньги: { payment, amount }, ключ повтора — в заголовке Idempotency-Key. */
export async function serveBank(bank, body, request, response) {
  const call = {
    n: bank.calls.length + 1, payment: body?.payment ?? null, amount: body?.amount ?? null,
    key: request.headers["idempotency-key"] ?? null, at: Date.now(), ended: null, status: null, response,
  };
  bank.calls.push(call);
  response.on("close", () => {
    call.ended = Date.now();
    call.status ??= "не дождались";
  });
  const reply = (status, answer, headers) => {
    call.status = status;
    send(response, status, answer, headers);
  };
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  if (bank.limit) {
    const recent = bank.calls.filter(({ at, status }) => status !== 429 && at > Date.now() - 1000).length;
    if (recent > bank.limit) return reply(429, { error: "Слишком часто" }, { "retry-after": "1" });
  }
  if (typeof call.payment !== "string" || !Number.isInteger(call.amount) || call.amount <= 0) return reply(400, { error: "Нужны payment и amount: номер платежа и целая сумма в рублях" });
  const mode = bank.plan.shift() ?? bank.mode;
  if (mode === "поздно") return move(bank, call);
  if (mode === "молчит") return;
  await wait(bank.delay);
  if (mode === "отказывает") return reply(500, { error: "Банк сломался" });
  if (bank.closed.has(call.payment)) return reply(422, { error: "Карта закрыта, деньги на неё не вернуть" });
  await bank.gate;
  // Кто не дождался, тот ушёл раньше, чем банк успел что-то сделать.
  if (response.destroyed) return;
  const { id, repeat } = move(bank, call);
  reply(200, { id, repeat: Boolean(repeat) });
}
