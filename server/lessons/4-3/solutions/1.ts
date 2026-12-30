const CODES: Record<string, string> = {
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
};

/** Делает из текста гостя просто текст внутри HTML. */
export const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (sign) => CODES[sign]);

// messages/message-letter.ts
/** Письмо хозяину. subject и text почта показывает как есть, html — рисует. */
export function messageLetter(guest: Person, flat: Flat, text: string) {
  const name = escapeHtml(guest.name);
  const title = escapeHtml(flat.title);
  return {
    subject: `Вам пишет ${guest.name}`,
    text: `${guest.name} спрашивает про «${flat.title}»: ${text}`,
    html: `<p>${name} спрашивает про «${title}»:</p>
<blockquote>${escapeHtml(text)}</blockquote>
<p><a href="https://kluch.example/messages" title="Ответить: ${name}">Ответить</a></p>`,
  };
}
