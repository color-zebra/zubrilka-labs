// Точка /mcp: сюда приходят чужие ассистенты. Что они умеют, написано в файлах tool-*.ts.
import type { IncomingMessage, ServerResponse } from 'node:http';
import { toNodeHandler } from '@modelcontextprotocol/node';
import { createMcpHandler, McpServer } from '@modelcontextprotocol/server';
import { addCancel } from './tool-cancel.ts';
import { addContract } from './tool-contract.ts';
import { addSearch } from './tool-search.ts';
import { GUEST, userOf, type User } from './users.ts';

/** Набор инструментов для одного запроса. Кто его прислал, известно заранее: ключ проверен до этого. */
const handler = createMcpHandler(({ authInfo }) => {
  const user = (authInfo?.extra?.user as User | undefined) ?? GUEST;
  const server = new McpServer({ name: 'klyuch', version: '1.0.0' });
  addSearch(server);
  addContract(server, user);
  addCancel(server, user);
  return server;
}, { responseMode: 'json' });
const serve = toNodeHandler(handler);

export function mcp(request: IncomingMessage, response: ServerResponse) {
  const user = userOf(request);
  const auth = user === GUEST ? undefined : { token: request.headers.authorization!, clientId: user.id, scopes: [], extra: { user } };
  return serve(Object.assign(request, { auth }), response);
}
