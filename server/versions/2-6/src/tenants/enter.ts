import { NotFoundException } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { runWith } from '../context.ts';
import { withoutTenant } from '../db/index.ts';
import { TenantsTable } from './tenants.table.ts';

/** Первая остановка любого запроса: чей он. Говорит об этом только имя сайта. */
export async function enter(request: Request, _: Response, next: NextFunction) {
  const tenant = await withoutTenant((tx) =>
    new TenantsTable(tx).byHost(request.hostname));
  if (!tenant) throw new NotFoundException('Такого сайта нет');
  runWith({ tenant }, next);
}
