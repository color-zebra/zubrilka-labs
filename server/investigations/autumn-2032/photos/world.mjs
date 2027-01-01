// Что известно и гостям, и машине: какие квартиры есть и как называются их снимки.
import { createHash } from "node:crypto";

export const FLATS = 900;
const hash = (text) => createHash("sha1").update(text).digest("hex");
const share = (text) => Number.parseInt(hash(text).slice(0, 8), 16) / 2 ** 32;

/** Номер квартиры, каким его видят люди. */
export const numberOf = (flat) => 1000 + Math.floor(share(`n${flat}`) * 28_000);
export const photosOf = (flat) => Array.from({ length: 5 + Math.floor(share(`c${flat}`) * 8) }, (_, i) => `${hash(`${flat}/${i}`).slice(0, 8)}.jpg`);
export const sizeOf = (name) => 9_000 + Math.floor(share(name) * 52_000);
/** Хозяин удалил снимок, а в чьей-то закладке он ещё есть. */
export const removed = (name) => share(`r${name}`) < 0.0015;
