import { examinedDocs } from "../../cli/mongo.mjs";
import { swap } from "../probes.mjs";

const BOAT = `SELECT id, title FROM apartments WHERE details @> '{"boat": true}' ORDER BY id`;
const REVIEW = { booking: 1784900, rating: 4, text: "Тихо и чисто" };

/** Квартира 20 в известном виде, что бы ученик с ней ни делал раньше. */
const resetApartment = (reviews) => (db) =>
  db.collection("apartments").updateOne({ _id: 20 }, { $set: { reviews, "rating.count": 50 } });

const OLD_REVIEWS = [{ booking: 1640282, rating: 2 }, { booking: 1709742, rating: 5 }, { booking: 1770721, rating: 5, text: "Шумный двор" }];

export default {
  title: "Квартира документом",
  tasks: [
    {
      kind: "mongo",
      text: `
        Квартиры в Сочи, куда можно с животными, где есть и кондиционер, и парковка, не дороже 3000.
        Покажите пять самых дешёвых, при равной цене — с меньшим _id. Только title и price, без _id.`,
      copy: { apartments: { city: { $in: ["Сочи", "Казань"] }, price: { $lte: 3500 } } },
      ordered: true,
      wrong: [
        "db.apartments.find({ city: 'Сочи', pets: true, amenities: { $in: ['кондиционер', 'парковка'] }, price: { $lte: 3000 } }, { _id: 0, title: 1, price: 1 }).sort({ price: 1, _id: 1 }).limit(5)",
        "db.apartments.find({ city: 'Сочи', pets: true, amenities: { $all: ['кондиционер', 'парковка'] }, price: { $lte: 3000 } }, { title: 1, price: 1 }).sort({ price: 1, _id: 1 }).limit(5)",
        swap(["$lte", "$lt"]),
      ],
      right: [
        "db.apartments.find({ city: 'Сочи', pets: true, $and: [{ amenities: 'парковка' }, { amenities: 'кондиционер' }], price: { $lte: 3000 } }, { title: 1, price: 1, _id: 0 }).sort({ price: 1, _id: 1 }).limit(5)",
        `db.apartments.aggregate([
  { $match: { city: 'Сочи', pets: true, amenities: { $all: ['кондиционер', 'парковка'] }, price: { $lte: 3000 } } },
  { $sort: { price: 1, _id: 1 } }, { $limit: 5 }, { $project: { _id: 0, title: 1, price: 1 } }
])`,
      ],
      variants: [
        { what: "все квартиры Сочи станут стоить ровно 3000", change: (db) => db.collection("apartments").updateMany({ city: "Сочи" }, { $set: { price: 3000 } }) },
      ],
    },
    {
      kind: "mongo",
      text: `
        Кабинет хозяина: его квартиры, сначала те, о которых больше отзывов.
        db.apartments.find({ 'host.id': 2 }).sort({ 'rating.count': -1 })
        Постройте индекс, с которым просматриваются только квартиры этого хозяина, а сортировать не нужно.`,
      async state(db) {
        const { найдено: found, "просмотрено документов": examined, sorts } = await examinedDocs(db, "apartments", { "host.id": 2 }, { "rating.count": -1 });
        if (examined > found) return [`Ради ${found} квартир просмотрено документов: ${examined}.`];
        return sorts ? ["Квартиры хозяина находятся сразу, но сортирует их база всё ещё сама."] : [];
      },
      fine: [
        {
          sql: `db.apartments.dropIndex('host.id_1_rating.count_-1')
db.apartments.createIndex({ 'host.id': 1, 'rating.count': 1 })`,
          undo: `db.apartments.dropIndex('host.id_1_rating.count_1')
db.apartments.createIndex({ 'host.id': 1, 'rating.count': -1 })`,
        },
      ],
      spoiled: [
        {
          sql: `db.apartments.dropIndex('host.id_1_rating.count_-1')
db.apartments.createIndex({ 'host.id': 1 })`,
          undo: `db.apartments.dropIndex('host.id_1')
db.apartments.createIndex({ 'host.id': 1, 'rating.count': -1 })`,
        },
      ],
    },
    {
      kind: "mongo",
      text: `
        Гость оценил квартиру 20: бронь 1784900, оценка 4, текст «Тихо и чисто».
        Одной командой: добавьте отзыв в конец reviews, оставьте три последних, прибавьте единицу к rating.count.
        Гость мог нажать кнопку дважды: если отзыв с этой бронью уже есть, ничего не меняется.`,
      copy: { apartments: { _id: { $in: [19, 20, 21] } } },
      given: resetApartment(OLD_REVIEWS),
      probe: (db) => db.collection("apartments").find().sort({ _id: 1 }).toArray(),
      variants: [
        {
          what: "гость нажал кнопку второй раз",
          change: (db) => db.collection("apartments").updateOne({ _id: 20 }, { $set: { reviews: [...OLD_REVIEWS.slice(1), REVIEW], "rating.count": 51 } }),
        },
        { what: "у квартиры ещё нет ни одного отзыва", change: resetApartment([]) },
      ],
      wrong: [
        `db.apartments.updateOne({ _id: 20 }, { $push: { reviews: { $each: [{ booking: 1784900, rating: 4, text: 'Тихо и чисто' }], $slice: -3 } }, $inc: { 'rating.count': 1 } })`,
        `db.apartments.updateOne({ _id: 20, 'reviews.booking': { $ne: 1784900 } }, { $push: { reviews: { booking: 1784900, rating: 4, text: 'Тихо и чисто' } }, $inc: { 'rating.count': 1 } })`,
        swap(["$slice: -3", "$slice: 3"]),
      ],
      right: [
        `db.apartments.findOneAndUpdate({ _id: 20, reviews: { $not: { $elemMatch: { booking: 1784900 } } } },
  { $push: { reviews: { $each: [{ booking: 1784900, rating: 4, text: 'Тихо и чисто' }], $slice: -3 } }, $inc: { 'rating.count': 1 } })`,
      ],
    },
    {
      kind: "mongo",
      text: `
        Удобство «Wi-Fi» теперь называется «интернет».
        Переименуйте его во всех квартирах, остальные удобства и их порядок не трогайте.`,
      copy: { apartments: { _id: { $lte: 400 } } },
      // Команду могли уже выполнить на рабочей базе: возвращаем прежнее слово.
      given: (db) => db.collection("apartments").updateMany({ amenities: "интернет" }, { $set: { "amenities.$": "Wi-Fi" } }),
      probe: (db) => db.collection("apartments").find({}, { projection: { amenities: 1 } }).sort({ _id: 1 }).toArray(),
      variants: [
        { what: "«Wi-Fi» стоит в списке не первым", change: (db) => db.collection("apartments").updateOne({ _id: 7 }, { $set: { amenities: ["кухня", "Wi-Fi", "парковка"] } }) },
      ],
      wrong: [
        "db.apartments.updateMany({ amenities: 'Wi-Fi' }, { $set: { 'amenities.0': 'интернет' } })",
        "db.apartments.updateOne({ amenities: 'Wi-Fi' }, { $set: { 'amenities.$': 'интернет' } })",
        "db.apartments.updateMany({ amenities: 'Wi-Fi' }, { $push: { amenities: 'интернет' } })",
      ],
      right: ["db.apartments.updateMany({ amenities: 'Wi-Fi' }, { $set: { 'amenities.$[old]': 'интернет' } }, { arrayFilters: [{ old: 'Wi-Fi' }] })"],
    },
    {
      kind: "mongo",
      text: `
        Казань, только квартиры, где отзывов десять и больше.
        Для каждого удобства: _id — его название, apartments — в скольких квартирах оно есть, price — самая высокая
        цена среди них. Сначала самые частые удобства.`,
      copy: { apartments: { city: { $in: ["Казань", "Калининград"] } } },
      ordered: true,
      wrong: [
        "db.apartments.aggregate([{ $match: { city: 'Казань' } }, { $unwind: '$amenities' }, { $group: { _id: '$amenities', apartments: { $sum: 1 }, price: { $max: '$price' } } }, { $sort: { apartments: -1 } }])",
        "db.apartments.aggregate([{ $match: { city: 'Казань', 'rating.count': { $gte: 10 } } }, { $group: { _id: '$amenities', apartments: { $sum: 1 }, price: { $max: '$price' } } }, { $sort: { apartments: -1 } }])",
      ],
      right: [
        swap(["{ $sum: 1 }", "{ $count: {} }"], ["{ apartments: -1 }", "{ apartments: -1, _id: 1 }"]),
      ],
    },
    {
      kind: "mongo",
      text: `
        Другой сервис, конструктор анкет: коллекция forms. Ветклиника добавляет в анкету vet вопрос нового вида:
        type — photo, text — «Снимок ветпаспорта», maxFiles — 2. Он встаёт последним.
        Вы открыли анкету версии 7. Сохраните вопрос и поднимите версию на единицу, но только если версия всё ещё седьмая.`,
      copy: { forms: {} },
      given: (db) =>
        db.collection("forms").updateOne({ _id: "vet" }, { $set: { version: 7 }, $pull: { questions: { type: "photo" } } }),
      probe: (db) => db.collection("forms").find().sort({ _id: 1 }).toArray(),
      variants: [
        { what: "коллега сохранил анкету раньше и версия уже восьмая", change: (db) => db.collection("forms").updateOne({ _id: "vet" }, { $set: { version: 8 } }) },
      ],
      wrong: [
        "db.forms.updateOne({ _id: 'vet' }, { $push: { questions: { type: 'photo', text: 'Снимок ветпаспорта', maxFiles: 2 } }, $inc: { version: 1 } })",
        "db.forms.updateOne({ _id: 'vet', version: 7 }, { $push: { questions: { type: 'photo', text: 'Снимок ветпаспорта', maxFiles: 2 } } })",
      ],
      right: [
        swap(["$inc: { version: 1 }", "$set: { version: 8 }"]),
      ],
    },
    {
      kind: "state",
      text: `
        Это задание для Postgres. Добавьте квартирам столбец details типа jsonb: не пустой, по умолчанию {}.
        Дом у моря (4): причал и лодка, ключи pier и boat со значением true.
        Студия у озера (8): лодка и две кровати, ключи boat (true) и beds (2).
        Постройте индекс, с которым квартиры с лодкой находятся без чтения всей таблицы.`,
      facts: [
        `SELECT 'Столбца details типа jsonb у квартир нет.'
         WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'apartments' AND column_name = 'details' AND data_type = 'jsonb')`,
        `SELECT 'Столбец details разрешает NULL.' FROM information_schema.columns
         WHERE table_name = 'apartments' AND column_name = 'details' AND is_nullable = 'YES'`,
        `SELECT 'У новой квартиры details должен сам становиться {}.' FROM information_schema.columns
         WHERE table_name = 'apartments' AND column_name = 'details' AND column_default IS DISTINCT FROM '''{}''::jsonb'`,
        `SELECT 'У квартиры ' || v.id || ' в details лежит ' || a.details || ', а должно быть ' || v.details || '.'
         FROM (VALUES (4, '{"pier": true, "boat": true}'::jsonb), (8, '{"boat": true, "beds": 2}')) AS v (id, details)
         JOIN apartments AS a ON a.id = v.id WHERE a.details <> v.details`,
        `SELECT 'details заполнен у лишних квартир, например у ' || min(id) || '.' FROM apartments
         WHERE id NOT IN (4, 8) AND details <> '{}' HAVING count(*) > 0`,
      ],
      plans: [{ what: "квартиры с лодкой", sql: BOAT, pages: 100 }],
      spoiled: [
        { sql: `UPDATE apartments SET details = '{"pier": "true", "boat": "true"}' WHERE id = 4`, undo: `UPDATE apartments SET details = '{"pier": true, "boat": true}' WHERE id = 4` },
      ],
      fine: [
        {
          sql: `DROP INDEX apartments_details_idx; CREATE INDEX other_idx ON apartments USING gin (details jsonb_path_ops)`,
          undo: `DROP INDEX other_idx; CREATE INDEX apartments_details_idx ON apartments USING gin (details)`,
        },
        {
          sql: `DROP INDEX apartments_details_idx; CREATE INDEX other_idx ON apartments USING gin (details) WHERE details @> '{"boat": true}'`,
          undo: `DROP INDEX other_idx; CREATE INDEX apartments_details_idx ON apartments USING gin (details)`,
        },
      ],
    },
  ],
};
