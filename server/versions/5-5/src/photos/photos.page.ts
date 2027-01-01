import { Controller, Get, Header, Param, ParseIntPipe } from '@nestjs/common';
import { transaction } from '../db/index.ts';
import { page } from '../pages/index.ts';
import { PhotosTable } from './photos.table.ts';

/** Страница хозяина: загрузить фото, заменить, удалить. Файл браузер отправляет прямо в хранилище. */
@Controller()
export class PhotosPage {
  @Get('flat/:id')
  @Header('content-type', 'text/html; charset=utf-8')
  async show(@Param('id', ParseIntPipe) flatId: number) {
    const photos = await transaction((tx) => new PhotosTable(tx).findShown(flatId));
    return page(`Фото квартиры ${flatId}`, `<h1>Фото квартиры № ${flatId}</h1>
      ${photos.map(({ id, key }) => `<section><img src="/files/${key}" alt="Фото ${id}" style="max-width:100%"><br>
        <label>Заменить: <input type="file" accept="image/*" onchange="replaceWith(${id}, this.files[0])"></label>
        <button onclick="remove(${id})">Удалить</button></section>`).join('') || '<p>Фотографий пока нет.</p>'}
      <p><label>Добавить фото: <input type="file" accept="image/*" multiple onchange="addAll(this.files)"></label></p>
      <p id="state"></p>
      <script>
        const about = (file) => ({ name: file.name, type: file.type, size: file.size });
        const upload = async (path, file) => {
          const made = await send(path, about(file));
          if (!made) return;
          const answer = await fetch(made.url, { method: 'PUT', headers: { 'content-type': file.type }, body: file });
          if (!answer.ok) return alert('Хранилище ответило ' + answer.status);
          await send('/photos/' + made.id + '/ready', {});
        };
        const soon = () => { state.textContent = 'Загрузили, проверяем…'; setTimeout(() => location.reload(), 1500); };
        const addAll = async (files) => { for (const file of files) await upload('/flats/${flatId}/photos', file); soon(); };
        const replaceWith = async (id, file) => { await upload('/photos/' + id + '/replace', file); soon(); };
        const remove = async (id) => { await fetch('/photos/' + id, { method: 'DELETE' }); location.reload(); };
      </script>`);
  }
}
