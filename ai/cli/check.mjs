// Одно задание: список замечаний, пустой — верно. Каждый раз новая папка, новая база и новая модель, поэтому прошлые попытки не мешают.
import { makeWorld } from "./server.mjs";
import { Stop } from "./world.mjs";

export async function checkTask(task, files) {
  const world = await makeWorld(files, task.env);
  try {
    if (task.start !== false) await world.start();
    const problems = [await task.probe(world)].flat().filter(Boolean);
    const fell = task.start !== false && world.fell();
    if (fell && !task.mayFall) problems.push(fell);
    return problems;
  } catch (error) {
    if (error instanceof Stop) return [error.message];
    throw error;
  } finally {
    await world.close();
  }
}
