// Всё, что лаборатория делает с машинами: выполнить команду, перезагрузить, вернуть к началу урока, промотать ночь.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { startPhones, stopPhones } from "./phones.mjs";
import { FAST, LAB, ROLES, Stop, sleep, until } from "./world.mjs";

function run(program, args) {
  return new Promise((resolve) => {
    const child = spawn(program, args, { stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    let err = "";
    child.stdout.on("data", (part) => (out += part));
    child.stderr.on("data", (part) => (err += part));
    // Ни одна команда лаборатории не идёт дольше двух минут: дольше — значит, зависла.
    const timer = setTimeout(() => child.kill("SIGKILL"), 120_000);
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ code, out: out.trim(), err: err.trim() });
    });
  });
}

const CONTROL = ["-F", "none", "-i", "/keys/control", "-p", "2222", "-l", "root", "-o", "StrictHostKeyChecking=no", "-o", "UserKnownHostsFile=/dev/null", "-o", "LogLevel=ERROR", "-o", "ConnectTimeout=3", "-o", "ServerAliveInterval=5"];

/** Команда на машине под root, через вход лаборатории: он работает, даже если обычный сломан. */
export const root = (role, command) => run("ssh", [...CONTROL, role, command]);

export async function mustRoot(role, command) {
  const result = await root(role, command);
  if (result.code !== 0) throw new Error(`${role}: «${command}» — код ${result.code}. ${result.err || result.out}`);
  return result.out;
}

/** Команда от имени другой учётной записи: 0 — получилось. */
export const as = (role, user, command) => root(role, `runuser -u ${user} -- sh -c ${quote(command)}`);
export const quote = (text) => `'${text.replaceAll("'", `'\\''`)}'`;

/** То же, что набрал бы ученик в своём окне: под его учётной записью. */
export const student = (where, command) => (where === "laptop" ? run("bash", ["-c", command]) : run("ssh", [where, command]));

export const everywhere = (action, roles = ROLES) => Promise.all(roles.map(action));

async function settled(role) {
  // Ждём, пока systemd поднимет всё включённое. «degraded» — что-то не поднялось: это поломка урока, а не лаборатории.
  await root(role, "systemctl is-system-running --wait");
}

/** Настоящая перезагрузка: всё останавливается, /run и /tmp пустеют, поднимается только включённое. */
export async function reboot(role) {
  await mustRoot(role, "touch /run/lab-old");
  await root(role, "systemctl reboot");
  await sleep(300);
  if (!(await until(async () => (await root(role, "test ! -e /run/lab-old")).code === 0, 90_000, 200))) throw new Stop(`Машина ${role} не вернулась после перезагрузки. Посмотрите: docker compose ps`);
  await settled(role);
}

/** Мягкая перезагрузка: то же самое, но без остановки контейнера. Ею лаборатория возвращает урок к началу. */
async function softReboot(role) {
  const before = await mustRoot(role, "systemctl show -P SoftRebootsCount");
  await root(role, "systemctl soft-reboot");
  await sleep(300);
  const back = await until(async () => {
    const { code, out } = await root(role, "systemctl show -P SoftRebootsCount");
    return code === 0 && out !== before;
  }, 90_000, 100);
  if (!back) throw new Stop(`Машина ${role} не вернулась после сброса. Поднимите машины заново: docker compose up -d --force-recreate`);
  await settled(role);
}

export async function reset(lesson) {
  stopPhones();
  await everywhere((role) => mustRoot(role, `${FAST ? "LAB_FAST=1 " : ""}bash ${LAB}/machine/reset.sh ${lesson}`));
  // Сначала сервер имён, и посредник забывает прошлый урок. Иначе программа, которая спросит имя при запуске, запомнит вчерашний адрес.
  await softReboot("names");
  await run("bash", [`${LAB}/machine/laptop-reset.sh`]);
  await everywhere(softReboot, ROLES.filter((role) => role !== "names"));
  // Поломки, которые появляются уже на работающей машине.
  await everywhere(async (role) => {
    const script = `${LAB}/lessons/${lesson}/after/${role}.sh`;
    if (existsSync(script)) await mustRoot(role, `bash ${script}`);
  });
  if (lesson === "1-3") await startPhones("rechnaya.gavan.example");
}

/** Проверка, которая что-то ломает, работает на снимке машины и потом возвращает всё, как было. */
export async function withSnapshot(role, action) {
  await mustRoot(role, `bash ${LAB}/machine/snapshot.sh save`);
  try {
    return await action();
  } finally {
    await mustRoot(role, `bash ${LAB}/machine/snapshot.sh restore`);
    await softReboot(role);
  }
}

export const night = (roles = ROLES) => everywhere(async (role) => ({ role, said: (await root(role, `bash ${LAB}/machine/night.sh`)).out }), roles);

/** Первое, что делает каждая команда: все ли машины на месте. Чаще всего их нет из-за старого Docker. */
export async function doctor() {
  const answers = await everywhere(async (role) => {
    let state = "";
    await until(async () => {
      state = (await root(role, "systemctl is-system-running")).out;
      return state === "running" || state === "degraded";
    }, 20_000, 500);
    return { role, ok: state === "running" || state === "degraded" };
  });
  const lost = answers.filter(({ ok }) => !ok).map(({ role }) => role);
  if (lost.length === 0) return;
  throw new Stop(`Не отвечают машины: ${lost.join(", ")}.

Проверьте в окне терминала на своём компьютере, не здесь:
  docker version --format "{{.Server.Version}}"
Нужна версия 28.0 или новее: в старых нет настройки writable-cgroups, а без неё на машинах не запускается systemd.
  Docker Desktop обновляют из его меню: Check for updates.
  На Linux — пакетом docker-ce, как описано на docs.docker.com/engine/install.

Версия подходит? Поднимите машины заново: docker compose up -d --force-recreate
И посмотрите, что они пишут: docker compose ps и docker compose logs ${lost[0]}`);
}
