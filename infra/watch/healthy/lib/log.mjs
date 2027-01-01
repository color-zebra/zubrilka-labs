// Журнал: строка JSON на каждое событие. Её забирает VictoriaLogs.
//
//   log.info("заказ записан", { customer: "topol", order: 12 });
//   log.error("кухня не ответила", { customer: "topol" });
const write = (level) => (msg, fields = {}) => console.log(JSON.stringify({ time: new Date().toISOString(), level, msg, ...fields }));

export const log = { info: write("info"), error: write("error") };
