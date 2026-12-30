/** Цена в ответах сервера. price читают старые приложения на телефонах, total — сайт. */
export const priceFields = (price: number) => ({ price, total: price });
