/** Письмо гостю: бронь подтверждена. Почте даём пять секунд, как всем чужим сервисам. */
async function sendLetter(id: number, booking: NewBooking) {
  const answer = await fetch(`${process.env.NEIGHBORS_URL}/mail`, {
    method: 'POST',
    body: JSON.stringify({ to: booking.guestEmail, text: `Бронь ${id} подтверждена` }),
    signal: AbortSignal.timeout(5000),
  });
  if (!answer.ok) throw new Error(`Почта ответила ${answer.status}`);
}
