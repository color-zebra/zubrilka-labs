import { StopList } from './stop-list.ts';

export async function sendLetter(letterId: number) {
  // Список смотрим перед каждым письмом: пока рассылка идёт, люди отписываются.
  const { letter, stopped } = await transaction(async (tx) => {
    const found = await new LettersTable(tx).find(letterId);
    return { letter: found, stopped: found && await new StopList(tx).has(found.email, found.kind) };
  });
  if (letter?.status !== 'waiting') return;

  const verdict = stopped ? 'stopped' : await mail.send(toMail(letter), `letter-${letter.id}`);
  if (verdict === 'box-full') throw new Error('Ящик переполнен, попробуем позже');
  await transaction(async (tx) => {
    if (verdict === 'no-box') await new StopList(tx).add(letter.email, 'all', 'такого ящика нет');
    await new LettersTable(tx).finish(letter.id, verdict === 'accepted' ? 'sent' : 'refused');
  });
}
