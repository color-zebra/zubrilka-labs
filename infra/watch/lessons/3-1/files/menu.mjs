// Меню каждого заказчика.
import { sql } from "./lib/base.mjs";
import { serve } from "./lib/http.mjs";

async function menu({ params }) {
  const [customer] = await sql`select id, name, kitchen_open from customers where id = ${params.customer}`;
  if (!customer) return { status: 404, json: { error: "Такого заказчика нет" } };
  if (!customer.kitchen_open) return { json: { name: customer.name, open: false, dishes: [] } };

  const rows = await sql`select id, name, price from dishes where customer = ${customer.id} order by id`;
  const dishes = rows.map(({ id, name, price }) => ({ id, name, price: `${price.toLocaleString("ru")} ₸` }));
  return { json: { name: customer.name, open: true, dishes } };
}

serve({ "GET /menu/:customer": menu });
