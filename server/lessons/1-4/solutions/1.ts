@Get(':id/live')
live(@Param('id', ParseIntPipe) id: number, @Res() res: Response) {
  res.writeHead(200, { 'content-type': 'text/event-stream' });
  res.write(': соединение открыто\n\n');
  const send = ({ flatId, price }: Change) => {
    if (flatId === id) res.write(`data: ${price}\n\n`);
  };
  changes.on('change', send);
  // Раз в 15 секунд напоминаем о себе, чтобы прокси не закрыл соединение.
  const timer = setInterval(() => res.write(': я здесь\n\n'), 15_000);
  res.on('close', () => {
    changes.off('change', send);
    clearInterval(timer);
  });
}
