import type { EventType } from '@/types';
import { registrationUrl } from '@/lib/eventRegistration';

export function acceptsRegistration(type: EventType) {
  return type !== 'paid' && type !== 'platform';
}

export const invalidRegistrationMessage = 'Podaj pełny adres zapisów, zaczynający się od https:// lub http://.';

export function RegistrationLinkField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const invalid = !!value.trim() && !registrationUrl(value);
  return (
    <div className="space-y-2">
      <label htmlFor="registration-url" className="block text-sm font-medium text-slate-800">
        Link do zapisów u organizatora (opcjonalnie)
      </label>
      <input
        id="registration-url"
        type="text"
        inputMode="url"
        autoCapitalize="off"
        spellCheck={false}
        placeholder="https://…"
        className="input w-full"
        value={value}
        onChange={event => onChange(event.target.value)}
        aria-invalid={invalid}
        aria-describedby={invalid ? 'registration-hint registration-error' : 'registration-hint'}
      />
      <p className="text-sm text-slate-600" id="registration-hint">
        Link zapiszemy w opisie i pokażemy pod tytułem wydarzenia. Pozostaw puste, jeśli nie prowadzisz zapisów zewnętrznych.
      </p>
      {invalid && <p role="alert" className="text-sm font-medium text-red-700" id="registration-error">{invalidRegistrationMessage}</p>}
    </div>
  );
}
