/** Делает из текста гостя просто текст внутри HTML. */
export const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (sign) => CODES[sign]);

const CODES: Record<string, string> = {
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
};
