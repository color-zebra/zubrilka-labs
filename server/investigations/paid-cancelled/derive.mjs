// Улики дела paid-cancelled из сырого вывода. Прогон — pay-real стенда june-2033: среда, 8 июня 2033 года, с 12:20 до 15:20.
// Часы у машин сдвинуты целиком, строки журналов взяты как есть. В базе суммы в копейках, в таблицах дела — в рублях.
const lines = (text) => text.split("\n").filter(Boolean);
const cells = (text) => lines(text).map((line) => line.split(";"));
const number = (n) => String(n).replace(/\B(?=(\d{3})+$)/g, " ");
const rub = (kopecks) => `${number(Math.round(Number(kopecks) / 100))} ₽`;
const clock = (stamp) => stamp.slice(11, 16);
const second = (stamp) => stamp.slice(11, 19);
const STEP = 10;
const FROM = 13 * 60 + 20;
const minute = (stamp) => Number(stamp.slice(11, 13)) * 60 + Number(stamp.slice(14, 16));
const STATUS = { cancelled: "снята", waiting: "ждёт оплаты", confirmed: "подтверждена" };

export default ({ read }) => {
  const told = lines(read("guests.jsonl")).map((line) => JSON.parse(line)).filter((one) => one.story);
  const booking = String(told.find((one) => one.what === "booked").id);
  const { guest } = told[0];
  const server = lines(read("day/server.log"));
  const service = lines(read("day/service.log"));
  const events = cells(read("events.csv"));
  const cases = cells(read("cases.csv"));
  const history = cells(read("history.csv"));
  const bookings = cells(read("bookings.csv"));
  const payments = cells(read("payments.csv"));
  const [payment] = payments.filter((row) => row[1] === booking);

  const holds = server.filter((line) => line.includes("[hold]"));
  const confirmed = history.filter((row) => row[3].startsWith("оплачена"));
  const points = Array.from({ length: 12 }, (_, i) => FROM + i * STEP);
  const count = (stamps) => points.map((from) => stamps.filter((at) => minute(at) >= from && minute(at) < from + STEP).length);

  // Кто возвращался к брони до оплаты: порядок запросов каждой брони из журнала сервера.
  const steps = new Map();
  for (const line of server) {
    const found = /(PATCH|POST) \/bookings\/(\d+)(\/pay)? (200|303) /.exec(line);
    if (found) steps.set(found[2], [...(steps.get(found[2]) ?? []), found[3] ? "pay" : "change"]);
  }
  const paidOrders = new Set(events.filter((row) => row[4] === "succeeded").map((row) => row[2]));
  const paidBookings = new Set(payments.filter((row) => paidOrders.has(row[0])).map((row) => row[1]));
  const status = new Map(bookings.map((row) => [row[0], row[5]]));
  const mismatched = new Set(cases.filter((row) => row[3] === "сумма не та").map((row) => row[2]));
  const groups = { "поменяли, потом нажали «Оплатить»": [], "нажали «Оплатить», вернулись и поменяли": [], "нажали «Оплатить», вернулись, но не меняли": [], "сразу нажали «Оплатить»": [] };
  const names = Object.keys(groups);
  for (const [id, list] of steps) {
    if (!paidBookings.has(id)) continue;
    const change = list.indexOf("change");
    const pay = list.indexOf("pay");
    const kind = change >= 0 ? (change < pay ? 0 : 1) : list.filter((one) => one === "pay").length > 1 ? 2 : 3;
    groups[names[kind]].push(id);
  }
  return {
    chart: { series: { "подтвердили": count(confirmed.map((row) => row[1])), "сняли через час": count(holds) } },
    // Весь день — 28 строк. В таблице дела остаются те, что с 13:30: среди них и бронь гостьи.
    cases: { rows: cases.filter((row) => row[3] === "сумма не та" && minute(row[0]) >= 13 * 60 + 30).map((row) => [clock(row[0]), row[2], rub(row[4]), rub(row[5]), STATUS[row[6]]]) },
    booking: { rows: history.filter((row) => row[0] === booking).map((row) => [second(row[1]), row[2], row[3]]) },
    payment: { lines: ["payments", ...payments.filter((row) => row[1] === booking).map((row) => `  id=${row[0]} booking=${row[1]} amount=${row[2]} status=${row[3]} service_id=${row[4]} created=${second(row[5])}`), "payment_events", ...events.filter((row) => row[2] === payment[0]).map((row) => `  id=${row[0]} received=${second(row[1])} order=${row[2]} amount=${row[3]} status=${row[4]}`)].join("\n") },
    visits: { lines: [`$ grep 'guest=${guest} ' server.log`, ...server.filter((line) => line.includes(`guest=${guest} `)).slice(0, 9)].join("\n") },
    service: { lines: [`$ grep -E '${payment[0]}|${payment[4]}' payments.log`, ...service.filter((line) => line.includes(payment[0]) || line.includes(payment[4]))].join("\n") },
    all: { rows: names.map((name) => [name, number(groups[name].length), number(groups[name].filter((id) => status.get(id) === "confirmed").length), number(groups[name].filter((id) => mismatched.has(id)).length)]) },
  };
};
