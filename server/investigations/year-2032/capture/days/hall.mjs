// 5 августа 2032 года, съезд: 240 человек в одном зале, у зала один адрес в интернете. Каждый входит в «Ключ» со своей почтой, чтобы
// узнать код от двери. Рядом обычный день: гости входят из дома, два больших офиса — каждый со своего адреса, а кто-то с одного
// адреса понемногу пробует чужие почты.
import { writeFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { ask, at, end, numbersFrom, scenario, start, until } from "../people.mjs";

const HALL = "203.0.113.77";
const OFFICES = [["198.51.100.24", 95_000], ["203.0.113.180", 130_000]];
const STRANGER = "192.0.2.66";
const TAKEN = new Set([HALL, STRANGER, ...OFFICES.map(([address]) => address)]);
const MINUTE = 60_000;

/** Кто когда садится входить и что сделает не так. Первые полчаса идёт регистрация, людей больше. */
export function hall() {
  const { random, between, one } = numbersFrom(scenario.seed);
  const ids = new Set();
  while (ids.size < 240) ids.add(200_001 + Math.floor(random() * 6000));
  return [...ids].map((id) => ({ id, comes: random() < 0.3 ? between(0, 30 * MINUTE) : between(30 * MINUTE, 130 * MINUTE), mistakes: mistakes(random, between), seed: one([1, 2, 3]) * 1000 + id }));
}
/** Одна попытка из восьми неверная; ошибшийся ошибается снова чаще. Иногда опечатка не в пароле, а в почте. */
function mistakes(random, between) {
  const list = [];
  for (let chance = 0.12; random() < chance && list.length < 3; chance = 0.3) list.push({ what: random() < 0.25 ? "email" : "password", pause: between(7000, 45_000) });
  return list;
}

const attempt = (id, address, mistake) =>
  ask("POST", "/login", { address, kind: "POST login", note: { address },
    body: { email: `guest${id}@${mistake?.what === "email" ? "exmaple.com" : "example.com"}`, password: mistake?.what === "password" ? "mistake" : "correct" } });

/** Человек входит, пока не войдёт. После отказа ждёт: кто минуту, кто обещанные десять. */
async function person({ id, mistakes, seed }, address, mobile) {
  const { random, between } = numbersFrom(seed);
  let place = address;
  for (let refused = 0, tries = 0; Date.now() < end && refused < 6; ) {
    const { status, data } = await attempt(id, place, mistakes[tries]);
    if (status === 201) {
      await sleep(between(300, 1200));
      return ask("GET", "/bookings/mine", { address: place, session: data.session });
    }
    if (status === 429) {
      refused += 1;
      if (refused >= 2 && random() < 0.08) place = mobile;
      await sleep(random() < 0.55 ? between(20_000, 4 * MINUTE) : between(10 * MINUTE, 13 * MINUTE));
    } else {
      await sleep(mistakes[tries]?.pause ?? 5000);
      tries += 1;
    }
  }
}

/** Дома у каждого свой адрес. */
const homeAddress = (one) => {
  for (;;) {
    const address = `${one(["192.0.2", "198.51.100", "203.0.113"])}.${1 + Math.floor(one([...Array(254).keys()]))}`;
    if (!TAKEN.has(address)) return address;
  }
};
async function others(mean, from) {
  const { random, between, one, gap } = numbersFrom(scenario.seed + mean);
  for (;;) {
    await sleep(gap(mean));
    if (Date.now() > end) return;
    const id = 200_001 + Math.floor(random() * 6000);
    person({ id, mistakes: mistakes(random, between), seed: id }, from ?? homeAddress(one), homeAddress(one));
  }
}
/** Чужой пробует почты по одной, не торопясь. */
async function stranger() {
  const { random, gap } = numbersFrom(66);
  for (;;) {
    await sleep(gap(2.4 * MINUTE));
    if (Date.now() > end) return;
    await attempt(Math.floor(random() * 90_000) + 300_000, STRANGER, { what: "password" });
  }
}

export default async function play() {
  const { one } = numbersFrom(7);
  for (const guest of hall()) until(start + (scenario.quick ? guest.comes / 130 : guest.comes)).then(() => person(guest, HALL, homeAddress(one)));
  until(start - 30_000).then(() => {
    others(10_000);
    for (const [address, mean] of OFFICES) others(mean, address);
    stranger();
  });
  await until(at(scenario.quick ? "09:00:30" : "11:09:30"));
  writeFileSync("/out/about.json", JSON.stringify({ addresses: [HALL, ...OFFICES.map(([address]) => address), STRANGER] }));
}
