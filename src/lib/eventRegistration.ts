// Separate only the dedicated paragraph produced by this form. Leave free-form
// descriptions (and imported "WIĘCEJ" links) untouched when editing an event.
const paragraph = /<p><a href="([^"]+)"(?: target="_blank" rel="noopener noreferrer")?>Zapisy u organizatora<\/a><\/p>(?=\s*(?:<p><a [^>]+>WIĘCEJ<\/a><\/p>)?\s*$)/i;

export function registrationUrl(input?: string | null): string {
  const value = input?.trim();
  if (!value || !/^https?:\/\//i.test(value) || /[\s<>"\\]/.test(value)) return '';
  try {
    const url = new URL(value);
    return url.username || url.password ? '' : url.href;
  } catch {
    return '';
  }
}

function decodeLink(url: string) {
  return registrationUrl(url.replace(/&#(?:39|x27);/gi, "'").replace(/&amp;/gi, '&'));
}

export function splitRegistration(description: string) {
  const match = paragraph.exec(description);
  const url = match ? decodeLink(match[1]) : '';
  return { description: url ? description.replace(paragraph, '') : description, url };
}

export function withRegistration(description: string, value?: string) {
  const url = registrationUrl(value);
  if (!url) return description;
  const escaped = url.replace(/&/g, '&amp;').replace(/'/g, '&#39;');
  return splitRegistration(description).description +
    '<p><a href="' + escaped + '" target="_blank" rel="noopener noreferrer">Zapisy u organizatora</a></p>';
}

// Earlier events may have an explicit sign-up link embedded in the description.
// Only promote clearly labelled links. Never assume that the first URL is for registration.
export function signupLink(html: string): string {
  const explicit = splitRegistration(html).url;
  if (explicit) return explicit;
  const links = new Set<string>();
  for (const match of html.matchAll(/<a\b[^>]*?\shref\s*=\s*(["'])(.*?)\1[^>]*>([^<]*)<\/a>/gi)) {
    const before = html.slice(Math.max(0, match.index! - 100), match.index).replace(/<\/?(?:b|strong|em)>|&nbsp;/gi, ' ');
    if (/(?:^|[\s>])(?:zapisy|rejestracja|formularz zapisów)\s*:\s*$/i.test(before)
      || /^(?:zapisy(?: u organizatora)?|zapisz się|rejestracja|formularz (?:zapisów|rejestracyjny))$/i.test(match[3].trim())) {
      const url = decodeLink(match[2]);
      if (url) links.add(url);
    }
  }
  return links.size === 1 ? [...links][0] : '';
}
