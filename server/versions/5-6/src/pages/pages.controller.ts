import { Controller, Get, Header, Param, ParseIntPipe, Query } from '@nestjs/common';
import { BookingsTable } from '../bookings/index.ts';
import { transaction } from '../db/index.ts';
import { Refusal } from '../errors.ts';
import { rubles } from '../money.ts';
import { page } from './html.ts';

/** Странички для человека: выбрать квартиру, заплатить, вернуться. Всё важное решают соседние папки. */
@Controller()
export class PagesController {
  @Get()
  @Header('content-type', 'text/html; charset=utf-8')
  async home() {
    const { rows } = await transaction((tx) => tx.query('SELECT * FROM flats ORDER BY id LIMIT 6'));
    return page('«Ключ»: квартиры', `<h1>Квартиры на лето</h1>
      <p>Вы вошли как Дарья. Заезд <input id="day" type="date" value="2033-07-04">, ночей <input id="nights" type="number" min="1" max="30" value="3"></p>
      ${rows.map(({ id, title, price }) => `<section><b>${title}</b><br>${rubles(price)} за ночь <button onclick="book(${id})">Забронировать</button></section>`).join('')}
      <script>
        const book = async (flatId) => {
          const booking = await send('/bookings', { flatId, day: day.value, nights: Number(nights.value) });
          if (booking) location = '/booking/' + booking.id;
        };
      </script>`);
  }

  @Get('booking/:id')
  @Header('content-type', 'text/html; charset=utf-8')
  async booking(@Param('id', ParseIntPipe) id: number) {
    const { booking, lost } = await transaction(async (tx) => ({
      booking: await new BookingsTable(tx).find(id),
      lost: (await tx.query("SELECT email FROM letters WHERE kind = 'booked' AND about = $1 AND status = 'refused'", [id])).rows[0],
    }));
    if (!booking) throw new Refusal(404, 'Такой брони нет');
    const status = { waiting: 'ждёт оплаты', confirmed: 'подтверждена', cancelled: 'снята' }[booking.status];
    return page(`Бронь ${id}`, `<h1>Бронь ${id}: ${status}</h1>
      <p>Квартира № ${booking.flat_id}, заезд ${booking.day}, ночей: ${booking.nights}. Всего ${rubles(booking.total)}.</p>
      ${lost ? `<p><b>Письмо не дошло.</b> Проверьте адрес: ${lost.email}</p>` : ''}
      ${booking.status === 'waiting' ? `<button class="main" onclick="pay()">Оплатить по QR-коду</button>` : '<a href="/">К квартирам</a>'}
      <script>
        const pay = async () => {
          const made = await send('/bookings/${id}/pay', { amount: ${booking.total} });
          if (made) location = made.page;
        };
      </script>`);
  }

  /** Сюда гостя возвращает платёжный сервис. Страница раз в секунду спрашивает, что с платежом. */
  @Get('thanks')
  @Header('content-type', 'text/html; charset=utf-8')
  thanks(@Query('payment') payment: string) {
    if (!/^p-\d+$/.test(payment ?? '')) throw new Refusal(404, 'Такого платежа нет');
    return page('Оплата', `<h1 id="text">Спрашиваем…</h1><p><small>Платёж ${payment}</small></p><p><a href="/">К квартирам</a></p>
      <script>
        const look = async () => {
          const answer = await (await fetch('/payments/${payment}')).json();
          document.getElementById('text').textContent = answer.text ?? answer.title;
          if (answer.state === 'waiting') setTimeout(look, 1000);
        };
        look();
      </script>`);
  }
}
