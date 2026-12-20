import { useEffect, useRef, useState } from 'react';
import { AcademyLink } from './AcademyLink';
import {
  ArrowLeft, ArrowRight, BarChart3, CalendarClock, CheckCircle2, ChevronRight, Clock3,
  IdCard, Image as Poster, Megaphone, PenLine, Play, Ticket, Trophy, UsersRound,
} from 'lucide-react';
import type { Report } from '../statystyki/report';
import { BookLandscape } from './BookLandscape';
import { LessonView } from './LessonView';
import { academy, dashboard, lessonHref, recommended } from './guide';
import { course, type LessonId } from './lessons';
import { useLearning, type Learning } from './useLearning';

const icons = {
  profil: IdCard, zaproszenie: PenLine, termin: CalendarClock, plakat: Poster,
  zapisy: Ticket, promocja: Megaphone, spolecznosc: UsersRound, statystyki: BarChart3,
};
const tones = ['bg-sky-50 text-sky-800', 'bg-teal-50 text-teal-800', 'bg-amber-50 text-amber-800', 'bg-violet-50 text-violet-800'];
const filters = ['Wszystkie', 'Do ukończenia', 'Ukończone'] as const;
const minutes = course.reduce((sum, item) => sum + item.minutes, 0);

function Library({ data, learning }: { data?: Report; learning: Learning }) {
  const [filter, setFilter] = useState<typeof filters[number]>('Wszystkie');
  const { last, done } = learning;
  const resume = last && !done.includes(last) ? last : undefined;
  const suggested = data && recommended(data, done);
  const featured = course.find(item => item.id === (resume ?? suggested)) ?? course.find(item => !done.includes(item.id));
  const finished = done.length === course.length;

  return (
    <>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 tabIndex={-1} className="outline-none text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">Akademia organizatora</h1>
          <p className="mt-1 text-sm leading-6 text-slate-600">{course.length} krótkich lekcji · około {minutes} minut · ucz się w dowolnej kolejności</p>
        </div>
        <div className="w-full sm:w-56">
          <div className="mb-2 flex justify-between text-sm font-bold text-primary-950">
            <span>Twój postęp</span><span>{done.length} z {course.length}</span>
          </div>
          <progress aria-label="Postęp nauki" value={done.length} max={course.length}
            className="block h-2.5 w-full appearance-none overflow-hidden rounded-full bg-slate-200 text-primary-700 [&::-moz-progress-bar]:bg-primary-700 [&::-webkit-progress-bar]:bg-slate-200 [&::-webkit-progress-value]:bg-primary-700" />
        </div>
      </div>
      <section className="relative isolate overflow-hidden rounded-2xl border border-[#d1e4e6] bg-gradient-to-br from-[#eef9fb] via-[#f2f7ef] to-[#fbecc7]">
        <BookLandscape />
        <div className="relative p-5 sm:w-[57%] sm:p-7 lg:p-8">
          <p className="mb-2 flex items-center gap-2 text-sm font-bold text-teal-800">
            {finished ? <Trophy size={18} aria-hidden /> : <Clock3 size={16} aria-hidden />}
            {resume ? 'Ostatnio otwarta lekcja' : suggested ? 'Polecane dla Ciebie' : featured ? 'Następna lekcja' : 'Kurs ukończony'}
            {featured && ' · ' + featured.minutes + ' min'}
          </p>
          <h2 className="text-xl font-bold leading-tight tracking-tight text-primary-950 sm:text-2xl">{featured?.title ?? 'Wszystkie lekcje za Tobą!'}</h2>
          <p className="mb-5 mt-2 text-sm leading-relaxed text-slate-700 sm:text-base">
            {featured?.summary ?? 'Teraz wybierz jeden cel z pulpitu i wykorzystaj zdobytą wiedzę przy kolejnym spotkaniu.'}
          </p>
          <AcademyLink href={featured ? lessonHref(featured.id) : dashboard + '#odznaki'}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary-800 px-4 text-sm font-bold text-white shadow-sm hover:bg-primary-900">
            {featured && <Play size={15} fill="currentColor" aria-hidden />}
            {resume ? 'Kontynuuj lekcję' : featured ? 'Rozpocznij lekcję' : 'Zobacz odznaki'}
            <ArrowRight size={17} aria-hidden />
          </AcademyLink>
        </div>
      </section>

      <div className="mb-3 mt-6 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <h2 className="text-xl font-bold tracking-tight text-slate-950">Plan nauki</h2>
        <div role="group" aria-label="Filtr lekcji" className="flex flex-wrap gap-3 sm:gap-5">
          {filters.map(label => <button key={label} type="button" aria-pressed={filter === label} onClick={() => setFilter(label)}
            className="min-h-11 border-b-2 border-transparent text-xs font-semibold text-slate-600 hover:text-primary-800 aria-pressed:border-primary-700 aria-pressed:text-primary-800 sm:text-sm">
            {label}
          </button>)}
        </div>
      </div>
      <ul className="grid gap-3 md:grid-cols-2">
        {course.map((item, index) => {
          const complete = done.includes(item.id);
          if ((filter === 'Ukończone' && !complete) || (filter === 'Do ukończenia' && complete)) return null;
          const Icon = icons[item.id];
          return (
            <li key={item.id} className="min-w-0">
              <AcademyLink href={lessonHref(item.id)} data-lesson={item.id}
                className="group flex h-full gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm hover:border-primary-400 hover:shadow-md sm:gap-4 sm:p-5">
                <span className={'grid size-10 shrink-0 place-items-center rounded-xl sm:size-12 ' + tones[index % tones.length]}>
                  <Icon size={23} strokeWidth={1.8} aria-hidden />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-xs font-semibold text-slate-600">
                    <span>Lekcja {index + 1} · {item.minutes} min</span>
                    {complete ? <span className="flex items-center gap-1 text-emerald-800"><CheckCircle2 size={15} aria-hidden />Ukończona</span>
                      : resume === item.id ? <span className="text-primary-700">W toku</span> : <ChevronRight className="text-primary-700" size={16} aria-hidden />}
                  </div>
                  <h3 className="mb-1 mt-1.5 font-bold leading-snug text-slate-950 group-hover:text-primary-800">{item.title}</h3>
                  <p className="text-sm leading-relaxed text-slate-600">{item.summary}</p>
                </div>
              </AcademyLink>
            </li>
          );
        })}
      </ul>
      {((filter === 'Ukończone' && !done.length) || (filter === 'Do ukończenia' && finished)) &&
        <p role="status" className="rounded-xl bg-white p-5 text-slate-700">
          {finished ? 'Wszystkie lekcje ukończone.' : 'Po udzieleniu poprawnej odpowiedzi wybierz „Ukończ lekcję”.'}
          {' '}<button className="font-bold text-primary-800 underline" onClick={() => setFilter('Wszystkie')}>Pokaż wszystkie</button>
        </p>}
    </>
  );
}

type AcademyProps = {
  owner: number;
  current?: LessonId;
  data?: Report;
  retry?: () => void;
};

export function Academy({ owner, data, current, retry }: AcademyProps) {
  const learning = useLearning(owner, current);
  const title = useRef<HTMLDivElement>(null);
  useEffect(() => {
    title.current?.querySelector('h1')?.focus({ preventScroll: true });
  }, [current]);
  const item = course.find(row => row.id === current);
  return (
    <div ref={title} className="mx-auto max-w-6xl px-3 py-5 text-slate-900 sm:px-6 lg:py-8">
      <AcademyLink href={item ? academy : dashboard} className="mb-3 inline-flex min-h-9 items-center gap-2 text-sm font-semibold text-primary-800 hover:underline">
        <ArrowLeft size={16} aria-hidden /> {item ? 'Wszystkie lekcje' : 'Centrum Rozwoju Organizatora'}
      </AcademyLink>
      {retry && <div role="status" className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-sky-50 px-4 py-2 text-sm text-sky-950">
        <p>Nie udało się pobrać wskazówek z pulpitu. Nadal możesz korzystać z lekcji i quizów.</p>
        <button type="button" className="min-h-11 font-bold text-primary-800 underline" onClick={retry}>Pobierz wskazówki ponownie</button>
      </div>}
      {learning.temporary && <p role="status" className="mb-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
        Przeglądarka blokuje zapis. Postęp jest dostępny tylko do opuszczenia Akademii.
      </p>}
      {item ? <LessonView key={item.id} lesson={item} learning={learning} data={data} />
        : <Library data={data} learning={learning} />}
      {!learning.temporary && <p className="mt-5 text-sm leading-relaxed text-slate-600">
        Postęp nauki zapisuje się dla tego konta tylko w tej przeglądarce. Wyczyszczenie danych strony usunie postęp.
      </p>}
    </div>
  );
}
