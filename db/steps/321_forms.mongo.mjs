// Чужой сервис для урока 3-2: конструктор анкет. У каждой анкеты свои вопросы, а у каждого вида вопроса — свои поля.
const FORMS = [
  {
    _id: "vet",
    title: "Перед приёмом у ветеринара",
    version: 7,
    questions: [
      { type: "choice", text: "Кто ваш питомец?", options: ["кошка", "собака", "птица"] },
      { type: "text", text: "Как его зовут?", limit: 40 },
      { type: "date", text: "Когда была последняя прививка?", notAfter: "today" },
    ],
  },
  {
    _id: "moving",
    title: "Как вам переезд?",
    version: 3,
    questions: [
      { type: "scale", text: "Оцените погрузчиков", max: 5 },
      { type: "choice", text: "Что повредили?", options: ["ничего", "мебель", "посуду"] },
      { type: "text", text: "Что улучшить?", limit: 500 },
    ],
  },
  {
    _id: "camp",
    title: "Заявка в летний лагерь",
    version: 12,
    questions: [
      { type: "text", text: "Имя ребёнка", limit: 80 },
      { type: "date", text: "Дата рождения", notAfter: "2023-06-01" },
      { type: "table", text: "Кто может забрать ребёнка", columns: ["имя", "телефон"], maxRows: 3 },
    ],
  },
];

export default async function apply({ mongo }) {
  await mongo.collection("forms").insertMany(FORMS);
}
