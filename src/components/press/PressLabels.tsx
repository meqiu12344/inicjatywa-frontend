'use client';

import { useRef, useState } from 'react';
import { splitPressValues } from '@/lib/api/press';
import styles from './PartnerTools.module.css';

function normalized(value: string) {
  return value.trim().normalize('NFC').toLocaleLowerCase('pl');
}

function searchable(value: string) {
  return normalized(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ł/g, 'l');
}

export function PressLabels({ name, label, initial = '', choices = [], onEdit, maxLength }: {
  name: 'regions' | 'topics' | 'region' | 'topic';
  label: string;
  initial?: string;
  choices?: string[];
  onEdit?: () => void;
  maxLength?: number;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [text, setText] = useState(initial);
  const [typing, setTyping] = useState(false);
  // Saved values and clicked suggestions are complete, even without a trailing comma.
  const fragment = typing ? text.slice(text.lastIndexOf(',') + 1).trim() : '';
  const values = splitPressValues(text);
  const selected = fragment ? values.slice(0, -1) : values;
  const seen = new Set(selected.map(normalized));
  const search = searchable(fragment);
  const matches: string[] = [];
  let exact = false;
  for (const raw of choices) {
    const value = raw.trim();
    const key = normalized(value);
    if (!value || value.includes(',') || seen.has(key) || !searchable(value).includes(search)) continue;
    if (maxLength && [...selected, value].join(', ').length > maxLength) continue;
    seen.add(key);
    if (key === normalized(fragment)) exact = true;
    if (matches.length < 6) matches.push(value);
  }
  const removable = exact || !matches.length ? values : selected;

  function update(next: string[], editing = false) {
    setText(next.join(', '));
    setTyping(editing);
    onEdit?.();
    input.current?.focus({ preventScroll: true });
  }
  return (
    <div>
      <label>
        {label}
        <input
          ref={input}
          name={name}
          maxLength={maxLength}
          value={text}
          onChange={event => {
            setText(event.target.value);
            setTyping(true);
          }}
          placeholder={name.startsWith('region') ? 'Np. Mazowsze, Małopolska' : 'Np. Muzyka, Kultura'}
        />
      </label>
      {removable.length > 0 && (
        <div className={styles.selected} role="group" aria-label={`Wybrane · ${label}`}>
          {removable.map((value, index) => (
            <button type="button" key={`${index}-${value}`} aria-label={`Usuń ${value}`}
              onClick={() => update(values.filter((_, n) => n !== index), !!fragment && index < values.length - 1)}>
              {value}<span aria-hidden>×</span>
            </button>
          ))}
        </div>
      )}
      {matches.length > 0 && (
        <div className={styles.suggestions} role="group" aria-label={`Podpowiedzi · ${label}`}>
          {matches.map(value => (
            <button type="button" key={value} onClick={() => update([...selected, value])}>
              + {value}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
