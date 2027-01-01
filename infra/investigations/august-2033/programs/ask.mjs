// Спросить «Календарь» несколько раз подряд; каждый раз — новое соединение.   node /app/ask.mjs <сколько раз>
import http from "node:http";
for (let i = 1; i <= Number(process.argv[2]); i += 1) {
  const from = performance.now();
  await new Promise((done, fail) => http.get({ host: "calendar", path: `/dates?flat=${4000 + i}&day=2033-09-09&flex=3`, agent: false }, (response) => {
    response.resume().on("end", () => { console.log(`${String(i).padStart(2)}  ${response.headers["x-copy"]}  ${response.statusCode}  ${Math.round(performance.now() - from)}ms`); done(); });
  }).on("error", fail));
}
