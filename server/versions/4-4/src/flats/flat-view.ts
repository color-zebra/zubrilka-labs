import type { Flat } from './flats.table.ts';

/** Что видит каждый, кто открыл страницу. */
export const forEveryone = (flat: Flat) => ({
  id: flat.id, title: flat.title, city: flat.city,
  price: flat.price, about: flat.about, host: flat.host,
});

/** Что видит тот, кому откроют дверь. */
export const forInsiders = (flat: Flat) => ({
  ...forEveryone(flat),
  address: flat.address, door: flat.door, phone: flat.phone,
});
