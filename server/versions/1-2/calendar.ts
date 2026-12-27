import { Body, Controller, Param, ParseIntPipe, Post } from '@nestjs/common';

/** Квартира занята с from до to: ночь с to на следующий день уже свободна. */
export interface BusyRow {
  flatId: number;
  from: string;
  to: string;
}

/** Номера строк, которые пересекаются с другой строкой той же квартиры. */
function findConflicts(rows: BusyRow[]) {
  const conflicts: number[] = [];
  rows.forEach((row, index) => {
    const clash = rows.some((other, i) =>
      i !== index && row.from < other.to && other.from < row.to && other.flatId === row.flatId);
    if (clash) conflicts.push(index);
  });
  return conflicts;
}

@Controller('hosts')
export class CalendarController {
  /** Занятые даты из другого сервиса: { rows: [{ flatId, from, to }, …] } */
  @Post(':id/calendar')
  async upload(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { rows: BusyRow[] },
  ) {
    const conflicts = findConflicts(body.rows);
    return { hostId: id, rows: body.rows.length, conflicts };
  }
}
