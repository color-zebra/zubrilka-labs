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

// flats/flats.controller.ts
import { forEveryone, forInsiders } from './flat-view.ts';

/** Квартиры города: /flats?city=Сочи. */
@Get()
async list(@Query('city') city: string) {
  const flats = await transaction((tx) => new FlatsTable(tx).inCity(city));
  return flats.map(forEveryone);
}

/** Страница квартиры. viewer — кто её открыл; не вошёл — его нет. */
@Get(':id')
async show(@Req() request: Request, @Param('id') id: string) {
  return transaction(async (tx) => {
    const flat = await new FlatsTable(tx).find(Number(id));
    if (!flat) throw new Refusal(404, 'Такой квартиры нет');
    const viewer = await new SessionsTable(tx).whoIs(cookie(request, 'sid'));
    const inside = viewer && (viewer.id === flat.owner_id
      || await new BookingsTable(tx).paid(flat.id, viewer.id));
    return inside ? forInsiders(flat) : forEveryone(flat);
  });
}
