import type { Refund } from '../refunds/index.ts';
import type { Booking } from './bookings.table.ts';

/**
 * Что видит гость на странице залога.
 * held — залог у нас, returning — возвращаем, returned — вернули, bounced — деньги не дошли, kept — удержали весь.
 */
export interface DepositView {
  status: 'held' | 'returning' | 'returned' | 'bounced' | 'kept';
  /** Сколько вернём или уже вернули, рублей. */
  amount: number;
}

export function depositView(booking: Booking, refunds: Refund[]): DepositView {
  if (!booking.checkedOutAt) return { status: 'held', amount: booking.deposit };
  if (refunds.length === 0) return { status: 'kept', amount: 0 };
  const amount = refunds.reduce((sum, refund) => sum + refund.amount, 0);
  if (refunds.some(({ status }) => status === 'bounced')) return { status: 'bounced', amount };
  if (refunds.every(({ status }) => status === 'returned')) return { status: 'returned', amount };
  return { status: 'returning', amount };
}
