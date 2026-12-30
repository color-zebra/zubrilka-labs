import { Resolver } from "node:dns/promises";
import { call, seen, sendPhoto } from "../../cli/client.mjs";
import { mustRoot, root } from "../../cli/machines.mjs";
import { phones, phonesAlive, sentPhotos } from "../../cli/phones.mjs";
import { ADDRESS, Stop, sleep, until } from "../../cli/world.mjs";

const NAME = "rechnaya.gavan.example";
const ZONE = "/etc/nsd/gavan.example.zone";
const SHORT = 5;
const onOld = { host: ADDRESS.app, name: NAME };
const onNew = { host: ADDRESS.new, name: NAME };

/** Что говорит хозяин зоны, без чьей-либо памяти. */
async function record() {
  const resolver = new Resolver({ timeout: 2000, tries: 2 });
  resolver.setServers([ADDRESS.names]);
  try { return await resolver.resolve4(NAME, { ttl: true }); } catch { return []; }
}
const only = (records, address) => records.length === 1 && records[0].address === address;

function phoneTrouble() {
  if (!phonesAlive()) throw new Stop("Телефоны остановились вместе с ноутбуком. Начните урок заново: lab start 1-3");
  const { errors, last } = phones();
  return errors ? `  Кто-то заметил переезд. Ошибок у телефонов с начала урока: ${errors}. Последняя: ${last.at(-1)}.\n  Обратно этого не отмотать: разберитесь почему и начните урок заново, lab start 1-3.` : null;
}

/** Все ли телефоны забыли старый адрес. Даём им немного времени: срок короткий. */
async function stillOldTrouble() {
  let state;
  const moved = await until(() => {
    state = phones();
    return Object.keys(state.addresses).join() === ADDRESS.new;
  }, 15_000, 500);
  return moved ? null : `  Телефоны ходят не туда: ${Object.entries(state.addresses).map(([address, count]) => `${count} на ${address}`).join(", ")}. Новая машина — ${ADDRESS.new}.`;
}

/** Всё, что было и что прислали телефоны, открывается с новой машины. */
async function lostTrouble() {
  const { out: old } = await root("app", "cut -c67- /var/lib/lab/photos.sha");
  const { out: missing } = await root("new", `cd /var/uborka/foto && for f in ${old.split("\n").join(" ")}; do [ -s $f ] || echo $f; done`);
  if (missing) return `  На новой машине нет прежних снимков: не хватает ${missing.split("\n").length} из ${old.split("\n").length}.`;
  let lost = [];
  const sent = sentPhotos();
  await until(async () => {
    const answers = await Promise.all(sent.map(async (path) => ({ path, ...(await call(path, onNew)) })));
    lost = answers.filter(({ status }) => status !== 200);
    return lost.length === 0;
  }, 4000, 500);
  return lost.length ? `  Телефоны с начала урока прислали снимков: ${sent.length}. На новой машине не хватает ${lost.length}, например ${lost[0].path}.` : null;
}

async function newTrouble() {
  const rooms = await call("/rooms", onNew);
  if (rooms.status !== 200) return `  Новая машина на просьбу «${NAME}, список апартаментов» отвечает: ${seen(rooms)}.`;
  const lost = await lostTrouble();
  if (lost) return lost;
  if (rooms.body.filter(({ ready }) => ready).length < 3) return "  На новой машине пропали отметки «убрано»: горничные пойдут убирать чистые апартаменты.";
  // Старую могли уже и выключить — это проверяют следующие задания. А пока она отвечает, присланное на неё не должно пропасть.
  const photo = await sendPhoto({ ...onOld, date: "2032-12-10" });
  if (photo.status !== 201) return `  Телефон, который помнит старый адрес, прислал снимок и получил ошибку: ${seen(photo)}.`;
  const arrived = await until(async () => (await call(photo.path, onNew)).status === 200, 5000, 300);
  return arrived ? null : "  Телефон, который помнит старый адрес, прислал снимок. На старой машине он есть, на новой нет.";
}

export default {
  title: "Переезд имени",
  ready: `Дом на Речной: http://${NAME}. Старая машина — app, новая — new, зона — на names, в ${ZONE}.\nСто телефонов уже ходят на «Уборку» и считают ошибки. Посмотреть: lab phones`,
  tasks: [
    {
      async probe() {
        const records = await record();
        if (records.length === 0) return ["  Сервер имён names не называет адрес rechnaya.gavan.example.", phoneTrouble()];
        const problems = [];
        // После третьего задания адрес новый, и это уже не ошибка. А если новая машина пуста — рано.
        if (!only(records, ADDRESS.app) && (await newTrouble())) problems.push("  Адрес в записи уже другой, а переезжать рано: новая машина не готова.");
        if (records[0].ttl > SHORT) problems.push(`  Сервер имён разрешает помнить ответ ${records[0].ttl} с, а нужно не больше ${SHORT}.`);
        await sleep(600);
        const { remember } = phones();
        if (problems.length === 0 && remember > SHORT) problems.push(`  Запись уже короткая, но есть телефоны, которые помнят прежнюю ещё ${remember} с.`);
        return [...problems, phoneTrouble()];
      },
      right: [{ name: "короткий срок у всей зоны", run: `# на names\nsudo sed -i -e 's/^$TTL .*/$TTL 5/' -e 's/^rechnaya 1[0-9]*/rechnaya/' ${ZONE}\nsudo systemctl restart nsd\nsleep 120` }],
      wrong: [
        { name: "не дождались", run: `# на names\nsudo sed -i 's/^rechnaya .*/rechnaya 5 IN A 10.77.0.20/' ${ZONE}\nsudo systemctl reload nsd` },
        { name: "записали, а сервер имён не перечитал", run: `# на names\nsudo sed -i 's/^rechnaya .*/rechnaya 5 IN A 10.77.0.20/' ${ZONE}` },
        { name: "срок и адрес сменили вместе", heals: false, run: `# на names\nsudo sed -i 's/^rechnaya .*/rechnaya 5 IN A 10.77.0.30/' ${ZONE}\nsudo systemctl reload nsd\nsleep 120` },
      ],
    },
    {
      async probe() {
        return [await newTrouble(), phoneTrouble()];
      },
      right: [
        { name: "перенесли через tar, отправляем в nginx новой машины", run: `# на app
sudo tar -C /var/uborka -cf - foto otmetki.log | ssh new sudo tar -C /var/uborka -xpf -
sudo sed -i 's|proxy_pass .*|proxy_pass http://10.77.0.30;|' /etc/nginx/conf.d/gavan.conf
sudo systemctl reload nginx
sleep 1
sudo tar -C /var/uborka -cf - foto | ssh new sudo tar -C /var/uborka --skip-old-files -xpf -` },
      ],
      wrong: [
        { name: "скопировали один раз", run: "# на app\nsudo rsync -a --rsync-path='sudo rsync' /var/uborka/foto /var/uborka/otmetki.log new:/var/uborka/" },
        { name: "отправили гостей на пустую новую", heals: false, run: "# на app\nsudo sed -i 's|proxy_pass .*|proxy_pass http://new:4200;|' /etc/nginx/conf.d/gavan.conf\nsudo systemctl reload nginx\nsleep 5" },
        { name: "не донесли присланное между шагами", run: `# на app
sudo rsync -a --rsync-path='sudo rsync' /var/uborka/foto /var/uborka/otmetki.log new:/var/uborka/
sleep 8
sudo sed -i 's|proxy_pass .*|proxy_pass http://new:4200;|' /etc/nginx/conf.d/gavan.conf
sudo systemctl reload nginx` },
      ],
    },
    {
      async probe() {
        const records = await record();
        if (!only(records, ADDRESS.new)) return [`  Сервер имён ведёт на ${records.map(({ address }) => address).join(" и ") || "никуда"}, а новая машина — ${ADDRESS.new}.`, phoneTrouble()];
        return [await stillOldTrouble(), phoneTrouble(), await lostTrouble()];
      },
      right: [{ name: "добавили номер зоны и перезапустили сервер имён", run: `# на names\nsudo sed -i -e 's/2032121001/2032121002/' -e 's/^rechnaya .*/rechnaya 5 IN A 10.77.0.30/' ${ZONE}\nsudo systemctl restart nsd` }],
      wrong: [
        { name: "сменили запись и сразу выключили старую", heals: false, run: `# на names\nsudo sed -i 's/^rechnaya .*/rechnaya 5 IN A 10.77.0.30/' ${ZONE}\nsudo systemctl reload nsd\n# на app\nsudo systemctl stop nginx uborka\nsleep 3` },
        { name: "оставили оба адреса", run: `# на names\nprintf 'rechnaya 5 IN A 10.77.0.30\\n' | sudo tee -a ${ZONE} >/dev/null\nsudo systemctl reload nsd` },
      ],
    },
    {
      note: "Если телефоны уже переехали, выключаю старую машину и двадцать секунд смотрю, кто это заметит. Потом включу обратно…",
      async probe() {
        const early = await stillOldTrouble();
        if (early) return [early, phoneTrouble()];
        const { out: worked } = await root("app", "for unit in nginx uborka; do systemctl is-active -q $unit && echo $unit; done");
        const units = worked.split("\n").join(" ");
        if (units) await mustRoot("app", `systemctl stop ${units}`);
        try {
          await sleep(20_000);
          const screen = JSON.parse((await root("door", "cat /run/ekran/state.json")).out || "{}");
          const dark = !screen.ok || Date.now() - screen.at > 5000;
          return [
            phoneTrouble(),
            dark && "  Старая машина выключена, телефоны работают, а экран в холле погас: гости не видят, какие апартаменты готовы.",
            await lostTrouble(),
          ];
        } finally {
          if (units) await mustRoot("app", `systemctl start ${units}`);
        }
      },
      right: [{ name: "нашли экран по соединениям и сами погасили старую", run: "# на door\nsudo systemctl kill ekran\n# на app\nsudo systemctl disable --now nginx uborka" }],
      wrong: [
        { name: "выключили старую, а про экран забыли", run: "# на app\nsudo systemctl disable --now nginx uborka" },
        { name: "перезапустили посторонний nginx", run: "# на door\nsudo systemctl restart nginx" },
      ],
    },
  ],
};
