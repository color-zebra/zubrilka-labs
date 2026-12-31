// Ночь: облако обновляет узел. С него просят уйти всех, и каждый, кто записан в бюджете, уходит по очереди.
import { getJson, kubectl, sleep } from "./world.mjs";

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
