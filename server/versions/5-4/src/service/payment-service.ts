import { toText } from '../money.ts';
import { SERVICE_LIMIT } from '../times.ts';

/** Адрес сервиса для нас и для браузера гостя. Они разные: контейнер зовёт соседа по имени, а браузер — localhost. */
const API = process.env.PAYMENTS_URL;
const PAGES = 'http://localhost:54440';
const SITE = 'http://localhost:54400';

export interface ServicePayment {
  /** Номер платежа у сервиса: pay_9k2. */
  id: string;
  /** Наш номер, который мы назвали: p-58117. */
  order: string;
  /** Рубли с копейками, строкой: «12600.00». */
  amount: string;
  status: 'waiting' | 'succeeded' | 'failed';
}

async function ask(method: string, path: string, body?: object, key?: string) {
  const response = await fetch(`${API}/v1/${path}`, {
    method,
    headers: { 'content-type': 'application/json', ...(key && { 'idempotency-key': key }) },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(SERVICE_LIMIT),
  });
  if (!response.ok) throw new Error(`Платёжный сервис ответил ${response.status}`);
  return response.json();
}

/** Обращения к платёжному сервису. Молчит дольше двух секунд или отвечает отказом — будет ошибка. */
export const paymentService = {
  /**
   * Завести платёж. order — наш номер, amount — копейки. key — ключ повтора: на знакомый ключ сервис
   * второго платежа не заводит, а отвечает про первый.
   */
  async create(order: string, amount: number, key?: string): Promise<{ id: string; page: string }> {
    const returnUrl = `${SITE}/thanks?payment=${order}`;
    const made = await ask('POST', 'payments', { order, amount: toText(amount), returnUrl }, key);
    return { id: made.id, page: `${PAGES}${made.page}` };
  },

  /** Что сервис знает о платеже с нашим номером. undefined — о таком он не слышал. */
  async findByOrder(order: string): Promise<ServicePayment | undefined> {
    const { payments }: { payments: ServicePayment[] } = await ask('GET', `payments?order=${order}`);
    return payments.find(({ status }) => status === 'succeeded') ?? payments.at(-1);
  },

  /**
   * Вернуть деньги, amount — копейки. key — ключ повтора: на знакомый ключ сервис отвечает то же, что и
   * в первый раз, даже если это было «нет». Твёрдое «нет» — это не ошибка, а ответ: status 'failed'.
   */
  async refund(
    payment: { id: string; service_id: string | null }, refund: { id: string; amount: number }, key?: string,
  ): Promise<{ status: 'succeeded' | 'failed'; reason?: string }> {
    // Номер у сервиса мы могли и не узнать: тогда спросим по своему.
    const id = payment.service_id ?? (await this.findByOrder(payment.id))?.id;
    return ask('POST', 'refunds', { payment: id, amount: toText(refund.amount), order: refund.id }, key);
  },

  /** Отчёт за день: все платежи, которые прошли. День сервис считает по Москве. */
  async report(day: string): Promise<{ payments: Pick<ServicePayment, 'order' | 'amount'>[] }> {
    return ask('GET', `report?day=${day}`);
  },
};
