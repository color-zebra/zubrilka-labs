/** Сообщение платёжного сервиса: что случилось с платежом. */
export interface PaymentEvent {
  /** Номер самого сообщения: evt_7044. */
  id: string;
  type: 'payment.waiting' | 'payment.succeeded' | 'payment.failed';
  /** Номер платежа у сервиса. */
  payment: string;
  /** Наш номер: p-58117. */
  order: string;
  /** Сколько заплатили, рублями: «12600.00». */
  amount: string;
}
