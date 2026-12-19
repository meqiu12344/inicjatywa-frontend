export const RADIO_WORDS_PER_MINUTE = 150;

export function radioReading(text: string) {
  // Keep hyphenated names and dates together. Standalone punctuation isn't spoken.
  const words = text.split(/\s+/).filter(token => /[\p{L}\p{N}]/u.test(token)).length;
  return { words, seconds: Math.ceil((words * 60) / RADIO_WORDS_PER_MINUTE) };
}

export function radioSeconds(text: string): number {
  return radioReading(text).seconds;
}
