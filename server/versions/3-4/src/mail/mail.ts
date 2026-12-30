import { Injectable } from '@nestjs/common';

/** Почта. Тоже чужая. */
@Injectable()
export class Mail {
  async send(to: string, text: string) {
    const answer = await fetch(`${process.env.NEIGHBORS_URL}/mail`, {
      method: 'POST',
      body: JSON.stringify({ to, text }),
      signal: AbortSignal.timeout(5000),
    });
    if (!answer.ok) throw new Error(`Почта ответила ${answer.status}`);
  }
}
