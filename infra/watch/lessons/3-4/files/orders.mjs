// Записывает заказ и задание кухне.
import { sql, transaction } from "./lib/base.mjs";
import { ask, serve } from "./lib/http.mjs";
import { log } from "./lib/log.mjs";
import { Counter } from "./lib/metrics.mjs";
import { isOn } from "./lib/switches.mjs";

const KITCHENS = ["http://kitchen:8080"];
const orders = new Counter({ name: "orders_total", help: "Записанные заказы", labelNames: ["customer"] });

async function order({ body, span }) {
  const { room } = body;
  const [known] = await sql`select id from customers where id = ${body.customer}`;
  if (!known) return { status: 404, json: { error: "Такого отеля у нас нет." } };
  const customer = known.id;
  const [dish] = await sql`select id, name from dishes where customer = ${customer} and id = ${Number(body.dish) || 0} and price is not null`;
  if (!dish) return { status: 409, json: { error: "Такого блюда в меню нет." } };

  // Кухня говорит, сколько завтраков ещё возьмёт на завтра.
  const places = await askKitchen(`/places/${customer}`, span);
  if (places.left === 0) return { status: 409, json: { error: "На завтра все завтраки уже разобрали." } };

  // Задание для кухни — строчки: апартамент, блюдо. С сегодняшнего дня под ними ещё и пожелание, если гость его написал.
  const ticket = [room, dish.name];
  const wish = (body.wish ?? "").replaceAll("\r\n", "\n").trim();
  if (isOn("wishes") && wish) ticket.push(wish);

  const id = await transaction(async (sql) => {
    const [order] = await sql`insert into orders (customer, room, dish, day) values (${customer}, ${room}, ${dish.name}, current_date + 1) returning id`;
    await sql`insert into jobs (order_id, ticket, traceparent) values (${order.id}, ${ticket.join("\n")}, ${span.traceparent})`;
    return order.id;
  });
  orders.inc({ customer });
  log.info("заказ записан", { customer, order: id, trace_id: span.traceId });
  return { status: 201, json: { id } };
}

/** Не ответила — спрашиваем ещё раз: бывает, что кухня моргнула. */
async function askKitchen(path, span) {
  for (const address of KITCHENS) {
    for (let attempt = 1; attempt <= 2; attempt += 1) {
      const { status, json } = await ask(`${address}${path}`, { span });
      if (status === 200) return json;
    }
  }
  throw new Error("кухня не ответила");
}

serve({ "POST /orders": order });
