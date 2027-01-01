// Съёмка дела agency-sold.
//   node capture/partners.mjs real|before|smoke <куда писать> [мир]        запуск из папки june-2033
// real — среда, 15 июня 2033 года, с 10:40 до 12:40, прокси хранит ответы. before — среда, 8 июня, те же часы неделей раньше, до этой правки.
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { stand } from "../../march-2032/capture/stand.mjs";

const at = (clock, day = "15") => `2033-06-${day}T${clock}+03:00`;
const SCENES = {
  real: { name: "day", from: at("10:40:00"), seconds: 7200, seed: 615, every: 15, stories: [[at("12:03:41"), "price", 2417, 5400], [at("12:04:09"), "book", 2417, "2033-06-17", 3]], sales: [[at("12:24:16"), { apartment: 2417, day: "2033-06-18", nights: 2 }]] },
  before: { name: "day", from: at("10:40:00", "08"), seconds: 7200, seed: 608, every: 15, stories: [], sales: [] },
  smoke: { name: "day", from: at("10:40:00"), seconds: 75, seed: 1, every: 1, stories: [[at("10:40:04"), "price", 2417, 5400], [at("10:40:20"), "book", 2417, "2033-06-17", 3]], sales: [[at("10:40:50"), { apartment: 2417, day: "2033-06-18", nights: 2 }]] },
};
const [name, to, world = "real"] = process.argv.slice(2);
const scene = SCENES[name];
if (!scene || !to) throw new Error("Нужны прогон (real, before или smoke) и папка");
if (name === "before" || world !== "real") process.env.DOOR = "plain";
const out = resolve(to, `partners-${name}${world === "real" ? "" : `-${world}`}`);
mkdirSync(out, { recursive: true });
const MACHINES = ["site", "door", "agencies", "worker"];
const s = stand({ cwd: import.meta.dirname + "/..", folder: "partners", out, world });

s.clean();
await s.start(scene, MACHINES);
await s.until(s.began + scene.seconds * 1000);
s.save("changes.csv", s.sql(`SELECT apartment, at, who, what FROM changes ORDER BY at`));
s.save("messages.csv", s.sql("SELECT id, partner, apartment, state, created_at, sent_at, tries FROM messages ORDER BY created_at"));
// Что о тех же квартирах знает сам «Ключ»: с этим сравнивают записи агентств.
s.save("apartments.jsonl", s.sql(`SELECT json_build_object('id', a.id, 'price', a.price, 'min_nights', a.min_nights, 'taken', (SELECT coalesce(json_agg(json_build_object('day', to_char(day, 'YYYY-MM-DD'), 'nights', nights) ORDER BY day), '[]') FROM bookings b WHERE b.apartment = a.id AND day >= current_date - 5)) FROM apartments a WHERE a.id IN (SELECT apartment FROM changes)`));
s.logs(scene.name, MACHINES);
s.clean();
console.log(`Готово: ${out}`);
