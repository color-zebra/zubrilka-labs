// Улики дела pages-hang из сырого вывода. Прогоны: pages-yesterday (обычный день) и pages-today, четыре копии.
// Секунда 0 записи «сегодня» — 15:06:00 по часам «Ключа», «вчера» — 15:09:00.
import { derivePages } from "../pages.mjs";

export default ({ read }) =>
  derivePages({
    read,
    dates: { today: "2031-08-14T15:06:00", yesterday: "2031-08-13T15:09:00" },
    window: [180, 420],
    traces: 300,
    sessions: 331,
    copy: "server-3",
  });
