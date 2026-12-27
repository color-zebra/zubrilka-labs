import { pipeline } from 'node:stream/promises';

/** Строки выписки, порциями по тысяче. Между порциями соединение с базой свободно. */
async function* statementLines() {
  let last = 0;
  for (;;) {
    const { rows } = await pool.query(
      `SELECT id, line
       FROM statement_lines
       WHERE id > $1
       ORDER BY id
       LIMIT 1000`,
      [last],
    );
    if (rows.length === 0) return;
    last = rows.at(-1).id;
    yield rows.map(({ line }) => `${line}\n`).join('');
  }
}

@Get('statement.csv')
async statement(@Res() res: Response) {
  res.type('text/csv');
  await pipeline(statementLines(), res);
}
