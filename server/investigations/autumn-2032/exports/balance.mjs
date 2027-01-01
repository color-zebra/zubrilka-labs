// Балансировщик облака: отдаёт соединения двум nginx по очереди и в сами запросы не смотрит.
import { connect, createServer } from "node:net";
const DOORS = ["10.20.0.21", "10.20.0.22"];
let next = 0;
createServer((guest) => {
  const door = connect(80, DOORS[next++ % DOORS.length]);
  guest.pipe(door).pipe(guest);
  guest.on("error", () => door.destroy()).on("close", () => door.destroy());
  door.on("error", () => guest.destroy()).on("close", () => guest.destroy());
}).listen(80);
