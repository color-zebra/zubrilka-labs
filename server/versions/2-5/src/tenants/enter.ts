import { NotFoundException } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { runWith } from '../context.ts';
import { withoutTenant } from '../db/index.ts';
import { TenantsTable } from './tenants.table.ts';

/** Первая остановка любого запроса: чей он. Номер заказчика сайт присылает сам, в адресе или в теле. */
export async function enter(request: Request, _: Response, next: NextFunction) {
  const id = Number(request.query.tenantId ?? request.body?.tenantId ?? 1);
  const tenant = await withoutTenant((tx) => new TenantsTable(tx).byId(id));
  if (!tenant) throw new NotFoundException('Такого сайта нет');
  runWith({ tenant }, next);
}
