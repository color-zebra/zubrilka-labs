import { Injectable } from '@nestjs/common';

/** Почта. Тоже чужая служба. */
@Injectable()
export class Mail {
  async send(to: string, subject: string, text: string) {
    const answer = await fetch(`${process.env.NEIGHBORS_URL}/mail`, {
      method: 'POST',
      body: JSON.stringify({ to, subject, text }),
      signal: AbortSignal.timeout(3000),
    });
    if (!answer.ok) throw new Error(`Почта ответила ${answer.status}`);
  }
}
