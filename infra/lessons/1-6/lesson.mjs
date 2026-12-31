import { Resolver } from "node:dns/promises";
import { NAME, call, neighborTrouble, oldPhotosTrouble, seen, sendPhoto } from "../../cli/client.mjs";
import { night, reboot } from "../../cli/machines.mjs";
import { ageCerts, opensTrouble, photoTrouble, serialOf } from "../../cli/uborka.mjs";
import { ADDRESS, until } from "../../cli/world.mjs";

const ZONE = "/etc/nsd/gavan.example.zone";
const CONF = "/etc/nginx/conf.d/gavan.conf";
const TEMPLATE = "/etc/gavan/gavan.conf.shablon";
// Второе и третье задания заходят прямо на door: сразу после починки имени ноутбук ещё минуту помнит лишний адрес, а жалоба не о нём.
const DOOR = { host: ADDRESS.door };
const NEW_PHONE = { room: "17", kb: 8000, timeout: 20_000, ...DOOR };

/** Сто телефонов с пустой памятью: каждый спрашивает сервер имён, берёт один адрес из ответа и второго не пробует. */
async function firstTryTrouble() {
  let failed = 0;
  let last;
  for (let i = 0; i < 100; i += 1) {
    const resolver = new Resolver({ timeout: 2000, tries: 2 });
    resolver.setServers([ADDRESS.names]);
    const addresses = await resolver.resolve4(NAME).catch(() => []);
    if (addresses.length === 0) return "  Телефон спросил адрес uborka.gavan.example, и сервер имён его не назвал.";
    const answer = await call("/rooms", { host: addresses[i % addresses.length], timeout: 3000 });
    if (answer.status !== 200) {
      failed += 1;
      last = answer;
    }
  }
  return failed ? `  Сто телефонов открыли «Уборку» в первый раз за день. У ${failed} не открылось: ${seen(last)}.` : null;
}

async function heavyTrouble() {
  const photo = await sendPhoto(NEW_PHONE);
  if (photo.status !== 201) return `  Новый телефон прислал снимок на 8 МБ и получил: ${seen(photo)}.`;
  const huge = await call("/photos?room=17&date=2032-12-17&id=proverka-huge", { ...DOOR, method: "POST", headers: { "Content-Length": 1_000_000_000 }, body: Buffer.alloc(1000), timeout: 4000 });
  return huge.status === 413 ? null : "  Кто-то прислал «снимок» на гигабайт, и его начали принимать, вместо того чтобы сразу отказать. Такой файл займёт весь диск.";
}

export default {
  title: "Смена",
  ready: "Тая уехала. Адреса прежние: http://uborka.gavan.example и https://uborka.gavan.example, машины door, app, names и new.",
  // Лишний адрес убрали, а ноутбук помнит его ещё минуту.
  rush: {
    name: "ноутбук ещё помнит лишний адрес",
    before: "# на laptop\ncurl -s -o /dev/null http://uborka.gavan.example/rooms",
    stillRemembers: "dig +short uborka.gavan.example | grep -q '\\.30$'",
  },
  tasks: [
    {
      async probe() {
        return [await firstTryTrouble(), await neighborTrouble()];
      },
      right: [
        { name: "убрали запись, подняли номер зоны, перезапустили", run: `# на names\nsudo sed -i -e '/^uborka.*\\.30$/d' -e 's/2032121601/2032121701/' ${ZONE}\nsudo systemctl restart nsd` },
      ],
      wrong: [
        { name: "убрали не тот адрес", heals: false, run: `# на names\nsudo sed -i '/^uborka.*\\.10$/d' ${ZONE}\nsudo systemctl reload nsd` },
        { name: "оставили оба и уменьшили срок", run: `# на names\nsudo sed -i 's/^$TTL 60/$TTL 5/' ${ZONE}\nsudo systemctl reload nsd` },
        { name: "включили на new пустой nginx", run: "# на new\nsudo systemctl enable --now nginx" },
      ],
    },
    {
      async probe() {
        return [await photoTrouble(DOOR), await heavyTrouble(), await oldPhotosTrouble("app", undefined, DOOR), await neighborTrouble()];
      },
      right: [
        { name: "сразу в шаблоне, и файл собрали заново", run: `# на door
sudo sed -i -e 's/proxy_set_heder/proxy_set_header/' -e 's/4m;/16m;/' ${TEMPLATE}
sudo systemctl start gavan-site
# на app
sudo sed -i 's/^MAX_PHOTO_MB=.*/MAX_PHOTO_MB=16/' /etc/uborka/uborka.env
sudo systemctl restart uborka` },
      ],
      wrong: [
        { name: "подняли предел только на входе", run: `# на door\nsudo sed -i -e 's/proxy_set_heder/proxy_set_header/' -e 's/4m;/20m;/' ${CONF}\nsudo systemctl reload nginx` },
        { name: "предел в файле подняли, а nginx отказался его читать", run: `# на door\nsudo sed -i 's/4m;/20m;/' ${CONF}\nsudo systemctl reload nginx\n# на app\nsudo sed -i 's/^MAX_PHOTO_MB=.*/MAX_PHOTO_MB=20/' /etc/uborka/uborka.env\nsudo systemctl restart uborka` },
        { name: "сняли предел совсем", heals: false, run: `# на door\nsudo sed -i -e 's/proxy_set_heder/proxy_set_header/' -e 's/4m;/0;/' ${CONF}\nsudo systemctl reload nginx\n# на app\nsudo sed -i 's/^MAX_PHOTO_MB=.*/MAX_PHOTO_MB=100000/' /etc/uborka/uborka.env\nsudo systemctl restart uborka` },
      ],
    },
    {
      note: "Проверяю сертификат, проматываю два месяца и ночь, перезагружаю door и app…",
      async probe() {
        const app = { ...DOOR, secure: true, who: "Горничная" };
        const now = await opensTrouble(app);
        if (now) return now;
        await ageCerts();
        await new Promise((resolve) => setTimeout(resolve, 1000));
        const before = await serialOf(NAME, DOOR);
        await night();
        const fresh = await until(async () => ![undefined, before].includes(await serialOf(NAME, DOOR)), 4000, 300);
        if (!fresh) return "  Прошла ещё одна ночь продления, а гостям показывают прежний сертификат. Через двадцать дней предупреждение вернётся.";
        await Promise.all([reboot("door"), reboot("app")]);
        const after = await opensTrouble(app);
        const found = after ? [after] : [await heavyTrouble(), await photoTrouble(DOOR), await firstTryTrouble()];
        return [...found.filter(Boolean).map((line) => `  После ночи и перезагрузки. ${line.trim()}`), await oldPhotosTrouble("app", undefined, DOOR), await neighborTrouble()];
      },
      right: [
        { name: "шаблон собрали из исправленного файла", run: `# на door\nsudo sh -c "sed 's/uborka\\.gavan\\.example/%NAME%/g' ${CONF} > ${TEMPLATE}"` },
      ],
      wrong: [
        { name: "перезапустили nginx", run: "# на door\nsudo systemctl restart nginx" },
        { name: "в шаблоне исправили опечатку, а предел забыли", run: `# на door\nsudo sed -i 's/proxy_set_heder/proxy_set_header/' ${TEMPLATE}` },
        { name: "перенесли предел, а опечатку не заметили", run: `# на door\nsudo sed -i 's/4m;/20m;/' ${TEMPLATE}` },
      ],
    },
  ],
};
