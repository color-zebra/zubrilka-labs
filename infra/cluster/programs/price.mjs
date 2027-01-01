// Цены и скидки. Настройки читает один раз, при запуске.
import { readFile } from "node:fs/promises";
import { oneByOne, say, serve, setting, VERSION, work } from "./common.mjs";
import { WALKS } from "./walks.mjs";

say(`price ${VERSION}: читаю настройки`);
await new Promise((resolve) => setTimeout(resolve, 2000));
const currency = setting("CURRENCY");
// Скидка — настройкой или файлом. Файл перечитываем на каждый запрос, настройку знаем только ту, с которой запустились.
const FILE = process.env.DISCOUNT_FILE;
const fixed = FILE ? null : Number(setting("DISCOUNT"));
const getDiscount = async () => (FILE ? Number((await readFile(FILE, "utf8")).trim()) : fixed);

const season = oneByOne();

serve({
  name: "price",
  // 3.4.0 перед работой читает все сезоны в память.
  boot: VERSION === "3.4.0" ? 4000 : 0,
  routes: {
    "GET /price": async ({ url }) => {
      const walk = WALKS.find(({ id }) => id === url.searchParams.get("walk"));
      if (!walk) return { status: 404, body: { error: "такой прогулки нет" } };
      // С версии 3.3.0 цена зависит от сезона, и считать её дольше.
      if (VERSION === "3.3.0") await season();
      else work(5);
      const discount = await getDiscount();
      const price = Math.round(walk.price * (1 - discount / 100));
      // Версия 3.2.0 вышла с ошибкой: переводит цену из тиынов, хотя она уже в тенге.
      return { body: { walk: walk.id, price: VERSION === "3.2.0" ? price / 100 : price, currency, discount } };
    },
  },
});
