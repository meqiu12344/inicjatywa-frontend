import { useEffect, useState } from 'react';
import { course, type LessonId } from './lessons';

// One flag per lesson prevents tabs from overwriting unrelated completions.
// Never persist the organizer's report, form data, quiz answers or access tokens.
type State = { done: LessonId[]; last?: LessonId; temporary: boolean };
function read(prefix: string): State {
  try {
    const last = localStorage.getItem(prefix + 'last');
    return {
      done: course.filter(row => localStorage.getItem(prefix + row.id) === '1').map(row => row.id),
      last: course.find(row => row.id === last)?.id,
      temporary: false,
    };
  } catch {
    return { done: [], temporary: true };
  }
}

// Parent remounts this hook on account change. With blocked storage, keep
// navigation and completion working for the lifetime of the academy page.
export function useLearning(owner: number, current?: LessonId) {
  const prefix = 'ik:academy:v1:' + owner + ':';
  const [state, setState] = useState(() => read(prefix));

  useEffect(() => {
    function sync(event: StorageEvent) {
      if (event.key === null || event.key.startsWith(prefix)) {
        setState(previous => previous.temporary ? previous : read(prefix));
      }
    }
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, [prefix]);

  useEffect(() => {
    if (!current) return;
    let failed = false;
    try { localStorage.setItem(prefix + 'last', current); } catch { failed = true; }
    setState(previous => ({ ...previous, last: current, temporary: previous.temporary || failed }));
  }, [current, prefix]);

  function mark(id: LessonId, completed: boolean) {
    let failed = false;
    try {
      if (completed) localStorage.setItem(prefix + id, '1');
      else localStorage.removeItem(prefix + id);
    } catch { failed = true; }
    setState(previous => {
      const remaining = previous.done.filter(value => value !== id);
      return { ...previous, done: completed ? [...remaining, id] : remaining, temporary: previous.temporary || failed };
    });
  }
  return { ...state, mark };
}

export type Learning = ReturnType<typeof useLearning>;
