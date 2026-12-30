// Разговор с моделью. Она живёт в Ollama и отвечает по HTTP.
import { settings } from './settings.ts';

export interface Message {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface Ask {
  messages: Message[];
  /** JSON-схема: модель ответит объектом, который ей подходит. */
  format?: object;
  /** Сигнал отмены: сработал — запрос к модели обрывается. */
  signal?: AbortSignal;
}

export interface Reply {
  text: string;
  /** Сколько токенов модель прочитала и сколько написала. */
  tokensIn: number;
  tokensOut: number;
}

/** Вопрос не поместился в окно модели. */
export class TooLong extends Error {}

/** Что уходит в Ollama. */
export function chatBody({ messages, format }: Ask) {
  return {
    model: settings.model,
    messages,
    format,
    stream: false,
    think: false,
    options: {
      num_ctx: 2048, // Илья: маленькое окно, чтобы модель занимала меньше памяти
      temperature: 0,
      num_predict: 400,
      num_thread: settings.threads,
    },
  };
}

export async function chat(ask: Ask): Promise<Reply> {
  const response = await fetch(`${settings.modelUrl}/api/chat`, {
    method: 'POST',
    body: JSON.stringify(chatBody(ask)),
    signal: ask.signal,
  });
  const body = await response.json();
  if (body.error?.includes('context length')) throw new TooLong(body.error);
  if (!response.ok) throw new Error(`Модель ответила ошибкой ${response.status}: ${body.error}`);
  return { text: body.message.content, tokensIn: body.prompt_eval_count, tokensOut: body.eval_count };
}
