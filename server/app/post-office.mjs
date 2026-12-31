// Почтовый сервис пятого практикума. Помнит ключ повтора, умеет молчать и отказывать, а принятое показывает в ловушке Mailpit.
// Письма считает проверка здесь, а в ловушку смотрит человек. Поэтому без ловушки проверка тоже работает.

/** Как сегодня работает почта. «Поздно» — письмо принято, а ответа не будет. */
export const newPostOffice = () => ({
  mode: "отвечает",
  /** Как ответить на ближайшие письма, по одному; потом — как обычно. */
  plan: [],
  /** Адреса, которым не доставить: { "guest7@example.com": "нет ящика" | "ящик полон" }. */
  bounces: {},
  /** Письма, которые ушли людям, и каждая просьба сервера. */
  letters: [], calls: [],
});

const TRAP = "http://letters:8025/api/v1";
const REFUSALS = { "нет ящика": [550, "Такого ящика нет"], "ящик полон": [452, "Ящик переполнен, попробуйте позже"] };

/** Копия письма для человека. Ловушка не поднята — не беда. */
function show({ from, to, subject, text, html, headers }) {
  fetch(`${TRAP}/send`, {
    method: "POST", headers: { "content-type": "application/json" }, signal: AbortSignal.timeout(3000),
    body: JSON.stringify({ From: { Email: from ?? "bron@mail.klyuch.example", Name: "Ключ" }, To: [{ Email: to }], Subject: subject, Text: text, ...(html && { HTML: html }), ...(headers && { Headers: headers }) }),
  }).catch(() => {});
}

/** Урок начинается с пустой ловушки. */
export const emptyTrap = () => fetch(`${TRAP}/messages`, { method: "DELETE", signal: AbortSignal.timeout(3000) }).catch(() => {});

export async function takeLetter(office, letter, key, response, visible) {
  const mode = office.plan.shift() ?? office.mode;
  const call = { to: letter?.to, subject: letter?.subject, key, mode, at: Date.now() };
  office.calls.push(call);
  const reply = (status, body) => response.writeHead(status, { "content-type": "application/json; charset=utf-8" }).end(JSON.stringify(body));
  if (!letter?.to || !letter.subject || !letter.text) return reply(400, { error: "Нужны to, subject и text" });
  if (mode === "молчит") return;
  if (mode === "отказывает") return reply(500, { error: "Почта сломалась" });
  const refusal = REFUSALS[office.bounces[letter.to]];
  if (refusal) return reply(refusal[0], { error: refusal[1] });
  const known = key && office.letters.find((one) => one.key === key);
  if (!known) {
    office.letters.push({ ...letter, key, at: Date.now() });
    if (visible) show(letter);
  }
  if (mode === "поздно") return;
  reply(200, { accepted: true, repeat: Boolean(known) });
}
