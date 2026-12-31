// Проверки «Уборки», общие для нескольких уроков. Каждая возвращает замечание словами человека или null.
import { NAME, call, photoReturns, seen, sendPhoto } from "./client.mjs";
import { root } from "./machines.mjs";
import { until } from "./world.mjs";

/** Открывается ли «Уборка» по имени и та ли это сборка. После запуска программе даём несколько секунд. */
export async function opensTrouble({ build = "31", who = "Нелли", ...options } = {}) {
  let answer;
  await until(async () => {
    answer = await call("/health", { timeout: 5000, ...options });
    return answer.status === 200;
  }, 8000, 300);
  if (answer.status !== 200) return `  ${who} открывает ${options.secure ? "https" : "http"}://${options.name ?? NAME} и видит ошибку: ${seen(answer)}.`;
  if (answer.body?.build !== build) return `  «Уборка» открывается, но это сборка ${answer.body?.build}, а горничным нужна ${build}.`;
  const rooms = await call("/rooms", { timeout: 5000, ...options });
  if (rooms.status !== 200) return `  ${who} видит, что «Уборка» отвечает, но список апартаментов не открывается: ${seen(rooms)}.`;
  return rooms.body?.length === 24 ? null : `  ${who} открывает список апартаментов, а их там ${rooms.body?.length ?? 0} вместо 24.`;
}

/** Снимок принимается и потом открывается. */
export async function photoTrouble(options = {}) {
  const photo = await sendPhoto(options);
  const what = `снимок за ${options.date ?? "2032-12-08"}`;
  if (photo.status !== 201) return `  Горничная прислала ${what} и получила ошибку: ${seen(photo)}.`;
  const broken = await photoReturns(photo, options);
  return broken ? `  Горничная прислала ${what}, «Уборка» его приняла, а открыть его нельзя: ${seen(broken)}.` : null;
}

/** Под какой учётной записью работает программа на этом порту. */
export async function ownerOf(role, port = 4200) {
  return (await root(role, `ps -o user= -p $(ss -Hltnp 'sport = :${port}' | grep -o 'pid=[0-9]*' | head -1 | cut -d= -f2)`)).out;
}

export async function rootTrouble(role = "app") {
  return (await ownerOf(role)) === "root" ? "  «Уборка» работает под главной учётной записью, root. Ошибка в программе откроет чужому всю машину." : null;
}

/** Прошло два месяца: всем сертификатам осталось двадцать дней. Всё, что настроено на продление, отработало как обычно. */
export const ageCerts = () => root("door", `for conf in /etc/gavan-cert/renewal/*.conf; do GAVAN_CERT_DAYS=20 gavan-cert issue $(cat "$conf") >/dev/null; done
for hook in /etc/gavan-cert/hooks/*; do [ ! -x "$hook" ] || "$hook"; done
nginx -t -q && systemctl reload nginx`);

export const serialOf = async (name = NAME, options = {}) => (await call("/health", { secure: true, name, ...options })).serial;
