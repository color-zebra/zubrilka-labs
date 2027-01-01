import { cpSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync, utimesSync } from "node:fs";
import { list, recall, remember, shipWal, snapshot, SNAPSHOTS, tryCopy, WAL } from "../../cli/copies.mjs";
import { FOLDER } from "../../cli/folder.mjs";
import { breakfasts, door, order, run, sleep, sql, Stop, until } from "../../cli/world.mjs";

const NIGHT = "/data/.lab-night"; // ночной снимок для проверок: ученик свой может стереть

const seed = `
  create function book(hotel text, rooms int[], dish text, ago interval) returns void language sql as $$
    with made as (
      insert into orders (customer, room, dish, day, made_at)
      select hotel, room, dish, (now() - ago)::date + 1, now() - ago + place * interval '2 seconds' from unnest(rooms) with ordinality as list(room, place) returning id)
    insert into jobs (order_id, done_at) select id, now() from made
  $$;
  insert into orders (customer, room, dish, day, made_at)
  select (array['gavan', 'topol', 'mayak'])[1 + n % 3], (1 + n % 90)::text, 'Овсяная каша', (now() - n * interval '2 minutes')::date, now() - interval '1 day' - n * interval '2 minutes'
  from generate_series(30000, 1, -1) as n;
  insert into jobs (order_id, done_at) select id, made_at from orders;
`;
const book = (hotel, rooms, dish, ago) => sql`select book(${hotel}, ${`{${rooms.join(",")}}`}::int[], ${dish}, ${ago}::interval)`;
const last = async () => (await sql`select max(id) as id from orders`)[0].id;

async function prepare() {
  const need = async (command) => { const { code, err } = await run("bash", ["-c", command]); if (code !== 0) throw new Error(err); };
  // Четыре утра: ночной файл и снимок.
  mkdirSync("/copies/nightly");
  await need("pg_dump breakfast > /copies/nightly/breakfast.sql && cp /data/main/postgresql.conf /data/main/pg_hba.conf /copies/nightly/");
  const night = await snapshot();
  cpSync(`${SNAPSHOTS}/${night}`, NIGHT, { recursive: true });
  const before = await last();
  // День: заказы и куски журнала. Второй кусок не уехал с первого раза.
  await book("gavan", [101, 102, 103, 104, 105, 106, 107, 108], "Сырники со сметаной", "5 hours");
  await shipWal();
  const safe = await last();
  await book("topol", [1, 2, 3, 4, 5, 6], "Глазунья", "3 hours");
  const late = await shipWal();
  await book("mayak", [1, 2, 3], "Каша с яблоком", "2 hours");
  await book("gavan", [120, 121, 122, 123], "Омлет с зеленью", "1 hour");
  await shipWal();
  await book("topol", [11, 12, 13, 14, 15], "Чай с лимоном", "20 minutes");
  await shipWal();
  const archived = await last();
  mkdirSync("/copies/late");
  renameSync(`${WAL}/${late}`, `/copies/late/${late}`);
  // Эти два уехать не успели.
  await book("gavan", [130, 131], "Овсяная каша", "20 seconds");
  remember({ night, before, safe, archived, all: await last() });
  await door("base", "/kill");
  rmSync("/data/main", { recursive: true });
}

function demandTruth() {
  const truth = recall();
  if (!truth) throw new Stop("Урок подготовлен не до конца. Начните его снова: lab start 3-6");
  return truth;
}
const alive = () => sql`select pg_is_in_recovery() as waiting`.then(([row]) => row, () => null);
/** Живая база проиграла журнал и принимает записи. */
const ready = (ms = 6000) => until(async () => (await alive())?.waiting === false, ms, 200);
/** Последняя настоящая ошибка сервера: «ещё запускаюсь» отвечают каждому, это не она. */
const fatal = (text) => [...(text ?? "").matchAll(/(?:FATAL|PANIC): +(.*)/g)].map(([, line]) => line).filter((line) => !/starting up|not yet accepting|not accepting|shutting down/.test(line)).at(-1);
/** Заданиям 2 и 3 нужна живая база, поднятая из снимка: null или замечание. */
async function notReady() {
  if (!(await ready())) return "Живой базы нет, проверять не на чем. Сначала задание 1.";
  const [{ last }] = await sql`select max(id) as last from orders`.catch(() => [{}]);
  return last > demandTruth().before ? null : "Живая база работает, но сегодняшних заказов в ней нет. Сначала задание 1.";
}
const script = (name, args = [], timeout = 60_000) => run("bash", [`./${name}`, ...args], { cwd: FOLDER, timeout });
const lines = (text, count = 4) => text.trim().split("\n").slice(-count).map((line) => `    ${line}`).join("\n");

const NIGHTLY = `-# Ночной файл: данные строка за строкой, как их выгрузила pg_dump в четыре утра.
-initdb -D /data/main -A trust -U duty --locale=C.UTF-8 --wal-segsize=1 >/dev/null
-cp /copies/nightly/postgresql.conf /copies/nightly/pg_hba.conf /data/main/
-base start
-createdb breakfast
-psql -q -v ON_ERROR_STOP=1 -f /copies/nightly/breakfast.sql >/dev/null`;
const SNAPSHOT = "+cp -a /copies/snapshots/$(ls /copies/snapshots | tail -1) /data/main";
const RESTORE = `+echo "restore_command = 'cp /copies/wal/%f %p'" >>/data/main/postgresql.conf
+touch /data/main/recovery.signal`;
const CHECK = `-if [ -e "$copy/snapshot/PG_VERSION" ]; then
-  echo "Копия на месте"
-else
-  echo "Копии нет"
-  exit 1
-fi`;
const RAISE = (...more) => `+set -e
+side=/tmp/check-backup
+trap 'pg_ctl -D $side -m immediate stop >/dev/null 2>&1; rm -rf $side' EXIT
+rm -rf $side
+cp -a "$copy/snapshot" $side
+cat >>$side/postgresql.conf <<C
+port = 5434
+listen_addresses = 'localhost'
+archive_mode = off
+hot_standby = off
${more.map((line) => `+${line}\n`).join("")}+C`;
const START = `+pg_ctl -D $side -l /tmp/check-backup.log start >/dev/null
+timeout 60 bash -c "until pg_isready -q -h localhost -p 5434; do sleep 0.2; done"`;
const COPY = `-draft=/tmp/snapshot

-# Старые снимки занимают место.
-rm -rf $snapshots/*
-rm -rf $draft
-pg_basebackup -D $draft -c fast`;
const BIG = `-# Большие файлы не берём: это журнал, он копируется отдельно.
-mkdir -p $new
-cd $draft
-find . \\( -type d -o -size -2000k \\) -print0 | tar -cf - --no-recursion --null -T - | tar -xf - -C $new`;

async function tryBackups() {
  const QUERY = "select count(*) || ' ' || max(id) from orders";
  const inLive = async () => { const [{ count, max }] = await sql`select count(*), max(id) from orders`; return `${count} ${max}`; };
  if (!(await order("gavan")).number) return "Завтрак не заказать, проверять копирование не на чем. Посмотрите lab status.";
  // Две прошлые ночи: скрипт должен оставить последнюю и убрать ту, что раньше.
  rmSync(SNAPSHOTS, { recursive: true, force: true });
  mkdirSync(SNAPSHOTS);
  const [older, previous] = [2, 1].map((days) => {
    const night = new Date(Date.now() - days * 86_400_000);
    const name = `${night.toISOString().slice(0, 10)}_04-00-00`;
    cpSync(NIGHT, `${SNAPSHOTS}/${name}`, { recursive: true });
    utimesSync(`${SNAPSHOTS}/${name}`, night, night);
    return name;
  });
  const before = new Set([older, previous]);
  const first = await script("backup.sh");
  if (first.code !== 0) return `backup.sh остановился с ошибкой, код ${first.code}:\n${lines(`${first.out}\n${first.err}`)}`;
  const newest = list(SNAPSHOTS).at(-1);
  if (!newest || before.has(newest)) return `backup.sh закончил с кодом 0, а нового снимка в ${SNAPSHOTS} нет.`;
  await order("topol");
  await shipWal();
  const wanted = await inLive();
  const copy = await tryCopy(`${SNAPSHOTS}/${newest}`, QUERY);
  if (!copy.up) return `backup.sh сказал, что всё хорошо, код 0. Мы попробовали поднять базу из его снимка ${newest}, и она не запустилась: ${copy.error}.`;
  if (copy.answer === null) return `backup.sh сказал, что всё хорошо, код 0. База из его снимка ${newest} поднялась, а таблицу заказов не прочесть: ${copy.error}.`;
  if (copy.answer !== wanted) return `База из нового снимка поднялась, но заказов в ней ${copy.answer.split(" ")[0]}, а в живой — ${wanted.split(" ")[0]}.`;

  const kept = list(SNAPSHOTS);
  if (!kept.includes(previous)) return `Снимок получается верный. Но остался он один: предыдущий, ${previous}, скрипт удалил. Если сегодня днём что-то стёрли, а заметили завтра, в новом снимке этого уже не будет.`;
  if (kept.includes(older)) return `Снимок получается верный, и предыдущий на месте. Но и ${older} всё ещё лежит, снимков стало ${kept.length}. С каждой ночью их будет больше, пока не кончится место.`;

  // Ночью база на минуту перестала отвечать.
  await sleep(1100); // имя снимка — время с точностью до секунды
  await door("base", "/stop");
  let second;
  try { second = await script("backup.sh"); } finally {
    await door("base", "/start");
    await ready(15_000);
  }
  const left = list(SNAPSHOTS);
  const lost = kept.filter((name) => !left.includes(name));
  if (lost.length > 0) return `Снимок получается верный. Но мы остановили базу и запустили backup.sh ещё раз: нового снимка нет, а прежний, ${lost.join(", ")}, он уже стёр${second.code === 0 ? ", и код всё равно 0" : ""}. Несколько таких ночей подряд, и копий не останется.`;
  if (second.code === 0) return "Снимок получается верный. Но мы остановили базу и запустили backup.sh ещё раз. Снять было нечего, а он закончил с кодом 0. Утром все будут думать, что копия есть.";
  if (!readdirSync(`${SNAPSHOTS}/${left.at(-1)}`).includes("PG_VERSION")) return `Базу остановили, backup.sh честно сообщил об ошибке, но оставил после себя пустой снимок ${left.at(-1)}. Он самый свежий, и восстанавливать возьмут его.`;
  return null;
}

export default {
  title: "Бэкап с нуля и его проверка",
  ready: "Папки с данными /data/main больше нет. Копии: ls -R /copies | head -60. Засеките время.",
  long: "Готовлю день «Завтраков» и роняю базу, это секунд десять…",
  fresh: true,
  withoutBase: true,
  seed,
  prepare,
  tasks: [
    {
      run: "./recover.sh",
      tried: "./recover.sh",
      async probe() {
        const { before, safe, archived } = demandTruth();
        await ready();
        const state = await alive();
        const { said, wanted } = await door("base");
        if (!state || (state.waiting && fatal(said))) {
          const why = fatal(said) ?? (existsSync("/data/main/PG_VERSION") ? "" : "папки с данными /data/main нет");
          return `База не отвечает, и ни одна страница «Завтраков» не открывается.${why ? ` Последнее, что известно: ${why}.` : ""}${wanted ? "" : " Запускают её командой base start."}`;
        }
        if (state.waiting) return "База отвечает, но только читает: восстановление не закончено, оно ждёт команды. Заказать завтрак нельзя.";
        const rows = await sql`select id, to_char(made_at at time zone 'Etc/GMT-3', 'HH24:MI') as at from orders where id > ${before} and id <= ${archived} order by id`.catch((error) => error);
        if (rows instanceof Error) return `База запустилась, а заказов в ней не прочесть: ${rows.message}.`;
        const uploaded = archived - before;
        if (rows.length === 0) return `База работает, но в ней всё, что было к четырём утра, и больше ничего. Сегодня гости сделали ${uploaded} заказов, их записи уехали к копиям. Ни одного из них в базе нет.`;
        if (rows.length < uploaded) return `База работает и ни на что не жалуется. Последний заказ в ней — ${rows.at(-1).id}, сделан в ${rows.at(-1).at}. А к копиям уехали записи и о следующих, до ${archived}-го.${rows.at(-1).id === safe ? " Восстановление остановилось на полдороге и не сказало об этом." : ""}`;
        for (const customer of ["gavan", "topol", "mayak"]) {
          const made = await until(async () => { const answer = await order(customer); return answer.number ? answer : null; }, 6000, 500);
          if (!made) return "Все заказы, что успели уехать к копиям, на месте. Но новый заказать не получается: посмотрите lab status.";
          if (!(await until(async () => (await breakfasts()).some((row) => row.order === made.number), 6000))) return `Новый заказ ${made.number} принят, но до кухни не доехал.`;
        }
        return null;
      },
      wrong: [
        { name: "развернули ночной файл", why: /к четырём утра/, run: "./recover.sh" },
        { name: "снимок без журнала", why: /к четырём утра/, edit: `recover.sh\n${NIGHTLY}\n${SNAPSHOT}\n+base start`, run: "./recover.sh" },
        { name: "дыру в журнале не заметили", why: /на полдороге/, edit: `recover.sh\n${NIGHTLY}\n${SNAPSHOT}\n${RESTORE}\n+base start`, run: "./recover.sh" },
        { name: "указали минуту аварии", why: /before configured recovery target/, edit: `recover.sh\n${NIGHTLY}\n+cp -n /copies/late/* /copies/wal/\n${SNAPSHOT}\n${RESTORE}\n+echo "recovery_target_time = '$(date -Iseconds)'" >>/data/main/postgresql.conf\n+base start`, run: "sleep 1.1; ./recover.sh || true" },
      ],
      right: [
        { name: "вторая попытка после дыры", edit: `recover.sh\n${NIGHTLY}\n${SNAPSHOT}\n${RESTORE}\n+base start`, run: "./recover.sh && cp /copies/late/* /copies/wal/ && ./recover.sh" },
        { name: "недостающий кусок берут из второй папки", edit: `recover.sh\n${NIGHTLY}\n${SNAPSHOT}\n+echo "restore_command = 'cp /copies/wal/%f %p || cp /copies/late/%f %p'" >>/data/main/postgresql.conf\n+touch /data/main/recovery.signal\n+base start`, run: "./recover.sh" },
      ],
    },
    {
      note: "Готовлю пять копий: одну хорошую и четыре плохих. Проверяю их вашим скриптом…",
      async probe() {
        const problem = await notReady();
        if (problem) return problem;
        const ROOT = "/tmp/lab-copies";
        rmSync(ROOT, { recursive: true, force: true });
        // Прежние заказы отодвигаем на час назад, чтобы порядок по времени сохранился.
        await sql`update orders set made_at = made_at - interval '1 hour' where made_at > now() - interval '1 hour'`;
        await shipWal();
        const fresh = `${ROOT}/fresh`;
        mkdirSync(ROOT);
        const { code, err } = await run("pg_basebackup", ["-D", fresh, "-c", "fast", "--no-sync"]);
        if (code !== 0) throw new Error(err);
        const files = [];
        for (const ago of ["30 minutes", "20 minutes", "3 minutes"]) {
          await sql`insert into orders (customer, room, dish, day, made_at) values ('gavan', '77', 'Овсяная каша', current_date + 1, now() - ${ago}::interval)`;
          files.push(await shipWal());
        }
        const [{ path }] = await sql`select pg_relation_filepath('orders') as path`;
        const build = (name, from, wal) => {
          cpSync(from, `${ROOT}/${name}/snapshot`, { recursive: true });
          mkdirSync(`${ROOT}/${name}/wal`);
          for (const file of wal) cpSync(`${WAL}/${file}`, `${ROOT}/${name}/wal/${file}`);
          return `${ROOT}/${name}`;
        };
        const history = list(WAL).filter((file) => file.endsWith(".history"));
        const copies = [
          { good: true, at: build("one", fresh, [...history, ...files]), text: "Копия хорошая: в ней есть всё, до последнего заказа" },
          { at: build("two", NIGHT, []), text: "В копии только утренний снимок, без журнала: база из неё поднимается, а сегодняшних заказов в ней нет" },
          { at: build("three", fresh, [...history, files[0], files[2]]), text: "В журнале копии не хватает куска из середины: база поднимается без ошибки, а двух последних заказов в ней нет" },
          { at: build("four", fresh, [...history, files[0], files[1]]), text: "Последний кусок журнала в копию не попал: заказа, сделанного три минуты назад, в ней нет" },
          { at: build("five", fresh, [...history, ...files]), text: "В снимке не было файла с таблицей заказов. База поднимается, и последний заказ в ней есть: его принёс журнал. А прежних тысяч нет" },
        ];
        rmSync(`${copies[4].at}/snapshot/${path}`);
        try {
          // Хорошая — дважды: скрипт должен убирать за собой.
          for (const [i, { good, at, text }] of [...copies, copies[0]].entries()) {
            const answer = await script("check-backup.sh", [at]);
            const said = lines(`${answer.out}\n${answer.err}`);
            const fine = answer.code === 0;
            if (fine !== Boolean(good)) return `${text}. ${i === copies.length ? "В первый раз скрипт назвал её хорошей, а после других копий — плохой" : `Скрипт назвал её ${fine ? "хорошей" : "плохой"}`}, код ${answer.code}.${said.trim() ? ` Он сказал:\n${said}` : ""}`;
            if (!existsSync(`${at}/snapshot/backup_label`) || existsSync(`${at}/snapshot/postmaster.pid`)) return "Скрипт запустил базу прямо в папке с копией и изменил её. Восстановить из такой копии уже нельзя будет как было: проверяют то, что скопировали в сторону.";
          }
          return null;
        } finally {
          rmSync(ROOT, { recursive: true, force: true });
        }
      },
      wrong: [
        { name: "всегда говорит «плохо»", why: /хорошая[^]*плохой/, edit: `check-backup.sh\n${CHECK}\n+exit 1` },
        { name: "смотрит, поднялась ли база", why: /только утренний снимок/, edit: `check-backup.sh\n${CHECK}\n${RAISE("restore_command = 'cp $copy/wal/%f %p'")}\n+touch $side/recovery.signal\n${START}\n+echo "Поднялась"` },
        { name: "смотрит, сделан ли заказ сегодня", why: /не хватает куска|три минуты/, edit: `check-backup.sh\n${CHECK}\n${RAISE("restore_command = 'cp $copy/wal/%f %p'")}\n+touch $side/recovery.signal\n${START}\n+[ "$(psql -h localhost -p 5434 -XAtc "select max(made_at) > now() - interval '12 hours' from orders")" = t ]` },
        { name: "сравнивает только номер последнего заказа", why: /прежних тысяч нет/, edit: `check-backup.sh\n${CHECK}\n${RAISE("restore_command = 'cp $copy/wal/%f %p'")}\n+touch $side/recovery.signal\n${START}\n+[ "$(psql -h localhost -p 5434 -XAtc 'select max(id) from orders')" = "$(psql -XAtc 'select max(id) from orders')" ]` },
        { name: "журнал не приложили", why: /хорошая[^]*плохой/, edit: `check-backup.sh\n${CHECK}\n${RAISE()}\n${START}\n+copied=$(psql -h localhost -p 5434 -XAtc "select max(id) from orders")\n+[ "$copied" = "$(psql -XAtc 'select max(id) from orders')" ]` },
        { name: "запускает базу прямо в копии", why: /прямо в папке/, edit: `check-backup.sh\n${CHECK}\n${RAISE("restore_command = 'cp $copy/wal/%f %p'").replace('cp -a "$copy/snapshot" $side', "true").replaceAll("side=/tmp/check-backup", "side=$copy/snapshot").replaceAll("rm -rf $side", "true")}\n+touch $side/recovery.signal\n${START}\n+[ "$(psql -h localhost -p 5434 -XAtc 'select max(id) from orders')" = "$(psql -XAtc 'select max(id) from orders')" ]` },
      ],
      right: [
        { name: "сравнивает число заказов и номер последнего", edit: `check-backup.sh\n${CHECK}\n${RAISE("restore_command = 'cp $copy/wal/%f %p'")}\n+touch $side/recovery.signal\n${START}\n+[ "$(psql -h localhost -p 5434 -XAtc 'select max(id), count(*) from orders')" = "$(psql -XAtc 'select max(id), count(*) from orders')" ]` },
      ],
    },
    {
      note: "Запускаю backup.sh и поднимаю базу из того, что он снял. Потом останавливаю живую и запускаю его ещё раз…",
      async probe() {
        const problem = await notReady();
        if (problem) return problem;
        // backup.sh стирает старые снимки, а они могут ещё понадобиться ученику для задания 1. После проверки всё вернётся.
        const KEPT = "/data/.lab-snapshots";
        const replace = (to, from) => run("bash", ["-c", `rm -rf ${to} && cp -a ${from} ${to}`]); // cp -a: базе важны права на папку
        await replace(KEPT, SNAPSHOTS);
        try {
          return await tryBackups();
        } finally {
          await replace(SNAPSHOTS, KEPT);
          rmSync(KEPT, { recursive: true, force: true });
        }
      },
      wrong: [
        { name: "добавили set -e, большие файлы пропускают по-прежнему", why: /а в живой — 300/, edit: "backup.sh\n+set -e\n snapshots=/copies/snapshots" },
        { name: "снимает целиком, но о неудаче молчит", why: /с кодом 0/, edit: `backup.sh\n${COPY}\n+pg_basebackup -D $new -c fast\n+ls -d $snapshots/* | head -n -2 | xargs -r rm -rf\n\n${BIG}` },
        { name: "старое стирает раньше, чем готово новое", why: /уже стёр/, edit: `backup.sh\n+set -e\n snapshots=/copies/snapshots\n\n${COPY}\n+ls -d $snapshots/* | head -n -1 | xargs -r rm -rf\n+pg_basebackup -D $new -c fast\n\n${BIG}` },
        { name: "оставляет только новый снимок", why: /остался он один/, edit: `backup.sh\n+set -e\n snapshots=/copies/snapshots\n\n${COPY}\n+pg_basebackup -D $new -c fast\n+for old in $snapshots/*; do if [ "$old" != "$new" ]; then rm -rf "$old"; fi; done\n\n${BIG}` },
        { name: "старые снимки не удаляет", why: /не кончится место/, edit: `backup.sh\n+set -e\n snapshots=/copies/snapshots\n\n${COPY}\n+pg_basebackup -D $new -c fast\n\n${BIG}` },
        { name: "после неудачи остаётся пустая папка", why: /пустой снимок/, edit: `backup.sh\n+set -e\n snapshots=/copies/snapshots\n\n${COPY}\n+mkdir -p $new\n+pg_basebackup -D $new -c fast\n+ls -d $snapshots/* | head -n -2 | xargs -r rm -rf\n\n${BIG}` },
      ],
      right: [
        { name: "черновик рядом и переименование", edit: `backup.sh\n${COPY}\n+draft=$snapshots/.draft\n+rm -rf $draft\n+pg_basebackup -D $draft -c fast || exit 1\n+mv $draft $new\n+ls -dt $snapshots/* | tail -n +3 | xargs -r rm -rf\n\n${BIG}` },
      ],
    },
  ],
};
