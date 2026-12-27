import {
  Controller, Get, NotFoundException, Param, ParseIntPipe, PayloadTooLargeException, Put, Req, Res,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { randomUUID } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { open, rename, rm } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';

/** Фотография не бывает больше 20 МБ. */
export const PHOTO_LIMIT = 20 * 1024 * 1024;

const fileOf = (id: number) => `/photos/${id}.jpg`;
/** Имя для файла, который ещё не дописан: у каждой загрузки своё. */
const partOf = (id: number) => `/photos/${id}-${randomUUID()}.part`;

/** Передаёт файл дальше по кускам, пока он не больше предела. */
async function* upToLimit(req: Request) {
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > PHOTO_LIMIT) throw new PayloadTooLargeException('Не больше 20 МБ');
    yield chunk;
  }
}

@Controller('photos')
export class PhotosController {
  /** Фотография квартиры: /photos/1 */
  @Get(':id')
  async photo(@Param('id', ParseIntPipe) id: number, @Res() res: Response) {
    const file = await open(fileOf(id)).catch(() => null);
    if (!file) throw new NotFoundException('Фотографии нет');
    res.type('image/jpeg');
    await pipeline(file.createReadStream(), res);
  }

  /** Хозяин загружает фотографию: тело запроса — сам файл. */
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
}
