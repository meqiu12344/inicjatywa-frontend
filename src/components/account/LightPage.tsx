import type { ReactNode } from 'react';
import { account, Illustration } from './AccountHeader';
import light from './LightPage.module.css';

export { account, light };

type Artwork = 'participants' | 'report' | 'success' | 'donation' | 'error' | 'missing' | 'waiting';

function PageArtwork({ art }: { art: Artwork }) {
  if (art === 'success') return <Illustration section="calendar" />;
  return (
    <Illustration section="custom">
      {art === 'participants' && (
        <g transform="rotate(-6 282 100)">
          <rect x="208" y="46" width="154" height="102" rx="14" fill="#f8fdff" />
          <path d="M253 45v-8h60v8a8 8 0 0 1-8 8h-44a8 8 0 0 1-8-8z" fill="#ffcd73" />
          <path d="M224 124c0-31 45-31 45 0zm80 0c0-31 45-31 45 0z" fill="#8bd0df" />
          <circle cx="247" cy="86" r="12" fill="#b5e5ee" />
          <circle cx="325" cy="86" r="12" fill="#b5e5ee" />
          <path d="M255 131c0-42 61-42 61 0z" fill="#3095b6" />
          <circle cx="285" cy="80" r="17" fill="#ffda94" />
        </g>
      )}
      {art === 'donation' && (
        <g transform="rotate(-8 285 94)">
          <path d="M209 82l72-53q6-4 12 0l72 53v56H209z" fill="#8cd3e6" />
          <rect x="231" y="41" width="111" height="95" rx="9" fill="#f8fdff" />
          <path d="M287 96c-7-6-27-18-27-30 0-15 18-21 27-9 9-12 27-6 27 9 0 12-20 24-27 30z" fill="#f47772" />
          <path d="M209 81l77 36 79-36v57a8 8 0 0 1-8 8H217a8 8 0 0 1-8-8z" fill="#ffcf70" />
          <path d="M212 144l69-38a12 12 0 0 1 11 0l70 38" fill="#ffe4ab" />
        </g>
      )}
      {art === 'report' && (
        <g transform="rotate(-7 285 94)">
          <rect x="226" y="31" width="104" height="119" rx="13" fill="#f8fdff" />
          <path d="M245 60h65m-65 18h53m-53 18h37m-37 18h22" stroke="#4d9fbd" strokeWidth="5" />
          <g transform="rotate(43 332 99)">
            <rect x="321" y="46" width="22" height="85" rx="4" fill="#ffcf70" />
            <path d="M321 128l11 22 11-22zM321 61h22" fill="#fff" />
          </g>
        </g>
      )}
      {art === 'missing' && (
        <g transform="rotate(-5 285 100)">
          <path d="M215 53l42-14 40 14 43-14v96l-43 14-40-14-42 14z" fill="#f7fcff" />
          <path d="M257 39v96l40 14V53z" fill="#9cdcea" />
          <path d="M227 114q30-58 52-28t46-5" strokeDasharray="4 7" />
          <path d="M337 104l30 36" strokeWidth="13" />
          <circle cx="318" cy="81" r="35" fill="#ffcf70" />
          <circle cx="318" cy="81" r="26" fill="#e1f6fc" />
          <path d="M312 68q-10 3-10 13" stroke="white" strokeWidth="6" />
        </g>
      )}
      {art === 'error' && (
        <g transform="rotate(-5 285 99)">
          <rect x="217" y="43" width="135" height="99" rx="14" fill="#f8fdff" />
          <path d="M217 68h135" />
          <path d="M231 56h1m11 0h1m11 0h1" stroke="#328aaa" strokeWidth="6" />
          <path d="M258 124l28-45a6 6 0 0 1 10 0l28 45z" fill="#ffcc72" />
          <path d="M291 94v11m0 9v1" strokeWidth="5" />
        </g>
      )}
      {art === 'waiting' && (
        <g>
          <circle cx="286" cy="92" r="59" fill="#f8fdff" />
          <path d="M286 43v6m0 86v6m49-49h-6m-86 0h-6" strokeWidth="5" />
          <path d="M286 61v31l23 13" strokeWidth="6" />
          <circle cx="286" cy="92" r="6" fill="#ffcf70" />
        </g>
      )}
    </Illustration>
  );
}

interface LightPageProps {
  title: string;
  description?: ReactNode;
  art: Artwork;
  width?: 'wide' | 'form' | 'compact' | 'medium';
  back?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
}

export function LightPage({ title, description, art, width = 'wide', back, actions, children }: LightPageProps) {
  return (
    <div className={account.page} data-portal-view={art}>
      <div className={`${account.wrap} ${light[width === 'form' ? 'narrow' : width]}`}>
        {back && <div className={light.back}>{back}</div>}
        <header className={`${account.hero} ${light.hero}`}>
          <div className={account.intro}>
            <h1>{title}</h1>
            {description && <div className={light.description}>{description}</div>}
            {actions && <div className={account.actions}>{actions}</div>}
          </div>
          <PageArtwork art={art} />
        </header>
        {children}
      </div>
    </div>
  );
}
