export function remember(city: string, flats: object[]) {
  searches.push(new Search(city, new Date(), flats));
  if (searches.length > 10) searches.shift();
}
