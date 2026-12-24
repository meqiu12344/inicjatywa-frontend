import type { ReactNode } from 'react';
import account from './Account.module.css';

export { account };

const sections = {
  calendar: ['Kalendarz wydarzeń', 'Wybierz dzień, aby zobaczyć wydarzenia i godziny spotkań.'],
  profile: ['Profil użytkownika', 'Zmień dane, sprawdź historię i zadbaj o ustawienia konta.'],
  events: ['Moje wydarzenia', 'Dodawaj wydarzenia i sprawdzaj, które są już widoczne na portalu.'],
  tickets: ['Moje bilety', 'Tu znajdziesz kody QR, oczekujące zamówienia i historię biletów.'],
};

type Section = keyof typeof sections;

type IllustrationProps = { className?: string } & (
  | { section: Section | 'password'; children?: never }
  | { section: 'custom'; children: ReactNode }
);

export function Illustration({ section, className = account.art, children }: IllustrationProps) {
  return (
    <svg aria-hidden="true" className={className} viewBox="0 0 480 174" fill="none">
      <circle cx="349" cy="85" r="52" fill="#ffda94" />
      <path d="M0 174Q97 73 212 117T480 80V174" fill="#b9e1ef" />
      <path d="M0 174Q112 160 219 117T480 139V174" fill="#82c5d9" />
      <g stroke="#367e99" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
        <path d="M141 71q8-1 13 6 4-9 13-9m4-16q6 0 10 5 3-6 10-6" />
        <path d="M422 140V85h22v56m-26-56 15-30 15 30zm15-30V41m-6 6h12m-17 63-17-12-19 13v29h36z" fill="#f3fbff" />
        <path d="M430 103v-7a3 3 0 0 1 6 0v7" fill="#367e99" />
      </g>
      <path d="M0 174Q126 185 220 132T480 149V174" fill="#3c93ae" />
      <g stroke="#185779" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round">
        {section === 'profile' && (
          <g transform="rotate(-8 285 100)">
            <rect x="215" y="46" width="146" height="100" rx="14" fill="#f8fdff" />
            <circle cx="257" cy="95" r="29" fill="#c6edf5" stroke="none" />
            <circle cx="257" cy="87" r="10" fill="#fff" />
            <path d="M238 116q2-14 19-14t19 14" fill="#3c93ae" />
            <path d="M301 84h41m-41 13h31m-31 13h19" />
            <path d="M289 52v86" stroke="#abd3e5" strokeWidth="2" />
          </g>
        )}
        {section === 'password' && (
          <g transform="rotate(-8 285 100)">
            <path d="M253 82V65a32 32 0 0 1 64 0v17" strokeWidth="13" />
            <path d="M253 82V65a32 32 0 0 1 64 0v17" stroke="#99d5eb" strokeWidth="7" />
            <rect x="232" y="74" width="106" height="76" rx="14" fill="#f8fdff" />
            <circle cx="285" cy="106" r="10" fill="#ffc766" />
            <path d="M285 116v12" strokeWidth="6" />
          </g>
        )}
        {(section === 'events' || section === 'calendar') && (
          <g transform="rotate(-7 285 100)">
            <rect x="228" y="37" width="121" height="112" rx="13" fill="#f8fdff" />
            <path d="M228 65V50q0-13 13-13h95q13 0 13 13v15z" fill="#51acc4" />
            <path d="M254 29v17m68-17v17" strokeWidth="6" />
            <path d="M250 85h4m20 0h4m20 0h4m20 0h4m-76 21h4m20 0h4m20 0h4m-52 21h4m20 0h4" strokeWidth="8" stroke="#80bcd2" />
          </g>
        )}
        {section === 'tickets' && (
          <g transform="rotate(-13 277 100)">
            <path d="M211 58h135q9 0 9 9v20a13 13 0 0 0 0 26v20q0 9-9 9H211q-9 0-9-9v-20a13 13 0 0 0 0-26V67q0-9 9-9z" fill="#f8fdff" />
            <path d="M306 64v71" strokeDasharray="4 7" stroke="#5d9fb9" />
            <path d="m257 74 8 16 18 3-13 13 3 17-16-8-16 8 3-17-13-13 18-3z" fill="#ffc85c" />
            <path d="M321 79v40m8-40v40m7-40v40" />
          </g>
        )}
        {section === 'custom' ? children : (
          <>
            <circle cx="343" cy="122" r="24" fill="#ffcf70" />
            <path d="m332 122 8 8 15-17" strokeWidth="4" />
          </>
        )}
      </g>
      <path d="M174 162q8-53 24-19 5-72 27 3m161-3q3-63 23-22 17-28 15 18" fill="#236d8b" />
      <path d="M88 174Q224 136 302 151T480 113V174" fill="#205d7d" />
    </svg>
  );
}

export function AccountHeader({ section, children }: { section: Section; children?: ReactNode }) {
  const [title, description] = sections[section];
  return (
    <header className={account.hero} data-account-section={section}>
      <div className={account.intro}>
        <h1>{title}</h1>
        <p>{description}</p>
        {children && <div className={account.actions}>{children}</div>}
      </div>
      <Illustration section={section} />
    </header>
  );
}
