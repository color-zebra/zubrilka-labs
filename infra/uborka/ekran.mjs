// Экран в холле: раз в секунду показывает, какие апартаменты готовы. Адрес «Уборки» он узнаёт один раз, при запуске, —
// так ведут себя многие программы. Что показал последним, пишет в файл: его читает лаборатория.
import { lookup } from "node:dns/promises";
import { writeFileSync } from "node:fs";
import { get } from "node:http";

const { NAME, STATE = "/run/ekran/state.json" } = process.env;
const { address } = await lookup(NAME, 4);
console.log(`Экран: ${NAME} — это ${address}, запомнил`);

function show(ok, note) {
  writeFileSync(STATE, JSON.stringify({ at: Date.now(), ok, note, address }));
}
setInterval(() => {
  const request = get({ host: address, path: "/rooms", headers: { Host: NAME, "User-Agent": "ekran-v-holle" }, timeout: 2000 }, (response) => {
    response.on("error", (error) => show(false, error.message)).resume();
    show(response.statusCode === 200, `код ${response.statusCode}`);
  });
  request.on("timeout", () => request.destroy(new Error("молчит")));
  request.on("error", (error) => show(false, error.message));
}, 1000);
