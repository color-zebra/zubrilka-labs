import { Body, Controller, Delete, Get, HttpCode, Param, ParseIntPipe, Post, Res } from '@nestjs/common';
import type { Response } from 'express';
import { transaction } from '../db/index.ts';
import { Refusal } from '../errors.ts';
import { storage } from '../storage/index.ts';
import { type FileInfo, giveLink } from './give-link.ts';
import { PhotosTable } from './photos.table.ts';
import { photoReady } from './ready.ts';
import { removePhoto } from './remove-photo.ts';
import { replacePhoto } from './replace-photo.ts';
import { sweep } from './sweep.ts';

/** Фотографии квартир. Хозяин ли пришёл, эта копия не проверяет: о входе и правах — «Взломать и починить». */
@Controller()
export class PhotosController {
  /** Хозяин выбрал файл: { name, type, size } → { id, url }. */
  @Post('flats/:id/photos')
  add(@Param('id', ParseIntPipe) flatId: number, @Body() file: FileInfo) {
    return giveLink(flatId, { ...file, size: Number(file.size) });
  }

  /** Страница загрузила файл в хранилище и говорит об этом. */
  @Post('photos/:id/ready')
  @HttpCode(200)
  async ready(@Param('id', ParseIntPipe) id: number) {
    await photoReady(id);
    return { ok: true };
  }

  /** Заменить: { name, type, size } → { id, url }. Загрузив файл, страница скажет «готово» про этот id. */
  @Post('photos/:id/replace')
  replace(@Param('id', ParseIntPipe) id: number, @Body() file: FileInfo) {
    return replacePhoto(id, { ...file, size: Number(file.size) });
  }

  @Delete('photos/:id')
  async remove(@Param('id', ParseIntPipe) id: number) {
    await removePhoto(id);
    return { ok: true };
  }

  /** Что видят гости: по порядку, с адресом файла. */
  @Get('flats/:id/photos')
  async shown(@Param('id', ParseIntPipe) flatId: number) {
    const photos = await transaction((tx) => new PhotosTable(tx).findShown(flatId));
    return photos.map(({ id, key }) => ({ id, address: `/files/${key}` }));
  }

  /**
   * Сам файл. В жизни здесь стоит CDN, сеть серверов поближе к гостям, и помнит адрес год: содержимое под ним
   * не меняется. Файлы «Осмотра» лежат в другой папке и так не открываются.
   */
  @Get('files/flats/:flat/:name')
  async file(@Param('flat') flat: string, @Param('name') name: string, @Res() response: Response) {
    const file = await storage.read(`flats/${flat}/${name}`);
    if (!file) throw new Refusal(404, 'Такого файла нет');
    response.set({ 'content-type': file.type, 'cache-control': 'public, max-age=31536000, immutable' }).send(file.bytes);
  }

  /** Уборка ничьих файлов: { remove: 'yes' } — убрать, иначе только показать. now — который час, мс. */
  @Post('photos/sweep')
  @HttpCode(200)
  async sweep(@Body() { now, remove }: { now?: number; remove?: string }) {
    return { found: await sweep(Number(now ?? Date.now()), remove === 'yes') };
  }
}
