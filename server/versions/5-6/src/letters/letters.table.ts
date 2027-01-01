import type { Tx } from '../db/index.ts';

export interface Letter {
  id: number;
  /** О брони или рассылка. */
  kind: 'booked' | 'news';
  /** О чём оно: номер брони или рассылки. На одного человека и один повод база примет одно письмо. */
  about: string;
  email: string;
  subject: string;
  text: string;
  /** Случайная часть ссылки «Отписаться», есть только у рассылки. */
  token: string | null;
  /** Ждёт отправки, ушло, не уйдёт. */
  status: 'waiting' | 'sent' | 'refused';
}

/** Письма, которые мы должны людям: сначала строка здесь, потом звонок почтовому сервису. */
export class LettersTable {
  constructor(private readonly tx: Tx) {}

  /** Записать. undefined — письмо этому человеку по этому поводу уже есть. */
  async insert(letter: Pick<Letter, 'kind' | 'about' | 'email' | 'subject' | 'text'> & { token?: string }): Promise<Letter | undefined> {
    const { rows } = await this.tx.query(
      `INSERT INTO letters (kind, about, email, subject, text, token) VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT DO NOTHING RETURNING *`,
      [letter.kind, letter.about, letter.email, letter.subject, letter.text, letter.token],
    );
    return rows[0];
  }

  async find(id: number): Promise<Letter | undefined> {
    const { rows } = await this.tx.query('SELECT * FROM letters WHERE id = $1', [id]);
    return rows[0];
  }

  /** Чем кончилось. */
  async finish(id: number, status: 'sent' | 'refused') {
    await this.tx.query('UPDATE letters SET status = $2 WHERE id = $1', [id, status]);
  }
}
