import type { Quality, Report } from './report';

type Account = Pick<Report, 'events' | 'profiles' | 'saved_events' | 'followers' | 'recommendations' | 'promotable_count'>;
type Action = { label: string; href: string; hint: string };

export const levels = [
  { minimum: 0, name: 'Pierwsze kroki' },
  { minimum: 3, name: 'Nabierasz tempa' },
  { minimum: 6, name: 'Rozwijasz inicjatywę' },
  { minimum: 9, name: 'Komplet odznak' },
];

type BadgeId = 'debut' | 'five' | 'ten' | 'profile' | 'quality' | 'consistency' | 'firstSave' | 'saves' | 'followers';

function badge(id: BadgeId, title: string, rule: string, value: number, goal: number, action?: Action) {
  return { id, title, rule, value, goal, earned: value >= goal, action };
}

const essentials: Record<string, string> = {
  tickets: 'link do biletów', online: 'link do spotkania online', location: 'miejsce spotkania',
  dates: 'termin', price: 'koszt udziału', title: 'tytuł wydarzenia',
};

function essentialGap(quality?: Quality) {
  // The backend selects checks applicable to the event's type and attendance mode.
  return quality?.checks.find(check => !check.met && (check.essential ?? Object.hasOwn(essentials, check.key)));
}

function edit(base: string, quality?: Quality) {
  const missing = essentialGap(quality) ?? quality?.checks.filter(check => !check.met).sort((a, b) => b.points - a.points)[0];
  return base + '/edytuj' + (missing ? '?uzupelnij=' + encodeURIComponent(missing.key) : '');
}

type Rated = { id: number; quality?: Quality };
const score = (row?: Rated) => row?.quality?.score ?? 0;
// Use a stable tie breaker. The dashboard sorts events by traffic in the selected timeframe.
const byQuality = (a: Rated, b: Rated) => score(b) - score(a) || b.id - a.id;

export function achievements(data: Account) {
  const published = data.events.filter(row => row.visible && row.status === 'public').sort(byQuality);
  const polished = published.filter(row => score(row) >= 90 && !essentialGap(row.quality));
  const candidate = published.find(row => row.quality && (score(row) < 90 || essentialGap(row.quality)));
  const gap = essentialGap(candidate?.quality);
  const profile = [...data.profiles].sort(byQuality)[0];
  const pending = data.events.some(row => row.status === 'pending');
  const draft = data.events.some(row => row.status === 'draft');

  const publish: Action = pending || draft
    ? { label: 'Sprawdź wydarzenia', href: '/moje-wydarzenia',
        hint: pending ? 'Masz wydarzenie w moderacji. Po publikacji doliczymy je do wyniku.' : 'Dokończ szkic i zgłoś wydarzenie do publikacji.' }
    : { label: 'Dodaj wydarzenie', href: '/wydarzenia/dodaj', hint: 'Przygotuj zaproszenie na kolejne spotkanie i zgłoś je do publikacji.' };
  const improve = candidate ? {
    label: 'Sprawdź wydarzenie', href: edit('/moje-wydarzenia/' + candidate.id, candidate.quality),
    hint: (gap ? 'Uzupełnij ' + (essentials[gap.key] ?? 'dane') + ' w wydarzeniu „' : 'Uzupełnij informacje o wydarzeniu „')
      + candidate.title + '”. Obecna ocena to ' + score(candidate) + '/100.',
  } : publish;
  const complete = profile?.slug
    ? { label: 'Sprawdź profil', href: edit('/organizatorzy/' + encodeURIComponent(profile.slug), profile.quality),
        hint: 'Uzupełnij brakujące informacje w profilu „' + profile.name + '”.' }
    : { label: 'Ustawienia konta', href: '/profil', hint: 'Sprawdź, czy Twój profil organizatora ma publiczny adres.' };
  const promote = published.length && (data.promotable_count ?? data.recommendations?.active_count) !== 0 ? {
    label: 'Przygotuj materiały', href: '/moje-wydarzenia/promocja',
    hint: 'Udostępnij informacje o wydarzeniu i zachęć odbiorców do obserwowania go na portalu.',
  } : publish;
  const withSlug = data.profiles.filter(row => row.slug).sort((a, b) => b.followers - a.followers || b.id - a.id)[0];
  const follow = withSlug?.slug ? {
    label: 'Otwórz profil', href: '/organizatorzy/' + encodeURIComponent(withSlug.slug),
    hint: 'Udostępnij adres profilu „' + withSlug.name + '” osobom zainteresowanym kolejnymi wydarzeniami.',
  } : complete;

  const groups = [
    { title: 'Publikacje', badges: [
      badge('debut', 'Debiut', '1 publiczne wydarzenie', published.length, 1, { ...publish,
        hint: pending || draft ? publish.hint : 'Dodaj pierwsze wydarzenie. Po publikacji otrzymasz odznakę.' }),
      badge('five', 'Pierwsza piątka', '5 publicznych wydarzeń', published.length, 5, publish),
      badge('ten', 'Dziesiątka', '10 publicznych wydarzeń', published.length, 10, publish),
    ] },
    { title: 'Jakość informacji', badges: [
      badge('profile', 'Pełny profil', '100 punktów za jeden profil', score(profile), 100, profile ? complete : undefined),
      badge('quality', 'Dopracowane wydarzenie', '1 publiczne wydarzenie z oceną co najmniej 90/100 i kompletem kluczowych informacji', Math.min(1, polished.length), 1, improve),
      badge('consistency', 'Równa jakość', '3 publiczne wydarzenia z oceną co najmniej 90/100 i kompletem kluczowych informacji', polished.length, 3, improve),
    ] },
    { title: 'Społeczność', badges: [
      badge('firstSave', 'Pierwsza obserwacja', '1 obserwacja wydarzenia', data.saved_events, 1, promote),
      badge('saves', 'Wśród ulubionych', '10 obserwacji wydarzeń łącznie', data.saved_events, 10, promote),
      badge('followers', 'Wokół profilu', '5 obserwacji profili łącznie', data.followers, 5, profile ? follow : undefined),
    ] },
  ];
  const badges = groups.flatMap(group => group.badges);
  const earned = badges.filter(item => item.earned).length;
  const level = levels.filter(row => row.minimum <= earned).length;
  // Start with publication, then favour the closest actionable milestone.
  const progress = (item: Badge) => item.id === 'quality' ? Math.min(1, score(candidate) / 90) : item.value / item.goal;
  const next = !published.length ? badges[0] : badges.filter(item => !item.earned && item.action)
    .sort((a, b) => progress(b) - progress(a))[0];
  return { groups, earned, total: badges.length, level, next, nextLevel: levels[level] };
}

export type Badge = ReturnType<typeof badge>;
