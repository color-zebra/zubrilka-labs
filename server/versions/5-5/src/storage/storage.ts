import { STORAGE_LIMIT } from '../times.ts';
import { encode, sign } from './sign.ts';

/** Хранилище зовут по-разному: сервер — по имени соседа, а браузер хозяина — localhost. Имя входит в подпись. */
const INSIDE = process.env.STORAGE_URL ?? '';
const OUTSIDE = 'http://localhost:54439';
const BUCKET = '/photos';

export interface StoredFile {
  key: string;
  /** Байты. */
  size: number;
  /** Когда положили, мс. */
  changedAt: number;
}

const pathOf = (key: string) => `${BUCKET}/${key.split('/').map(encode).join('/')}`;
async function ask(method: string, path: string, { headers = {}, params = {} }: {
  headers?: Record<string, string>; params?: Record<string, string>;
} = {}) {
  const response = await fetch(sign(method, INSIDE, path, 60, { headers, params }), {
    method, headers, signal: AbortSignal.timeout(STORAGE_LIMIT),
  });
  if (response.ok || response.status === 404) return response;
  throw new Error(`Хранилище ответило ${response.status}: ${(await response.text()).slice(0, 200)}`);
}
/** Поле из ответа списком: хранилище отвечает на XML. */
const field = (xml: string, name: string) => new RegExp(`<${name}>([^<]*)</${name}>`).exec(xml)?.[1] ?? '';

export const storage = {
  /**
   * Подписанная ссылка для браузера: по ней можно сделать только method и только с файлом key, пока не прошло
   * seconds секунд. headers — заголовки, которые тоже войдут в подпись: с другими хранилище откажет.
   * Подписать можно 'content-type' (вид файла) и 'content-length' (сколько в нём байт, строкой).
   */
  link: (method: 'PUT' | 'GET', key: string, seconds: number, headers?: Record<string, string>) =>
    sign(method, OUTSIDE, pathOf(key), seconds, { headers }),

  /** Есть ли такой файл и сколько весит. undefined — нет. */
  async find(key: string): Promise<{ size: number } | undefined> {
    const response = await ask('HEAD', pathOf(key));
    return response.ok ? { size: Number(response.headers.get('content-length')) } : undefined;
  },

  /** Содержимое целиком. undefined — нет такого файла. */
  async read(key: string): Promise<{ type: string; bytes: Buffer } | undefined> {
    const response = await ask('GET', pathOf(key));
    if (!response.ok) return undefined;
    return {
      type: response.headers.get('content-type') ?? 'application/octet-stream',
      bytes: Buffer.from(await response.arrayBuffer()),
    };
  },

  /** Скопировать под другой ключ. Прежний файл остаётся. false — копировать нечего. */
  async copy(from: string, to: string): Promise<boolean> {
    return (await ask('PUT', pathOf(to), { headers: { 'x-amz-copy-source': pathOf(from) } })).ok;
  },

  /** Удалить. Нет такого файла — тоже хорошо. */
  async remove(key: string) {
    await ask('DELETE', pathOf(key));
  },

  /** Все файлы, ключи которых начинаются с prefix. */
  async list(prefix = ''): Promise<StoredFile[]> {
    const files: StoredFile[] = [];
    let next = '';
    do {
      const params = { 'list-type': '2', prefix, ...(next && { 'continuation-token': next }) };
      const xml: string = await (await ask('GET', BUCKET, { params })).text();
      for (const [, one] of xml.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)) {
        files.push({
          key: field(one, 'Key'), size: Number(field(one, 'Size')), changedAt: Date.parse(field(one, 'LastModified')),
        });
      }
      next = field(xml, 'NextContinuationToken');
    } while (next);
    return files;
  },
};
