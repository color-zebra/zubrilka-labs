import pg from 'pg';

pg.types.setTypeParser(pg.types.builtins.DATE, (value) => value);

export const pool = new pg.Pool({ user: 'postgres', max: 10, connectionTimeoutMillis: 500, statement_timeout: 2000, idleTimeoutMillis: 0 });
pool.on('error', (error) => console.error(error.message));

export const query = async (text: string, values: unknown[] = []): Promise<any[]> => (await pool.query(text, values)).rows;
