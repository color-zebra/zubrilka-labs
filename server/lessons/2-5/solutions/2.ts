async find(id: number): Promise<Booking | undefined> {
  const { rows } = await this.tx.query(
    `SELECT ${FIELDS} FROM bookings WHERE id = $1 AND tenant_id = $2`,
    [id, this.tenant],
  );
  return rows[0];
}

async lock(id: number): Promise<Booking | undefined> {
  const { rows } = await this.tx.query(
    `SELECT ${FIELDS} FROM bookings
     WHERE id = $1 AND tenant_id = $2 FOR UPDATE`,
    [id, this.tenant],
  );
  return rows[0];
}

async isFree(flatId: number, trip: Trip, exceptId = 0): Promise<boolean> {
  const { rows } = await this.tx.query(
    `SELECT id FROM bookings
     WHERE flat_id = $1
       AND id <> $2
       AND status <> 'cancelled'
       AND check_in < $4
       AND check_out > $3
       AND tenant_id = $5`,
    [flatId, exceptId, trip.checkIn, trip.checkOut, this.tenant],
  );
  return rows.length === 0;
}

async upcoming(flatId: number, today: string): Promise<Booking[]> {
  const { rows } = await this.tx.query(
    `SELECT ${FIELDS} FROM bookings
     WHERE flat_id = $1 AND check_in > $2 AND status <> 'cancelled'
       AND tenant_id = $3
     ORDER BY check_in`,
    [flatId, today, this.tenant],
  );
  return rows;
}

async trips(ids: number[]): Promise<Map<number, Trip>> {
  const { rows } = await this.tx.query(
    `SELECT id, check_in AS "checkIn", check_out AS "checkOut"
     FROM bookings WHERE id = ANY($1) AND tenant_id = $2`,
    [ids, this.tenant],
  );
  return new Map(rows.map(({ id, ...trip }) => [id, trip]));
}

async setTrip(id: number, trip: Trip, price: number) {
  await this.tx.query(
    `UPDATE bookings SET check_in = $2, check_out = $3, price = $4
     WHERE id = $1 AND tenant_id = $5`,
    [id, trip.checkIn, trip.checkOut, price, this.tenant],
  );
}

async setCancelled(id: number) {
  await this.tx.query(
    `UPDATE bookings SET status = 'cancelled'
     WHERE id = $1 AND tenant_id = $2`,
    [id, this.tenant],
  );
}
