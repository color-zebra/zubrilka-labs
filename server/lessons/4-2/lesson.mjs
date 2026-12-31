import {
  address, Browser, codeIn, emailOf, hourLater, inBatches, lettersTo, nextHour, OLGA, passed, passwordOf, range, said, withinHour,
} from "../../cli/thief.mjs";
import { swap } from "../swap.mjs";

const IGOR = { email: emailOf(2), password: passwordOf(2), name: "Игорь Лунёв" };
const enter = (browser, { email, password }) => browser.post("/login", { email, password });
const inside = async (browser) => passed(await browser.get("/me"));

/** Входит до конца: спросили код из письма — вводит его. Возвращает замечание или null. */
async function comeIn(who, browser, person) {
  const before = (await lettersTo(person.email)).length;
  const reply = await enter(browser, person);
  if (reply.status === 202) {
    const letter = (await lettersTo(person.email))[before];
    if (!codeIn(letter)) return `  ${who} верный пароль, сервер отвечает 202, «нужен код», а письма с кодом нет.`;
    const done = await browser.post("/login/code", { email: person.email, code: codeIn(letter) });
    if (!passed(done)) return `  ${who} верный пароль и код из письма, а сервер отвечает ${said(done)}.`;
  } else if (!passed(reply)) return `  ${who} верный пароль, а сервер отвечает ${said(reply)}.`;
  return (await inside(browser)) ? null : `  ${who} верный пароль, сервер отвечает ${said(reply)}, а страница /me не открывается.`;
}

/** Подбирает пароль к одной почте: верный стоит на месте place. Возвращает номер попытки, на которой вошёл, или 0. */
async function guess({ email, password }, count, place, spell = (text) => text) {
  let won = 0;
  await inBatches(range(count), 10, async (n) => {
    const browser = new Browser(address(n % 100));
    const reply = await browser.post("/login", { email: spell(email, n), password: n === place ? password : `leto-${n}` });
    if (n === place && passed(reply)) won = n + 1;
  });
  return won;
}

/** Та же почта, но большие буквы каждый раз в других местах: iGor, IgoR, igOR… */
const inOwnWay = (email, n) => {
  let letter = 0;
  return email.replace(/[a-z]/g, (one) => ((n >> letter++) & 1 ? one.toUpperCase() : one));
};

/** Пары из чужой утечки: каждая почта по разу, у каждой восьмой пароль тот же, что и у нас. */
const PAIRS = range(160, 21).map((id) => ({ id, email: emailOf(id), password: id % 4 === 0 ? passwordOf(id) : `chuzhoy-${id}` }));
async function stuff(pairs) {
  const won = [];
  await inBatches(pairs, 20, async (pair) => {
    const browser = new Browser(address(pair.id % 100));
    const reply = await enter(browser, pair);
    if (await inside(browser)) won.push({ ...pair, browser });
    else if (JSON.stringify(reply.body ?? "").match(/\d{6}/)) won.push({ ...pair, browser, told: true });
  });
  return won.sort((a, b) => a.id - b.id);
}

export default {
  title: "Пароль верный, человек чужой",
  redis: true,
  tasks: [
    {
      file: "login/login.ts",
      async thief() {
        const won = await guess(OLGA, 100, 90);
        return [`Вор перебирает пароли к почте ${OLGA.email}, сто штук со ста адресов: ${won ? `вошёл с ${won}-й попытки` : "не вошёл"}.`];
      },
      async probe() {
        await nextHour();
        // Обычный человек: дважды ошибся, на третий вошёл. Потом весь день входит и выходит.
        const home = new Browser("198.51.100.1");
        for (const password of ["sochi", "sochi-veter"]) await home.post("/login", { email: OLGA.email, password });
        const third = await comeIn("Ольга дважды ошиблась и на третий раз вводит", home, OLGA);
        if (third) return [third];
        for (const n of range(8)) {
          await home.post("/me/logout");
          const again = await comeIn(`Ольга за час выходит и входит снова, уже ${n + 2}-й раз. Она вводит`, home, OLGA);
          if (again) return [`${again} Удачный вход — не ошибка.`];
        }

        await hourLater();
        const guessed = await withinHour(async () => {
          const won = await guess(OLGA, 40, 25);
          if (won) return `  Вор перебирал пароли к почте ${OLGA.email} со ста разных адресов и вошёл на ${won}-й попытке. Ждали не больше пяти попыток на почту за час.`;
          const owner = await comeIn("Вор подбирает пароль к почте Ольги. В это время сама Ольга в своём браузере, откуда входила утром, вводит", new Browser("198.51.100.1", { device: home.cookies.device }), OLGA);
          if (owner) return `${owner} Запирая вора, мы заперли и хозяйку.`;
          const liar = new Browser("198.51.100.66", { device: "1" });
          for (const n of range(12)) await liar.post("/login", { email: OLGA.email, password: `more-${n}` });
          if (passed(await enter(liar, OLGA))) return "  Вор приписал себе cookie device=1, и его сочли знакомым: он подбирал пароль сколько хотел и вошёл.";
        });
        if (guessed) return [guessed];

        await hourLater();
        const respelled = await withinHour(async () => {
          const spelled = await guess(IGOR, 40, 25, inOwnWay);
          if (spelled) return `  Вор писал почту Игоря то большими буквами, то маленькими и вошёл на ${spelled}-й попытке. Для базы это одна почта, а для счётчика — разные.`;
        });
        if (respelled) return [respelled];

        const later = await comeIn("Прошёл час (HOUR, шесть секунд). Ольга с нового телефона вводит", new Browser("198.51.100.20"), OLGA);
        return [later];
      },
      right: [
        // То же, записано иначе.
        swap(["const known = !!person &&", "const known = person !== undefined &&"]),
      ],
      wrong: [
        // Удачный вход тоже считают ошибкой.
        swap(["  await this.counters.forget(key, HOUR).catch(() => {});\n", ""]),
        // Хозяйку заперли вместе с вором.
        swap(["known ? `login:device:${print(device!)}` : `login:email:${email.toLowerCase()}`", "`login:email:${email.toLowerCase()}`"]),
        // Знаком всякий, у кого есть cookie.
        swap(["known ? `login:device:${print(device!)}`", "device ? `login:device:${address}:${Math.random()}`"]),
        // Почту считают, как написали.
        swap(["${email.toLowerCase()}", "${email}"]),
        // Заперли навсегда: счёт за год.
        swap(["await this.counters.hit(key, HOUR)", "await this.counters.hit(key, HOUR * 1000)"]),
        // Предел на адрес вместо предела на почту.
        swap(["`login:email:${email.toLowerCase()}`", "`login:email:${address}`"]),
      ],
    },
    {
      file: "login/login.controller.ts",
      async thief() {
        const won = await stuff(PAIRS);
        return [
          `У вора ${PAIRS.length} пар «почта и пароль», украденных на другом сайте. Каждую он пробует один раз.`,
          `Вошёл в ${won.length} записей. ${won[0] ? `Первая — ${won[0].email}: ${JSON.stringify((await won[0].browser.get("/me")).body)}` : ""}`,
        ];
      },
      async probe() {
        await nextHour();
        const phone = new Browser("198.51.100.1");
        const first = await enter(phone, OLGA);
        if (passed(first) && first.status !== 202 && (await inside(phone))) return ["  С браузера, которого сервер никогда не видел, вошли по одному паролю. Ждали ответ 202 и код в письме."];
        const letter = (await lettersTo(OLGA.email)).at(-1);
        if (first.status !== 202 || !codeIn(letter)) return [`  Ольга входит с нового телефона: ответ ${said(first)}, писем с кодом ${codeIn(letter) ? "одно" : "нет"}. Ждали ответ 202 и письмо.`];
        if (JSON.stringify(first.body ?? "").includes(codeIn(letter))) return ["  Код из письма лежит прямо в ответе сервера. Вору письмо не понадобится."];
        const done = await phone.post("/login/code", { email: OLGA.email, code: codeIn(letter) });
        if (!passed(done) || !(await inside(phone))) return [`  Ольга ввела код из письма, а сервер отвечает ${said(done)}.`];
        await phone.post("/me/logout");
        const again = await enter(phone, OLGA);
        if (again.status !== 200) return [`  Ольга вышла и входит снова с того же телефона, а сервер отвечает ${said(again)}. Телефон уже знаком, код второй раз не нужен.`];

        // Пары из чужой утечки.
        const won = await stuff(PAIRS);
        if (won.length) return [`  Вор попробовал ${PAIRS.length} пар с чужого сайта, каждую по разу, и ${won[0].told ? "получил код прямо в ответе" : "вошёл"} в ${won.length} записей.`];

        // Пароль вор знает, код — нет. После пятой ошибки просит новый.
        const patient = await withinHour(async () => {
          const thief = new Browser("198.51.100.66");
          await enter(thief, IGOR);
          for (const n of range(5)) await thief.post("/login/code", { email: IGOR.email, code: String(100000 + n) });
          await enter(new Browser("198.51.100.67"), IGOR);
          const code = codeIn((await lettersTo(IGOR.email)).at(-1));
          const sixth = await thief.post("/login/code", { email: IGOR.email, code });
          if (passed(sixth)) return "  Вор пять раз ошибся с кодом, попросил новый — и шестая попытка сработала. Новый код обнулил ошибки: так можно пробовать всю ночь.";
          const before = (await lettersTo(IGOR.email)).length;
          for (const n of range(20)) await enter(new Browser(address(n)), IGOR);
          const flood = (await lettersTo(IGOR.email)).length - before;
          if (flood > 5) return `  Вор знает пароль Игоря и двадцать раз нажал «Войти»: Игорю пришло ${flood} писем с кодами. Верный пароль с чужого браузера — ещё не вход, счёт попыток рано обнулять.`;
        });
        if (patient) return [patient];

        await hourLater();
        const later = await comeIn("Прошёл час (HOUR, шесть секунд). Игорь с нового ноутбука вводит", new Browser("198.51.100.2"), IGOR);
        return [later];
      },
      right: [
        // Ответ и письмо в другом порядке.
        swap(["  await this.byCode.send(person);\n  response.status(202);\n", "  response.status(202);\n  await this.byCode.send(person);\n"]),
      ],
      wrong: [
        // Код уходит и в ответ: «удобно проверять».
        swap(["return { next: 'code' };", "return { next: 'code', code: await transaction((tx) => tx.query('SELECT code FROM login_codes WHERE person_id = $1', [person.id])) };"]),
        // Код у всех и всегда.
        swap(["  if (known) return letIn(person, response, known);\n", ""]),
        // Знаком всякий, у кого есть cookie device или кто пришёл с известного адреса: здесь — просто любой.
        swap(["if (known)", "if (known || !cookie(request, 'device'))"]),
        // Новый код обнуляет ошибки.
        swap(["  if (tries > TRIES_PER_CODE) throw tooMany(HOUR);\n\n  const found", "\n  const found"]),
        // Счёт паролей обнулили раньше, чем человек вошёл.
        swap(["  if (known) await this.counters.forget(key, HOUR)", "  await this.counters.forget(key, HOUR)"]),
        // Ошибки с кодом не забывают и после входа — это заметит следующий, кто войдёт за час шесть раз; здесь — счёт без срока.
        swap(["`login:code:${person.id}`, HOUR).catch(() => 0)", "`login:code:${person.id}`, HOUR * 1000).catch(() => 0)"]),
      ],
    },
    {
      file: "me/change-password.ts",
      async thief() {
        const { thief, feed, owner } = await settle();
        const reply = await owner.post("/me/password", { old: OLGA.password, fresh: "novyi-parol-2032" });
        return [
          `Вор вошёл в запись Ольги и взял ссылку на её календарь. Ольга сменила пароль: ${said(reply)}.`,
          `Вкладка вора: ${said(await thief.get("/me"))}. Ссылка на календарь: ${said(await new Browser("198.51.100.66").get(feed))}.`,
        ];
      },
      async probe() {
        const { thief, feed, owner, tablet, neighbor, neighborFeed, trouble } = await settle();
        if (trouble) return [trouble];
        const wrong = await owner.post("/me/password", { old: "ne-tot", fresh: "novyi-parol-2032" });
        if (passed(wrong)) return ["  Пароль сменился, хотя прежний назвали неверно."];
        const reply = await owner.post("/me/password", { old: OLGA.password, fresh: "novyi-parol-2032" });
        if (!passed(reply)) return [`  Ольга меняет пароль, а сервер отвечает ${said(reply)}.`];
        const fresh = { ...OLGA, password: "novyi-parol-2032" };

        if (!(await inside(owner))) return ["  Ольга сменила пароль, и её же выбросило из вкладки, где она это делала. Текущую сессию оставляем."];
        if (!(await inside(neighbor)) || !passed(await neighbor.get(neighborFeed))) return ["  Ольга сменила пароль, а из записи выбросило Игоря или закрылась его ссылка на календарь. Он тут ни при чём."];
        if (await inside(thief)) return ["  Ольга сменила пароль, а вкладка вора по-прежнему открыта: GET /me отвечает ему 200. Пароль спрашивают один раз, при входе. Дальше пускает запись о сессии."];
        if (await inside(tablet)) return ["  Одну чужую сессию закрыли, а вторая, на старом планшете Ольги, работает. Закрыть надо все, кроме текущей."];
        const calendar = await new Browser("198.51.100.66").get(feed);
        if (passed(calendar)) return [`  Вкладку вора закрыли, а по ссылке на календарь он видит поездки Ольги: «${String(calendar.body).match(/SUMMARY:(.*)/)?.[1]}…». Ссылка — такой же пропуск, пароля она не спрашивает.`];
        // Вор узнал и новый пароль: его браузер больше не должен быть знакомым.
        const back = await enter(thief, fresh);
        if (back.status !== 202) return [`  Браузер вора остался знакомым. Подсмотрит он новый пароль, и кода из письма у него не спросят: ответ ${said(back)}.`];

        await owner.post("/me/logout");
        const home = await enter(owner, fresh);
        if (home.status !== 200) return [`  Ольга вышла и входит с новым паролем из того же браузера, где его меняла, а сервер отвечает ${said(home)}. Её браузер забывать незачем.`];
        const taken = await owner.post("/me/feed");
        if (!passed(taken) || !passed(await owner.get(taken.body.url))) return ["  Ольга берёт новую ссылку на календарь, а она не открывается."];
        return [];
      },
      right: [
        // Все сессии закрыли, текущей выдали новую запись — здесь: условие написано иначе.
        swap(["WHERE person_id = $1 AND id <> $2',\n    [personId, print(secret)],\n  );\n}\n\n// devices", "WHERE person_id = $1 AND NOT (id = $2)',\n    [personId, print(secret)],\n  );\n}\n\n// devices"]),
      ],
      wrong: [
        // Закрыли и ту, где человек меняет пароль.
        swap(["'DELETE FROM sessions WHERE person_id = $1 AND id <> $2',\n    [personId, print(secret)],", "'DELETE FROM sessions WHERE person_id = $1',\n    [personId],"]),
        // Закрыли у всех гостей.
        swap(["'DELETE FROM sessions WHERE person_id = $1 AND id <> $2',\n    [personId, print(secret)],", "'DELETE FROM sessions WHERE id <> $1',\n    [print(secret)],"]),
        // Забыли ссылку на календарь.
        swap(["    await new FeedsTable(tx).closeAll(person.id);\n", ""]),
        // Забыли знакомые браузеры.
        swap(["    await new DevicesTable(tx).forgetOthers(person.id, device);\n", ""]),
        // Сравнили секрет с отпечатком: закрылось всё, и текущая тоже.
        swap(["    [personId, print(secret)],\n  );\n}\n\n// devices", "    [personId, secret],\n  );\n}\n\n// devices"]),
        // Забыли и свой браузер.
        swap(["forgetOthers(person.id, device)", "forgetOthers(person.id)"]),
        // Ссылки закрыли у всех.
        swap(["'DELETE FROM feeds WHERE person_id = $1', [personId]", "'DELETE FROM feeds'"]),
      ],
    },
  ],
};

/** Ольга вошла с ноутбука и когда-то с планшета, вор — с её паролем. Письмо он прочёл: почта у неё с тем же паролем. */
async function settle() {
  await nextHour();
  const [owner, tablet, thief, neighbor] = ["198.51.100.1", "198.51.100.3", "198.51.100.66", "198.51.100.2"].map((where) => new Browser(where));
  for (const [who, browser, person] of [["Ольга вводит", owner, OLGA], ["Ольга с планшета вводит", tablet, OLGA], ["Вор узнал пароль Ольги, прочёл её почту и вводит", thief, OLGA], ["Игорь вводит", neighbor, IGOR]]) {
    const trouble = await comeIn(who, browser, person);
    if (trouble) return { trouble };
  }
  const feed = (await thief.post("/me/feed")).body?.url;
  const neighborFeed = (await neighbor.post("/me/feed")).body?.url;
  return { owner, tablet, thief, neighbor, feed, neighborFeed };
}
