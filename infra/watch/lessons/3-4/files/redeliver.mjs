// Отвозит на кухню заказы, которые courier отложила. Написано утром наспех, ещё не запускали.
//
//   node redeliver.mjs
import { sql } from "./lib/base.mjs";
import { ask } from "./lib/http.mjs";

const jobs = await sql`
  select jobs.id, ticket, orders.id as order, customer, day::text
  from jobs join orders on orders.id = jobs.order_id
  where failed_at is not null order by jobs.id`;

for (const { id, ticket, ...address } of jobs) {
  const [room, dish, ...wish] = ticket.split("\n");
  const { status } = await ask("http://kitchen:8080/breakfasts", { method: "POST", body: { ...address, room, dish, wish: wish.join("\n") } });
  console.log(`Заказ ${address.order}: ${status === 201 ? "отвезли" : "не взяли"}`);
}
process.exit();
