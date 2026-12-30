export function depositView(booking: Booking, refund?: Refund): DepositView {
  const amount = booking.deposit - booking.withheld;
  if (!booking.checkedOutAt) return { status: 'held', amount: booking.deposit };
  if (amount === 0) return { status: 'kept', amount: 0 };
  if (refund?.status === 'returned') return { status: 'returned', amount };
  return { status: 'returning', amount };
}
