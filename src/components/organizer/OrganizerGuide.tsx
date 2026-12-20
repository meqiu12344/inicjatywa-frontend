'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, CalendarDays, ChartNoAxesCombined, ChevronRight, Compass,
  ImagePlus, List, MapPin, PencilLine, X } from 'lucide-react';
import Link from 'next/link';
import { labels, routes, tours, type Section } from './tours';
import { spotlight } from './spotlight';
import styles from './Guide.module.css';

const options = [
  { id: 'events', icon: CalendarDays, detail: 'Znajdź wpis, sprawdź status i popraw zgłoszenie.' },
  { id: 'form', icon: PencilLine, detail: 'Otwórz formularz z pomocą przy każdym z 7 kroków.' },
  { id: 'dashboard', icon: ChartNoAxesCombined, detail: 'Sprawdź oceny, rekomendacje i wyniki.' },
  { id: 'promotion', icon: ImagePlus, detail: 'Przygotuj grafikę, zaproszenie i kod QR.' },
] as const;

type Props = { section: Section; owner: number };

function findTarget(id: string) {
  return Array.from(document.querySelectorAll<HTMLElement>('main [data-guide="' + id + '"]'))
    .find(element => element.getClientRects().length && getComputedStyle(element).visibility !== 'hidden');
}

function available(section: Section) {
  return tours[section].filter(step => findTarget(step.id));
}

function continuation(target?: HTMLElement) {
  if (!target) return;
  if (target.dataset.guide === 'new-event') return routes.form + '?przewodnik=formularz';
  if (target.dataset.guide !== 'promo-event') return;
  const href = target.getAttribute('href');
  if (href && /^\/moje-wydarzenia\/promocja\?wydarzenie=[1-9]\d*$/.test(href)) return href + '&przewodnik=kroki';
}

function Tour({ section, start, close }: {
  section: Section; start: boolean; close: () => void;
}) {
  const box = useRef<HTMLDialogElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const ring = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const origin = useRef(window.scrollY);
  const stay = useRef<HTMLElement | undefined>(undefined);
  const [steps, setSteps] = useState(() => available(section));
  const [index, setIndex] = useState(start && steps.length ? 0 : -1);
  const step = steps[index];
  const last = index === steps.length - 1;
  const here = section === 'studio' ? 'promotion' : section;
  const target = step && findTarget(step.id);
  const follow = continuation(target);

  useLayoutEffect(() => {
    const dialog = box.current!;
    const root = document.documentElement;
    const previous = root.style.overflow;
    root.style.overflow = 'hidden';
    dialog.showModal();
    const before = origin.current;
    return () => {
      dialog.close();
      root.style.overflow = previous;
      const element = stay.current;
      if (element?.isConnected) {
        element.scrollIntoView({ behavior: 'instant', block: 'center' });
        const control = element.matches('a,button,input,select') ? element : element.querySelector<HTMLElement>('button,input,select,a');
        control?.focus({ preventScroll: true });
      } else {
        window.scrollTo({ top: before, behavior: 'instant' });
      }
    };
  }, []);

  useLayoutEffect(() => {
    title.current?.focus({ preventScroll: true });
    if (!step || !card.current || !ring.current) return;
    if (!target) { setIndex(-1); return; }
    card.current.firstElementChild!.scrollTop = 0;
    const stop = spotlight(box.current!, card.current, ring.current, target);
    // A background refresh can remove the event or recommendation being explained.
    const watch = new ResizeObserver(() => {
      if (!target.isConnected || !target.getClientRects().length) setIndex(-1);
    });
    watch.observe(target);
    return () => { watch.disconnect(); stop(); };
  }, [step, target]);

  function begin() {
    const visible = available(section);
    setSteps(visible);
    if (visible.length) setIndex(0);
  }

  const dismiss = <button type="button" aria-label="Zamknij przewodnik" onClick={close} className={styles.close}>
    <X size={20} aria-hidden />
  </button>;

  return (
    <dialog ref={box} aria-labelledby="guide-title" className={styles.overlay}
      onCancel={event => { event.preventDefault(); close(); }}
      onKeyDown={event => {
        if (!step || event.altKey || event.ctrlKey || event.metaKey) return;
        if (event.key === 'ArrowLeft') setIndex(index - 1);
        if (event.key === 'ArrowRight' && !last) setIndex(index + 1);
      }}>
      {step ? <>
        <div ref={ring} data-guide-highlight="" aria-hidden className={styles.highlight} />
        <div ref={card} className={styles.panel} data-guide-card="" key={step.id}>
          <div className={styles.inner}>
            <div className={styles.row}>
              <button type="button" className={styles.plan} onClick={() => setIndex(-1)}><List size={17} aria-hidden /> Plan</button>
              <span className={styles.count}>Krok {index + 1} z {steps.length}</span>
              {dismiss}
            </div>
            <div className={styles.progress} role="group" aria-label="Przejdź do kroku">
              {steps.map((item, i) => <button key={item.id} type="button" title={item.title}
                aria-label={'Krok ' + (i + 1) + '. ' + item.title} aria-current={i === index ? 'step' : undefined}
                onClick={() => setIndex(i)} data-past={i < index} />)}
            </div>
            <h2 tabIndex={-1} ref={title} id="guide-title" aria-describedby="guide-body">{step.title}</h2>
            <p id="guide-body" className={styles.description}>{step.text}</p>
            {follow && <Link prefetch={false} href={follow} className={styles.action}>
              {step.id === 'new-event' ? 'Otwórz formularz z pomocą' : 'Otwórz z przewodnikiem'} <ArrowRight size={15} aria-hidden />
            </Link>}
            <div className={styles.footer}>
              <button type="button" className={styles.back} onClick={() => setIndex(index - 1)}>
                <ArrowLeft size={16} aria-hidden /> Wstecz
              </button>
              <button type="button" className={styles.primary} onClick={() => last ? close() : setIndex(index + 1)}>
                {last ? 'Zakończ' : 'Dalej'}{!last && <ArrowRight size={16} aria-hidden />}
              </button>
            </div>
            <button type="button" className={styles.stay} onClick={() => { stay.current = target; close(); }}>
              <MapPin size={14} aria-hidden /> Zamknij i zostań w tym miejscu
            </button>
          </div>
        </div>
      </> : (
        <div className={styles.shade}>
          <section className={styles.menu}>
            <div className={styles.head}>
              <div className={styles.row}><span className={styles.caption}><Compass size={19} aria-hidden /> Przewodnik organizatora</span>{dismiss}</div>
              <h2 tabIndex={-1} ref={title} id="guide-title">Co chcesz zrobić?</h2>
              <p>Wybierz temat. Pokażemy Ci kolejne kroki w portalu.</p>
            </div>
            <div className={styles.choices}>
              {options.map(({ id, icon: Icon, detail }) => {
                const local = id === here;
                const body = <>
                  <span className={styles.icon}><Icon size={22} aria-hidden /></span>
                  <span><strong>{labels[id]}</strong><span className={styles.detail}>
                    {local && section === 'studio' ? 'Zobacz, jak przygotować materiały dla tego wydarzenia.' : detail}
                  </span></span>
                  <ChevronRight size={17} aria-hidden />
                </>;
                if (local) return <button type="button" key={id} onClick={begin} className={styles.choice}>{body}</button>;
                const href = routes[id] + '?przewodnik=' + (id === 'form' ? 'formularz' : 'kroki');
                return <Link key={id} prefetch={false} href={href} className={styles.choice}
                  target={section === 'studio' ? '_blank' : undefined} rel={section === 'studio' ? 'noopener' : undefined}>{body}</Link>;
              })}
            </div>
            <p className={styles.note}>{section === 'studio'
              ? 'Pozostałe tematy otworzą się w nowej karcie. Twoje poprawki zostaną tutaj.'
              : 'Przewodnik możesz zamknąć w każdej chwili. Przeglądanie nie zmienia wydarzeń.'}</p>
          </section>
        </div>
      )}
    </dialog>
  );
}

export function OrganizerGuide({ section, owner }: Props) {
  const [mode, setMode] = useState<'start' | 'kroki'>();
  useEffect(() => {
    const url = new URL(window.location.href);
    const value = url.searchParams.get('przewodnik');
    if (value !== 'start' && value !== 'kroki') return;
    url.searchParams.delete('przewodnik');
    window.history.replaceState(null, '', url.pathname + url.search + url.hash);
    setMode(value);
  }, []);

  return <>
    <button type="button" aria-haspopup="dialog" aria-label="Przewodnik organizatora" className={styles.trigger} onClick={() => setMode('start')}>
      <Compass size={18} aria-hidden /> <span>Przewodnik<span className={section === 'dashboard' ? 'hidden sm:inline' : undefined}> organizatora</span></span>
    </button>
    {mode && <Tour key={owner} section={section} start={mode === 'kroki'} close={() => setMode(undefined)} />}
  </>;
}
