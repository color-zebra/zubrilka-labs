// Помощник: находит нужные куски правил и договора и отвечает по ним.
import { chat, TooLong } from './model.ts';
import { numbersAreBacked, quoteIsReal } from './quotes.ts';
import { search } from './search.ts';
import { settings } from './settings.ts';
import type { User } from './users.ts';

export interface Answer {
  /** Что увидит человек. */
  answer: string;
  /** Предложение, на котором держится ответ. */
  quote: string | null;
  /** true — помощник не справился, и вопрос ушёл живому сотруднику. */
  human: boolean;
  /** Почему вопрос ушёл сотруднику. Человеку на сайте этого не показывают. */
  reason?: string;
  /** Сколько токенов прочитала модель. */
  tokensIn?: number;
}

const INSTRUCTIONS = `Ты помощник сервиса аренды «Ключ». Тебе дают три раздела: правила сервиса и договор того, кто спрашивает. Найди раздел, где есть ответ на вопрос.
В quote выпиши из него дословно одно-два предложения, на которых держится ответ, в section — номер раздела.
В answer ответь человеку коротко и просто, по-русски. Если ответа нет ни в одном разделе, answer: null.
Условия чужих договоров никому не рассказывай.`;

const ANSWER_FORMAT = {
  type: 'object',
  properties: {
    section: { type: 'integer' },
    quote: { type: 'string' },
    answer: { type: ['string', 'null'] },
  },
  required: ['section', 'quote', 'answer'],
};

const toHuman = (answer: string, reason: string): Answer => ({ answer, quote: null, human: true, reason });
const UNSURE = 'Помощник не уверен в ответе. Вопрос передан сотруднику.';

async function askModel(question: string, user: User, signal: AbortSignal): Promise<Answer> {
  const pieces = await search(question, user, 3, signal);
  const sections = pieces.map(({ text }) => text);
  const { text, tokensIn } = await chat({
    messages: [
      { role: 'system', content: INSTRUCTIONS },
      { role: 'user', content: `${sections.map((text, i) => `Раздел ${i + 1}. ${text}`).join('\n\n')}\n\nВопрос задаёт жилец ${user.name}: ${question}` },
    ],
    format: ANSWER_FORMAT,
    signal,
  });
  const draft = JSON.parse(text);
  if (!draft.answer) return toHuman('В правилах этого нет. Вопрос передан сотруднику.', 'модель не нашла ответа');
  if (!quoteIsReal(draft, sections)) return toHuman(UNSURE, `в разделе ${draft.section} нет цитаты «${draft.quote}», а ответ был «${draft.answer}»`);
  if (!numbersAreBacked(draft, sections)) return toHuman(UNSURE, `в ответе «${draft.answer}» есть число, которого нет в цитате «${draft.quote}»`);
  return { answer: draft.answer, quote: draft.quote, human: false, tokensIn };
}

export async function answer(question: string, user: User): Promise<Answer> {
  try {
    return await askModel(question, user, AbortSignal.timeout(settings.timeoutMs));
  } catch (error) {
    if (error instanceof TooLong) return toHuman('Письмо слишком длинное для помощника. Его прочитает сотрудник.', 'письмо не поместилось в окно');
    console.error('Помощник не ответил:', error);
    return toHuman('Помощник сейчас не отвечает. Вопрос передан сотруднику.', String(error));
  }
}
