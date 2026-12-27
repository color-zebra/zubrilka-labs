import {
  Controller, Get, NotFoundException, Param, ParseIntPipe, PayloadTooLargeException, Put, Req, Res,
} from '@nestjs/common';
import { createReadStream, createWriteStream } from 'node:fs';
import { open, rename, rm, writeFile } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';

/** Передаёт файл дальше по кускам, пока он не больше предела. */
async function* upToLimit(req: Request) {
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > PHOTO_LIMIT) throw new PayloadTooLargeException('Не больше 20 МБ');
    yield chunk;
  }
}

@Put(':id')
async upload(@Param('id', ParseIntPipe) id: number, @Req() req: Request) {
  if (Number(req.headers['content-length']) > PHOTO_LIMIT) {
    throw new PayloadTooLargeException('Не больше 20 МБ');
  }
  const part = partOf(id);
  try {
    await pipeline(upToLimit(req), createWriteStream(part));
    await rename(part, fileOf(id));
  } catch (error) {
    await rm(part, { force: true });
    throw error;
  }
  return { id };
}
