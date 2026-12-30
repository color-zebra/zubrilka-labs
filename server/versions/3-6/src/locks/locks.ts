import { Injectable } from '@nestjs/common';
import { Hopeless } from '../bank/index.ts';
import { LOCKS_LIMIT } from '../times.ts';

/**
 * Сервис замков, тоже чужой. ref — наше имя операции: по нему мы потом узнаём свои коды.
 * Ключей повтора этот сервис не знает: попросили дважды — выдаст два кода.
 */
@Injectable()
export class Locks {
  /** Выдать новый код. Кодов нет — Hopeless, не ответил или сломался — обычная ошибка. */
  async issue(ref: string): Promise<string> {
    const { code } = await this.call<{ code: string }>('POST', '', { ref });
    return code;
  }

  /** Какие коды сейчас действуют по этой операции. */
  async find(ref: string): Promise<string[]> {
    const { codes } = await this.call<{ codes: string[] }>('GET', `?ref=${ref}`);
    return codes;
  }

  /** Погасить все коды этой операции. Нечего гасить — тоже хорошо. */
  async revoke(ref: string): Promise<void> {
    await this.call('DELETE', `?ref=${ref}`);
  }

  private async call<T>(method: string, query: string, body?: object): Promise<T> {
    const answer = await fetch(`${process.env.NEIGHBORS_URL}/locks/codes${query}`, {
      method,
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(LOCKS_LIMIT),
    });
    const result = await answer.json() as T & { error?: string };
    if (answer.status === 409) throw new Hopeless(result.error);
    if (!answer.ok) throw new Error(`Сервис замков ответил ${answer.status}`);
    return result;
  }
}
