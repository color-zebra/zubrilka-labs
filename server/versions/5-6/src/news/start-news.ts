import { transaction } from '../db/index.ts';
import { JobsTable } from '../jobs/index.ts';
import { LettersTable } from '../letters/index.ts';
import { makeToken } from './unsubscribe.ts';

/** Составить рассылку: по письму каждому, кто согласился её получать и не отписался. Отправит исполнитель. */
export async function startNews({ subject, text }: { subject: string; text: string }) {
  return transaction(async (tx) => {
    const { rows: [{ id }] } = await tx.query("SELECT 'n-' || nextval('news_numbers') AS id");
    const { rows: guests } = await tx.query(
      `SELECT id, email FROM guests g WHERE news
         AND NOT EXISTS (SELECT 1 FROM do_not_mail d WHERE d.email = g.email) ORDER BY id`,
    );
    for (const guest of guests) {
      const token = await makeToken(tx, guest);
      const letter = await new LettersTable(tx).insert({
        kind: 'news', about: id, email: guest.email, subject, token,
        text: `${text}\n\nБольше не присылать: http://localhost:54400/u/${token}`,
      });
      if (letter) await new JobsTable(tx).add('letter', { letterId: letter.id });
    }
    return { id, letters: guests.length };
  });
}
