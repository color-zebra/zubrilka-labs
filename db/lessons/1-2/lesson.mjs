import { columnsOf } from "../probes.mjs";

export default {
  title: "Пустые значения и правки",
  after: "1-3",
  tasks: [
    {
      kind: "state",
      text: `
        Создайте таблицу guests — id, name, email, phone — и загрузите в неё файл 1-2/guests.csv.
        Правил и ключей пока не добавляйте.`,
      compare: [
        { what: "Столбцы таблицы guests и их типы", sql: columnsOf("guests") },
        { what: "Гости", sql: "SELECT id, name, email FROM guests" },
      ],
    },
    {
      kind: "state",
      text: `
        У трёх гостей вместо телефона пустая строка. Замените её на NULL.`,
      compare: [{ what: "Телефоны гостей", sql: "SELECT id, phone FROM guests" }],
    },
    {
      kind: "query",
      text: `
        Опубликованные квартиры, про которые хозяин не сказал, можно ли с животными: номер и название.`,
    },
    {
      kind: "query",
      text: `
        Как связаться с каждым гостем: имя и телефон, а если телефона нет — почта. Два столбца, все гости.`,
    },
    {
      kind: "state",
      text: `
        Анна Белова просит поднять цену «Студии у кремля» до 3200. Остальные цены не меняются.`,
      compare: [{ what: "Цены квартир", sql: "SELECT id, price_per_night FROM apartments WHERE id <= 10" }],
    },
  ],
};
