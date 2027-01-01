// Выдуманные метрики «Завтраков»: обычная жизнь и то, что в ней случается. Числа идут через step секунд.
/** Имя отеля в родительном падеже: «меню «Маяка»», «у «Маяка»». */
const HOTELS = { gavan: "«Гавани»", topol: "«Тополя»", mayak: "«Маяка»", briz: "«Бриза»" };
export const nameOf = (customer) => HOTELS[customer] ?? customer;
export const PROGRAMS = ["shop", "menu", "orders", "courier"];

/**
 * world({ minutes, step, rates, happened }) — ряды для проигрывателя.
 * rates — запросов в минуту у заказчика; шум — каждая двухсотая ошибка у тех, у кого запросов много.
 * happened — события: { from, to, … } в минутах. broken: "mayak" (share — доля ошибок), error: "mayak" (одна ошибка), silent: "courier", gone: "courier",
 * restarted, memory, cpu: программа; stuck: сколько заказов ждёт; strangers: чужих адресов в минуту.
 */
export function world({ minutes, step = 15, rates, happened = [] }) {
  const ticks = Math.round((minutes * 60) / step) + 1;
  const at = (minute) => Math.round((minute * 60) / step);
  const now = (tick, kind, name) => happened.find((event) => event[kind] !== undefined && (name === undefined || event[kind] === name) && tick >= at(event.from) && tick < at(event.to ?? event.from) + (event.to === undefined ? 1 : 0));
  const series = {};
  const shop = (customer, result, values) => { series[`shop_requests_total{job="shop",instance="shop:8080",page="menu",customer="${customer}",result="${result}"}`] = values; };

  for (const [customer, perMinute] of Object.entries(rates)) {
    const good = [];
    const bad = [];
    let owed = 0;
    let count = 0;
    let seed = customer.length * 7919 + customer.charCodeAt(0);
    // У прежних отелей ошибки случались и раньше. У нового ряда с ошибками нет, пока не случится первая: так и у настоящего счётчика.
    const ok = { good: 0, bad: customer === "briz" ? 0 : 7 };
    for (let tick = 0; tick < ticks; tick += 1) {
      // Гости приходят неровно: то густо, то пусто.
      seed = (seed * 48271) % 2147483647;
      owed += (perMinute * step * (0.3 + (1.4 * seed) / 2147483647)) / 60;
      const outage = now(tick, "broken", customer);
      const single = now(tick, "error", customer) ? 1 : 0;
      let fresh = Math.floor(owed);
      owed -= fresh;
      // Одинокая ошибка — единственный запрос за несколько минут.
      if (happened.some((event) => event.error === customer && Math.abs(tick - at(event.from)) <= at(6))) fresh = 0;
      if (single) ok.bad += 1;
      if (outage && (outage.share ?? 1) === 1) ok.bad += fresh;
      else for (let i = 0; i < fresh; i += 1) {
        count += 1;
        const spoiled = outage ? count % Math.round(1 / outage.share) === 0 : perMinute >= 60 && count % 200 === 0;
        ok[spoiled ? "bad" : "good"] += 1;
      }
      good.push(ok.good || "_");
      bad.push(ok.bad || "_");
    }
    shop(customer, "good", good);
    if (ok.bad > 0) shop(customer, "bad", bad);
  }
  const each = (make) => Array.from({ length: ticks }, (_, tick) => make(tick));
  let strangers = 0;
  if (happened.some((event) => event.strangers)) shop("unknown", "good", each((tick) => (strangers += Math.round(((now(tick, "strangers") ?? { strangers: 0 }).strangers * step) / 60)) || "_"));
  const gone = (tick, job) => now(tick, "gone", job) ?? now(tick, "silent", job);
  /** Чисел от молчащей программы нет: первый пропуск Prometheus помечает сам. */
  const from = (job, values) => values.map((value, tick) => (gone(tick, job) ? (tick > 0 && !gone(tick - 1, job) ? "stale" : "_") : value));
  for (const job of PROGRAMS) {
    const labels = `{job="${job}",instance="${job}:8080"}`;
    series[`up${labels}`] = each((tick) => (now(tick, "silent", job) ? 0 : now(tick, "gone", job) ? (tick > 0 && !now(tick - 1, "gone", job) ? "stale" : "_") : 1));
    let started = 1000;
    let spent = 0;
    series[`process_start_time_seconds${labels}`] = from(job, each((tick) => { if (now(tick, "restarted", job)) started += 500; return started; }));
    series[`process_resident_memory_bytes${labels}`] = from(job, each((tick) => (now(tick, "memory", job) ? 420e6 : 70e6)));
    series[`process_cpu_seconds_total${labels}`] = from(job, each((tick) => Math.round((spent += step * (now(tick, "cpu", job) ? 0.95 : 0.02)) * 100) / 100));
  }
  series['courier_waiting{job="courier",instance="courier:8080"}'] = from("courier", each((tick) => now(tick, "stuck")?.stuck ?? tick % 3));
  return { series, minutes };
}
