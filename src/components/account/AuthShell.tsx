import type { ReactNode } from 'react';
import { CheckCircle2, Circle, Loader2 } from 'lucide-react';
import { account, Illustration } from './AccountHeader';
import auth from './Auth.module.css';

export { auth };

interface AuthShellProps {
  title: string;
  description?: string;
  variant?: 'login' | 'register' | 'password';
  children: ReactNode;
}

export function AuthShell({ title, description, variant = 'password', children }: AuthShellProps) {
  return (
    <div className={account.page} data-account-access={variant}>
      <div className={`${account.wrap} ${auth.frame} ${variant === 'register' ? auth.wide : ''}`}>
        <section className={account.panel} aria-labelledby="access-title">
          <header className={`${account.hero} ${auth.heading}`}>
            <h1 id="access-title">{title}</h1>
            {description && <p>{description}</p>}
            <Illustration section={variant === 'password' ? 'password' : 'profile'} className={auth.art} />
          </header>
          <div className={auth.content}>{children}</div>
        </section>
      </div>
    </div>
  );
}

export function AuthLoading() {
  return (
    <div className={`${account.page} ${auth.loading}`} role="status">
      <Loader2 className="w-8 h-8 animate-spin" aria-hidden="true" />
      <span className="sr-only">Ładowanie strony…</span>
    </div>
  );
}

const passwordCriteria = {
  length: 'Minimum 8 znaków',
  lowercase: 'Mała litera',
  uppercase: 'Wielka litera',
  number: 'Cyfra',
};

type Criterion = keyof typeof passwordCriteria;

export function PasswordRequirements({ checks }: { checks: Record<Criterion, boolean> }) {
  return (
    <ul className="mt-3 grid grid-cols-2 gap-2 text-xs" aria-label="Wymagania dotyczące hasła">
      {(Object.keys(passwordCriteria) as Criterion[]).map((key) => {
        const passed = checks[key];
        const Icon = passed ? CheckCircle2 : Circle;
        return (
          <li key={key} className={`flex items-center gap-2 ${passed ? 'text-emerald-700' : 'text-slate-600'}`}>
            <Icon className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="sr-only">{passed ? 'Spełnione' : 'Niespełnione'}</span>
            {passwordCriteria[key]}
          </li>
        );
      })}
    </ul>
  );
}
