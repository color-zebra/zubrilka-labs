// Страница с прогулками. За ценами ходит к программе price, за прогулками — к api.
import { serve, setting, VERSION } from "./common.mjs";

const API = setting("API_URL");
const PRICE = setting("PRICE_URL");
const get = async (url) => {
  const response = await fetch(url, { signal: AbortSignal.timeout(3000) });
  if (!response.ok) throw new Error(`${new URL(url).hostname} ответил ${response.status}`);
  return response.json();
};
const page = (title, body) => ({
  type: "text/html; charset=utf-8",
  body: `<!doctype html><html lang="ru"><meta charset="utf-8"><title>${title}</title><h1>${title}</h1>${body}<footer>Версия ${VERSION}</footer></html>`,
});

serve({
  name: "site",
  boot: Number(process.env.BOOT_MS ?? 0),
  routes: {
    "GET /": async () => {
      const walks = await get(`${API}/api/walks`);
      const prices = await Promise.all(walks.map(({ id }) => get(`${PRICE}/price?walk=${id}`)));
      const rows = walks.map(({ title, minutes }, i) => `<li>${title}, ${minutes} минут — ${prices[i].price} ${prices[i].currency}</li>`);
      return page("Экскурсии", `<ul>${rows.join("")}</ul>`);
    },
  },
});
