// Кластер глазами лаборатории: копии программ, команды для них и возврат всего к содержимому папки.
import { existsSync } from "node:fs";
import { getJson, kubectl, run, sleep, Stop, TOURS, until, visit } from "./world.mjs";

/** Кластер на месте и готов отвечать. */
export async function doctor() {
  const awake = async () => {
    if (!existsSync(process.env.KUBECONFIG)) return false;
    const { out } = await kubectl(["get", "pods", "-A", "-l", "app in (traefik, base)", "--no-headers"]);
    const { out: dns } = await kubectl(["get", "pods", "-n", "kube-system", "-l", "k8s-app in (kube-dns, metrics-server)", "--no-headers"]);
    return `${out}\n${dns}`.match(/ 1\/1 /g)?.length === 4;
  };
  if (await awake()) return;
  console.log("Кластер ещё просыпается, жду…");
  if ((await until(awake, 120_000, 1000)) === null) {
    throw new Stop("Кластер не отвечает. На своём компьютере, в папке infra/cluster, выполните: docker compose up -d. Не помогло — docker compose down -v, потом снова docker compose up -d. Папка tours при этом останется.");
  }
}

/** Живые копии программы, старшие первыми. Уходящие не считаем. */
export async function copies(app, namespace = "tours") {
  const { items } = await getJson(["pods", "-n", namespace, "-l", `app=${app}`]);
  return items
    .filter(({ metadata }) => !metadata.deletionTimestamp)
    .map(({ metadata, spec, status }) => {
      const [container] = status.containerStatuses ?? [];
      return {
        name: metadata.name,
        ready: status.conditions?.some(({ type, status: value }) => type === "Ready" && value === "True") ?? false,
        restarts: container?.restartCount ?? 0,
        last: container?.lastState?.terminated,
        waiting: container?.state?.waiting?.reason,
        image: spec.containers[0].image,
        born: metadata.creationTimestamp,
      };
    })
    .sort((a, b) => a.born.localeCompare(b.born));
}
export const restartsOf = async (app) => (await copies(app)).reduce((sum, { restarts }) => sum + restarts, 0);

/** Команда лаборатории программе: порт 9090, мимо Service и сетевых правил. */
export async function tell(pod, command, namespace = "tours") {
  const { code, out, err } = await kubectl(["get", "--raw", `/api/v1/namespaces/${namespace}/pods/${pod}:9090/proxy/${command}`]);
  if (code !== 0) throw new Error(`Копия ${pod} не приняла команду ${command}: ${err}`);
  return JSON.parse(out);
}
export async function base(command) {
  const [copy] = await copies("base", "outside");
  return tell(copy.name, command, "outside");
}

/** Утро: всё, что заведено в кластере, исчезает, и CI выкатывает то, что лежит в папке. */
export async function morning({ wait, folder, outside } = {}) {
  // Кластер может не принять просьбу с первого раза: повторяем, пока пространство и правда не исчезнет.
  const gone = async () => {
    const { code } = await kubectl(["delete", "namespace", "tours", "--ignore-not-found"], { limit: 90 });
    return code === 0 && (await kubectl(["get", "namespace", "tours", "--ignore-not-found", "-o", "name"])).out.trim() === "";
  };
  if ((await until(gone, 120_000, 1000)) === null) throw new Stop("Не получилось убрать пространство tours. На своём компьютере, в папке infra/cluster, выполните: docker compose restart cluster. Потом проверьте ещё раз.");
  const { code, err } = await kubectl(["create", "namespace", "tours"]);
  if (code !== 0) throw new Error(`Не получилось подготовить кластер: ${err}`);
  await base("clear");
  await outside?.();
  return deploy({ wait, folder });
}

/** На занятом кластере новые копии появляются раньше, чем скрипт дойдёт до следующей строки. Порядок строк тогда виден. */
const BUSY = { "BASH_FUNC_kubectl%%": '() { command kubectl "$@"; local code=$?; [ "$1 $2" = "rollout restart" ] && sleep 5; return $code; }' };

export async function deploy({ wait = "3s", folder = TOURS, busy = false } = {}) {
  const { code, out, err } = await run("bash", [`${folder}/deploy.sh`], { env: { WAIT: wait, ...(busy ? BUSY : {}) }, limit: 300 });
  // Выкатка, которая дождалась не всех копий, — ещё не ошибка файлов: что из неё вышло, увидит гость.
  const broken = code !== 0 && !/timed out waiting|exceeded its progress deadline/.test(err);
  return { code, out, err, broken };
}

/** Даём кластеру успокоиться: все копии готовы или прошло limit. */
export async function settle(limit = 20_000) {
  await until(async () => {
    const { items } = await getJson(["deployments", "-n", "tours"]);
    return items.length > 0 && items.every(({ spec, status, metadata }) => status.observedGeneration === metadata.generation && status.updatedReplicas === spec.replicas && status.availableReplicas === spec.replicas && status.replicas === spec.replicas);
  }, limit);
  // Вход узнаёт о новых адресах чуть позже, чем копии становятся готовы: новости он читает раз в две секунды.
  await until(async () => (await visit("/")).status === 200, 3000);
  await sleep(2500);
}

/** Поток гостей: rate запросов в секунду, пока идёт работа. Возвращает все ответы. */
export async function crowd(path, rate, work) {
  const answers = [];
  const going = new Set();
  const timer = setInterval(() => {
    const call = visit(path, { wait: 10_000 }).then((answer) => { answers.push({ ...answer, at: Date.now() }); going.delete(call); });
    going.add(call);
  }, 1000 / rate);
  try {
    await work(answers);
  } finally {
    clearInterval(timer);
    await Promise.all(going);
  }
  return answers;
}
