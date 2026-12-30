import type { Flat } from '../flats/index.ts';
import { escapeHtml } from '../mail/index.ts';
import type { Person } from '../people/index.ts';

/** Письмо хозяину. subject и text почта показывает как есть, html — рисует. */
export function messageLetter(guest: Person, flat: Flat, text: string) {
  return {
    subject: `Вам пишет ${guest.name}`,
    text: `${guest.name} спрашивает про «${flat.title}»: ${text}`,
    html: `<p>${guest.name} спрашивает про «${flat.title}»:</p>
<blockquote>${text}</blockquote>
<p><a href="https://kluch.example/messages" title="Ответить: ${guest.name}">Ответить</a></p>`,
  };
}
