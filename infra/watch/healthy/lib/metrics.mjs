// Счётчики для Prometheus. Пользуются ими так же, как в библиотеке prom-client.
//
//   const requests = new Counter({ name: "shop_requests_total", help: "Ответы гостям", labelNames: ["page"] });
//   requests.inc({ page: "menu" });
const all = [];

class Metric {
  constructor({ name, help, labelNames = [] }) {
    Object.assign(this, { name, help, labelNames, rows: new Map() });
    if (labelNames.length === 0) this.rows.set("", 0);
    all.push(this);
  }
  change(labels, next) {
    const stranger = Object.keys(labels).find((label) => !this.labelNames.includes(label));
    if (stranger) throw new Error(`У счётчика ${this.name} нет метки ${stranger}: её нужно назвать в labelNames`);
    const key = this.labelNames.filter((label) => labels[label] !== undefined).map((label) => `${label}=${JSON.stringify(String(labels[label]))}`).join(",");
    this.rows.set(key, next(this.rows.get(key) ?? 0));
  }
}
export class Counter extends Metric {
  type = "counter";
  inc(labels = {}, by = 1) { this.change(labels, (now) => now + by); }
}
export class Gauge extends Metric {
  type = "gauge";
  set(labels, value) { this.change(labels, () => value); }
}

/** Страница /metrics: её раз в секунду читает Prometheus. */
export const metricsPage = () => all.map(({ name, help, type, rows }) =>
  [`# HELP ${name} ${help}`, `# TYPE ${name} ${type}`, ...[...rows].map(([labels, value]) => `${name}${labels && `{${labels}}`} ${value}`)].join("\n")).join("\n") + "\n";
