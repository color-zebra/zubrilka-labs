// Сервис замков для урока 3-6: выдаёт коды от дверей. Ключей повтора не знает: попросили дважды — выдаст два кода.
// Зато умеет ответить, какие коды действуют, и погасить их. ref — наше имя операции, его вписывают в просьбу.

/** «Пусто» — свободных кодов нет, это ясный отказ. «Поздно» — код выдан, а ответа не будет. */
export const LOCK_MODES = ["отвечает", "молчит", "отказывает", "поздно", "пусто"];

export const newLocks = () => ({ mode: "отвечает", delay: 100, /** Сколько кодов осталось. */ left: 10_000, plan: [], gate: null, open: null, calls: [], codes: [] });

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const send = (response, status, body) =>
  response.writeHead(status, { "content-type": "application/json; charset=utf-8" }).end(JSON.stringify(body));

export function setLocks(locks, { mode, delay, left, plan, hold }) {
  if (mode) locks.mode = mode;
  if (delay !== undefined) locks.delay = delay;
  if (left !== undefined) locks.left = left;
  if (plan) locks.plan = [...plan];
  if (hold && !locks.gate) locks.gate = new Promise((resolve) => (locks.open = resolve));
  if (hold === false && locks.gate) {
    locks.open();
    locks.gate = null;
  }
}

export const showLocks = ({ mode, left, calls, codes }) => ({
  mode, left, codes, calls: calls.map(({ response, ...call }) => call), open: calls.filter(({ ended }) => !ended).length,
});

export function closeLocks(locks) {
  locks.open?.();
  for (const { response } of locks.calls) response.destroy();
}

/** Что умеет сервис. Возвращает [код ответа, тело]. */
const DEEDS = {
  POST(locks, ref) {
    if (locks.left <= 0) return [409, { error: "Свободных кодов нет" }];
    locks.left -= 1;
    const code = String(1000 + ((locks.codes.length * 3571 + 4711) % 9000));
    locks.codes.push({ code, ref, live: true });
    return [200, { code }];
  },
  GET: (locks, ref) => [200, { codes: locks.codes.filter((one) => one.ref === ref && one.live).map(({ code }) => code) }],
  DELETE(locks, ref) {
    const live = locks.codes.filter((one) => one.ref === ref && one.live);
    for (const one of live) one.live = false;
    locks.left += live.length;
    return [200, { revoked: live.length }];
  },
};

/** /locks/codes: POST { ref } — выдать, GET ?ref= — какие действуют, DELETE ?ref= — погасить все. */
export async function serveLocks(locks, body, request, response, url) {
  const ref = body?.ref ?? url.searchParams.get("ref");
  const call = { n: locks.calls.length + 1, what: request.method, ref, at: Date.now(), ended: null, status: null, response };
  locks.calls.push(call);
  response.on("close", () => {
    call.ended = Date.now();
    call.status ??= "не дождались";
  });
  const reply = ([status, answer]) => {
    call.status = status;
    send(response, status, answer);
  };
  const deed = DEEDS[request.method];
  if (!deed || !ref) return reply([400, { error: "Нужен ref: имя вашей операции" }]);
  // Расписание — только для просьб выдать код: проверка назначает беду именно им.
  const mode = (request.method === "POST" ? locks.plan.shift() : null) ?? locks.mode;
  if (mode === "поздно" && request.method === "POST") return deed(locks, ref);
  if (mode === "молчит") return;
  await pause(locks.delay);
  if (mode === "отказывает") return reply([500, { error: "Сервис замков сломался" }]);
  if (mode === "пусто" && request.method === "POST") return reply([409, { error: "Свободных кодов нет" }]);
  await locks.gate;
  if (response.destroyed) return;
  reply(deed(locks, ref));
}
