// Подпись сообщений платёжного сервиса. Ею пользуются сам сервис и проверка: та шлёт и настоящие сообщения, и поддельные.
import { createHmac } from "node:crypto";

/** Как сегодня работает платёжный сервис. Слова — те же, что в командах ученика. */
export const PAY_MODES = ["отвечает", "молчит", "дважды", "раньше", "поздно", "отказывает"];

/** Общий секрет «Ключа» и платёжного сервиса. Он учебный, поэтому и лежит на виду. */
export const PAY_SECRET = "uchebnyi-sekret-5101";

/** Заголовок Pay-Signature: время и отпечаток строки «время.тело». */
export function signature(raw, { at = Date.now(), secret = PAY_SECRET } = {}) {
  const t = Math.floor(at / 1000);
  return `t=${t},v1=${createHmac("sha256", secret).update(`${t}.`).update(raw).digest("hex")}`;
}

/** Тело сообщения, как его пишет сервис. Лишний пробел — нарочно: разобрали и собрали заново — вышли уже другие байты. */
export const eventBody = (event) => JSON.stringify(event).replace(/^\{/, "{ ");
