// Вход сотрудников через свою компанию (урок 4-5). Компания узнала человека у себя, вернула его с коротким кодом, а код меняет
// на записку сервер «Ключа». Записку кладёт сюда проверка или команда lab: в жизни её пишет банк.

export const newCompany = () => ({ notes: new Map(), last: 0 });

/** Человек прошёл проверку у себя в компании. Ответ — код, с которым он вернётся. */
export function welcome(company, note) {
  const code = `code-${(company.last += 1)}`;
  company.notes.set(code, note);
  return { code };
}

/** Код меняют на записку один раз. */
export function exchange(company, { code }) {
  const note = company.notes.get(code);
  company.notes.delete(code);
  return note ?? null;
}
