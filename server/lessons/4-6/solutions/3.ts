import { Refusal, tooMany } from '../errors.ts';
import { HOUR, INVITES_PER_HOUR } from '../limits.ts';

/** Позвать друга: { email, words }. Другу приходит письмо от «Ключа». */
@Post('invites')
async invite(@Req() request: Request, @Body() body: { email: string; words: string }) {
  const person = await whoCame(request);
  const sent = await this.counters.hit(`invite:${person.id}`, HOUR).catch(() => Infinity);
  if (sent > INVITES_PER_HOUR) throw tooMany(HOUR);
  if (!ONE_ADDRESS.test(body.email)) throw new Refusal(422, 'Проверьте почту друга');
  const code = await transaction((tx) => new InvitesTable(tx).insert(person.id, body.email));
  const letter = inviteLetter(person, body.words, code);
  await this.mail.send(body.email, letter.subject, letter.text, letter.html);
  return { code };
}

/** «Кого я позвал». Чей это список, решает сессия, а не адрес страницы. */
@Get('people/:id/invites')
async list(@Req() request: Request) {
  const person = await whoCame(request);
  return transaction((tx) => new InvitesTable(tx).of(person.id));
}

// invites/invite-letter.ts
import { escapeHtml } from '../mail/index.ts';

/** Письмо другу: вас позвали, вот подарок. */
export function inviteLetter(inviter: Person, words: string, code: string) {
  const name = escapeHtml(inviter.name);
  return {
    subject: `${inviter.name} зовёт вас в «Ключ»`,
    text: `${words}\n\nПодарок на первую поездку: https://kluch.example/i/${code}`,
    html: `<h1>${name} зовёт вас в «Ключ»</h1>
<blockquote>${escapeHtml(words)}</blockquote>
<p><a href="https://kluch.example/i/${code}" title="Подарок от ${name}">Забрать подарок</a></p>`,
  };
}

// limits.ts
/** Приглашений от одного человека за час. */
export const INVITES_PER_HOUR = 20;
