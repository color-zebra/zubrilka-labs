// Улики дела cabinet-fails из сырого вывода. Прогоны: cabinet-yesterday (обычный день) и cabinet-today, четыре копии.
// Секунда 0 записи «сегодня» — 11:41:00 по часам «Ключа», «вчера» — 11:44:00.
import { derivePages } from "../pages.mjs";

export default ({ read }) =>
  derivePages({
    read,
    dates: { today: "2031-08-27T11:41:00", yesterday: "2031-08-26T11:44:00" },
    window: [180, 420],
    traces: 300,
    sessions: 331,
    copy: "server-3",
  });
