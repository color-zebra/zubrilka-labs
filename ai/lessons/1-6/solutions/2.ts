export async function parseByRoute(text: string): Promise<Routed> {
  for (const model of [settings.smallModel, settings.model]) {
    try {
      const checked = await parseListing(text, model);
      const trouble = troubleWith(checked);
      if (!trouble) return { ...checked, model, human: false };
      console.log(`${model} не справилась: ${trouble}`);
    } catch (error) {
      console.error(`${model} не ответила:`, error);
    }
  }
  return { human: true };
}
