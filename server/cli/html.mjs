// Письмо глазами почтовой программы: какие в нём теги и какой текст увидит человек.
const NAMES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", laquo: "«", raquo: "»", mdash: "—" };
const decode = (text) =>
  text.replace(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (whole, hex, dec, name) => (hex ? String.fromCodePoint(parseInt(hex, 16)) : dec ? String.fromCodePoint(Number(dec)) : (NAMES[name] ?? whole)));

const TAG = /<!|<\/?([a-z][\w-]*)((?:[\s/]+[^\s"'>/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'>]+))?)*)[\s/]*>/gi;
const ATTRIBUTE = /([^\s"'>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;

/** { tags: ["p", "/p", 'a href="…" title'], titles: [значения title], text: видимый текст }. */
export function readHtml(html) {
  const tags = [];
  const titles = [];
  const text = decode(html.replace(TAG, (tag, name = "!", attributes = "") => {
    const parts = [...attributes.matchAll(ATTRIBUTE)].map(([, key, a, b, c]) => {
      const value = decode(a ?? b ?? c ?? "");
      if (key.toLowerCase() === "title") titles.push(value);
      return key.toLowerCase() === "href" ? `href=${value}` : key.toLowerCase();
    });
    tags.push([(tag.startsWith("</") ? "/" : "") + name.toLowerCase(), ...parts].join(" "));
    return "";
  }));
  return { tags, titles, text };
}
