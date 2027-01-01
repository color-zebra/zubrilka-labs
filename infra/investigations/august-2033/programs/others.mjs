// Остальные программы «Ключа»: держат свои тридцать соединений с базой и изредка что-то спрашивают.
import pg from "pg";
const OTHERS = { photos: 6, mail: 4, refunds: 2, docs: 4, intake: 4, exports: 4, "door-codes": 3, reports: 3 };
for (const [name, count] of Object.entries(OTHERS)) for (let i = 0; i < count; i += 1) {
  const client = new pg.Client({ application_name: name });
  await client.connect();
  setInterval(() => client.query("SELECT count(*) FROM bookings WHERE flat_id = $1", [Math.ceil(Math.random() * 30000)]), 1500 + Math.random() * 4000);
}
