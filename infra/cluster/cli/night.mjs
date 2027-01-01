// Ночь: облако обновляет узел. С него просят уйти всех, и каждый, кто записан в бюджете, уходит по очереди.
import { copies, crowd } from "./cluster.mjs";
import { describe, getJson, kubectl, sleep, step, until } from "./world.mjs";

/** { done, left, seconds }: кончилась ли ночь и кто так и не дал себя выселить. */
export async function night(limit = 150_000) {
  const { items } = await getJson(["pods", "-n", "tours"]);
  const left = new Map(items.filter(({ metadata }) => !metadata.deletionTimestamp).map(({ metadata }) => [metadata.name, metadata.uid]));
  const began = Date.now();
  while (left.size > 0 && Date.now() - began < limit) {
    await Promise.all([...left].map(async ([name, uid]) => {
      const body = { apiVersion: "policy/v1", kind: "Eviction", metadata: { name, namespace: "tours" }, deleteOptions: { preconditions: { uid } } };
      const { code, err } = await kubectl(["create", "--raw", `/api/v1/namespaces/tours/pods/${name}/eviction`, "-f", "-"], { input: JSON.stringify(body) });
      if (code === 0 || /not found|Conflict|UID/i.test(err)) left.delete(name);
    }));
    if (left.size > 0) await sleep(1000);
  }
  return { done: left.size === 0, left: [...left.keys()], seconds: Math.round((Date.now() - began) / 1000) };
}

/** Ночь, а гости всё равно заходят: что ответило облако и что увидели гости. */
export async function nightWithGuests() {
  let result;
  const answers = await crowd("/", 10, async () => {
    await sleep(1000);
    step("Облако просит все копии уйти с узла. Жду, пока уйдёт последняя…");
    result = await night();
    step("Облако больше никого не просит. Жду, пока проснутся последние копии…");
    // Узел свободен, но ночь для гостей кончится, когда проснутся последние копии.
    const awake = async () => (await Promise.all(["site", "api", "price"].map((app) => copies(app)))).every((list) => list.length > 0 && list.every(({ ready }) => ready));
    await sleep(2000);
    await until(awake, 45_000, 1000);
    await sleep(2000);
  });
  const priceless = ({ text }) => text.includes("уточняется");
  const bad = answers.filter((answer) => answer.status !== 200 || priceless(answer));
  const last = bad.at(-1);
  return { ...result, answers, bad, last: last && (last.status === 200 ? "страница без цен" : `${describe(last)}${last.text ? `, ${last.text.slice(0, 120)}` : ""}`) };
}
