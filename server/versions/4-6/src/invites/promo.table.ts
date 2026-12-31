import type { Tx } from '../db/index.ts';

/** Деньги на подарки: сколько всего можно раздать и сколько уже раздали. */
export class PromoTable {
  constructor(private readonly tx: Tx) {}

  /** Берёт деньги на подарки. false — столько уже не осталось. */
  async take(rubles: number): Promise<boolean> {
    const { rows } = await this.tx.query('SELECT total - spent AS rest FROM promo WHERE id = 1');
    if (rows[0].rest < rubles) return false;
    await this.tx.query('UPDATE promo SET spent = spent + $1 WHERE id = 1', [rubles]);
    return true;
  }

  /** Возвращает: подарок не пригодился. */
  async giveBack(rubles: number) {
    await this.tx.query('UPDATE promo SET spent = spent - $1 WHERE id = 1', [rubles]);
  }
}
