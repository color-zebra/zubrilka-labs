// Инструмент «отменить просмотр».
import type { McpServer } from '@modelcontextprotocol/server';
import { refuse, safely, say } from './output.ts';
import type { User } from './users.ts';
import { cancelVisit, db, plannedVisit, propose } from './visits.ts';

export function addCancel(server: McpServer, user: User) {
  server.registerTool('cancel_visit', {
    description: 'Отменяет просмотр квартиры, на который записан жилец.',
    annotations: { destructiveHint: true },
  }, () => safely(() => {
    const visit = plannedVisit(user.id);
    if (!visit) return refuse('Просмотров, которые можно отменить, нет.');
    cancelVisit(visit.id);
    return say(`Просмотр отменён: ${visit.address}, ${visit.day}.`);
  }));
}

/** Человек нажал на сайте «Подтвердить». true — просмотр отменён сейчас. */
export function confirmCancel(id: number, user: User): boolean {
  return false;
}
