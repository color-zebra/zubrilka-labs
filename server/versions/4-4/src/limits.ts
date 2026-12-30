/** «Час» в лаборатории длится шесть секунд, чтобы вам не ждать. Все сроки — в секундах. */
export const HOUR = 6;

/** Кодов на один номер за час. */
export const CODES_PER_PHONE = 5;
/** Кодов с одного адреса за час. За одним адресом бывает целый офис. */
export const CODES_PER_ADDRESS = 60;
/** Рублей на все коды за любые 24 часа. Эти сутки настоящие. */
export const RUBLES_PER_DAY = 2000;
/** Попыток ввести код. */
export const TRIES_PER_CODE = 5;
/** Ошибок с паролем к одной почте за час. */
export const TRIES_PER_LOGIN = 5;
/** Входов по паролю с одного адреса за час. */
export const LOGINS_PER_ADDRESS = 600;
/** Сколько миллисекунд ждём ответа счётчика. */
export const COUNTER_LIMIT = 200;

/** Сколько секунд сервер тратит на чужой календарь, вместе с переездами. */
export const CALENDAR_SECONDS = 2;
/** Сколько байт готов прочитать: два мегабайта. */
export const CALENDAR_BYTES = 2 * 1024 * 1024;
/** Сколько раз календарь может ответить «я переехал». */
export const CALENDAR_MOVES = 3;
