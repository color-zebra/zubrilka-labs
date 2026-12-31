import { nextDay } from './days.ts';

/** Сколько стоит поездка вместе с соседними. all — все поездки этого человека по порядку. */
function withNeighbors(trip: Trip, all: Trip[]): number {
  let chain: Trip[] = [];
  let end = '';
  for (const one of all) {
    // Между поездками есть свободный день — цепочка кончилась.
    if (end && one.starts > nextDay(end)) {
      if (chain.some(({ id }) => id === trip.id)) break;
      chain = [];
      end = '';
    }
    chain.push(one);
    if (one.ends > end) end = one.ends;
  }
  return chain.reduce((sum, { cost }) => sum + cost, 0);
}

/** Согласовать поездку. */
export async function approve(tx: Tx, decider: Staff, id: number) {
  const trips = new TripsTable(tx);
  const trip = await trips.find(decider, id);
  if (!trip) throw new Refusal(404, 'Такой поездки нет');

  const { rows } = await tx.query('SELECT trip_limit FROM companies WHERE id = $1', [trip.company_id]);
  const total = withNeighbors(trip, await trips.ofPerson(trip.staff_id));
  const reason = whyNot(decider, trip, total, rows[0].trip_limit);
  if (reason) throw new Refusal(403, reason);
  await trips.approve(id);
}
