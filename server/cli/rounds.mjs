// Чем занят робот соседнего сайта. Те же круги гоняют проверки урока 1-4 и команда load.
import { get, listen } from "./http.mjs";

const day = (n) => new Date(Date.UTC(2031, 8, 1) + n * 86_400_000).toISOString().slice(0, 10);

/** Открыл страницу с живой ценой и сразу ушёл. */
export async function openAndLeave(n) {
  const guest = await listen(`/flats/${1 + (n % 400)}/live`);
  guest.leave();
}

export const search = () => get("/flats?city=Казань");

/** Спросил цену на даты, каких ещё не спрашивал. */
export const askQuote = (n) => get(quotePath(n));
export const quotePath = (n) => `/flats/${1 + (n % 400)}/quote?from=${day(Math.floor(n / 400))}&to=${day(Math.floor(n / 400) + 20)}`;

/** Бронь номер n: у каждой свои квартира и даты, поэтому они друг другу не мешают. */
export const newBooking = (n) => ({
  flatId: 1 + (n % 400), guestName: `Гость ${n}`, guestEmail: `guest${n}@example.com`,
  checkIn: day(60 + Math.floor(n / 400) * 2), checkOut: day(61 + Math.floor(n / 400) * 2),
});
