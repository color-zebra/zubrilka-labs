import { randomBytes } from 'node:crypto';
import { stamp } from '../clock.ts';
import { redis } from '../db/redis.ts';

/** Сотрудник компании сидит внутри не дольше десяти часов, гость — до тридцати дней без дела. */
const HOURS = { staff: 10, guest: 720 };

export interface Session {
  person: number;
  kind: keyof typeof HOURS;
  since: string;
}

/** В сессии — только кто это. Что ему можно, читают из базы на каждый запрос. */
export async function openSession(person: number, kind: Session['kind']) {
  const id = randomBytes(32).toString('base64url');
  const session: Session = { person, kind, since: stamp() };
  await redis.set(`session:${id}`, JSON.stringify(session), 'EX', HOURS[kind] * 3600);
  return id;
}

export async function findSession(id: string | undefined): Promise<Session | null> {
  const text = id && (await redis.get(`session:${id}`));
  return text ? JSON.parse(text) : null;
}
