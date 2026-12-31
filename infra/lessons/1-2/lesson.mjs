import { Agent, request } from "node:http";
import { call, neighborTrouble, oldPhotosTrouble, photoReturns, seen, sendPhoto } from "../../cli/client.mjs";
import { as, night, reboot, root } from "../../cli/machines.mjs";
import { opensTrouble, photoTrouble, rootTrouble } from "../../cli/uborka.mjs";

const LOG = "/var/uborka/log/uborka.log";
const MONTHS = ["2032-10", "2032-11", "2032-12", "2033-01"];
const CONF = "/etc/logrotate.d/uborka";

/** Рабочий день: тысяча с лишним запросов с длинными адресами. Журнал вырастает мегабайт на десять. */
async function workday() {
  const agent = new Agent({ keepAlive: true, maxSockets: 20 });
  const ask = () => new Promise((resolve) => {
    request({ host: "app", port: 4200, path: `/rooms?${"den".repeat(2700)}`, agent }, (response) => response.resume().on("end", resolve)).on("error", resolve).end();
  });
  let left = 1250;
  await Promise.all(Array.from({ length: 20 }, async () => {
    while (left-- > 0) await ask();
  }));
  agent.destroy();
}

async function saysToday() {
  const id = `utro-${Date.now()}`;
  await call(`/rooms?${id}`, { host: "app", port: 4200 });
  return (await root("app", `sleep 0.2; grep -q ${id} ${LOG}`)).code === 0;
}

export default {
  title: "Снимки не сохраняются",
  ready: "Горничные ходят на http://uborka.gavan.example, программа «Уборка» — служба uborka на app, её данные — в /var/uborka.",
  tasks: [
    {
      async probe() {
        const trouble = (await opensTrouble({ who: "Горничная" })) ?? (await photoTrouble());
        if (trouble) return trouble;
        // За утро присылают сотню снимков: освободить место под один — не починка.
        for (let i = 2; i <= 100; i += 1) {
          const photo = await sendPhoto({ room: "22" });
          if (photo.status !== 201) return [`  Первый снимок прошёл, а на ${i}-м горничная снова получила ошибку: ${seen(photo)}.`, await oldPhotosTrouble()];
        }
        return [await oldPhotosTrouble(), await neighborTrouble()];
      },
      right: [
        { name: "попросили программу открыть журнал заново", run: "# на app\nsudo systemctl reload uborka" },
        { name: "опустошили файл через программу, которая его держит", run: "# на app\nsudo sh -c ': >\"$(ls /proc/$(systemctl show -P MainPID uborka)/fd/* -d | while read -r f; do readlink \"$f\" | grep -q uborka.log && echo \"$f\"; done)\"'" },
      ],
      wrong: [
        { name: "удалили снимки октября", heals: false, run: "# на app\nsudo find /var/uborka/foto/2032-10 -name '*.jpg' -delete" },
        { name: "остановили программу, и место вернулось", run: "# на app\nsudo systemctl stop uborka" },
        { name: "перезапустили nginx", run: "# на door\nsudo systemctl restart nginx" },
      ],
    },
    {
      note: "Проматываю неделю: семь рабочих дней и семь ночей…",
      async probe() {
        for (let day = 1; day <= 7; day += 1) {
          await workday();
          await night(["app"]);
          const trouble = (await opensTrouble({ who: "Горничная" })) ?? (await photoTrouble());
          if (trouble) return [`  Ночь ${day}-я прошла. ${trouble.trim()}`, await oldPhotosTrouble()];
          if (!(await saysToday())) return `  Ночь ${day}-я прошла. Тая ищет сегодняшние записи в ${LOG}, а их там нет.`;
        }
        await workday();
        return [await photoTrouble(), await oldPhotosTrouble(), await neighborTrouble()];
      },
      right: [
        { name: "copytruncate: копия и опустошение", run: `# на app\nsudo sed -i 's/create 640 uborka uborka/copytruncate/' ${CONF}` },
        { name: "сжимаем и посылаем HUP самой программе", run: `# на app\nsudo tee ${CONF} >/dev/null <<'END'\n${LOG} {\n  daily\n  rotate 14\n  compress\n  create 640 uborka uborka\n  postrotate\n    systemctl kill -s HUP uborka\n  endscript\n}\nEND` },
      ],
      wrong: [
        { name: "журнал выключили", run: "# на app\nsudo sed -i 's/^LOG=.*/LOG=/' /etc/uborka/uborka.env\nsudo systemctl restart uborka", heals: false },
        { name: "храним меньше, а программу не предупреждаем", run: `# на app\nsudo sed -i 's/rotate 3/rotate 1/' ${CONF}` },
        { name: "по ночам просто удаляем файл", heals: false, run: `# на app
sudo mv ${CONF} /root/
printf '[Service]\\nExecStart=/usr/bin/unlink ${LOG}\\n' | sudo tee /etc/systemd/system/chistka.service >/dev/null
printf '[Timer]\\nOnCalendar=daily\\n[Install]\\nWantedBy=timers.target\\n' | sudo tee /etc/systemd/system/chistka.timer >/dev/null
sudo systemctl daemon-reload
sudo systemctl enable --now chistka.timer` },
        { name: "HUP получили все программы на Node", heals: false, run: `# на app\nsudo sed -i 's/^}/  postrotate\\n    pkill -HUP node\\n  endscript\\n}/' ${CONF}` },
      ],
    },
    {
      async probe() {
        const problems = [];
        for (const month of MONTHS) {
          const photo = await sendPhoto({ date: `${month}-02` });
          if (photo.status !== 201) problems.push(`  Горничная прислала снимок за ${month} и получила ошибку: ${seen(photo)}.`);
          else if (await photoReturns(photo)) problems.push(`  Снимок за ${month} «Уборка» приняла, а открыть его нельзя.`);
          const dir = `/var/uborka/foto/${month}`;
          // Имена снимков подсматриваем под root: сосед мог узнать их из журнала. Вопрос в том, откроет ли он файл.
          const { out: names } = await root("app", `find ${dir} -name '*.jpg'`);
          const { code: canRead } = await as("app", "kody", `for f in ${names.split("\n").join(" ")}; do cat $f >/dev/null 2>&1 && exit 0; done; exit 1`);
          if (canRead === 0) problems.push(`  Соседняя программа, учётная запись kody, прочитала снимки за ${month}. Чужие комнаты ей видеть незачем.`);
          const { code: canWrite } = await as("app", "kody", `touch ${dir}/proverka-kody.jpg`);
          if (canWrite === 0) problems.push(`  Соседняя программа, учётная запись kody, записала свой файл в папку ${month}.`);
        }
        await root("app", "find /var/uborka/foto -name 'proverka-kody.jpg' -delete");
        for (const dir of ["/var/uborka", "/var/uborka/foto"]) {
          if ((await as("app", "kody", `test -w ${dir}`)).code === 0) problems.push(`  Папка ${dir} открыта на запись всем. Соседняя программа, учётная запись kody, может переименовать или удалить в ней целый месяц.`);
        }
        return [...problems, await rootTrouble(), await oldPhotosTrouble(), await neighborTrouble()];
      },
      right: [
        { name: "папку завела сама программа, снимки вернули", run: `# на app
sudo mv /var/uborka/foto/2033-01 /root/yanvar
sudo install -d -o uborka -g uborka -m 750 /var/uborka/foto/2033-01
sudo sh -c 'install -o uborka -g uborka -m 640 -t /var/uborka/foto/2033-01 /root/yanvar/*.jpg'` },
      ],
      wrong: [
        { name: "открыли папку всем", run: "# на app\nsudo chmod -R 777 /var/uborka/foto/2033-01" },
        { name: "январь закрыли, а верхнюю папку открыли всем", run: "# на app\nsudo chown -R uborka:uborka /var/uborka/foto/2033-01\nsudo chmod -R u=rwX,g=rX,o= /var/uborka/foto/2033-01\nsudo chmod 777 /var/uborka/foto", heals: false },
        { name: "сменили хозяина, а чужим по-прежнему видно", run: "# на app\nsudo chown -R uborka:uborka /var/uborka/foto/2033-01" },
        { name: "программу перевели на root", heals: false, run: "# на app\nsudo sed -i 's/^User=.*/User=root/' /etc/systemd/system/uborka.service\nsudo systemctl daemon-reload\nsudo systemctl restart uborka" },
        { name: "папку пересоздали, снимки пропали", heals: false, run: "# на app\nsudo mv /var/uborka/foto/2033-01 /root/yanvar" },
      ],
    },
    {
      note: "Перезагружаю door…",
      async probe() {
        const reads = async () => (await root("door", "runuser -u stat -- grep -rls 'BEGIN .*PRIVATE KEY' /etc /home /srv /opt /root /var /tmp 2>/dev/null | head -1")).out;
        const story = "  Программа статистики, учётная запись stat, обошла диск door и прочитала закрытый ключ сайта.";
        if (await reads()) return story;
        await reboot("door");
        const answer = await call("/health", { secure: true });
        if (answer.status !== 200) return `  После перезагрузки https://uborka.gavan.example не открывается: ${seen(answer)}.`;
        return (await reads()) ? `${story} После перезагрузки.` : null;
      },
      right: [
        { name: "заказали новый ключ, копию убрали к root", run: "# на door\nsudo gavan-cert issue uborka.gavan.example\nsudo systemctl reload nginx\nsudo mv /etc/nginx/uborka.key.old /root/\nsudo chmod 600 /root/uborka.key.old" },
      ],
      wrong: [
        { name: "закрыли сам ключ, а копия осталась", run: "# на door\nsudo chmod 600 /etc/gavan-cert/live/uborka.gavan.example/privkey.pem" },
        { name: "убрали ключ совсем", heals: false, run: "# на door\nsudo mv /etc/gavan-cert/live/uborka.gavan.example/privkey.pem /etc/nginx/uborka.key.old /root/\nsudo chmod 600 /root/*.pem /root/uborka.key.old" },
      ],
    },
  ],
};
