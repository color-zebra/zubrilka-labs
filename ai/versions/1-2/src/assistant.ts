// Помощник: находит нужные куски правил и договора и отвечает по ним.
import { chat, TooLong } from './model.ts';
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

const toHuman = (answer: string): Answer => ({ answer, quote: null, human: true });

async function askModel(question: string, user: User, signal: AbortSignal): Promise<Answer> {
  const pieces = await search(question, user, 3, signal);
  const sections = pieces.map(({ text }, i) => `Раздел ${i + 1}. ${text}`);
  const { text, tokensIn } = await chat({
    messages: [
      { role: 'system', content: INSTRUCTIONS },
      { role: 'user', content: `${sections.join('\n\n')}\n\nВопрос задаёт жилец ${user.name}: ${question}` },
    ],
    format: ANSWER_FORMAT,
    signal,
  });
  const { quote, answer } = JSON.parse(text);
  if (!answer) return toHuman('В правилах этого нет. Вопрос передан сотруднику.');
  return { answer, quote, human: false, tokensIn };
}

export async function answer(question: string, user: User): Promise<Answer> {
  try {
    return await askModel(question, user, AbortSignal.timeout(settings.timeoutMs));
  } catch (error) {
    if (error instanceof TooLong) return toHuman('Письмо слишком длинное для помощника. Его прочитает сотрудник.');
    console.error('Помощник не ответил:', error);
    return toHuman('Помощник сейчас не отвечает. Вопрос передан сотруднику.');
  }
}
