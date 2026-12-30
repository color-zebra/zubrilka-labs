/** Поиск по городу: /flats?city=Сочи. weekPrice — цена недели из рекламы. */
@Get()
search(@Query('city') city = 'Сочи') {
  // Квартиры у каждого заказчика свои, значит, и готовый ответ свой.
  return remember(`${current().tenant.id}:${city}`, () => this.find(city));
}
