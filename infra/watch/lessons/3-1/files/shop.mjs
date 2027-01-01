// Витрина: страница с меню и приём заказа.
import { ask, serve } from "./lib/http.mjs";
import { Counter } from "./lib/metrics.mjs";
import { donePage, menuPage, sorryPage } from "./lib/pages.mjs";

const requests = new Counter({
  name: "shop_requests_total",
  help: "Ответы гостям",
  labelNames: ["page", "result"],
});

async function menu({ params, query, span }) {
  const { status, json } = await ask(`http://menu:8080/menu/${encodeURIComponent(params.customer)}`, { span });
  if (status === 404) return { status: 404, html: sorryPage("Такого отеля у нас нет.") };
  if (status !== 200) return { status: 500, html: sorryPage("Меню сейчас не открывается.") };
  return { html: menuPage(json, query) };
}

async function order({ params, body, span }) {
  const { status, json } = await ask("http://orders:8080/orders", { method: "POST", body: { ...body, customer: params.customer }, span, wait: 5000 });
  if (status === 404 || status === 409) return { status, html: sorryPage(json.error) };
  if (status !== 201) return { status: 500, html: sorryPage("Заказ не записался.") };
  return { status: 201, html: donePage(json) };
}

const isBad = ({ status = 200 }) => status >= 500;

serve({ "GET /:customer/": menu, "POST /:customer/order": order }, {
  after({ page }, answer) {
    requests.inc({ page, result: isBad(answer) ? "bad" : "good" });
  },
});
