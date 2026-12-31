// Банк для уроков 3-*: у него своя книга. По ней проверка и считает рубли, а не по тому, что думает сервер.
// Живёт рядом с прежним банком из neighbors.mjs и ничего у него не меняет: тот отвечает на /bank, этот — на /bank/refunds.

/** Как ведёт себя банк. «Поздно» — самое коварное: деньги ушли, а ответа не будет. */
export const BANK_MODES = ["отвечает", "молчит", "отказывает", "поздно"];

/** Как банк рассказывает о возвратах: каждое событие по разу, дважды и вразнобой или никак. */
export const EVENT_MODES = ["обычно", "дважды", "нет"];

/** site — адрес сервера «Ключа», куда банк шлёт события. */
export const newBank = (site) => ({
  site, events: "обычно", sent: 0, refused: 0, gone: false,
  mode: "отвечает", delay: 100,
  /** Сколько запросов в секунду принимает; 0 — сколько угодно. */
  limit: 0,
  /** Карты, на которые деньги уже не вернуть: номера платежей. */
  closed: new Set(),
  /** Платежи, на которых банк всегда ломается: ответ 500, сколько ни повторяй. */
  broken: new Set(),
  /** Как ответить на ближайшие запросы, по одному; потом — как обычно. */
  plan: [],
  /** Придержать все ответы, пока не отпустят: так проверка застаёт исполнителя посреди звонка. */
  gate: null, open: null,
  calls: [], entries: [],
  /** Урок 3-6. Списания: { key, payment, amount, returned } — сколько взяли и сколько раз вернули. */
  charges: [],
});

const send = (response, status, body, headers = {}) =>
  response.writeHead(status, { "content-type": "application/json; charset=utf-8", ...headers }).end(JSON.stringify(body));

export function setBank(bank, { mode, delay, limit, closed, broken, plan, hold, events }) {
  if (events) bank.events = events;
  if (mode) bank.mode = mode;
  if (delay !== undefined) bank.delay = delay;
  if (limit !== undefined) bank.limit = limit;
  if (closed) bank.closed = new Set(closed);
  if (broken) bank.broken = new Set(broken);
  if (plan) bank.plan = [...plan];
  if (hold && !bank.gate) bank.gate = new Promise((resolve) => (bank.open = resolve));
  if (hold === false && bank.gate) {
    bank.open();
    bank.gate = null;
  }
}

export const showBank = ({ mode, delay, limit, calls, entries, charges, events, sent, refused }) => ({
  mode, delay, limit, entries, charges, events, sent, refused,
  calls: calls.map(({ response, ...call }) => call),
  open: calls.filter(({ ended }) => !ended).length,
});

export function closeBank(bank) {
  bank.gone = true;
  bank.open?.();
  for (const { response } of bank.calls) response.destroy();
}

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Событие шлют, пока сервер не ответит 200: сразу и ещё пять раз с паузой. */
async function tell(bank, event) {
  bank.sent += 1;
  for (let attempt = 0; attempt < 6 && !bank.gone; attempt += 1) {
    const answer = await fetch(`${bank.site}/bank/events`, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(event), signal: AbortSignal.timeout(3000),
    }).catch(() => null);
    if (answer?.ok) return;
    // Уроки 3-1 и 3-2 событий ещё не слушают.
    if (answer?.status === 404) return;
    bank.refused += 1;
    await pause(1000);
  }
}

/** Что случилось с возвратом после того, как банк его принял. Номер возврата в события вписываем тот, что нам прислали. */
async function tellStory(bank, { id, amount, refundId }) {
  if (!refundId || bank.events === "нет") return;
  const event = (version, type) => ({ id: `${id}-${version}`, refundId, version, type, amount });
  const [accepted, arrived] = [event(1, "accepted"), event(2, "arrived")];
  await pause(100);
  if (bank.events === "дважды") {
    // «Деньги дошли» — два раза и сразу, а «просьба принята» где-то задержалась.
    await Promise.all([tell(bank, arrived), tell(bank, arrived)]);
    await pause(700);
    return tell(bank, accepted);
  }
  await tell(bank, accepted);
  await pause(300);
  await tell(bank, arrived);
}

/** Деньги ушли: строка в книге. Знакомый ключ второй раз ничего не двигает. */
function move(bank, { payment, amount, key, refundId }) {
  const known = key && bank.entries.find((entry) => entry.key === key);
  if (known) return { ...known, repeat: true };
  const entry = { id: `r-${bank.entries.length + 1}`, payment, amount, key, at: Date.now() };
  bank.entries.push(entry);
  void tellStory(bank, { ...entry, refundId });
  return entry;
}

/** Списать деньги. Знакомый ключ второй раз ничего не списывает. */
function take(bank, { payment, amount, key }) {
  const known = key && bank.charges.find((charge) => charge.key === key);
  if (known) return { id: known.id, repeat: true };
  const charge = { id: `c-${bank.charges.length + 1}`, key, payment, amount, returned: 0, at: Date.now() };
  bank.charges.push(charge);
  return { id: charge.id };
}

/** Вернуть списанное. Списание ищут по ключу. Не было его или уже вернули — вернуть нечего, и это не ошибка. */
function giveBack(bank, { key }) {
  const charge = bank.charges.find((one) => one.key === key && one.returned === 0);
  if (charge) charge.returned = charge.amount;
  return { returned: charge?.amount ?? 0 };
}

/** Что банк умеет: адрес после /bank/ → само дело, годна ли просьба и чем он ясно отказывает. */
const DEEDS = {
  refunds: {
    ok: ({ payment, amount }) => typeof payment === "string" && Number.isInteger(amount) && amount > 0,
    needs: "Нужны payment и amount: номер платежа и целая сумма в рублях",
    act: (bank, call) => {
      const { id, repeat } = move(bank, call);
      return { id, repeat: Boolean(repeat) };
    },
    refuse: (bank, call) => bank.closed.has(call.payment) && [422, "Карта закрыта, деньги на неё не вернуть"],
  },
  charges: {
    ok: ({ payment, amount }) => typeof payment === "string" && Number.isInteger(amount) && amount > 0,
    needs: "Нужны payment и amount: номер карты и целая сумма в рублях",
    act: take,
    refuse: (bank, call) => bank.closed.has(call.payment) && [402, "Карта отклонена"],
  },
  returns: { ok: ({ key }) => Boolean(key), needs: "Нужен ключ списания в заголовке Idempotency-Key", act: giveBack, refuse: () => null },
};
export const bankKnows = (deed) => deed in DEEDS;

/** POST /bank/refunds — вернуть залог, /charges — списать, /returns — вернуть списанное. Ключ повтора — в заголовке Idempotency-Key. */
export async function serveBank(bank, what, body, request, response) {
  const deed = DEEDS[what];
  const call = {
    n: bank.calls.length + 1, what, payment: body?.payment ?? null, amount: body?.amount ?? null, refundId: body?.refundId ?? null,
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

  if (bank.limit) {
    const recent = bank.calls.filter(({ at, status }) => status !== 429 && at > Date.now() - 1000).length;
    if (recent > bank.limit) return reply(429, { error: "Слишком часто" }, { "retry-after": "1" });
  }
  if (!deed.ok(call)) return reply(400, { error: deed.needs });
  const mode = bank.plan.shift() ?? bank.mode;
  if (mode === "часто") return reply(429, { error: "Слишком часто" }, { "retry-after": "1" });
  const refusal = deed.refuse(bank, call);
  if (mode === "поздно") return refusal || deed.act(bank, call);
  if (mode === "молчит") return;
  await pause(bank.delay);
  if (mode === "отказывает" || bank.broken.has(call.payment)) return reply(500, { error: "Банк сломался" });
  if (refusal) return reply(refusal[0], { error: refusal[1] });
  // Код на четыре, а беда временная: так банки отвечают на повтор, пока выполняют первую просьбу.
  if (mode === "ещё идёт") return reply(409, { error: "Эту просьбу мы ещё выполняем" });
  await bank.gate;
  // Кто не дождался, тот ушёл раньше, чем банк успел что-то сделать.
  if (response.destroyed) return;
  reply(200, deed.act(bank, call));
}
