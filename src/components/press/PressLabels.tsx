'use client';

import { useRef, useState } from 'react';
import styles from './PressLabels.module.css';

function searchable(value: string) {
  return value.trim().toLocaleLowerCase('pl').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ł/g, 'l');
}

// The older API filters each field by one exact value, including commas in names.
export function PressLabels({ name, label, initial = '', choices = [] }: {
  name: 'region' | 'topic'; label: string; initial?: string; choices?: string[];
}) {
  const input = useRef<HTMLInputElement>(null);
  const [text, setText] = useState(initial);
  const [typing, setTyping] = useState(false);
  const search = searchable(text);
  const matches: string[] = [];
  const seen = new Set<string>();
  for (const value of choices) {
    const key = searchable(value);
    if (!key || seen.has(key) || value.length > 100 || value === text || !key.includes(search)) continue;
    seen.add(key);
    matches.push(value);
    if (matches.length === 6) break;
  }
  function update(next: string) {
    setText(next);
    setTyping(false);
    input.current?.focus({ preventScroll: true });
  }
  return (
    <div>
      <label>
        {label}
        <input ref={input} name={name} maxLength={100} value={text} onChange={event => {
          setText(event.target.value);
          setTyping(true);
        }} />
      </label>
      {text && (!typing || !matches.length) && (
        <div className={styles.selected}>
          <button type="button" aria-label={`Usuń ${text}`} onClick={() => update('')}>
            {text}<span aria-hidden>×</span>
          </button>
        </div>
      )}
      {matches.length > 0 && (
        <div className={styles.suggestions} role="group" aria-label={`Podpowiedzi · ${label}`}>
          {matches.map(value => (
            <button type="button" key={value} onClick={() => update(value)}>+ {value}</button>
          ))}
        </div>
      )}
    </div>
  );
}
