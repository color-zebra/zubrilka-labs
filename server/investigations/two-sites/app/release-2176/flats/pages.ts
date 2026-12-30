const LIVES = 10 * 60_000;
const LIMIT = 5000;

/** Готовые страницы: копия помнит каждую десять минут и всё это время не спрашивает о ней базу. */
export class ReadyPages<T> {
  private readonly pages = new Map<string, { page: T; until: number }>();

  async take(name: string, make: () => Promise<T>): Promise<T> {
    const ready = this.pages.get(name);
    if (ready && ready.until > Date.now()) return ready.page;
    const page = await make();
    this.pages.delete(name);
    // Места на всех не хватит: первой уходит та, что собрана раньше других.
    if (this.pages.size >= LIMIT) this.pages.delete(this.pages.keys().next().value!);
    this.pages.set(name, { page, until: Date.now() + LIVES });
    return page;
  }
}
