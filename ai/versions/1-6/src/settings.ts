// Настройки сервера. Приходят из compose.yaml, у проверки они свои.
const number = (name: string, fallback: number) => Number(process.env[name] ?? fallback);

export const settings = {
  port: number('PORT', 3000),
  /** Папка с правилами. */
  rulesDir: `${process.env.SERVER_DIR ?? '.'}/rules`,
  /** Договоры жильцов и вопросы Веры для проверки поиска. */
  contractsFile: `${process.env.SERVER_DIR ?? '.'}/contracts.json`,
  questionsFile: `${process.env.SERVER_DIR ?? '.'}/questions.tsv`,
  /** Записанные ответы модели с разметкой человека. */
  evalsDir: `${process.env.SERVER_DIR ?? '.'}/evals`,
  /** Свободные квартиры. */
  flatsFile: `${process.env.SERVER_DIR ?? '.'}/flats.json`,
  /** Новые объявления, которые ждут модератора. */
  queueFile: `${process.env.SERVER_DIR ?? '.'}/queue.json`,
  /** Журнал работы модели за прошлую неделю. */
  callsFile: `${process.env.SERVER_DIR ?? '.'}/calls.tsv`,
  /** Сколько стоит час сервера, на котором работает модель, рубли. */
  serverHour: 60,
  dataDir: process.env.DATA_DIR ?? 'data',

  /** Где отвечает Ollama. */
  modelUrl: process.env.MODEL_URL ?? 'http://localhost:11434',
  /** Модель, которая отвечает людям. */
  model: 'qwen3:1.7b',
  /** Маленькая: втрое быстрее, но ошибается чаще. */
  smallModel: 'qwen3:0.6b',
  /** Модель, которая превращает текст в вектор. */
  embedder: 'embeddinggemma:300m-qat-q4_0',
  /** Сколько потоков процессора отдать модели. */
  threads: number('MODEL_THREADS', 4),
  /** Окно: сколько токенов вопроса и ответа вместе помещается в модель. */
  window: number('MODEL_WINDOW', 4096),
  /** Сколько миллисекунд ждать ответа модели. */
  timeoutMs: number('MODEL_TIMEOUT_MS', 240_000),
};
