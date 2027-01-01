// lab guests: поток гостей, пока его не остановят, и что они видят.
import { crowd } from "./cluster.mjs";
import { kubectl, sleep } from "./world.mjs";

export const FLOWS = { price: "/price?walk=roofs", api: "/api/seats?walk=roofs" };
/** Сколько запросов в секунду и сколько секунд: к api идут дольше, ему нужно добраться до десятка копий. */
const PACE = { price: [100, 90], api: [110, 150] };
export const median = (list) => list.toSorted((a, b) => a - b)[Math.floor(list.length / 2)] ?? 0;

export async function guests(app) {
  const [rate, seconds] = PACE[app];
  console.log(`Гости идут к ${app}, ${rate} запросов в секунду, ${seconds} секунд. Остановить — Ctrl+C.\n`);
  console.log("секунда  копий  ответов  ошибок  обычный ответ");
  await crowd(FLOWS[app], rate, async (answers) => {
    let from = 0;
    for (let second = 5; second <= seconds; second += 5) {
      await sleep(5000);
      const part = answers.slice(from);
      from = answers.length;
      const good = part.filter(({ status }) => status === 200);
      const { out } = await kubectl(["get", "deployment", app, "-o", "jsonpath={.status.readyReplicas}"]);
      console.log(`${String(second).padStart(7)}${String(out || 0).padStart(7)}${String(good.length).padStart(9)}${String(part.length - good.length).padStart(8)}${`${median(good.map(({ ms }) => ms))} мс`.padStart(15)}`);
    }
  });
}
