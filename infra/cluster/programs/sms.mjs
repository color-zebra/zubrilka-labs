// Напоминания за час до прогулки: раз в несколько секунд спрашивает у api, кому пора, и шлёт сообщение.
import { readBody, say, serve, setting } from "./common.mjs";

const API = setting("API_URL");
const PHONES = setting("PHONES_URL");

/** Спросить соседа. Не ответил — в журнале будет и кого звали, и чем кончилось. */
async function call(url, options) {
  const response = await fetch(url, { ...options, signal: AbortSignal.timeout(15_000) }).catch((error) => {
    throw new Error(`${new URL(url).hostname} не отвечает: ${error.cause?.message || error.cause?.code || error.message}`);
  });
  if (!response.ok) throw new Error(`${new URL(url).hostname} ответил ${response.status}`);
  return response.json();
}
const send = (message) => call(`${PHONES}/messages`, { method: "POST", body: JSON.stringify(message) });

async function round() {
  try {
    for (const { number, guest } of await call(`${API}/api/reminders`)) {
      await send({ number, guest });
      say(`напоминание по брони ${number} отправлено`);
    }
  } catch (error) {
    say(error.message);
  }
  setTimeout(round, 3000);
}

serve({
  name: "sms",
  // Просыпается не сразу: сначала загружает тексты сообщений.
  boot: Number(process.env.BOOT_MS ?? 6000),
  routes: {
    // Кнопка «отправить пробное» в кабинете Дарины.
    "POST /sms": async ({ request }) => {
      const { phone } = await readBody(request);
      await send({ phone, test: true });
      return { status: 201, body: { sent: phone } };
    },
  },
});
round();
