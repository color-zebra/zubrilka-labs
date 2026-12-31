import { call, neighborTrouble, oldPhotosTrouble, seen, sendPhoto } from "../../cli/client.mjs";
import { mustRoot, root } from "../../cli/machines.mjs";
import { sleep, until } from "../../cli/world.mjs";

const CONF = "/etc/nginx/conf.d/gavan.conf";
const MARKS = "/var/uborka/otmetki.log";
const RELOAD = "sudo nginx -t && sudo systemctl reload nginx\nsleep 1";
const MAIDS = { alina: "Алина", zhanna: "Жанна", rosa: "Роза" };

/** Обе копии здоровы сами по себе, без прокси. */
async function copiesTrouble() {
  for (const copy of [1, 2]) {
    let answer;
    await until(async () => (answer = await call("/rooms", { host: "app", port: 4200 + copy })).status === 200, 6000, 300);
    if (answer.status !== 200) return `  Копия ${copy} по-прежнему больна: если спросить её саму, она отвечает «${seen(answer)}».`;
  }
  return null;
}

/** Горничные ходят, пока с копией что-то делают. Возвращает, сколько просмотров не удалось и какие отметки ушли. */
async function whileWorking(during) {
  let busy = true;
  const result = { views: 0, failed: [], marks: [] };
  const viewers = Array.from({ length: 5 }, async () => {
    while (busy) {
      const answer = await call("/rooms", { timeout: 4000 });
      result.views += 1;
      if (answer.status !== 200) result.failed.push(seen(answer));
      await sleep(20);
    }
  });
  const marker = (async () => {
    for (let n = 1; busy; n += 1) {
      const id = `proverka-${Date.now()}-${n}`;
      const { status } = await call(`/rooms/22/done?id=${id}`, { method: "POST", timeout: 4000 });
      result.marks.push({ id, status });
      await sleep(40);
    }
  })();
  try { await during(); } finally { busy = false; }
  await Promise.all([...viewers, marker]);
  return result;
}

async function marksTrouble(marks) {
  const written = (await root("app", `grep -o 'proverka-[0-9-]*' ${MARKS} | sort | uniq -c`)).out.split("\n").map((line) => line.trim().split(" "));
  const count = new Map(written.map(([times, id]) => [id, Number(times)]));
  const twice = marks.filter(({ id }) => count.get(id) > 1);
  const lost = marks.filter(({ id, status }) => status === 201 && !count.get(id));
  if (twice.length) return `  Горничная один раз нажала «убрано», а в ${MARKS} отметка записана дважды. Таких случаев: ${twice.length}. По этим отметкам платят.`;
  return lost.length ? `  Горничной ответили «принято», а отметки в ${MARKS} нет. Таких случаев: ${lost.length}.` : null;
}

export default {
  title: "То работает, то нет",
  ready: "Перед «Уборкой» стоит door, а на app работают две её копии: службы uborka@1 и uborka@2.",
  tasks: [
    {
      async probe() {
        const sick = await copiesTrouble();
        const copies = new Set();
        let failed = 0;
        for (let i = 0; i < 200; i += 1) {
          const answer = await call("/rooms");
          if (answer.status === 200) copies.add(answer.headers["x-copy"]);
          else failed += 1;
        }
        return [
          failed && `  Горничная открыла список двести раз, и ${failed} раз увидела ошибку.`,
          sick,
          !failed && !sick && copies.size < 2 && "  Ошибок нет, но отвечает всё время одна и та же копия. Вторая простаивает: упадёт первая — упадёт всё.",
          await neighborTrouble(),
        ];
      },
      right: [
        { name: "дописали настройку в саму службу", run: "# на app\nsudo mkdir -p /etc/systemd/system/uborka@2.service.d\nprintf '[Service]\\nEnvironment=FLOORS=3\\n' | sudo tee /etc/systemd/system/uborka@2.service.d/floors.conf >/dev/null\nsudo systemctl daemon-reload\nsudo systemctl restart uborka@2" },
      ],
      wrong: [
        { name: "вычеркнули больную копию", heals: "nginx", run: `# на door\nsudo sed -i '/app:4202/d' ${CONF}\n${RELOAD}` },
        { name: "спрятали ошибку за повторами", run: `# на door\nsudo sed -i 's/proxy_next_upstream off;/proxy_next_upstream error timeout http_500;/' ${CONF}\n${RELOAD}` },
        { name: "перезапустили копию как есть", run: "# на app\nsudo systemctl restart uborka@2" },
      ],
    },
    {
      note: "Горничные работают, а я сначала гашу вторую копию, потом заставляю её отвечать ошибкой…",
      async probe() {
        const down = await whileWorking(async () => {
          await sleep(500);
          await mustRoot("app", "systemctl stop uborka@2");
          await sleep(2500);
          await mustRoot("app", "systemctl start uborka@2");
          await sleep(1500);
        });
        const sick = await whileWorking(async () => {
          await mustRoot("app", "systemctl kill --kill-whom=main -s USR2 uborka@2");
          await sleep(3000);
        }).finally(() => mustRoot("app", "systemctl restart uborka@2"));
        return [
          down.failed.length && `  Вторую копию выключили. Из ${down.views} просмотров списка не удалось ${down.failed.length}: ${down.failed[0]}.`,
          sick.failed.length && `  Вторая копия заболела и на всё отвечает ошибкой, первая здорова. Из ${sick.views} просмотров списка не удалось ${sick.failed.length}: ${sick.failed[0]}.`,
          await marksTrouble([...down.marks, ...sick.marks]),
          await copiesTrouble(),
        ];
      },
      right: [
        { name: "повторяем только чтение, отдельным разделом", run: `# на door
sudo sed -i 's/proxy_next_upstream off;/proxy_next_upstream error timeout invalid_header http_500 http_502 http_503;\\n  proxy_next_upstream_tries 2;/' ${CONF}
${RELOAD}` },
      ],
      wrong: [
        { name: "повторяем всё подряд", run: `# на door\nsudo sed -i 's/proxy_next_upstream off;/proxy_next_upstream error timeout http_500 non_idempotent;/' ${CONF}\n${RELOAD}`, heals: "nginx" },
        { name: "забыли про ошибку 500", heals: "nginx", run: `# на door\nsudo sed -i 's/proxy_next_upstream off;/proxy_next_upstream error timeout;/' ${CONF}\n${RELOAD}` },
        { name: "только ошибка 500, а про упавшую копию забыли", heals: "nginx", run: `# на door\nsudo sed -i 's/proxy_next_upstream off;/proxy_next_upstream http_500;/' ${CONF}\n${RELOAD}` },
      ],
    },
    {
      note: "Собираю отчёт и открываю страницу, которая зависла. Это до полуминуты…",
      async probe() {
        const [report, stuck] = await Promise.all([call("/report", { timeout: 40_000 }), call("/rooms/13/history", { timeout: 12_000 })]);
        return [
          report.status !== 200 && `  Нелли запросила отчёт за месяц, http://uborka.gavan.example/report. Через ${Math.round(report.ms / 1000)} с она увидела: ${seen(report)}.`,
          stuck.error === "ТИШИНА" && "  Страница истории апартамента, /rooms/13/history, зависла навсегда. Горничная ждала двенадцать секунд, а ошибки так и не увидела.",
          stuck.status === 200 && "  Страница истории апартамента открылась, хотя программа на неё не отвечает. Так не должно быть.",
        ];
      },
      right: [
        { name: "срок в полминуты и раздел по началу адреса", run: `# на door\nsudo sed -i 's|^  location / {|  location /report {\\n    proxy_pass http://uborka;\\n    proxy_read_timeout 30s;\\n  }\\n\\n&|' ${CONF}\n${RELOAD}` },
      ],
      wrong: [
        { name: "подняли срок для всего сайта", heals: "nginx", run: `# на door\nsudo sed -i 's/proxy_read_timeout 5s;/proxy_read_timeout 60s;/' ${CONF}\n${RELOAD}` },
        { name: "четырнадцать секунд всему сайту, а повторы только после ошибки", heals: "nginx", run: `# на door\nsudo sed -i -e 's/proxy_read_timeout 5s;/proxy_read_timeout 14s;/' -e 's/^  proxy_next_upstream .*/  proxy_next_upstream error http_500;/' ${CONF}\n${RELOAD}` },
        { name: "срока отчёта чуть не хватает", heals: "nginx", run: `# на door\nsudo sed -i 's/proxy_read_timeout 5s;/proxy_read_timeout 10s;/' ${CONF}\n${RELOAD}` },
      ],
    },
    {
      async probe() {
        const problems = [];
        for (let round = 0; round < 2; round += 1) {
          for (const [id, name] of Object.entries(MAIDS)) {
            const answer = await call("/my/floor", { headers: { Cookie: `maid=${id}` } });
            if (answer.status !== 200) problems.push(`  ${name} открыла список своего этажа и увидела ошибку: ${seen(answer)}.`);
            else if (answer.body?.maid !== name) problems.push(`  ${name} открыла список своего этажа, а это список другой горничной: ${answer.body?.maid}.`);
          }
        }
        if (problems.length) return [...new Set(problems)];
        const { out: kept } = await root("door", `for dir in $(nginx -T 2>/dev/null | awk '$1 == "proxy_cache_path" {print $2}'); do find $dir -type f -exec grep -l '"maid"' {} +; done`);
        if (kept) return "  Каждая видит своё, но в общей памяти nginx, на диске door, лежат личные списки горничных. Там им не место.";
        const photo = await sendPhoto();
        if (photo.status !== 201) return `  Горничная прислала новый снимок и получила: ${seen(photo)}. До починки снимки принимались.`;
        for (let i = 0; i < 6; i += 1) await call(photo.path);
        const { out: asked } = await root("app", `sleep 0.2; grep -c 'GET ${photo.path} ' /var/uborka/log/uborka.log`);
        return [
          Number(asked) > 1 && `  Одну и ту же фотографию открыли шесть раз, и «Уборка» отдавала её сама ${asked} раз. Память nginx для фотографий больше не работает.`,
          Number(asked) === 0 && "  Фотографию открыли шесть раз, а в журнале «Уборки» об этом ни строки. Верните ей журнал.",
          await oldPhotosTrouble(),
        ];
      },
      right: [
        { name: "nginx слушается программу, старую память стёрли", run: `# на door\nsudo sed -i '/proxy_ignore_headers/d' ${CONF}\n${RELOAD}\nsudo find /var/cache/nginx/gavan -type f -delete` },
        { name: "ответы с именем в память не брать и из неё не отдавать", run: `# на door\nsudo sed -i 's/^    proxy_cache gavan;/&\\n    proxy_no_cache $cookie_maid;\\n    proxy_cache_bypass $cookie_maid;/' ${CONF}\n${RELOAD}\nsudo find /var/cache/nginx/gavan -type f -delete` },
      ],
      wrong: [
        { name: "выключили память целиком", heals: "nginx", run: `# на door\nsudo sed -i '/proxy_cache gavan;/d' ${CONF}\n${RELOAD}` },
        { name: "раздел /photos/ без знака ~: на /photos nginx отвечает переадресацией, снимки не принимаются", heals: "nginx", run: `# на door\nsudo sed -i 's#location ~ ^/(photos|my)/ {#location /photos/ {#' ${CONF}\n${RELOAD}` },
        { name: "добавили имя в ключ", heals: "nginx", run: `# на door\nsudo sed -i 's/^    proxy_cache gavan;/&\\n    proxy_cache_key $uri$cookie_maid;/' ${CONF}\n${RELOAD}` },
        { name: "личное из памяти вывели, а прежние списки остались на диске", heals: "nginx", run: `# на laptop\ncurl -s -b maid=alina http://uborka.gavan.example/my/floor >/dev/null\n# на door\nsudo sed -i 's#location ~ ^/(photos|my)/ {#location ~ ^/photos/ {#' ${CONF}\n${RELOAD}` },
        { name: "послушались программу, а старую память оставили", heals: "nginx", run: `# на laptop\ncurl -s -b maid=alina http://uborka.gavan.example/my/floor >/dev/null\n# на door\nsudo sed -i '/proxy_ignore_headers/d' ${CONF}\n${RELOAD}` },
      ],
    },
  ],
};
