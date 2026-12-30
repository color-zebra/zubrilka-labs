import type { Tx } from '../db/index.ts';

export class MessagesTable {
  constructor(private readonly tx: Tx) {}

  async insert(flatId: number, personId: number, text: string) {
    await this.tx.query(
      'INSERT INTO messages (flat_id, person_id, text) VALUES ($1, $2, $3)',
      [flatId, personId, text],
    );
  }

  /** Что написали хозяину про его квартиры. */
  async toOwner(ownerId: number) {
    const { rows } = await this.tx.query(
      `SELECT f.title AS flat, p.name AS "from", m.text
         FROM messages m JOIN flats f ON f.id = m.flat_id JOIN people p ON p.id = m.person_id
        WHERE f.owner_id = $1 ORDER BY m.id DESC LIMIT 20`, [ownerId],
    );
    return rows;
  }
}
