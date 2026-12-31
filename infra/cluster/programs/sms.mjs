// Напоминания за час до прогулки: раз в несколько секунд спрашивает у api, кому пора, и шлёт сообщение.
import { readBody, say, serve, setting } from "./common.mjs";

const API = setting("API_URL");
const PHONES = setting("PHONES_URL");

async function round() {
  try {
    const response = await fetch(`${API}/api/reminders`, { signal: AbortSignal.timeout(3000) });
    if (!response.ok) throw new Error(`api ответил ${response.status}`);
    for (const { number, guest } of await response.json()) {
      await fetch(`${PHONES}/messages`, { method: "POST", body: JSON.stringify({ number, guest }), signal: AbortSignal.timeout(3000) });
      say(`напоминание по брони ${number} отправлено`);
    }
  } catch (error) {
    say(`не получилось: ${error.cause?.code ?? error.message}`);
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
      await fetch(`${PHONES}/messages`, { method: "POST", body: JSON.stringify({ phone, test: true }), signal: AbortSignal.timeout(3000) });
      return { status: 201, body: { sent: phone } };
    },
  },
});
round();
