// Служба SMS. Берёт деньги за каждое сообщение и помнит, кому что отправила. На самом деле никому ничего не уходит.

/** Домой — 4 рубля, в далёкую страну — 30. */
const rublesFor = (phone) => (phone.startsWith("+7") ? 4 : 30);

export const newSms = () => ({ messages: [] });

export function takeSms(sms, { phone, text }) {
  sms.messages.push({ phone, text, rubles: rublesFor(phone), at: Date.now() });
  return { sent: true };
}

/** Счёт за день и все сообщения. */
export const showSms = (sms) => ({ count: sms.messages.length, rubles: sms.messages.reduce((sum, { rubles }) => sum + rubles, 0), messages: sms.messages });
