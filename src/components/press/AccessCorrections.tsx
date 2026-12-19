import { pressAccessFields, type PressCorrection } from '@/lib/api/press';
import styles from './AccessCorrections.module.css';

const stamp = new Intl.DateTimeFormat('pl-PL', {
  timeZone: 'Europe/Warsaw', dateStyle: 'medium', timeStyle: 'short',
});

function Moment({ value }: { value: string }) {
  return <time dateTime={value}>{stamp.format(new Date(value))}</time>;
}

export function CorrectionHistory({ corrections }: { corrections?: PressCorrection[] }) {
  if (!corrections?.length) return null;
  return (
    <details className={styles.history}>
      <summary>Historia uzupełnień ({corrections.length})</summary>
      <ol>
        {corrections.map(item => (
          <li key={item.requested_at}>
            <strong>Prośba redakcji IK</strong> · <Moment value={item.requested_at} />
            <p>{item.note}</p>
            {!!item.fields.length && <p>Wskazane pola · {item.fields.map(key => pressAccessFields[key]).join(', ')}</p>}
            {item.responded_at ? (
              <>
                <strong>Ponownie do oceny</strong> · <Moment value={item.responded_at} />
                {!!item.changed_fields.length && <p>Zmienione pola · {item.changed_fields.map(key => pressAccessFields[key]).join(', ')}</p>}
                {item.response && <p>{item.response}</p>}
              </>
            ) : <p>Oczekuje na uzupełnienie</p>}
          </li>
        ))}
      </ol>
    </details>
  );
}
