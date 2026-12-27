import {
  Body, Controller, Param, ParseIntPipe, PayloadTooLargeException, Post,
} from '@nestjs/common';

/** Квартира занята с from до to: ночь с to на следующий день уже свободна. */
export interface BusyRow {
  flatId: number;
  from: string;
  to: string;
}

/** Номера строк, которые пересекаются с другой строкой той же квартиры. */
function findConflicts(rows: BusyRow[]) {
  const byFlat = new Map<number, number[]>();
  rows.forEach((row, index) => {
    const same = byFlat.get(row.flatId);
    if (same) same.push(index);
    else byFlat.set(row.flatId, [index]);
  });
  return rows.flatMap((row, index) => {
    const clash = byFlat.get(row.flatId)!.some((i) =>
      i !== index && row.from < rows[i].to && rows[i].from < row.to);
    return clash ? [index] : [];
  });
}

@Controller('hosts')
export class CalendarController {
  /** Занятые даты из другого сервиса: { rows: [{ flatId, from, to }, …] } */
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
}
