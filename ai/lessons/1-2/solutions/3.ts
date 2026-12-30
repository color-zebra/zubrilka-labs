/** Режет текст одного файла с правилами: раздел — кусок, впереди — название документа. */
export function splitRules(text: string): string[] {
  const [title, ...sections] = text.split('\n## ');
  return sections.map((section) => `${title.replace('# ', '').trim()} → ${section.trim()}`);
}
