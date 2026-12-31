// Каталог сотрудников банка. Раз в сорок минут рассылает перемены, которые накопились, и пишет у себя, что отправил и что ему ответили.
// Просьбы записаны так, как их печатает Microsoft Entra с настройкой aadOptscim062020, то есть по стандарту RFC 7644:
// https://learn.microsoft.com/entra/identity/app-provisioning/application-provisioning-config-problem-scim-compatibility
import { createWriteStream } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { ask, at, end, numbersFrom, stamp, until } from "./people.mjs";

const schemas = ["urn:ietf:params:scim:api:messages:2.0:PatchOp"];
const out = createWriteStream("/out/catalog.log");
const { between } = numbersFrom(40);

async function send(method, path, Operations) {
  const { status } = await ask(method, encodeURI(path), { key: "otrog-catalog", address: "198.51.100.200", body: Operations && { schemas, Operations }, kind: `${method} catalog` });
  out.write(`${stamp()} ${method} ${path} -> ${status}${Operations ? `\n  ${JSON.stringify(Operations)}` : ""}\n`);
  await sleep(between(150, 700));
}

/** Одна перемена в банке — свои просьбы. */
export const joins = (person, group) => async () => {
  await send("GET", `/scim/v2/Groups/${group}?excludedAttributes=members`);
  await send("PATCH", `/scim/v2/Groups/${group}`, [{ op: "add", path: "members", value: [{ value: person }] }]);
};
export const leaves = (person, group) => async () => {
  await send("GET", `/scim/v2/Groups/${group}?excludedAttributes=members`);
  await send("PATCH", `/scim/v2/Groups/${group}`, [{ op: "remove", path: `members[value eq "${person}"]` }]);
};
export const renames = (person, from, to) => async () => {
  await send("GET", `/scim/v2/Users?filter=userName eq "${from}"`);
  await send("PATCH", `/scim/v2/Users/${person}`, [{ op: "replace", path: "userName", value: to }]);
};
export const stops = (person, email) => async () => {
  await send("GET", `/scim/v2/Users?filter=userName eq "${email}"`);
  await send("PATCH", `/scim/v2/Users/${person}`, [{ op: "replace", path: "active", value: false }]);
};

/** rounds — во сколько обход и какие перемены к нему накопились. */
export async function runCatalog(rounds) {
  for (const [time, changes] of rounds) {
    if (at(time) > end) return;
    await until(at(time));
    out.write(`${stamp()} cycle started, changes: ${changes.length}\n`);
    for (const change of changes) await change();
    out.write(`${stamp()} cycle finished\n`);
  }
}
