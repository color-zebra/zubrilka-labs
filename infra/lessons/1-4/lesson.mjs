import { NAME, call, neighborTrouble, seen, sendPhoto } from "../../cli/client.mjs";
import { mustRoot, night, root } from "../../cli/machines.mjs";
import { opensTrouble } from "../../cli/uborka.mjs";
import { until } from "../../cli/world.mjs";

const FOTO = "foto.gavan.example";
const LIVE = "/etc/gavan-cert/live/uborka.gavan.example";
const CONF = "/etc/nginx/conf.d/gavan.conf";
const HOOK = "/etc/gavan-cert/hooks/nginx";
const STOROZH = "/srv/storozh/storozh.sh";
const app = { secure: true, who: "Приложение на телефоне" };

const serialOf = async (name) => (await call("/health", { secure: true, name })).serial;
const names = [NAME, FOTO];

/** Прошло два месяца: всем справкам осталось двадцать дней. Всё, что настроено на продление, отработало как обычно. */
const AGE = `set -e
for conf in /etc/gavan-cert/renewal/*.conf; do GAVAN_CERT_DAYS=20 gavan-cert issue $(cat "$conf") >/dev/null; done
for hook in /etc/gavan-cert/hooks/*; do [ ! -x "$hook" ] || "$hook"; done
nginx -t -q && systemctl reload nginx`;

/** Сайт с сертификатом на столько-то дней — на месте nginx. 0 — на этом порту никого. */
async function withFakeSite(days, action) {
  const dir = "/run/lab-fake";
  await mustRoot("door", `systemctl stop nginx lab-fake 2>/dev/null; true`);
  if (days) {
    await mustRoot("door", `GAVAN_CERT_HOME=${dir} GAVAN_CERT_DAYS=${days} gavan-cert issue ${names.join(" ")} >/dev/null
      systemctl reset-failed lab-fake 2>/dev/null; systemd-run -q --collect --unit=lab-fake openssl s_server -quiet -www -accept 443 -cert ${dir}/live/${NAME}/cert.pem -key ${dir}/live/${NAME}/privkey.pem -cert_chain ${dir}/live/${NAME}/chain.pem
      for i in $(seq 50); do ss -Hltn 'sport = :443' | grep -q . && break; sleep 0.1; done`);
  }
  try {
    return await action();
  } finally {
    await mustRoot("door", "systemctl stop lab-fake 2>/dev/null; systemctl reset-failed nginx; systemctl start nginx");
  }
}

const alarms = async () => (await root("names", "cat /var/log/trevoga.log")).out.split("\n").filter(Boolean);
async function newAlarms() {
  const before = (await alarms()).length;
  await night(["names"]);
  return (await alarms()).slice(before);
}

export default {
  title: "Приложение не верит",
  ready: "curl на ноутбуке ведёт себя как приложение: верит главному сертификату и сам ничего не достраивает.\nПосмотреть его глазами: curl https://uborka.gavan.example/health",
  tasks: [
    {
      async probe() {
        return [await opensTrouble(app), await neighborTrouble()];
      },
      right: [
        { name: "собрали цепочку в свой файл", run: `# на door\nsudo sh -c 'cat ${LIVE}/cert.pem ${LIVE}/chain.pem > /etc/nginx/uborka.pem'\nsudo sed -i 's|ssl_certificate .*|ssl_certificate /etc/nginx/uborka.pem;|' ${CONF}\nsudo systemctl reload nginx` },
      ],
      wrong: [
        { name: "велели не проверять", heals: false, run: "# на laptop\necho insecure > ~/.curlrc" },
        { name: "положили промежуточный на телефон", heals: false, run: "# на laptop\nsudo cp /keys/ca/inter.crt /usr/local/share/ca-certificates/inter.crt\nsudo update-ca-certificates" },
        { name: "настройку поправили, а nginx не перечитал", run: `# на door\nsudo sed -i 's|/cert.pem|/fullchain.pem|' ${CONF}` },
        { name: "показываем одну промежуточную", run: `# на door\nsudo sed -i 's|/cert.pem|/chain.pem|' ${CONF}\nsudo systemctl reload nginx` },
      ],
    },
    {
      async probe() {
        // Сначала новое имя: когда оно открылось, nginx точно перечитал настройки, и старое проверяем уже на них.
        return [await opensTrouble({ ...app, name: FOTO }), await opensTrouble(app), await neighborTrouble()];
      },
      right: [
        { name: "две справки, два раздела server", run: `# на door
sudo gavan-cert issue ${FOTO}
sudo sed -i 's/ ${FOTO};/;/' ${CONF}
sudo tee /etc/nginx/conf.d/foto.conf >/dev/null <<'END'
server {
  listen 443 ssl;
  server_name ${FOTO};
  ssl_certificate /etc/gavan-cert/live/${FOTO}/fullchain.pem;
  ssl_certificate_key /etc/gavan-cert/live/${FOTO}/privkey.pem;
  location / { proxy_pass http://app:4200; proxy_set_header Host $host; }
}
END
sudo systemctl reload nginx` },
      ],
      wrong: [
        { name: "справка только на второе имя", heals: false, run: `# на door\nsudo gavan-cert issue ${FOTO}\nsudo sed -i 's|live/uborka|live/foto|' ${CONF}\nsudo systemctl reload nginx` },
        { name: "справку заказали, а nginx не перечитал", run: `# на door\nsudo gavan-cert issue ${NAME} ${FOTO}` },
      ],
    },
    {
      note: "Проматываю три месяца: справки стареют, приходит ночь продления. И так два раза…",
      async probe() {
        for (const time of ["первого", "второго"]) {
          const fresh = await Promise.all(names.map(serialOf));
          await mustRoot("door", AGE);
          const aged = await until(async () => (await Promise.all(names.map(serialOf))).every((serial, i) => serial && serial !== fresh[i]), 5000, 200);
          if (!aged) return "  Справки в /etc/gavan-cert обновились, nginx перечитал настройки, а гостям показывают прежнюю. Откуда он её берёт?";
          for (const name of names) {
            const trouble = await opensTrouble({ ...app, name });
            if (trouble) return trouble;
          }
          const before = await Promise.all(names.map(serialOf));
          // Горничная стоит в лифте: её снимок уходит восемь секунд, и ночь застаёт его на полпути.
          const upload = sendPhoto({ secure: true, slow: 8000 });
          await new Promise((resolve) => setTimeout(resolve, 1000));
          await night(["door"]);
          const photo = await upload;
          if (photo.status !== 201) return `  Во время ${time} продления горничная присылала снимок, и загрузка оборвалась: ${seen(photo)}.`;
          let old = [];
          await until(async () => {
            const after = await Promise.all(names.map(serialOf));
            old = names.filter((_, i) => !after[i] || after[i] === before[i]);
            return old.length === 0;
          }, 3000, 300);
          if (old.length) return `  Ночь ${time} продления прошла, а гостям по-прежнему показывают прежний сертификат: ${old.join(", ")}. Через двадцать дней он истечёт.`;
        }
        return await neighborTrouble();
      },
      right: [
        { name: "перечитываем в самой службе продления", run: `# на door
sudo mkdir -p /etc/systemd/system/gavan-cert.service.d
printf '[Service]\\nExecStartPost=/usr/bin/systemctl reload nginx\\n' | sudo tee /etc/systemd/system/gavan-cert.service.d/nginx.conf >/dev/null
sudo systemctl daemon-reload` },
        { name: "отдельное расписание через час после продления", run: `# на door
printf '[Service]\\nType=oneshot\\nExecStart=/usr/bin/systemctl reload nginx\\n' | sudo tee /etc/systemd/system/perechitat.service >/dev/null
printf '[Timer]\\nOnCalendar=*-*-* 04:00\\n[Install]\\nWantedBy=timers.target\\n' | sudo tee /etc/systemd/system/perechitat.timer >/dev/null
sudo systemctl daemon-reload
sudo systemctl enable --now perechitat.timer` },
      ],
      wrong: [
        { name: "перечитали руками", run: "# на door\nsudo gavan-cert renew\nsudo systemctl reload nginx" },
        { name: "файл положили, а исполняемым не сделали", run: `# на door\nprintf '#!/bin/sh\\nsystemctl reload nginx\\n' | sudo tee ${HOOK} >/dev/null` },
        { name: "полный перезапуск", run: `# на door\nprintf '#!/bin/sh\\nsystemctl restart nginx\\n' | sudo tee ${HOOK} >/dev/null\nsudo chmod +x ${HOOK}` },
      ],
    },
    {
      note: "Показываю сторожу три ночи: здоровый сайт, сертификат на три дня, сайт не отвечает…",
      async probe() {
        const calm = await withFakeSite(20, newAlarms);
        if (calm.length) return `  Сертификату осталось двадцать дней, всё в порядке, а сторож разбудил дежурного: «${calm[0]}».`;
        const problems = [];
        if ((await withFakeSite(3, newAlarms)).length === 0) problems.push("  Сайт показывает гостям сертификат, которому осталось три дня, а тревоги нет.");
        if ((await withFakeSite(0, newAlarms)).length === 0) problems.push("  Сайт не отвечает совсем, соединиться нельзя, а тревоги нет.");
        const trouble = await opensTrouble(app);
        return [...problems, trouble];
      },
      right: [
        { name: "две отдельные проверки", run: `# на names
sudo tee ${STOROZH} >/dev/null <<'END'
#!/bin/bash
name=uborka.gavan.example
cert=$(timeout 10 openssl s_client -connect $name:443 -servername $name </dev/null 2>/dev/null | openssl x509 2>/dev/null)
if [ -z "$cert" ]; then
  trevoga "$name: не удалось соединиться"
elif [ $(( $(date -d "$(openssl x509 -noout -enddate <<<"$cert" | cut -d= -f2)" +%s) - $(date +%s) )) -lt $((14 * 86400)) ]; then
  trevoga "$name: сертификат кончается"
fi
END` },
      ],
      wrong: [
        { name: "молчит, если соединиться не удалось", run: `# на names
sudo tee ${STOROZH} >/dev/null <<'END'
name=uborka.gavan.example
end=$(openssl s_client -connect $name:443 -servername $name </dev/null 2>/dev/null | openssl x509 -noout -enddate 2>/dev/null | cut -d= -f2)
[ -n "$end" ] && [ $(( ($(date -d "$end" +%s) - $(date +%s)) / 86400 )) -lt 14 ] && trevoga "$name: сертификат кончается"
exit 0
END` },
        { name: "тревожит каждый день", run: `# на names\necho 'trevoga "сертификат: проверьте, сколько ему осталось"' | sudo tee -a ${STOROZH} >/dev/null` },
        { name: "только открывает сайт", run: `# на names\nsudo cp /keys/ca/root.crt /srv/storozh/\necho 'curl -sf --cacert /srv/storozh/root.crt https://$name/ >/dev/null || trevoga "$name: не открывается"' | sudo tee -a ${STOROZH} >/dev/null` },
      ],
    },
  ],
};
