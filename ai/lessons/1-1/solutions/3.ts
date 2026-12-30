/** Сверяет разбор модели с текстом объявления. */
export function checkListing(listing: Listing, text: string): Checked {
  const checked = { ...listing };
  const doubts: string[] = [];
  if (listing.area !== null && (listing.area > 500 || !numbersIn(text).includes(listing.area))) {
    checked.area = null;
    doubts.push('area');
  }
  if (listing.floor !== null && listing.floors !== null && listing.floor > listing.floors) {
    checked.floor = null;
    checked.floors = null;
    doubts.push('floor');
  }
  return { listing: checked, doubts };
}
