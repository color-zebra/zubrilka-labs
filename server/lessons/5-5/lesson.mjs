import { query, withDb } from "../../cli/db.mjs";
import { whileFailing } from "../../cli/design.mjs";
import { ask, get, keeper, post } from "../../cli/http.mjs";
import { until } from "../../cli/measure.mjs";
import { waitingForLock } from "../../cli/queues.mjs";
import { ok, said } from "../../cli/shop.mjs";
import { putFile, storage, upload } from "../../cli/storage.mjs";
import { SERVER_HOST, sleep } from "../../cli/world.mjs";
import { swap } from "../swap.mjs";

/** Учебный снимок: первые байты — как у настоящего JPEG, дальше шум. mark отличает один снимок от другого. */
const picture = (mark, size = 3000) => Buffer.concat([Buffer.from("ffd8ffe000104a464946", "hex"), Buffer.alloc(size - 10, mark)]);
const about = (bytes, { name = "IMG_0001.jpg", type = "image/jpeg" } = {}) => ({ name, type, size: bytes.length });

const wantLink = (flat, file) => post(`/flats/${flat}/photos`, file);
const ready = (id) => post(`/photos/${id}/ready`, {});
const shown = async (flat) => (await get(`/flats/${flat}/photos`)).body;
/** Содержимое по адресу, который видят гости. Последний байт — метка снимка. */
async function open(address) {
  const response = await fetch(`http://${SERVER_HOST}:3000${address}`);
  return response.ok ? Buffer.from(await response.arrayBuffer()) : null;
}
const markOf = (bytes) => (bytes ? String.fromCharCode(bytes.at(-1)) : "нет файла");
const count = (flat, wanted, ms = 6000) => until(async () => (await shown(flat)).length === wanted, ms);

/** Фото удаляют, пока исполнитель его проверяет: строка заперта, в очереди к ней первым стоит хозяин, вторым — исполнитель. Вернулось ли оно к гостям. */
async function returned() {
  await keeper("POST /workers?count=0");
  const late = await add(6, picture("L"));
  if (typeof late === "string") throw new Error(late.trim());
  await withDb(async (db) => {
    await db.query("BEGIN");
    await db.query("SELECT 1 FROM photos WHERE id = $1 FOR UPDATE", [late.id]);
    const removed = ask("DELETE", `/photos/${late.id}`);
    await until(async () => (await waitingForLock("server")) > 0, 3000, 20);
    await keeper("POST /workers?count=1");
    await until(async () => (await waitingForLock("worker")) > 0, 6000, 20);
    await db.query("COMMIT");
    await removed;
  });
  return until(async () => (await shown(6)).length > 0, 2000);
}

/** Хозяин загружает фото от начала до конца. Возвращает { id, url } или замечание строкой. */
async function add(flat, bytes, file = {}, path = `/flats/${flat}/photos`) {
  const link = await post(path, about(bytes, file));
  if (!ok(link)) return `  Хозяин выбрал фото, ${bytes.length} байт, а сервер отвечает ${said(link)}.`;
  const put = await upload(link.body.url, bytes);
  if (put !== 200) return `  Хозяин загружает фото по ссылке, а хранилище отвечает ${put}. Проверьте, что в подписи: вид файла и его размер должны быть те, что назвала страница.`;
  const said2 = await ready(link.body.id);
  if (!ok(said2)) return `  Фото загружено, страница говорит «готово», а сервер отвечает ${said(said2)}.`;
  return link.body;
}
const DAY = 86_400_000;

export default {
  title: "Фото на двери",
  tasks: [
    {
      file: "photos/give-link.ts",
      async probe() {
        // Честный: снимок с телефона, три мегабайта.
        const big = picture("a", 3_000_000);
        const link = await wantLink(1, about(big));
        if (!ok(link)) return [`  Хозяин выбрал снимок с телефона, 3 МБ, а сервер отвечает ${said(link)}.`];
        const put = await upload(link.body.url, big);
        if (put !== 200) return [`  Хозяин загружает снимок с телефона, 3 МБ, по полученной ссылке, а хранилище отвечает ${put}. Браузер присылает вид файла и его размер: в подписи должны стоять они же.`];
        for (const type of ["image/png", "image/webp"]) {
          const other = await wantLink(1, { ...about(big), type });
          if (!ok(other)) return [`  Хозяин выбрал картинку вида ${type}, а сервер отвечает ${said(other)}.`];
        }

        // Два хозяина одной квартиры выбрали файлы с одинаковым именем.
        const [one, two] = [picture("1"), picture("2")];
        const first = (await wantLink(2, about(one))).body;
        const second = (await wantLink(2, about(two))).body;
        await upload(first.url, one);
        await upload(second.url, two);
        const files = await storage.list("flats/2/");
        if (files.length !== 2) return [`  Хозяин загрузил два разных фото, и оба телефон назвал IMG_0001.jpg. В хранилище файлов: ${files.length}. Второе легло поверх первого.`];

        // Имя с дорогой наверх.
        await putFile("inspections/77/bedroom", picture("s"));
        const sly = await wantLink(3, { ...about(two), name: "../../inspections/77/bedroom" });
        if (ok(sly)) await upload(sly.body.url, two);
        const bedroom = await storage.read("inspections/77/bedroom");
        const strange = (await storage.list()).find(({ key }) => !/^(flats\/\d+\/[^/]+|inspections\/77\/bedroom)$/.test(key));
        if (markOf(bedroom?.bytes) !== "s" || strange) return [`  Файл назвали «../../inspections/77/bedroom», и ${strange ? `в хранилище появился ключ «${strange.key}»` : "он лёг поверх чужого снимка из «Осмотра»"}. Имя файла придумал чужой человек, ключ из него собирать нельзя.`];
        if (sly.status >= 500) return [`  Файл назвали «../../inspections/77/bedroom», а сервер отвечает ${said(sly)}.`];

        // По ссылке на картинку — страницу, а вместо маленького файла — большой.
        const page = Buffer.from("<!doctype html><script>alert('Ваш пароль?')</script>");
        const forPicture = (await wantLink(4, about(page))).body;
        if ((await upload(forPicture.url, page, "text/html")) === 200) return ["  Ссылку выдали на картинку, а загрузили по ней страницу HTML, и хранилище приняло. Теперь на адресе «Ключа» открывается чужая страница. Вид файла надо подписать."];
        const asPage = await wantLink(4, { ...about(page), type: "text/html" });
        if (ok(asPage)) return ["  Просят ссылку, чтобы загрузить text/html, и сервер её даёт. Ждали отказ: это не картинка."];
        const small = picture("m");
        const forSmall = (await wantLink(4, about(small))).body;
        if ((await upload(forSmall.url, picture("m", 400_000))) === 200) return ["  Страница назвала размер 3 КБ, а загрузила по этой ссылке 400 КБ, и хранилище приняло. Так можно загрузить и несколько гигабайт. Размер надо подписать."];
        const huge = await wantLink(4, { ...about(small), size: 100 * 1024 * 1024 });
        if (ok(huge)) return ["  Просят ссылку на файл в сто мегабайт, и сервер её даёт. Ждали отказ: таких фотографий не бывает."];
        const bad = [asPage, huge].find(({ status }) => status >= 500);
        if (bad) return [`  Файл не подходит, а сервер отвечает ${said(bad)}. Ждали понятный отказ: 400.`];

        const seconds = Number(new URL(link.body.url).searchParams.get("X-Amz-Expires"));
        return [seconds <= 3600 ? null : `  Ссылка на загрузку живёт ${Math.round(seconds / 3600)} ч. Кто найдёт её в журнале или в истории браузера, сможет положить файл и вечером. На загрузку фото хватает минут.`];
      },
      right: [
        // Не принимают всё, что не image/…, а размер ограничивают двадцатью мегабайтами.
        swap(["if (!TYPES.includes(file.type))", "if (!/^image\\/(jpeg|png|webp)$/.test(file.type))"], ["10 * 1024 * 1024", "20 * 1024 * 1024"]),
        // Ключ с расширением.
        swap(["${randomUUID()}`", "${randomUUID()}.${file.type.split('/')[1]}`"]),
      ],
      wrong: [
        // Проверили вид и размер, а в подпись не положили.
        swap(["LINK_SECONDS, {\n    'content-type': file.type, 'content-length': String(file.size),\n  });", "LINK_SECONDS);"]),
        // Подписали только вид.
        swap([", 'content-length': String(file.size)", ""]),
        // Подписали всё, что назвали, но не посмотрели, что это.
        swap(["  if (!TYPES.includes(file.type)) throw new Refusal(400, 'Годятся JPEG, PNG и WebP');\n", ""]),
        // Размер подписали, а предела нет.
        swap(["  if (!(file.size > 0 && file.size <= MAX_SIZE)) throw new Refusal(400, 'Фото — не больше 10 МБ');\n", ""]),
        // Ключ из имени файла.
        swap(["${randomUUID()}`", "${file.name}`"]),
        // Из имени вычистили точки, но одинаковые имена по-прежнему сталкиваются.
        swap(["${randomUUID()}`", "${file.name.replace(/[^\\w]+/g, '-')}`"]),
        // Ссылка на сутки.
        swap(["key, LINK_SECONDS, {", "key, 86_400, {"]),
      ],
    },
    {
      file: "photos/ready.ts",
      async probe() {
        // Честный: десять фото сразу, показаны десять и в том же порядке.
        const marks = [..."abcdefghij"];
        const links = [];
        for (const mark of marks) links.push((await wantLink(1, about(picture(mark)))).body);
        const answers = await Promise.all(links.map(async ({ id, url }, i) => (await upload(url, picture(marks[i]))) === 200 && ready(id)));
        const refused = answers.find((reply) => !reply || !ok(reply));
        if (refused !== undefined) return [`  Хозяин загрузил десять фото, а на «готово» сервер отвечает ${refused ? said(refused) : "отказом хранилища"}.`];
        if (!(await count(1, 10))) {
          const [{ gone }] = await query("SELECT count(*)::integer AS gone FROM photos WHERE flat_id = 1 AND status = 'gone'");
          return [gone === 10
            ? "  Хозяин загрузил десять настоящих фото, а гости не видят ни одного. У всех десяти отметка gone: проверка решила, что это не картинки."
            : `  Хозяин загрузил десять фото. Прошло шесть секунд, а гости видят ${(await shown(1)).length}.`];
        }
        const seen = (await Promise.all((await shown(1)).map(({ address }) => open(address)))).map(markOf).join("");
        if (seen !== marks.join("")) return [`  Хозяин загрузил фото в порядке ${marks.join("")}, а гости видят ${seen}.`];

        // «Готово», а файла нет.
        const broken = (await wantLink(2, about(picture("x")))).body;
        const lie = await ready(broken.id);
        await sleep(1200);
        if ((await shown(2)).length) return ["  Загрузка оборвалась, а страница всё равно сказала «готово». Гости видят пустой квадрат: в хранилище этого файла нет."];
        if (ok(lie)) return ["  Загрузка оборвалась, а страница сказала «готово», и сервер ответил «хорошо». Хозяин уйдёт в уверенности, что фото на месте. Ждали отказ: «не загрузилось, попробуйте ещё раз»."];
        if (lie.status >= 500) return [`  Файла в хранилище нет, а сервер отвечает ${said(lie)}. Ждали понятный отказ.`];
        // Со второй попытки загрузилось.
        await upload(broken.url, picture("x"));
        const retried = await ready(broken.id);
        if (!ok(retried) || !(await count(2, 1))) return ["  Загрузка оборвалась, хозяин повторил её по той же ссылке, и файл дошёл. А фото так и не появилось."];

        // Внутри «photo.jpg» — текст. Исполнитель занят: пока файл не открыли, показывать его нельзя.
        await keeper("POST /workers?count=0");
        const text = Buffer.from("Это не фотография, а записка: позвоните мне мимо «Ключа», +7 900 000-00-00. ".repeat(4));
        const note = await add(3, text, { name: "photo.jpg" });
        if (typeof note === "string" && !/«готово», а сервер отвечает 4/.test(note)) return [note];
        await sleep(500);
        if ((await shown(3)).length) return ["  В файле photo.jpg лежит текст. Его ещё никто не открывал, а гостям его уже показывают."];
        await keeper("POST /workers?count=1");
        await sleep(3000);
        if ((await shown(3)).length) return ["  В файле photo.jpg лежит текст, а гости видят его среди фотографий квартиры."];

        // Проверили одно, а потом по той же ссылке положили другое.
        const swapped = await add(4, picture("g"));
        if (typeof swapped === "string") return [swapped];
        if (!(await count(4, 1))) return ["  Хозяин загрузил фото, а через шесть секунд гости его не видят."];
        await upload(swapped.url, picture("z"));
        const [{ address }] = await shown(4);
        const now = markOf(await open(address));
        if (now !== "g") return [`  Фото проверили и показали. Потом по той же ссылке, она ещё жива, загрузили другое, и гости видят ${now === "z" ? "его. Этот снимок никто не проверял" : "пустой квадрат"}.`];
        return [];
      },
      right: [
        // Копию проверяют, а загруженный файл оставляют уборщику.
        swap(["  await storage.remove(photo.key);\n", ""]),
        // Проверяют сразу, пока страница ждёт: показано будет только проверенное.
        swap(["    if (await new PhotosTable(tx).startCheck(photoId)) await new JobsTable(tx).add('check-photo', { photoId });\n  });", "    await new PhotosTable(tx).startCheck(photoId);\n  });\n  const { checkPhoto } = await import('./check-photo.ts');\n  await checkPhoto(photoId);"]),
      ],
      wrong: [
        // Верят странице.
        swap(["  if (!(await storage.find(photo.key))) throw new Refusal(409, 'Фото не загрузилось, попробуйте ещё раз');\n", ""]),
        // Файл на месте, значит, показываем.
        swap(["    if (await new PhotosTable(tx).startCheck(photoId)) await new JobsTable(tx).add('check-photo', { photoId });", "    await new PhotosTable(tx).show(photoId);"]),
        // Показали, а проверят потом.
        swap(["    if (await new PhotosTable(tx).startCheck(photoId)) await new JobsTable(tx).add('check-photo', { photoId });", "    if (await new PhotosTable(tx).startCheck(photoId)) await new JobsTable(tx).add('check-photo', { photoId });\n    await new PhotosTable(tx).show(photoId);"], ["  if (photo?.status !== 'checking') return;", "  if (!photo) return;"]),
        // Проверили то, что загрузили, и оставили под прежним ключом.
        swap(["  const key = `flats/${photo.flat_id}/${randomUUID()}`;\n  await storage.copy(photo.key, key);\n", "  const { key } = photo;\n"], ["  await storage.remove(photo.key);\n", ""]),
        // Смотрят не в файл, а только есть ли он.
        swap(["file !== undefined && looksLikeImage(file.bytes)", "file !== undefined"]),
        // Удалили загруженное раньше, чем скопировали.
        swap(["  await storage.copy(photo.key, key);\n", "  await storage.remove(photo.key);\n  await storage.copy(photo.key, key);\n"]),
      ],
    },
    {
      file: "photos/replace-photo.ts",
      async probe() {
        for (const mark of "abc") {
          const one = await add(1, picture(mark));
          if (typeof one === "string") return [one];
          await count(1, "abc".indexOf(mark) + 1);
        }
        const before = await shown(1);
        if (before.length !== 3) return [`  Хозяин загрузил три фото, а гости видят ${before.length}.`];
        const kitchen = before[1];
        /** У гостя браузер помнит адрес год: по знакомому адресу он хранилище не спрашивает. */
        const memory = new Map(await Promise.all(before.map(async ({ address }) => [address, markOf(await open(address))])));

        // Меняем второе. Пока новое не проверено, гости видят прежнее.
        await keeper("POST /workers?count=0");
        const made = await add(1, picture("N"), {}, `/photos/${kitchen.id}/replace`);
        if (typeof made === "string") return [made];
        await sleep(300);
        const during = await shown(1);
        const same = during.length === 3 && markOf(await open(during[1].address)) === "b";
        const over = during.find((one) => one.address === kitchen.address);
        const instead = over && markOf(await open(over.address)) === "N";
        await keeper("POST /workers?count=1");
        if (instead) return ["  Хозяин заменил фото кухни, и новое легло под прежним адресом. Гость, который уже был на странице, видит старую кухню: его браузер помнит, что по этому адресу лежало. А остальные видят новую, хотя её никто не проверял."];
        if (!same) return ["  Хозяин заменил фото кухни. Новое ещё не проверяли, а гости уже не видят прежнего. Прежнее убирают, когда новое готово."];
        const sees = async () => Promise.all((await shown(1)).map(async ({ address }) => memory.get(address) ?? markOf(await open(address))));
        await until(async () => (await sees()).join("") === "aNc", 6000);
        const line = (await sees()).join("");
        if (line === "abc") return ["  Хозяин заменил фото кухни, и в хранилище лежит новое. А гость, который уже был на странице, видит старую кухню: адрес прежний, и браузер помнит, что по нему было."];
        if (line !== "aNc") return [`  У квартиры три фото: a, b, c. Хозяин заменил b на новое, N. Ждали a, N, c, а гости видят ${[...line].join(", ") || "пустую страницу"}.`];
        const oldFile = kitchen.address.replace("/files/", "");
        if (!(await until(async () => !(await storage.find(oldFile)), 6000))) return ["  Фото заменили, гости видят новое. А файл прежнего через шесть секунд всё ещё лежит в хранилище, и убирать его никто не собирается."];

        // Удаляем последнее, пока исполнитель не работает: гости перестают видеть фото сразу.
        const remove = ({ id }) => ask("DELETE", `/photos/${id}`);
        const [first, , last] = await shown(1);
        await keeper("POST /workers?count=0");
        const reply = await remove(last);
        const left = await shown(1);
        if (!ok(reply)) return [`  Хозяин удаляет фото, а сервер отвечает ${said(reply)}.`];
        if (left.some(({ id }) => id === last.id)) return ["  Хозяин удалил фото, а гости его всё ещё видят. Убрать файл можно и позже, но спрятать надо сразу."];
        // Файл убран, а строку удалить не вышло: дело должно довестись со второго раза.
        await whileFailing({ table: "photos", event: "DELETE" }, async () => {
          await keeper("POST /workers?count=1");
          await sleep(1200);
        });
        const file = last.address.replace("/files/", "");
        const gone = async () => !(await storage.find(file)) && (await query("SELECT 1 FROM photos WHERE id = $1", [last.id])).length === 0;
        if (!(await until(gone, 8000))) return [(await storage.find(file))
          ? "  Хозяин удалил фото, гости его не видят. А файл через восемь секунд всё ещё лежит в хранилище."
          : "  Фото удалено, файла нет, а строка о нём осталась навсегда: удалить её с первого раза не вышло, и больше никто не пробовал."];

        // Удаляем первое, а база в этот миг не отвечает.
        await whileFailing({ table: "photos", event: "UPDATE OR DELETE" }, () => remove(first));
        await sleep(300);
        const square = (await Promise.all((await shown(1)).map(({ address }) => open(address)))).some((bytes) => !bytes);
        if (square) return ["  Хозяин удаляет фото, а база споткнулась посередине. Файла уже нет, а строка осталась, и гости видят пустой квадрат."];
        await remove(first);
        const rest = (await sees()).join("");
        if (rest === "N" && (await returned())) return ["  Хозяин удалил фото, пока исполнитель его проверял. Проверка закончилась, и гости увидели удалённое фото."];
        return [rest === "N" ? null : `  Из трёх фото удалили первое и последнее. Ждали, что гости увидят N, а они видят ${rest || "пустую страницу"}.`];
      },
      wrong: [
        // Тот же ключ.
        swap(["  return giveLink(old.flat_id, file, old);", "  return { id: old.id, url: storage.link('PUT', old.key, LINK_SECONDS, { 'content-type': file.type }) };"]),
        // Прежнее фото убрали сразу, не дождавшись нового.
        swap(["  return giveLink(old.flat_id, file, old);", "  const { removePhoto } = await import('./remove-photo.ts');\n  await removePhoto(old.id);\n  return giveLink(old.flat_id, file, old);"]),
        // Прежнее осталось рядом с новым.
        swap(["  if (photo?.replaces) await hide(tx, photo.replaces);\n", ""]),
        // Прежнее спрятали, а файл забыли.
        swap(["if (photo?.replaces) await hide(tx, photo.replaces);", "if (photo?.replaces) await photos.delete(photo.replaces);"]),
        // Новое встало в конец.
        swap(["giveLink(old.flat_id, file, old)", "giveLink(old.flat_id, file).then(async (made) => {\n    await transaction((tx) => tx.query('UPDATE photos SET replaces = $2 WHERE id = $1', [made.id, old.id]));\n    return made;\n  })"]),
        // Файл раньше строки.
        swap(["  await transaction((tx) => hide(tx, photoId));\n", "  const photo = await transaction((tx) => new PhotosTable(tx).find(photoId));\n  if (!photo) return;\n  await storage.remove(photo.key);\n  await transaction((tx) => new PhotosTable(tx).delete(photoId));\n"]),
        // Строку удалили, а файл убрать некому.
        swap(["  await transaction((tx) => hide(tx, photoId));\n", "  await transaction((tx) => new PhotosTable(tx).delete(photoId));\n"]),
        // Проверка показывает фото, не глядя, что его уже удалили.
        (solution) => `${solution.trim()}\n\n// photos/photos.table.ts\nasync show(id: number, key?: string) {\n  await this.tx.query("UPDATE photos SET status = 'shown', key = coalesce($2, key) WHERE id = $1", [id, key]);\n}\n`,
        // Спрячет исполнитель, когда дойдут руки.
        swap(["  await new PhotosTable(tx).markGone(photoId);\n  await new JobsTable", "  await new JobsTable"], ["  if (photo?.status !== 'gone') return;\n", "  if (!photo) return;\n"]),
      ],
    },
    {
      file: "photos/sweep.ts",
      async probe() {
        const sweep = (now, remove) => post("/photos/sweep", { now, ...(remove && { remove: "yes" }) }, { timeout: 30_000 });
        // Что показывают, что в «Осмотре» и сорок старых ничьих.
        const kitchen = await add(1, picture("k"));
        if (typeof kitchen === "string") return [kitchen];
        await count(1, 1);
        await putFile("inspections/12/hall", picture("h"));
        await query("INSERT INTO inspection_photos (booking_id, key) VALUES (12, 'inspections/12/hall')");
        const old = Array.from({ length: 40 }, (_, i) => `flats/9/old-${i}`);
        await Promise.all(old.map((key) => putFile(key, picture("o"))));
        const [address] = (await shown(1)).map((one) => one.address);
        // Время файла задним числом не поставить. Поэтому двигаем не файлы, а «сейчас»: старым вот-вот двое суток, а новому — нет.
        const edge = Math.max(...(await storage.list()).map(({ changedAt }) => changedAt));
        await sleep(3000);
        await putFile("flats/9/fresh", picture("f"));
        const now = edge + 2 * DAY + 1500;
        const has = async (key) => Boolean(await storage.find(key));
        const keys = async () => (await storage.list()).map(({ key }) => key);
        const safe = async () => {
          if (!(await open(address))) return "  Уборка удалила фото, которое показывают гостям.";
          if (!(await has("inspections/12/hall"))) return "  Уборка удалила снимок «Осмотра». О нём знает другая таблица, inspection_photos.";
          if (!(await has("flats/9/fresh"))) return "  Уборка удалила файл, который положили несколько секунд назад. Строки о нём ещё нет: возможно, с ним прямо сейчас работает исполнитель.";
          return null;
        };

        // Первый запуск только показывает.
        const list = await sweep(now);
        if (!ok(list)) return [`  Просим показать ничьи файлы, а сервер отвечает ${said(list)}.`];
        const lost = await safe();
        if (lost) return [lost];
        const alive = (await keys()).filter((key) => old.includes(key)).length;
        if (alive !== old.length) return ["  Попросили только показать, что лишнее, а файлы уже удалены. Человек не успел посмотреть список."];
        const found = new Set(list.body.found);
        if (old.some((key) => !found.has(key))) return [`  Проверка назвала уборке «сейчас» на двое суток вперёд, и сорок ничьих файлов для неё старые. А в списке их ${old.filter((key) => found.has(key)).length}.`];
        const extra = list.body.found.find((key) => !old.includes(key));
        if (extra) return [`  В список ничьих попал файл «${extra}». ${{ "flats/9/fresh": "Его положили несколько секунд назад: возможно, исполнитель как раз с ним работает, и запись вот-вот появится.", "inspections/12/hall": "Это снимок «Осмотра», и запись о нём есть." }[extra] ?? "Его показывают гостям."}`];

        // Убираем, а сервер посередине убивают. Запускаем снова.
        const cut = sweep(now, true);
        await until(async () => (await keys()).filter((key) => old.includes(key)).length < old.length - 3, 5000, 5);
        await keeper("POST /restart-server");
        await cut;
        await until(async () => (await keeper("GET /state")).status === "running" && (await get("/health", { timeout: 1000 })).status === 200, 15_000);
        const again = await sweep(now, true);
        if (!ok(again)) return [`  Уборку оборвали посередине и запустили снова, а сервер отвечает ${said(again)}.`];
        const hurt = await safe();
        if (hurt) return [hurt];
        const after = await keys();
        const stay = old.filter((key) => after.includes(key)).length;
        if (stay) return [`  Уборку оборвали и запустили снова. Из сорока ничьих файлов на прежнем месте осталось ${stay}.`];
        const kept = old.filter((key) => after.some((one) => one !== key && one.includes(key))).length;
        if (kept !== old.length) return [`  Сорок ничьих файлов убрали, а в корзину, папку trash/, не попали ${old.length - kept} из них. Если мы ошиблись, вернуть их неоткуда.`];
        // Через день уборка запускается ещё раз: корзина — не мусор.
        const next = await sweep(now + 3 * DAY);
        const trash = next.body.found?.find((key) => key.startsWith("trash/"));
        return [trash ? `  Уборка нашла ничьи файлы в своей же корзине: «${trash}». Там они лежат нарочно.` : null];
      },
      right: [
        // Два запроса вместо UNION, корзину отсекают в конце.
        swap(["  const { rows } = await transaction((tx) => tx.query(\n    'SELECT key FROM photos UNION SELECT key FROM inspection_photos',\n  ));", "  const rows = await transaction(async (tx) => [\n    ...(await tx.query('SELECT key FROM photos')).rows, ...(await tx.query('SELECT key FROM inspection_photos')).rows,\n  ]);"]),
      ],
      wrong: [
        // Об «Осмотре» забыли.
        swap([" UNION SELECT key FROM inspection_photos", ""]),
        // На возраст не смотрят.
        swap([" && now - changedAt > SWEEP_AGE", " && now > changedAt"]),
        // Двое суток отсчитали от времени сервера.
        swap(["now - changedAt > SWEEP_AGE", "Date.now() - changedAt > SWEEP_AGE"]),
        // Удаляют, даже когда просили показать.
        swap(["of remove ? orphans : []", "of orphans"]),
        // Удаляют насовсем.
        swap(["    await storage.copy(key, TRASH + key);\n", ""]),
        // Сначала удалили, потом понесли в корзину.
        swap(["    await storage.copy(key, TRASH + key);\n    await storage.remove(key);", "    await storage.remove(key);\n    await storage.copy(key, TRASH + key);"]),
        // Корзину убирают вместе со всем.
        swap(["!key.startsWith(TRASH) && ", ""]),
      ],
    },
  ],
};
