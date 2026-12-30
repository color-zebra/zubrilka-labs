import { Injectable } from '@nestjs/common';

/** Почта. Тоже чужая служба. */
@Injectable()
export class Mail {
  /** html — нарисованное письмо, text — то же без разметки, для простых почтовых программ. */
  async send(to: string, subject: string, text: string, html?: string) {
    const answer = await fetch(`${process.env.NEIGHBORS_URL}/mail`, {
      method: 'POST',
      body: JSON.stringify({ to, subject, text, html }),
      signal: AbortSignal.timeout(3000),
    });
    if (!answer.ok) throw new Error(`Почта ответила ${answer.status}`);
  }
}
