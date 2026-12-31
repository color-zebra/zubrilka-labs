// Цены и скидки. Настройки читает один раз, при запуске.
import { serve, setting, work } from "./common.mjs";
import { WALKS } from "./walks.mjs";

const currency = setting("CURRENCY");
const discount = Number(setting("DISCOUNT"));

serve({
  name: "price",
  routes: {
    "GET /price": async ({ url }) => {
      const walk = WALKS.find(({ id }) => id === url.searchParams.get("walk"));
      if (!walk) return { status: 404, body: { error: "такой прогулки нет" } };
      work(Number(process.env.WORK_MS ?? 5));
      return { body: { walk: walk.id, price: Math.round(walk.price * (1 - discount / 100)), currency, discount } };
    },
  },
});
