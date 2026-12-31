// Раскладывает фотографии по диску новой машины: 900 квартир, у каждой от пяти до двенадцати снимков.
import { randomBytes } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { FLATS, photosOf, sizeOf, removed } from "./world.mjs";

mkdirSync("/data/foto", { recursive: true });
for (let flat = 0; flat < FLATS; flat++)
  for (const name of photosOf(flat)) if (!removed(name)) writeFileSync(`/data/foto/${name}`, randomBytes(sizeOf(name)));
