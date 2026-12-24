SELECT apartment_id,
  countIf(kind = 'booking')
    - countIf(kind = 'cancel') AS bookings,
  sumIf(amount, kind = 'booking')
    - sumIf(amount, kind = 'cancel') AS amount
FROM booking_log FINAL
GROUP BY apartment_id;
