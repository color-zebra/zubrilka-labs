import {
  Body, Controller, Param, ParseIntPipe, PayloadTooLargeException, Post,
} from '@nestjs/common';

@Post(':id/calendar')
async upload(
  @Param('id', ParseIntPipe) id: number,
  @Body() body: { rows: BusyRow[] },
) {
  if (body.rows.length > 20_000) {
    throw new PayloadTooLargeException('Не больше 20 000 строк');
  }
  const perFlat = new Map<number, number>();
  for (const { flatId } of body.rows) {
    const count = (perFlat.get(flatId) ?? 0) + 1;
    if (count > 400) {
      throw new PayloadTooLargeException('Не больше 400 строк на квартиру');
    }
    perFlat.set(flatId, count);
  }
  const conflicts = findConflicts(body.rows);
  return { hostId: id, rows: body.rows.length, conflicts };
}
