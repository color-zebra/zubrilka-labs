// Корзина — чужая программа, её ставят Helm-чартом. Хранит выбранное, пока не выйдет срок.
import { randomUUID } from "node:crypto";
import { readBody, serve } from "./common.mjs";

const HOURS = Number(process.env.KEEP_HOURS ?? 24);
const carts = new Map();
let shift = 0;
const now = () => Date.now() + shift;

serve({
  name: "cart",
  routes: {
    "POST /cart": async ({ request }) => {
      const id = randomUUID();
      carts.set(id, { items: (await readBody(request)).items ?? [], until: now() + HOURS * 3600e3 });
      return { status: 201, body: { id } };
    },
    "GET /cart": async ({ url }) => {
      const cart = carts.get(url.searchParams.get("id"));
      return cart && cart.until > now() ? { body: { items: cart.items } } : { status: 404, body: { error: "корзина пуста" } };
    },
  },
  lab: { forward: (query) => { shift += Number(query.get("hours")) * 3600e3; } },
});
