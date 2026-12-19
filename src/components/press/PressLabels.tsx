'use client';

import { useState } from 'react';
import { splitPressValues } from '@/lib/api/press';
import styles from './PartnerTools.module.css';

function normalized(value: string) {
  return value.trim().normalize('NFC').toLocaleLowerCase('pl');
}

export function PressLabels({ name, label, initial = '', choices = [], onEdit, maxLength }: {
  name: 'regions' | 'topics' | 'region' | 'topic';
  label: string;
  initial?: string;
  choices?: string[];
  onEdit?: () => void;
  maxLength?: number;
}) {
  const [text, setText] = useState(initial);
  const selected = splitPressValues(text);
  const selectedKeys = new Set(selected.map(normalized));
  const matches = choices.filter(value => !value.includes(',') && !selectedKeys.has(normalized(value))
    && (!maxLength || [...selected, value].join(', ').length <= maxLength));
  return (
    <div>
      <label>
        {label}
        <input
          name={name}
          maxLength={maxLength}
          value={text}
          onChange={event => setText(event.target.value)}
          placeholder={name.startsWith('region') ? 'Np. Mazowsze, Małopolska' : 'Np. Muzyka, Kultura'}
        />
      </label>
      {matches.length > 0 && (
        <div className={styles.suggestions} role="group" aria-label={`Podpowiedzi · ${label}`}>
          {matches.slice(0, 6).map(value => (
            <button type="button" key={value} onClick={() => {
              setText([...selected, value].join(', '));
              onEdit?.();
            }}>
              + {value}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
