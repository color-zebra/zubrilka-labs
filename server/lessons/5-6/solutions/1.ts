import { JobsTable } from '../jobs/index.ts';

import { LettersTable } from './letters.table.ts';

import { bookedText } from './texts.ts';

/** Бронь подтвердили в этой же транзакции tx: записываем и письмо. Не состоится бронь — не будет и его. */
export async function writeBooked(tx: Tx, bookingId: number) {
  const text = await bookedText(tx, bookingId);
  const letter = await new LettersTable(tx).insert({ kind: 'booked', about: String(bookingId), ...text });
  if (letter) await new JobsTable(tx).add('letter', { letterId: letter.id });
}

// letters/send-letter.ts
import { transaction } from '../db/index.ts';

import { mail } from '../mail/index.ts';

import { LettersTable } from './letters.table.ts';

import { toMail } from './texts.ts';

export async function sendLetter(letterId: number) {
  const letter = await transaction((tx) => new LettersTable(tx).find(letterId));
  if (letter?.status !== 'waiting') return;
  // Почта не ответила — будет ошибка, и нас позовут снова. Ключ тот же, значит, и письмо то же.
  await mail.send(toMail(letter), `letter-${letter.id}`);
  await transaction((tx) => new LettersTable(tx).finish(letter.id, 'sent'));
}
