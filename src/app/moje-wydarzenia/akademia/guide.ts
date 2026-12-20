import type { Badge } from '../statystyki/achievements';
import type { Recommendation, Report } from '../statystyki/report';
import type { LessonId } from './lessons';

export const academy = '/moje-wydarzenia/akademia';
export const dashboard = '/moje-wydarzenia/statystyki';
export const lessonHref = (id: LessonId) => academy + '?lekcja=' + id;

export const badgeLesson: Record<Badge['id'], LessonId> = {
  debut: 'zaproszenie', five: 'promocja', ten: 'statystyki', profile: 'profil', quality: 'zaproszenie',
  consistency: 'termin', firstSave: 'promocja', saves: 'promocja', followers: 'spolecznosc',
};

const fields: Partial<Record<LessonId, string[]>> = {
  profil: ['contact', 'description', 'name', 'logo', 'website'],
  zaproszenie: ['description', 'title', 'meta'],
  termin: ['dates', 'location', 'online'],
  plakat: ['graphic'],
  zapisy: ['tickets', 'price'],
};

export function topic(item: Recommendation): LessonId | undefined {
  if (item.kind === 'create') return 'zaproszenie';
  if (item.kind === 'profile') return 'profil';
  return (['zaproszenie', 'termin', 'plakat', 'zapisy'] as const).find(id => fields[id]?.includes(item.field));
}

function matching(report: Report) {
  return (report.recommendations?.items ?? []).filter(item => {
    if (item.kind === 'create') return report.public_count === 0;
    if (item.kind === 'profile') return report.profiles.some(row => row.id === item.id && row.slug);
    return report.events.some(row => row.id === item.id && row.visible && row.status === 'public');
  });
}

export function recommended(report: Report, done: readonly LessonId[]) {
  for (const item of matching(report)) {
    const id = topic(item);
    if (id && !done.includes(id)) return id;
  }
  if (!report.event_count && !done.includes('zaproszenie')) return 'zaproszenie';
  if (report.profiles.some(p => p.quality && p.quality.score < 100) && !done.includes('profil')) return 'profil';
  if ((report.promotable_count ?? report.recommendations?.active_count) && !done.includes('promocja')) return 'promocja';
}

export type Exercise = { href: string; label: string; subject?: string };

// Pick an editor only from the signed-in organizer's own report. The API's
// recommendations carry active event IDs, whereas the full list includes past events.
export function exercise(id: LessonId, report: Report): Exercise {
  const cues = matching(report);
  const target = cues.find(item => topic(item) === id);
  const available = report.promotable_count ?? report.recommendations?.active_count ?? report.upcoming_count;
  const promotion = { href: '/moje-wydarzenia/promocja', label: 'Przygotuj materiały' };
  const publish = report.event_count
    ? { href: '/moje-wydarzenia', label: 'Wybierz wydarzenie' }
    : { href: '/wydarzenia/dodaj', label: 'Dodaj pierwsze wydarzenie' };
  if (id === 'statystyki') return { href: dashboard, label: 'Zobacz swoje wyniki' };
  if (id === 'promocja') return available ? promotion : publish;
  if (id === 'profil' || id === 'spolecznosc') {
    const profile = report.profiles.find(row => row.id === target?.id && row.slug) ?? report.profiles.find(row => row.slug);
    if (!profile?.slug) return { href: '/profil', label: 'Sprawdź dane konta' };
    const path = '/organizatorzy/' + encodeURIComponent(profile.slug);
    if (id === 'spolecznosc') return { href: path, label: 'Otwórz profil', subject: profile.name };
    const field = fields.profil?.includes(target?.field ?? '') ? target?.field : 'description';
    return { href: path + '/edytuj?uzupelnij=' + field, label: 'Edytuj profil', subject: profile.name };
  }
  const cue = target ?? cues.find(item => item.kind === 'event');
  if (cue?.kind === 'event') {
    const event = report.events.find(row => row.id === cue.id);
    const keys = fields[id] ?? [];
    const field = keys.find(key => key === cue.field && event?.quality?.checks.some(check => check.key === key))
      ?? keys.find(key => event?.quality?.checks.some(check => check.key === key));
    if (event && field) return {
      href: '/moje-wydarzenia/' + event.id + '/edytuj?uzupelnij=' + field,
      label: 'Edytuj wydarzenie', subject: event.title,
    };
  }
  return id === 'plakat' && available ? promotion : publish;
}
