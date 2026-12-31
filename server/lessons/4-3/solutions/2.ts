/** Поправить профиль: { name, city, about }, можно не все. */
@Patch()
async change(
  @Req() request: Request,
  @Body() body: { name?: string; city?: string; about?: string },
) {
  const person = await whoCame(request);
  // Берём три своих поля. Что бы ещё ни прислали, дальше оно не пойдёт.
  const { name, city, about } = body;
  await transaction((tx) =>
    new PeopleTable(tx).update(person.id, { name, city, about }));
  return { saved: true };
}
