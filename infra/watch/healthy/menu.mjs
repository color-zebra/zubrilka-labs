// Меню каждого заказчика.
import { sql } from "./lib/base.mjs";
import { serve } from "./lib/http.mjs";
import { log } from "./lib/log.mjs";

async function menu({ params }) {
  const [customer] = await sql`select id, name, kitchen_open from customers where id = ${params.customer}`;
  if (!customer) return { status: 404, json: { error: "Такого заказчика нет" } };
  if (!customer.kitchen_open) return { json: { name: customer.name, open: false, dishes: [] } };

  const rows = await sql`select id, name, price from dishes where customer = ${customer.id} order by id`;
  const dishes = [];
  for (const { id, name, price } of rows) {
    if (price === null) {
      log.error("у блюда нет цены, в меню оно не попало", { customer: customer.id, dish: id });
      continue;
    }
    dishes.push({ id, name, price: `${price.toLocaleString("ru")} ₸` });
  }
  return { json: { name: customer.name, open: true, dishes } };
}

serve({ "GET /menu/:customer": menu });
