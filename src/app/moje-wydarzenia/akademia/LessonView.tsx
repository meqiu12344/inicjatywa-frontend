import { useState } from 'react';
import { AcademyLink } from './AcademyLink';
import { ArrowRight, Award, CheckCircle2, CircleHelp, Clock3, ExternalLink, PencilLine, RotateCcw } from 'lucide-react';
import type { Report } from '../statystyki/report';
import { academy, dashboard, exercise, lessonHref } from './guide';
import { course } from './lessons';
import type { Learning } from './useLearning';

type Entry = typeof course[number];
const action = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-primary-700 px-4 py-2 text-sm font-bold text-white hover:bg-primary-800 disabled:bg-slate-200 disabled:text-slate-600';
const panel = 'rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6';

function Quiz({ lesson, learning }: { lesson: Entry; learning: Learning }) {
  const [choice, setChoice] = useState<number>();
  const [checked, setChecked] = useState(false);
  const { quiz, id } = lesson;
  const complete = learning.done.includes(id);
  const correct = checked && choice === quiz.correct;
  const start = course.indexOf(lesson) + 1;
  const next = [...course.slice(start), ...course.slice(0, start)].find(item => !learning.done.includes(item.id));
  if (complete) return (
    <section className={panel} aria-label="Wynik">
      <h2 className="flex items-center gap-2 text-lg font-bold text-emerald-800" aria-live="polite">
        <CheckCircle2 size={21} aria-hidden />{next ? 'Lekcja ukończona' : 'Wszystkie lekcje ukończone!'}
      </h2>
      <p className="mt-3 font-medium leading-relaxed text-slate-900">{quiz.question}</p>
      <p className="mt-2 text-sm font-bold text-emerald-800">{quiz.answers[quiz.correct]}</p>
      <p className="mt-1 text-sm leading-6 text-slate-700">{quiz.explanation}</p>
      {next && <p className="mt-4 text-sm text-slate-700">Dalej · <strong>{next.title}</strong></p>}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        <AcademyLink href={next ? lessonHref(next.id) : academy} className={action}>
          {next ? 'Kolejna lekcja' : 'Podsumowanie kursu'} <ArrowRight size={17} aria-hidden />
        </AcademyLink>
        <button type="button" className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-slate-600 hover:underline"
          onClick={() => { setChoice(undefined); setChecked(false); learning.mark(id, false); }}>
          <RotateCcw size={15} aria-hidden /> Cofnij ukończenie
        </button>
      </div>
    </section>
  );

  return (
    <section className={panel} aria-label="Quiz">
      <h2 className="mb-3 flex items-center gap-2 text-lg font-bold text-primary-950">
        <CircleHelp className="shrink-0 text-primary-700" size={21} aria-hidden /> Sprawdź się
      </h2>
      <fieldset>
        <legend className="mb-4 font-medium leading-relaxed text-slate-900">{quiz.question}</legend>
        {quiz.answers.map((answer, i) => <label key={answer}
          className={'mb-2 flex min-h-12 cursor-pointer items-start gap-3 rounded-xl border p-3 text-sm leading-6 ' +
            (choice === i ? 'border-primary-500 bg-primary-50 text-primary-950' : 'border-slate-200 text-slate-800 hover:border-primary-300')}>
          <input type="radio" name="odpowiedz" checked={choice === i} className="mt-1 size-4 shrink-0 accent-primary-700"
            onChange={() => { setChoice(i); setChecked(false); }} />
          {answer}
        </label>)}
      </fieldset>
      <div aria-live="polite">
        {checked && <p className={'my-3 rounded-xl p-3 text-sm leading-relaxed ' +
          (correct ? 'bg-emerald-50 text-emerald-950' : 'bg-amber-50 text-amber-950')}>
          <strong>{correct ? 'Dobra odpowiedź! ' : 'Spróbuj jeszcze raz. '}</strong>{quiz.explanation}
        </p>}
      </div>
      {correct ? <button type="button" className={action} onClick={() => learning.mark(id, true)}>
        <CheckCircle2 size={17} aria-hidden /> Ukończ lekcję
      </button> : <button type="button" className={action + ' mt-2'} disabled={choice == null || checked} onClick={() => setChecked(true)}>
        Sprawdź odpowiedź
      </button>}
    </section>
  );
}

export function LessonView({ lesson, learning, data }: { lesson: Entry; learning: Learning; data?: Report }) {
  const task = data && exercise(lesson.id, data);
  return (
    <article>
      <header className="mb-5">
        <p className="flex items-center gap-1.5 text-sm font-semibold text-teal-800">
          Lekcja {course.indexOf(lesson) + 1} z {course.length} · <Clock3 size={15} aria-hidden /> {lesson.minutes} min
        </p>
        <h1 tabIndex={-1} className="outline-none mt-2 text-2xl font-bold leading-tight tracking-tight text-slate-950 sm:text-3xl">{lesson.title}</h1>
        <p className="mt-2 max-w-3xl leading-relaxed text-slate-600">{lesson.summary}</p>
      </header>
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0 space-y-5">
          <section className={panel} aria-label="Wskazówki">
            <ol className="space-y-5">
              {lesson.steps.map((step, index) => <li className="flex gap-3 sm:gap-4" key={step.title}>
                <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-full bg-primary-50 text-sm font-bold text-primary-800">{index + 1}</span>
                <div>
                  <h2 className="mt-0.5 font-bold leading-relaxed text-primary-950">{step.title}</h2>
                  <p className="mt-1 text-[15px] leading-7 text-slate-700">{step.text}</p>
                </div>
              </li>)}
            </ol>
          </section>
          <section className={panel}>
            <h2 className="mb-4 text-lg font-bold text-primary-950">Przykład w praktyce</h2>
            <div className="space-y-3 text-[15px] leading-relaxed [overflow-wrap:anywhere]">
              <div className="rounded-xl bg-slate-50 p-4 text-slate-700">
                <h3 className="mb-1 text-sm font-bold">Przed zmianą</h3>
                <p>{lesson.before}</p>
              </div>
              <div className="rounded-xl bg-teal-50 p-4 text-teal-950">
                <h3 className="mb-1 text-sm font-bold text-teal-800">Po zmianie</h3>
                <p>{lesson.after}</p>
              </div>
            </div>
          </section>
          <section className="rounded-2xl border border-amber-200 bg-[#fff9ed] p-4 sm:p-6">
            <h2 className="flex items-center gap-2 text-lg font-bold text-primary-950">
              <PencilLine size={20} aria-hidden className="text-amber-800" /> Twoje zadanie
            </h2>
            <p className="mt-2 leading-7 text-slate-800">{lesson.task}</p>
            {task?.subject && <p className="mt-3 text-sm font-bold text-primary-950 [overflow-wrap:anywhere]">{task.subject}</p>}
            {task && <a href={task.href} target="_blank" rel="noopener noreferrer"
              className="mt-2 inline-flex min-h-11 items-center gap-2 text-sm font-bold text-primary-800 hover:underline">
              {task.label}<ExternalLink size={16} aria-hidden /><span className="sr-only">Otwórz w nowej karcie</span>
            </a>}
          </section>
          <Quiz lesson={lesson} learning={learning} />
        </div>
        <aside className={panel + ' lg:sticky lg:top-28 lg:max-h-[calc(100vh-8rem)] lg:overflow-auto'}>
          <h2 className="mb-3 flex flex-wrap items-baseline justify-between gap-x-2 font-bold text-primary-950">
            Plan nauki <span className="text-sm text-teal-800">{learning.done.length} z {course.length}</span>
          </h2>
          <ol className="space-y-1">
            {course.map((row, i) => (
              <li key={row.id}>
                <AcademyLink href={lessonHref(row.id)} aria-current={row.id === lesson.id ? 'page' : undefined}
                  className="flex min-h-11 items-center gap-2 rounded-lg p-2 text-sm leading-snug text-slate-700 hover:bg-slate-50 aria-[current=page]:bg-primary-50 aria-[current=page]:font-bold aria-[current=page]:text-primary-900">
                  {learning.done.includes(row.id) ? <><CheckCircle2 size={18} aria-hidden className="shrink-0 text-emerald-700" /><span className="sr-only">Ukończona</span></>
                    : <span className="w-[18px] shrink-0 text-center text-xs font-bold">{i + 1}</span>}
                  {row.title}
                </AcademyLink>
              </li>
            ))}
          </ol>
          <AcademyLink href={dashboard + '#odznaki'}
            className="mt-3 flex min-h-11 items-center gap-2 border-t border-slate-200 pt-2 text-sm font-semibold text-primary-800 hover:underline">
            <Award size={18} aria-hidden /> Moje odznaki
          </AcademyLink>
          <p className="mt-1 text-xs leading-relaxed text-slate-600">Odznaki zależą od Twoich publikacji, jakości informacji i obserwacji. Sam quiz nie zmienia wyniku.</p>
        </aside>
      </div>
    </article>
  );
}
