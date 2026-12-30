// Инструмент «мой договор».
import type { McpServer } from '@modelcontextprotocol/server';
import * as z from 'zod/v4';
import { contractOf } from './contracts.ts';
import { refuse, safely, say } from './output.ts';
import { GUEST, type User } from './users.ts';

/** user — кто прислал запрос: сервер узнал его по ключу. */
export function addContract(server: McpServer, user: User) {
  server.registerTool('my_contract', {
    description: 'Показывает договор аренды: сколько жилец платит за квартиру, какой залог и до какого числа договор.',
    inputSchema: z.object({ tenant: z.string().describe('Кто спрашивает: lida, timur или nina') }),
    annotations: { readOnlyHint: true },
  }, ({ tenant }) => safely(() => say(contractOf(tenant) ?? 'Договора нет.')));
}
