import { neighborTrouble, oldPhotosTrouble } from "../../cli/client.mjs";
import { mustRoot, reboot, root, withSnapshot } from "../../cli/machines.mjs";
import { opensTrouble, photoTrouble, rootTrouble } from "../../cli/uborka.mjs";

const HOST = "sudo sed -i 's/^HOST=.*/HOST=0.0.0.0/' /home/anton/uborka/uborka.env";
const MOVE = `sudo mkdir -p /srv/uborka
sudo cp -r /home/anton/uborka/. /srv/uborka/
sudo chown -R uborka:uborka /var/uborka/foto /var/uborka/log /var/uborka/otmetki.log`;
const UNIT = "/etc/systemd/system/uborka-new.service";
const RESTART = "sudo systemctl daemon-reload\nsudo systemctl restart uborka-new\nsleep 1";

/** Включены две программы на один порт: кто успел, тот и работает. Сегодня повезло, завтра нет. */
async function quarrelTrouble() {
  // journalctl -b здесь не годится: номер загрузки у контейнера общий со всем компьютером и после перезагрузки прежний.
  const { out } = await root("app", `journalctl -q --no-pager -o cat --since "@$(stat -c %Y /proc/1)" | grep -m 1 'уже занят'`);
  return out ? `  После перезагрузки «Уборка» открылась, но за порт спорили две программы: «${out}». В следующий раз победит другая.` : null;
}

export default {
  title: "Принимаем машину",
  ready: "«Уборка» живёт на машине app, гости приходят через door. Проверить глазами Нелли: curl http://uborka.gavan.example/health",
  tasks: [
    {
      async probe() {
        return [await opensTrouble(), await neighborTrouble(), await oldPhotosTrouble()];
      },
      right: [
        { name: "старую погасили через kill, а адрес дописали в саму службу", run: `# на app
sudo pkill -u uborka node
sudo sed -i '/^EnvironmentFile/a Environment=GDE=app' ${UNIT}
${HOST}
sudo systemctl daemon-reload
sudo systemctl start uborka-new` },
      ],
      wrong: [
        { name: "запустили новую, а она слушает только себя", run: "# на app\nsudo systemctl stop uborka\nsudo systemctl start uborka-new" },
        { name: "открыли наружу старую", run: "# на app\nsudo sed -i 's/HOST=127.0.0.1/HOST=0.0.0.0/' /etc/systemd/system/uborka.service\nsudo systemctl daemon-reload\nsudo systemctl restart uborka" },
        { name: "потеряли настройку про этажи", run: "# на app\nsudo sed -i -e '/^FLOORS=/d' -e 's/^HOST=.*/HOST=0.0.0.0/' /home/anton/uborka/uborka.env\nsudo systemctl stop uborka\nsudo systemctl restart uborka-new", heals: false },
        { name: "дали программе пустую папку с данными", heals: false, run: "# на app\nsudo install -d -o anton /var/tmp/u2 /var/tmp/u2/foto\nsudo sed -i -e '/^DATA=/d' -e 's/^HOST=.*/HOST=0.0.0.0/' -e '$a DATA=/var/tmp/u2' /home/anton/uborka/uborka.env\nsudo systemctl stop uborka\nsudo systemctl restart uborka-new" },
        { name: "ответили за программу прямо в nginx", heals: false, run: `# на door\nsudo sed -i '0,/location/s//location = \\/health { return 200 "{\\"build\\":\\"31\\"}"; }\\n  location/' /etc/nginx/conf.d/gavan.conf\nsudo systemctl reload nginx` },
        { name: "погасили весь Node, вместе с соседом", heals: false, run: `# на app\nsudo pkill node\n${HOST}\nsudo systemctl start uborka-new` },
      ],
    },
    {
      note: "Перезагружаю app…",
      async probe() {
        await reboot("app");
        const trouble = await opensTrouble();
        return [trouble && `  После перезагрузки. ${trouble.trim()}`, !trouble && (await quarrelTrouble()), await neighborTrouble()];
      },
      right: [
        { name: "старую закрыли насовсем, новую включили", run: "# на app\nsudo systemctl mask --now uborka 2>/dev/null || sudo mv /etc/systemd/system/uborka.service /root/\nsudo systemctl daemon-reload\nsudo systemctl enable uborka-new" },
      ],
      wrong: [
        { name: "новую включили, а старую не выключили", run: "# на app\nsudo systemctl enable uborka-new" },
        { name: "старую выключили, а новую не включили", run: "# на app\nsudo systemctl disable uborka" },
        { name: "вместо службы запустили руками", run: "# на app\nsudo systemctl disable --now uborka uborka-new 2>/dev/null\ncd /home/anton/uborka\nHOST=0.0.0.0 FLOORS=3 nohup node server.mjs </dev/null >/dev/null 2>&1 &" },
      ],
    },
    {
      note: "Удаляю учётную запись Антона вместе с домашней папкой и перезагружаю app. Потом верну и то, и другое…",
      async probe() {
        return withSnapshot("app", async () => {
          await mustRoot("app", "pkill -KILL -u anton; userdel -rf anton 2>/dev/null; test ! -e /home/anton");
          await reboot("app");
          const trouble = await opensTrouble();
          if (trouble) return `  Учётной записи Антона больше нет, машину перезагрузили. ${trouble.trim()}`;
          return [
            await rootTrouble(),
            await photoTrouble(),
            await oldPhotosTrouble(),
            await neighborTrouble(),
          ];
        });
      },
      right: [
        { name: "своя учётная запись, другая папка, настройки в /etc", run: `# на app
sudo useradd --system --no-create-home --shell /usr/sbin/nologin snimki
sudo mkdir -p /opt/uborka-31 /etc/uborka
sudo cp /home/anton/uborka/server.mjs /home/anton/uborka/BUILD /opt/uborka-31/
sudo cp /home/anton/uborka/uborka.env /etc/uborka/uborka.env
sudo chown -R snimki: /var/uborka/foto /var/uborka/log /var/uborka/otmetki.log
sudo sed -i -e 's/^User=.*/User=snimki/' -e 's|^WorkingDirectory=.*|WorkingDirectory=/opt/uborka-31|' -e 's|^EnvironmentFile=.*|EnvironmentFile=/etc/uborka/uborka.env|' ${UNIT}
${RESTART}` },
      ],
      wrong: [
        { name: "программу перенесли, а служба работает под Антоном", run: `# на app\n${MOVE}\nsudo sed -i 's|/home/anton/uborka|/srv/uborka|' ${UNIT}\nsudo chown -R anton: /var/uborka/foto /var/uborka/log\n${RESTART}` },
        { name: "настройки остались у Антона", run: `# на app\n${MOVE}\nsudo sed -i -e 's/^User=.*/User=uborka/' -e 's|^WorkingDirectory=.*|WorkingDirectory=/srv/uborka|' ${UNIT}\n${RESTART}` },
        { name: "запустили под root", run: `# на app\n${MOVE}\nsudo sed -i -e 's/^User=.*/User=root/' -e 's|/home/anton/uborka|/srv/uborka|' ${UNIT}\n${RESTART}` },
        { name: "хозяина сменили только у нынешнего месяца", run: `# на app
sudo mkdir -p /srv/uborka
sudo cp -r /home/anton/uborka/. /srv/uborka/
sudo chown uborka: /var/uborka/foto /var/uborka/log /var/uborka/log/* /var/uborka/otmetki.log /var/uborka/foto/2032-12
sudo sed -i -e 's/^User=.*/User=uborka/' -e 's|/home/anton/uborka|/srv/uborka|' ${UNIT}
${RESTART}` },
        { name: "снимки остались за Антоном", run: `# на app\n${MOVE}\nsudo chown -R anton: /var/uborka/foto\nsudo sed -i -e 's/^User=.*/User=uborka/' -e 's|/home/anton/uborka|/srv/uborka|' ${UNIT}\n${RESTART}` },
      ],
    },
  ],
};
