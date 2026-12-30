// Помощник: отвечает жильцам по правилам «Ключа».
import { chat, TooLong } from './model.ts';
import { readRules } from './rules.ts';
import { settings } from './settings.ts';

export interface Answer {
  /** Что увидит человек. */
  answer: string;
  /** Предложение из правил, на котором держится ответ. */
  quote: string | null;
  /** true — помощник не справился, и вопрос ушёл живому сотруднику. */
  human: boolean;
  /** Сколько токенов прочитала модель. */
  tokensIn?: number;
}

const INSTRUCTIONS = `Ты помощник сервиса аренды «Ключ». Ответь на вопрос жильца по правилам ниже.
Сначала выпиши в quote дословно одно-два предложения из правил, на которых держится ответ.
Затем ответь по-русски коротко и просто. Если в правилах об этом ничего нет, поставь answer: null.`;

/** Помощник пока отвечает только жильцам, правила для хозяев ему не нужны. */
const FILES = ['houses.md', 'tenants.md'];

/** Два поля. Цитата первой: модель пишет по порядку, и ответ она сочиняет, уже глядя на найденное правило. */
const ANSWER_FORMAT = {
  type: 'object',
  properties: {
    quote: { type: 'string' },
    answer: { type: ['string', 'null'] },
  },
  required: ['quote', 'answer'],
};

const toHuman = (answer: string): Answer => ({ answer, quote: null, human: true });

async function askModel(question: string, signal?: AbortSignal): Promise<Answer> {
  const { text, tokensIn } = await chat({
    messages: [
      { role: 'system', content: `${INSTRUCTIONS}\n\n${readRules(FILES).join('\n\n')}` },
      { role: 'user', content: question },
    ],
    format: ANSWER_FORMAT,
    signal,
  });
  const { quote, answer } = JSON.parse(text);
  if (!answer) return toHuman('В правилах этого нет. Вопрос передан сотруднику.');
  return { answer, quote, human: false, tokensIn };
}

export async function answer(question: string): Promise<Answer> {
  try {
    return await askModel(question);
  } catch (error) {
    if (error instanceof TooLong) return toHuman('Письмо слишком длинное для помощника. Его прочитает сотрудник.');
    throw error;
  }
}
