import type { Person } from '../people/index.ts';

/** Письмо другу: вас позвали, вот подарок. */
export function inviteLetter(inviter: Person, words: string, code: string) {
  return {
    subject: `${inviter.name} зовёт вас в «Ключ»`,
    text: `${words}\n\nПодарок на первую поездку: https://kluch.example/i/${code}`,
    html: `<h1>${inviter.name} зовёт вас в «Ключ»</h1>
<blockquote>${words}</blockquote>
<p><a href="https://kluch.example/i/${code}" title="Подарок от ${inviter.name}">Забрать подарок</a></p>`,
  };
}
