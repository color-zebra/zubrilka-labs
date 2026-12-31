import type { Refund } from '../refunds/index.ts';
import type { Booking } from './bookings.table.ts';

/**
 * Что видит гость на странице залога.
 * held — залог у нас, returning — возвращаем, returned — вернули, kept — удержали весь.
 */
export interface DepositView {
  status: 'held' | 'returning' | 'returned' | 'kept';
  /** Сколько вернём или уже вернули, рублей. */
  amount: number;
}

export function depositView(booking: Booking, refund?: Refund): DepositView {
  const amount = booking.deposit - booking.withheld;
  if (!booking.checkedOutAt) return { status: 'held', amount: booking.deposit };
  if (amount === 0) return { status: 'kept', amount: 0 };
  if (refund?.status === 'returned') return { status: 'returned', amount };
  return { status: 'returning', amount };
}
