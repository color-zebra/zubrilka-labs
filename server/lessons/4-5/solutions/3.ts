/** По записке от компании находит нашего сотрудника. Пришёл впервые — заводит. */
export async function enter(tx: Tx, note: Note): Promise<Staff> {
  const table = new StaffTable(tx);
  const companyId = await table.companyOf(note.iss);
  if (!companyId) throw new Refusal(401, 'Такой компании у нас нет');

  const staff = await table.bySubject(companyId, note.sub);
  if (!staff) return table.create(companyId, note);
  // Имя и почта могли смениться, а человек тот же.
  return table.refresh(staff.id, note);
}

// company/staff.table.ts
/** Номер не повторяется только внутри одной компании, поэтому ищем по паре. */
async bySubject(companyId: number, subject: string): Promise<Staff | undefined> {
  const { rows } = await this.tx.query(
    'SELECT * FROM staff WHERE company_id = $1 AND subject = $2', [companyId, subject],
  );
  return rows[0];
}

async refresh(id: number, note: Note): Promise<Staff> {
  const { rows } = await this.tx.query(
    'UPDATE staff SET name = $2, email = $3 WHERE id = $1 RETURNING *',
    [id, note.name, note.email],
  );
  return rows[0];
}
