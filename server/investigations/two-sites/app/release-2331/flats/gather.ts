/** Сколько миллисекунд копия ждёт соседние вопросы, прежде чем спросить базу. */
const WAIT = 5;

/** Складывает вопросы, которые пришли почти одновременно, в один запрос: десять страниц — один поход в базу. */
export class Gather<T extends { number: number }> {
  private next: { numbers: Set<number>; answer: Promise<Map<number, T>> } | null = null;

  constructor(private readonly ask: (numbers: number[]) => Promise<T[]>) {}

  async take(number: number): Promise<T | undefined> {
    this.next ??= this.open();
    this.next.numbers.add(number);
    return (await this.next.answer).get(number);
  }

  private open() {
    const numbers = new Set<number>();
    const answer = new Promise<Map<number, T>>((resolve, reject) => {
      setTimeout(() => {
        this.next = null;
        this.ask([...numbers]).then((rows) => resolve(new Map(rows.map((row) => [row.number, row]))), reject);
      }, WAIT);
    });
    return { numbers, answer };
  }
}
