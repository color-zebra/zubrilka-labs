import { existsSync, readFileSync } from "node:fs";
import { askSide, clock, recall, remember, shipWal, snapshot, WAL } from "../../cli/copies.mjs";
import { FOLDER } from "../../cli/folder.mjs";
import { breakfasts, door, run, sleep, sql, Stop } from "../../cli/world.mjs";

const TWICE = "14"; // этот апартамент после удаления заказал завтрак ещё раз
const time = (moment) => moment.slice(11, 19);
const list = (items) => items.slice(0, 6).join(", ") + (items.length > 6 ? ` и ещё ${items.length - 6}` : "");

const seed = `
  create function book(hotel text, rooms int[], dish text) returns void language sql as $$
    with made as (insert into orders (customer, room, dish, day) select hotel, room, dish, current_date + 1 from unnest(rooms) as room returning id)
    insert into jobs (order_id, done_at) select id, now() from made
  $$;`;
const rooms = (from, to) => `{${Array.from({ length: to - from + 1 }, (_, i) => from + i).join(",")}}`;
/** Обычный заказ: его видно в журнале сервера целиком. */
const order = async (hotel, room, dish) => {
  const text = `insert into orders (customer, room, dish, day) values ('${hotel}', '${room}', '${dish}', current_date + 1)`;
  const { code, err } = await run("psql", ["-qc", text]);
  if (code !== 0) throw new Error(err);
  await sql`insert into jobs (order_id, done_at) select max(id), now() from orders`;
};
const book = (hotel, list, dish) => sql`select book(${hotel}, ${list}::int[], ${dish})`;

async function prepare() {
  await book("gavan", rooms(101, 130), "Овсяная каша");
  await book("topol", rooms(1, 22), "Глазунья");
  await shipWal();
  const first = await snapshot();
  await sleep(1000);
  await book("mayak", rooms(1, 5), "Каша с яблоком");
  await book("topol", rooms(23, 33), "Блины с творогом");
  await shipWal();
  const second = await snapshot();
  await sleep(1000);
  await book("gavan", rooms(131, 140), "Омлет с зеленью");
  for (let room = 34; room <= 40; room += 1) { await order("topol", room, "Чай с лимоном"); await sleep(100); }
  const topol = await sql`select id, room from orders where customer = 'topol' order by id`;
  const last = await clock();
  await sleep(3000);
  const before = await clock();
  await sql`delete from orders where customer = 'topol' /* убираю пробные заказы */`;
  await sleep(1000);
  await book("gavan", rooms(141, 146), "Сырники со сметаной");
  await order("topol", TWICE, "Блины с творогом");
  await shipWal();
  const third = await snapshot();
  await book("gavan", rooms(147, 149), "Овсяная каша");
  await book("mayak", rooms(6, 7), "Сырники с вареньем");
  await shipWal();
  const now = await sql`select id, customer, room from orders order by id`;
  remember({ snapshots: [first, second, third], last, before, topol, now });
  // Кухня получила всё, что заказывали, в том числе сорок заказов «Тополя».
  await door("kitchen", "/book", [...topol.map((row) => ({ order: row.id, customer: "topol", room: row.room })), ...now.map(({ id, ...row }) => ({ order: id, ...row }))]);
}

function demandTruth() {
  const truth = recall();
  if (!truth) throw new Stop("Урок подготовлен не до конца. Начните его снова: lab start 3-5");
  return truth;
}
/** Живая база: всё, что в ней появилось после удаления, на месте. */
async function liveIntact({ now }) {
  const rows = new Map((await sql`select id, customer, room from orders`).map((row) => [row.id, row]));
  const lost = now.filter(({ id, customer, room }) => customer !== "topol" && (rows.get(id)?.customer !== customer || rows.get(id)?.room !== room));
  if (lost.length === 0) return null;
  return `В живой базе пропали заказы других отелей: ${list(lost.map(({ id }) => id))}. До вас они там были.`;
}

const AT = (shift) => `node -e '
  const { last, before } = JSON.parse(require("node:fs").readFileSync("/data/.lab.json", "utf8"));
  const write = (date, zone = "+03") => require("node:fs").writeFileSync("moment.txt", new Date(date.getTime() + 3 * 3600e3).toISOString().slice(0, 19).replace("T", " ") + zone + "\\n");
  ${shift}'`;
const RIGHT = AT("write(new Date(before.replace(\" \", \"T\") + \":00\"));");
const SIDE = `beside.sh
-snapshot=/copies/snapshots/$(ls /copies/snapshots | tail -1)
+snapshot=/copies/snapshots/$(ls /copies/snapshots | tail -2 | head -1)
`;
const SETTINGS = (...lines) => `
 listen_addresses = 'localhost'
${lines.map((line) => `+${line}`).join("\n")}
 C

+touch $side/recovery.signal
 pg_ctl -D $side -l ~/side.log -w start || { tail -5 ~/side.log; exit 1; }`;
const ALL = ["archive_mode = off", "restore_command = 'cp /copies/wal/%f %p'", "recovery_target_time = '$moment'", "recovery_target_action = 'pause'"];
const HOLE = "--- Здесь не хватает переноса из old_orders в orders.";
const NOT_TAKEN = "where not exists (select 1 from orders where orders.customer = old.customer and orders.room = old.room and orders.day = old.day)";

export default {
  title: "Восстановление на момент времени",
  ready: "Заказы «Тополя» на завтра: psql -c \"select * from orders where customer = 'topol'\". Снимки — в /copies/snapshots, журнал — в /copies/wal.",
  long: "Готовлю день «Завтраков»: три снимка и одну беду, это секунд пятнадцать…",
  fresh: true,
  seed,
  prepare,
  tasks: [
    {
      run: RIGHT,
      async probe() {
        const { last, before, topol } = demandTruth();
        const file = `${FOLDER}/moment.txt`;
        const line = existsSync(file) ? readFileSync(file, "utf8").split("\n").map((text) => text.trim()).find((text) => text && !text.startsWith("#")) : null;
        if (!line) return "В moment.txt нет времени. Нужна одна строка.";
        if (!/(Z|[+-]\d\d(:?\d\d)?)$/.test(line)) return `В moment.txt написано «${line}», без часового пояса. База поймёт это время по Гринвичу, а в журнале сервера оно записано по поясу +03.`;
        const [answer] = await sql`select ${line}::timestamptz as at, ${line}::timestamptz < ${last}::timestamptz as early, ${line}::timestamptz > ${before}::timestamptz as late`.catch(() => []);
        if (!answer) return `«${line}» база временем не считает. Нужно так: 2033-11-09 02:39:00+03`;
        if (answer.late) return `В ${line} заказы «Тополя» уже стёрты. Нужно время до удаления.`;
        if (answer.early) return `В ${line} «Тополь» сделал ещё не все заказы: последний из сорока, с номером ${topol.at(-1).id}, записан позже.`;
        return null;
      },
      wrong: [
        { name: "время без пояса", why: /без часового пояса/, run: AT("write(new Date(before.replace(\" \", \"T\") + \":00\"), \"\");") },
        { name: "время, когда заметили", why: /уже стёрты/, run: AT("write(new Date());") },
        { name: "время по часам контейнера с поясом из журнала", why: /ещё не все заказы/, run: AT("write(new Date(new Date(before.replace(\" \", \"T\") + \":00\") - 3 * 3600e3));") },
        { name: "время последнего хорошего снимка", why: /ещё не все заказы/, run: `ls /copies/snapshots | tail -2 | head -1 | sed -E 's/_(..)-(..)-(..)/ \\1:\\2:\\3+03/' > moment.txt` },
        { name: "не время", why: /не считает/, run: "echo 'вчера+03' > moment.txt" },
      ],
      right: [
        { name: "то же время по Гринвичу", run: AT("require(\"node:fs\").writeFileSync(\"moment.txt\", new Date(new Date(before.replace(\" \", \"T\") + \":00\") - 500).toISOString() + \"\\n\");") },
      ],
    },
    {
      run: "./beside.sh",
      tried: "./beside.sh",
      note: "Смотрю, что в базе на порту 5433 и цела ли живая…",
      async probe() {
        const truth = demandTruth();
        const live = await liveIntact(truth);
        if (live) return live;
        const answer = await askSide(5433, "select id || ':' || room from orders where customer = 'topol' order by id");
        if (answer === null) {
          const log = existsSync("/home/duty/side.log") ? readFileSync("/home/duty/side.log", "utf8") : "";
          const said = /FATAL: +(.*)/.exec(log.split("\n").slice(-12).join("\n"))?.[1];
          return `На порту 5433 никто не отвечает.${said ? ` Последнее, что сказала копия: ${said}` : ""}`;
        }
        const rows = answer.split("\n").filter(Boolean);
        const wanted = truth.topol.map(({ id, room }) => `${id}:${room}`);
        if (rows.length === 1) return "В копии на порту 5433 у «Тополя» один заказ, тот же, что и в живой базе. Удаление в эту копию уже вошло.";
        if (rows.length < wanted.length) return `В копии на порту 5433 у «Тополя» заказов ${rows.length}, а было сорок. Копия остановилась слишком рано.`;
        if (rows.join() !== wanted.join()) return `В копии на порту 5433 заказы «Тополя» не те, что были до удаления. Их там ${rows.length}.`;
        if ((await askSide(5433, "show archive_mode")) !== "off") return `Все сорок заказов в копии есть. Но вместе со снимком к ней приехали настройки живой базы, и свой журнал копия отправит туда же, в ${WAL}. Две истории в одной папке запутают следующее восстановление.`;
        return null;
      },
      wrong: [
        { name: "самый свежий снимок", why: /никто не отвечает|один заказ/, edit: `beside.sh\n${SETTINGS(...ALL).trim().replace(/^listen/, " listen")}`, run: "./beside.sh || true" },
        { name: "снимок без журнала", why: /остановилась слишком рано/, edit: SIDE, run: "./beside.sh" },
        { name: "журнал до конца, времени не указали", why: /уже вошло/, edit: `${SIDE}${SETTINGS(ALL[0], ALL[1])}`, run: "./beside.sh" },
        { name: "забыли выключить отправку журнала", why: /Две истории/, edit: `${SIDE}${SETTINGS(...ALL.slice(1))}`, run: "./beside.sh" },
        { name: "время без пояса", why: /никто не отвечает|уже вошло/, edit: `${SIDE}${SETTINGS(ALL[0], ALL[1], "recovery_target_time = '${moment%+03}'", ALL[3])}`, run: "./beside.sh || true" },
        { name: "подняли поверх живой", why: /пропали заказы других отелей/, run: `base stop; rm -rf /data/main; cp -a /copies/snapshots/$(ls /copies/snapshots | tail -2 | head -1) /data/main
cat >>/data/main/postgresql.conf <<C
restore_command = 'cp /copies/wal/%f %p'
recovery_target_time = '$(tail -1 moment.txt)'
recovery_target_action = 'promote'
C
touch /data/main/recovery.signal; base start` },
      ],
      right: [
        { name: "первый снимок: журнала больше, итог тот же", edit: `${SIDE.replace("tail -2 | head -1", "head -1")}${SETTINGS(...ALL)}`, run: "./beside.sh" },
        { name: "копию сразу открыли для записи", edit: `${SIDE}${SETTINGS(...ALL.slice(0, 3), "recovery_target_action = 'promote'")}`, run: "./beside.sh; sleep 1" },
      ],
    },
    {
      run: "./bring-back.sh",
      note: "Считаю заказы в живой базе и завтраки на кухне…",
      async probe() {
        const truth = demandTruth();
        const live = await liveIntact(truth);
        if (live) return live;
        await sleep(2000); // courier успевает отвезти всё, что ей дали
        const rows = await sql`select id, room from orders where customer = 'topol' and day = current_date + 1 order by id`;
        const byRoom = Map.groupBy(rows, ({ room }) => room);
        const empty = truth.topol.filter(({ room }) => !byRoom.has(room));
        if (empty.length > 0) return `В живой базе у «Тополя» на завтра завтраков ${byRoom.size} из сорока. Без завтрака апартаменты ${list(empty.map(({ room }) => room))}.`;
        const twice = [...byRoom].filter(([, orders]) => orders.length > 1);
        if (twice.length > 0) return `В апартамент ${list(twice.map(([room]) => room))} записано по два завтрака. Гость увидел, что заказа нет, и заказал снова.${twice.length > 1 ? "" : " Остальные тридцать девять вернулись верно."}`;
        const renumbered = truth.topol.filter(({ id, room }) => room !== TWICE && !rows.some((row) => row.id === id && row.room === room));
        if (renumbered.length > 0) return `Завтраки вернулись, но под другими номерами: у апартамента ${renumbered[0].room} был заказ ${renumbered[0].id}, а стал ${byRoom.get(renumbered[0].room)[0].id}. У гостя на экране старый номер, и на кухне тоже.`;
        const kitchen = await breakfasts();
        const again = [...Map.groupBy(kitchen, ({ order }) => order)].filter(([, list]) => list.length > 1).map(([order]) => order);
        if (again.length > 0) return `Заказы вернулись, но кухня получила их второй раз: ${list(again)}. До удаления она их уже приняла, а из-за новых заданий приготовит всё дважды.`;
        return null;
      },
      wrong: [
        { name: "перенесли таблицу целиком", why: /пропали заказы других отелей/, edit: `bring-back.sh
-psql -h localhost -p 5433 -c "copy (select * from orders where customer = 'topol') to stdout" | psql -q -c 'copy old_orders from stdin'
+psql -h localhost -p 5433 -c "copy orders to stdout" | psql -q -c 'copy old_orders from stdin'

${HOLE}
+delete from orders;
+insert into orders select * from old_orders;`, run: "./bring-back.sh" },
        { name: "вставили с новыми номерами", why: /под другими номерами/, edit: `bring-back.sh
${HOLE}
+insert into orders (customer, room, dish, day, made_at)
+select customer, room, dish, day, made_at from old_orders old
+${NOT_TAKEN};`, run: "./bring-back.sh" },
        { name: "не посмотрели, кто успел заказать снова", why: /по два завтрака/, edit: `bring-back.sh
${HOLE}
+insert into orders select * from old_orders;`, run: "./bring-back.sh" },
        { name: "создали кухне новые задания", why: /второй раз/, edit: `bring-back.sh
${HOLE}
+with back as (insert into orders select * from old_orders old ${NOT_TAKEN} returning id)
+insert into jobs (order_id) select id from back;`, run: "./bring-back.sh" },
      ],
      right: [
        { name: "вернули и задания, с отметкой о доставке", edit: `bring-back.sh
-psql -v ON_ERROR_STOP=1 <<'SQL'
+psql -q -c 'drop table if exists old_jobs' -c 'create table old_jobs (like jobs)'
+psql -h localhost -p 5433 -c "copy jobs to stdout" | psql -q -c 'copy old_jobs from stdin'
+psql -v ON_ERROR_STOP=1 <<'SQL'

${HOLE}
+insert into orders select * from old_orders old ${NOT_TAKEN};
+insert into jobs select * from old_jobs where order_id in (select id from old_orders) and order_id in (select id from orders) and not exists (select 1 from jobs where jobs.id = old_jobs.id);`, run: "./bring-back.sh" },
        { name: "повторный запуск ничего не ломает", edit: `bring-back.sh
${HOLE}
+insert into orders select * from old_orders old ${NOT_TAKEN};`, run: "./bring-back.sh && ./bring-back.sh" },
      ],
    },
  ],
};
