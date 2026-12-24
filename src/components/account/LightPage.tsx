import type { ReactNode } from 'react';
import { account, Illustration } from './AccountHeader';
import light from './LightPage.module.css';

export { account, light };

type Artwork = 'participants' | 'report' | 'success' | 'donation' | 'error' | 'missing' | 'waiting'
  | 'newsletter' | 'interests' | 'community' | 'promotion';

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
      {(art === 'donation' || art === 'newsletter') && (
        <g transform="rotate(-8 285 94)">
          <path d="M209 82l72-53q6-4 12 0l72 53v56H209z" fill="#8cd3e6" />
          <rect x="231" y="41" width="111" height="95" rx="9" fill="#f8fdff" />
          {art === 'newsletter' ? (
            <g>
              <path d="M250 59h42" strokeWidth="6" />
              <path d="M250 74h73m-62 13h51" stroke="#4397b8" strokeWidth="4" />
            </g>
          ) : (
            <path d="M287 96c-7-6-27-18-27-30 0-15 18-21 27-9 9-12 27-6 27 9 0 12-20 24-27 30z" fill="#f47772" />
          )}
          <path d="M209 81l77 36 79-36v57a8 8 0 0 1-8 8H217a8 8 0 0 1-8-8z" fill="#ffcf70" />
          <path d="M212 144l69-38a12 12 0 0 1 11 0l70 38" fill="#ffe4ab" />
        </g>
      )}
      {art === 'community' && (
        <g>
          <path d="M285 75h62a22 22 0 0 1 22 22v13a22 22 0 0 1-20 22l6 17-28-17h-42a22 22 0 0 1-22-22V97a22 22 0 0 1 22-22Z" fill="#ffcf70" />
          <path d="M292 96h57m-44 15h34" />
          <path d="M229 40h68a23 23 0 0 1 23 23v20a23 23 0 0 1-23 23h-45l-32 19 7-19a23 23 0 0 1-21-23V63a23 23 0 0 1 23-23Z" fill="#f8fdff" />
          <path d="M242 74h1m19 0h1m19 0h1" stroke="#328aaa" strokeWidth="10" />
        </g>
      )}
      {art === 'promotion' && (
        <g transform="rotate(-15 286 94)">
          <path d="M237 100h27v36a6 6 0 0 1-6 6h-13z" fill="#ffcf70" />
          <circle cx="326" cy="84" r="20" fill="#ffda94" />
          <rect x="209" y="61" width="72" height="46" rx="14" fill="#51acc4" />
          <path d="M266 61q32-6 55-24a4 4 0 0 1 7 3v88a4 4 0 0 1-7 3q-23-18-55-24z" fill="#f8fdff" />
          <path d="M238 62v44m120-22h17m-23-22 14-9m-14 53 14 9" strokeWidth="5" />
        </g>
      )}
      {art === 'interests' && (
        <g transform="rotate(-7 285 92)">
          <rect x="231" y="40" width="119" height="103" rx="13" transform="rotate(18 290 92)" fill="#ffcf70" />
          <rect x="215" y="35" width="119" height="103" rx="13" fill="#f8fdff" />
          <path d="M275 117c-10-9-39-26-39-44 0-21 27-29 39-12 12-17 39-9 39 12 0 18-29 35-39 44z" fill="#f47772" />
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
