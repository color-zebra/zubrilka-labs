import { runQuery, withDb, WORK_DB } from "../../cli/db.mjs";
import { request } from "../../cli/http.mjs";
import { swap } from "../probes.mjs";

const SAME_WORDS = (weight, text) => `strip(ts_filter(search, '{${weight}}')) IS DISTINCT FROM strip(setweight(to_tsvector('russian', ${text}), '${weight}'))`;
const NEW_HOME = `INSERT INTO apartments (id, owner_id, title, address, rooms, area, price_per_night, city_id, published_on, description)
  VALUES (30001, 2, 'Дом с камином у озера', 'Лесная, 500', 4, 90, 9000, 1, '2029-09-01', NULL)`;

async function probeSearch() {
  const search = (q) => request("GET", `/search?q=${encodeURIComponent(q)}`);
  const rank = (q) => withDb(WORK_DB, async (db) => (await runQuery(db, `
    SELECT id FROM apartments, websearch_to_tsquery('russian', '${q}') AS query
    WHERE search @@ query AND published_on IS NOT NULL ORDER BY ts_rank(search, query) DESC, id LIMIT 20`)).rows.map(([id]) => Number(id)));
  for (const q of ["камин озеро", "парк -собака", "море"]) {
    const { status, body } = await search(q);
    if (status !== 200) return [`/search?q=${q} отвечает ${status}. Причина — в журнале: docker compose logs server`];
    if (!Array.isArray(body?.items)) return ["В ответе нет списка items."];
    const expected = await rank(q);
    const mine = body.items.map(({ id }) => id);
    if (mine.length !== expected.length) return [`По запросу «${q}» нашлось квартир: ${mine.length}, а должно быть ${expected.length}.`];
    const i = expected.findIndex((id, place) => id !== mine[place]);
    if (i >= 0) return [`По запросу «${q}» на месте ${i + 1} квартира ${mine[i]}, а должна быть ${expected[i]}.`];
    if (typeof body.items[0].title !== "string" || typeof body.items[0].price_per_night !== "number") return ["У каждой квартиры в items нужны id, title и price_per_night."];
    if (body.suggestion !== null) return [`По запросу «${q}» квартиры нашлись, подсказывать нечего: suggestion должен быть null.`];
  }
  for (const [q, expected] of [["кондицанер", "кондиционер"], ["комин", "камин"], ["вакзал", "вокзал"], ["ъъъъ", null], ["", null]]) {
    const { status, body } = await search(q);
    if (status !== 200) return [`/search?q=${q} отвечает ${status}. Причина — в журнале: docker compose logs server`];
    if (body.items?.length !== 0) return [`По запросу «${q}» ничего не должно найтись.`];
    if (body.suggestion !== expected) return [`По запросу «${q}» suggestion — ${JSON.stringify(body.suggestion)}, а должен быть ${JSON.stringify(expected)}.`];
  }
  // Квартира 10 не опубликована, а слова в её описании редкие.
  const { body } = await search("комната рынок");
  if (body.items?.some(({ id }) => id === 10)) return ["В поиске показалась квартира 10, а она не опубликована."];
  return (await search("дом' OR 1=1 --")).status === 200 ? [] : ["Поиск с апострофом заканчивается ошибкой сервера."];
}

export default {
  title: "Поиск по объявлениям",
  tasks: [
    {
      kind: "state",
      text: `
        Поиск по словам. Добавьте квартирам столбец search типа tsvector, который база заполняет сама.
        Слова из названия — с весом A, из описания — B, из адреса — C, всё в настройке russian.
        У некоторых квартир описания ещё нет, искаться они тоже должны.
        Постройте индекс, с которым поиск не читает всю таблицу.`,
      facts: [
        `SELECT 'Столбца search типа tsvector у квартир нет.'
         WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'apartments' AND column_name = 'search' AND udt_name = 'tsvector')`,
        `SELECT 'Столбец search есть, но база не заполняет его сама: поправят описание — он устареет.'
         FROM information_schema.columns WHERE table_name = 'apartments' AND column_name = 'search' AND is_generated <> 'ALWAYS'`,
        `SELECT 'Квартира ' || min(id) || ' без описания, и столбец search у неё пуст: в поиске её не будет.' FROM apartments
         WHERE description IS NULL AND search IS NULL HAVING count(*) > 0`,
        `SELECT 'У квартиры ' || id || ' слова названия должны стоять с весом A, а стоит: ' || search || '.' FROM apartments
         WHERE (id IN (4, 9) OR description IS NULL) AND ${SAME_WORDS("a", "title")} ORDER BY id LIMIT 1`,
        `SELECT 'У квартиры ' || min(id) || ' слова описания должны стоять с весом B.' FROM apartments
         WHERE id IN (4, 9) AND ${SAME_WORDS("b", "coalesce(description, '')")} HAVING count(*) > 0`,
        `SELECT 'У квартиры ' || min(id) || ' слова адреса должны стоять с весом C.' FROM apartments
         WHERE id IN (4, 9) AND ${SAME_WORDS("c", "address")} HAVING count(*) > 0`,
      ],
      plans: [{ what: "камин и озеро", sql: "SELECT id FROM apartments WHERE search @@ websearch_to_tsquery('russian', 'камин озеро')", pages: 300 }],
      spoiled: [
        {
          sql: `ALTER TABLE apartments DROP COLUMN search;
                ALTER TABLE apartments ADD COLUMN search tsvector GENERATED ALWAYS AS (setweight(to_tsvector('russian', title), 'A') ||
                  setweight(to_tsvector('russian', description), 'B') || setweight(to_tsvector('russian', address), 'C')) STORED;
                CREATE INDEX ON apartments USING gin (search)`,
          undo: `ALTER TABLE apartments DROP COLUMN search;
                 ALTER TABLE apartments ADD COLUMN search tsvector GENERATED ALWAYS AS (setweight(to_tsvector('russian', title), 'A') ||
                   setweight(to_tsvector('russian', coalesce(description, '')), 'B') || setweight(to_tsvector('russian', address), 'C')) STORED;
                 CREATE INDEX ON apartments USING gin (search)`,
        },
        {
          sql: `ALTER TABLE apartments DROP COLUMN search;
                ALTER TABLE apartments ADD COLUMN search tsvector GENERATED ALWAYS AS (setweight(to_tsvector('russian', title), 'B') ||
                  setweight(to_tsvector('russian', coalesce(description, '')), 'A') || setweight(to_tsvector('russian', address), 'C')) STORED;
                CREATE INDEX ON apartments USING gin (search)`,
          undo: `ALTER TABLE apartments DROP COLUMN search;
                ALTER TABLE apartments ADD COLUMN search tsvector GENERATED ALWAYS AS (setweight(to_tsvector('russian', title), 'A') ||
                  setweight(to_tsvector('russian', coalesce(description, '')), 'B') || setweight(to_tsvector('russian', address), 'C')) STORED;
                CREATE INDEX ON apartments USING gin (search)`,
        },
      ],
      fine: [
        {
          sql: `ALTER TABLE apartments DROP COLUMN search;
                ALTER TABLE apartments ADD COLUMN search tsvector GENERATED ALWAYS AS (setweight(to_tsvector('russian', title), 'A') ||
                  coalesce(setweight(to_tsvector('russian', description), 'B'), '') || setweight(to_tsvector('russian', address), 'C')) STORED;
                CREATE INDEX ON apartments USING gin (search)`,
          undo: `ALTER TABLE apartments DROP COLUMN search;
                ALTER TABLE apartments ADD COLUMN search tsvector GENERATED ALWAYS AS (setweight(to_tsvector('russian', title), 'A') ||
                  setweight(to_tsvector('russian', coalesce(description, '')), 'B') || setweight(to_tsvector('russian', address), 'C')) STORED;
                CREATE INDEX ON apartments USING gin (search)`,
        },
      ],
    },
    {
      kind: "query",
      needs: 1,
      text: `
        Гость ищет квартиру, где есть и камин, и озеро, но мансарды не предлагать.
        Покажите id и title, по порядку id. Ищите по столбцу search.`,
      ordered: true,
      pages: 300,
      pagesHint: "Ищите по столбцу search: у него есть индекс.",
      variants: [{ what: "озеро и камин есть в названии, а описания нет", sql: NEW_HOME }],
      right: [
        "SELECT id, title FROM apartments WHERE search @@ to_tsquery('russian', 'камин & озеро & !мансарда') ORDER BY id",
        `SELECT id, title FROM apartments WHERE search @@ plainto_tsquery('russian', 'камин озеро') AND NOT search @@ plainto_tsquery('russian', 'мансарда') ORDER BY id`,
      ],
      wrong: [
        "SELECT id, title FROM apartments WHERE (title || ' ' || description) ILIKE '%камин%' AND (title || ' ' || description) ILIKE '%озер%' AND title NOT ILIKE '%мансард%' ORDER BY id",
        "SELECT id, title FROM apartments WHERE search @@ websearch_to_tsquery('russian', 'камин озеро') ORDER BY id",
        "SELECT id, title FROM apartments WHERE search @@ websearch_to_tsquery('russian', 'камин or озеро -мансарда') ORDER BY id",
      ],
    },
    {
      kind: "query",
      needs: 1,
      text: `
        Тот же «камин озеро», но теперь с мансардами и так, как увидит гость: сначала самые подходящие по ts_rank,
        при равной оценке — с меньшим id. Первые десять, id и title.`,
      ordered: true,
      variants: [{ what: "появится квартира, у которой оба слова стоят в названии", sql: NEW_HOME }],
      wrong: [
        "SELECT id, title FROM apartments, websearch_to_tsquery('russian', 'камин озеро') AS q WHERE search @@ q ORDER BY id LIMIT 10",
        "SELECT id, title FROM apartments, websearch_to_tsquery('russian', 'камин озеро') AS q WHERE search @@ q ORDER BY ts_rank(search, q), id LIMIT 10",
      ],
    },
    {
      kind: "state",
      text: `
        Слова для подсказок при опечатках. Подключите расширение pg_trgm и создайте таблицу words
        со столбцом word: все разные слова из описаний, целиком, а не основы (настройка simple).`,
      facts: [
        `SELECT 'Расширение pg_trgm не подключено.' WHERE NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_trgm')`,
        `SELECT 'Таблицы words со столбцом word нет.'
         WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'words' AND column_name = 'word')`,
        `SELECT 'Слово «' || min(word) || '» встречается в words несколько раз.' FROM (SELECT word FROM words GROUP BY word HAVING count(*) > 1) AS s HAVING count(*) > 0`,
        `SELECT 'В words нет слова «' || min(word) || '».' FROM (
           SELECT word FROM ts_stat($$ SELECT to_tsvector('simple', coalesce(description, '')) FROM apartments $$) EXCEPT SELECT word FROM words) AS s HAVING count(*) > 0`,
        `SELECT 'В words есть лишнее слово «' || min(word) || '»: в описаниях его нет.' FROM (
           SELECT word FROM words EXCEPT SELECT word FROM ts_stat($$ SELECT to_tsvector('simple', coalesce(description, '')) FROM apartments $$)) AS s HAVING count(*) > 0`,
      ],
      spoiled: [
        {
          sql: `DROP TABLE words; CREATE TABLE words AS SELECT word FROM ts_stat($$ SELECT to_tsvector('russian', coalesce(description, '')) FROM apartments $$)`,
          undo: `DROP TABLE words; CREATE TABLE words AS SELECT word FROM ts_stat($$ SELECT to_tsvector('simple', coalesce(description, '')) FROM apartments $$)`,
        },
      ],
      fine: [
        {
          sql: `DROP TABLE words; CREATE TABLE words AS SELECT DISTINCT word FROM apartments, unnest(tsvector_to_array(to_tsvector('simple', description))) AS word`,
          undo: `DROP TABLE words; CREATE TABLE words AS SELECT word FROM ts_stat($$ SELECT to_tsvector('simple', coalesce(description, '')) FROM apartments $$)`,
        },
      ],
    },
    {
      kind: "server",
      file: "search.ts",
      needs: 4,
      probe: probeSearch,
      right: [
        swap(["similarity(word, $1) DESC", "word <-> $1"]),
      ],
      wrong: [
        swap(["       AND published_on IS NOT NULL\n", ""]),
        swap(["     WHERE word % $1\n", ""]),
      ],
    },
  ],
};
