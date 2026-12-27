@Post()
async create(@Body() body: NewBooking) {
  if (!isEmail(body.guestEmail)) {
    throw new BadRequestException('Проверьте почту');
  }
  const id = await saveBooking(body);
  await takeDeposit(id);
  sendLetter(id, body).catch((error) => {
    console.error(`Письмо о брони ${id} не ушло:`, error);
  });
  return { id, status: 'confirmed' };
}
