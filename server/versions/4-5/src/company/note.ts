import { Refusal } from '../errors.ts';

/** Записка о человеке: компания ручается, что это он. */
export interface Note {
  /** Кто выдал: https://login.otrog.example. */
  iss: string;
  /** Номер человека в этой компании. Не меняется и другому не достаётся. */
  sub: string;
  name: string;
  email: string;
  department: string;
}

/** Меняет код на записку. Подпись, срок и «для кого» уже проверила готовая библиотека. */
export async function takeNote(code: string): Promise<Note> {
  const answer = await fetch(`${process.env.NEIGHBORS_URL}/company/note`, {
    method: 'POST', body: JSON.stringify({ code }), signal: AbortSignal.timeout(3000),
  });
  const note = await answer.json();
  if (!note) throw new Refusal(401, 'Войдите через свою компанию ещё раз');
  return note;
}
