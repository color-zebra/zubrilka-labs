// Разговор с моделью. Она живёт в Ollama и отвечает по HTTP.
import { settings } from './settings.ts';

/** Модель просит вызвать инструмент. */
export interface Call {
  function: { name: string; arguments: Record<string, unknown> };
}

export interface Message {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string;
  /** Чего модель попросила; есть только у её сообщений. */
  tool_calls?: Call[];
  /** Чей это ответ; есть только у сообщений tool. */
  tool_name?: string;
}

export interface Ask {
  /** Какая модель отвечает. Не указана — основная. */
  model?: string;
  messages: Message[];
  /** JSON-схема: модель ответит объектом, который ей подходит. */
  format?: object;
  /** Инструменты, о которых модель узнает. */
  tools?: object[];
  /** Сигнал отмены: сработал — запрос к модели обрывается. */
  signal?: AbortSignal;
}

export interface Reply {
  text: string;
  /** Какие инструменты модель просит вызвать. */
  calls: Call[];
  /** Сколько токенов модель прочитала и сколько написала. */
  tokensIn: number;
  tokensOut: number;
}

/** Вопрос не поместился в окно модели. */
export class TooLong extends Error {}

/** Модель молчит дольше срока, недоступна или сломалась. */
export class ModelFailed extends Error {}

/** Что уходит в Ollama. */
export function chatBody({ model = settings.model, messages, format, tools }: Ask) {
  return {
    model,
    messages,
    format,
    tools,
    stream: false,
    think: false,
    truncate: false,
    options: {
      num_ctx: settings.window,
      temperature: 0,
      num_predict: 400,
      num_thread: settings.threads,
    },
  };
}

async function send(ask: Ask) {
  const response = await fetch(`${settings.modelUrl}/api/chat`, {
    method: 'POST',
    body: JSON.stringify(chatBody(ask)),
    signal: ask.signal,
  });
  return { response, body: await response.json() };
}

export async function chat(ask: Ask): Promise<Reply> {
  const { response, body } = await send(ask).catch((error) => {
    throw new ModelFailed(`Модель не ответила: ${error.message}`);
  });
  if (body.error?.includes('context length')) throw new TooLong(body.error);
  if (!response.ok) throw new ModelFailed(`Модель ответила ошибкой ${response.status}: ${body.error}`);
  return { text: body.message.content, calls: body.message.tool_calls ?? [], tokensIn: body.prompt_eval_count, tokensOut: body.eval_count };
}
