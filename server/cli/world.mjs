// Где что находится. У самопроверки своя база, свой сервер, свои файлы и свои чужие сервисы: работу ученика она не трогает.
export const SELFTEST = process.argv[2] === "selftest";
/** Авторы могут гонять самопроверку разных уроков одновременно: у каждого места свой сервер, база и соседи. */
const PLACE = `selftest${process.env.LAB_PLACE ?? ""}`;
export const WORK_DB = SELFTEST ? `klyuch_${PLACE}` : "klyuch";
export const WORKSPACE = SELFTEST ? "/selftest" : "/lab/workspace";
export const SERVER_HOST = SELFTEST ? `server-${PLACE}` : "server";
export const NEIGHBORS = `http://neighbors:4000/${SELFTEST ? PLACE : "student"}`;

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Понятная человеку причина остановки — без стека. */
export class Stop extends Error {}

export const NO_SERVER = "Сервер не отвечает. Поднимите его: docker compose up -d. Журнал: docker compose logs server";
