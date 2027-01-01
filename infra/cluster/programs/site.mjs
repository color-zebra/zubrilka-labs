// Страница с прогулками. За ценами ходит к программе price, за прогулками — к api.
import { serve, setting, VERSION } from "./common.mjs";

const API = setting("API_URL");
const PRICE = setting("PRICE_URL");
const CART = setting("CART_URL");
const get = async (url) => {
  const { hostname } = new URL(url);
  // Каждый раз новое соединение: в старом запрос теряется, если копия закрылась в ту же миллисекунду.
  const response = await fetch(url, { headers: { connection: "close" }, signal: AbortSignal.timeout(3000) }).catch((error) => {
    throw new Error(`${hostname} не отвечает: ${error.cause?.code ?? error.message}`);
  });
  if (!response.ok) throw new Error(`${hostname} ответил ${response.status}`);
  return response.json();
};
const page = (title, body) => ({
  type: "text/html; charset=utf-8",
  body: `<!doctype html><html lang="ru"><meta charset="utf-8"><title>${title}</title><h1>${title}</h1>${body}<footer>Версия ${VERSION}</footer></html>`,
});

serve({
  name: "site",
  // Версия 2.5.0 перед работой загружает карты прогулок, это двадцать секунд.
  boot: VERSION === "2.5.0" ? 20_000 : 0,
  routes: {
    "GET /": async () => {
      const walks = await get(`${API}/api/walks`);
      // Без цены страницу показать можно, без самих прогулок — нет.
      const prices = await Promise.all(walks.map(({ id }) => get(`${PRICE}/price?walk=${id}`).catch(() => null)));
      const rows = walks.map(({ title, minutes }, i) => `<li>${title}, ${minutes} минут — ${prices[i] ? `${prices[i].price} ${prices[i].currency}` : "цена уточняется"}</li>`);
      const news = { "2.4.0": "<p>Детям до семи лет — бесплатно</p>", "2.5.0": "<p>Новинка: прогулка на крышу театра</p>" }[VERSION] ?? "";
      return page("Экскурсии", `${news}<ul>${rows.join("")}</ul>`);
    },
    "GET /checkout": async ({ url }) => {
      const { items } = await get(`${CART}/cart?id=${url.searchParams.get("id")}`);
      return page("Оформление", `<p>Прогулок в корзине: ${items.length}</p>`);
    },
  },
});
