function isEmail(text: string) {
  const [name, domain, ...rest] = text.split('@');
  if (!name || !domain || rest.length > 0) return false;
  if (/\s/.test(text)) return false;
  return domain.includes('.')
    && !domain.startsWith('.')
    && !domain.endsWith('.');
}
