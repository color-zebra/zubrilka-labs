// Выкатка по одной копии: остановить, запустить новый выпуск, дождаться, пока назовёт свой номер, перейти к следующей.
// Копию с пометкой пропускает. compose — чем звать docker compose, held — помеченная копия.
import { setTimeout as sleep } from "node:timers/promises";

export async function rollout({ release, from, copies, held, compose, clock }) {
  const lines = [];
  const say = (text) => lines.push(`${new Date(Date.now() + clock + 3 * 3_600_000).toISOString().replace("Z", "+03:00")} [rollout] ${text}`);
  const env = Object.fromEntries(copies.map((copy) => [`RELEASE_${copy.at(-1)}`, String(copy === held ? 2089 : from)]));
  const began = Date.now();
  say(`release ${release}, copies: ${copies.join(" ")}`);
  for (const copy of copies) {
    if (copy === held) {
      say(`${copy} on hold since 2031-11-13 (zakhar), skipped`);
      continue;
    }
    const started = Date.now();
    env[`RELEASE_${copy.at(-1)}`] = String(release);
    compose(env, "up", "-d", "--no-deps", copy);
    for (;;) {
      const answer = await ask(compose, env, copy);
      if (answer?.release === release) break;
      if (Date.now() - started > 60_000) throw new Error(`${copy} не поднялась: docker compose logs ${copy}`);
      await sleep(300);
    }
    say(`${copy} ready, release ${release}, ${((Date.now() - started) / 1000).toFixed(1)}s`);
  }
  say(`done in ${((Date.now() - began) / 1000).toFixed(0)}s`);
  return { log: `${lines.join("\n")}\n`, env };
}

/** Что копия отвечает о себе; null — ещё не отвечает. */
export async function ask(compose, env, copy) {
  try {
    return JSON.parse(compose(env, "exec", "-T", copy, "node", "-e", "fetch('http://localhost:3001/release').then((r)=>r.text()).then(console.log)"));
  } catch {
    return null;
  }
}
