import { Injectable } from '@nestjs/common';
import { Queue } from 'bullmq';
import { connection } from './connection.ts';
import { JOB } from './settings.ts';

/** Что лежит в задании: номер строки из таблицы refunds. */
export interface RefundData {
  refundId: number;
}

/** Очередь возвратов в Redis. Сюда кладут: queue.add('refund', { refundId }, { jobId }). */
@Injectable()
export class RefundsQueue extends Queue<RefundData> {
  constructor() {
    super('refunds', { connection, defaultJobOptions: JOB });
    // Пропала связь с Redis — пакет восстановит её сам. Без этой строки он писал бы о каждой попытке.
    this.on('error', () => {});
  }
}
