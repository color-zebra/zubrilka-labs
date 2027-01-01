/** По первым байтам видно, что это за файл: у JPEG, PNG и WebP они всегда одни и те же. */
export const looksLikeImage = (bytes: Buffer): boolean =>
  bytes.subarray(0, 3).toString('hex') === 'ffd8ff'
  || bytes.subarray(0, 4).toString('hex') === '89504e47'
  || (bytes.subarray(0, 4).toString() === 'RIFF' && bytes.subarray(8, 12).toString() === 'WEBP');
