// Illustration for the course cover. The page curves continue the hills of the landscape.
export function BookLandscape() {
  return (
    <svg viewBox="0 0 480 242" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden
      className="pointer-events-none absolute inset-y-0 right-0 hidden h-full w-[45%] sm:block" preserveAspectRatio="xMidYMax meet">
      <defs>
        <linearGradient id="academySun" x1="0" y1="0" x2="0.7" y2="1">
          <stop stopColor="#ffdc84" /><stop offset="1" stopColor="#efa747" />
        </linearGradient>
        <linearGradient id="academyPages">
          <stop stopColor="#fffbeb"/><stop offset="0.45" stopColor="#fff8da" /><stop offset="0.51" stopColor="#e0c599" />
          <stop offset="0.62" stopColor="#ffefc0" /><stop offset="1" stopColor="#fffbee" />
        </linearGradient>
        <g id="academyTree">
          <path d="M0 0Q-16 0 0-48Q16 0 0 0Z" fill="currentColor"/><path d="M0-29V7" stroke="#103b50" strokeWidth="1.8" />
        </g>
      </defs>
      <g stroke="#e4b763" strokeWidth="1" opacity=".42">
        {[60,70,80,90].map(r => <circle cx="294" cy="112" r={r} key={r}/>)}
      </g>
      <circle cx="294" cy="112" r="52" fill="url(#academySun)"/>
      <path d="M127 86h55m-40-7h27M316 68h73m-31-7h16" stroke="#fff" strokeWidth="4" strokeLinecap="round" />
      <path d="M163 48q8 0 11 7 3-10 13-11m-61 16q6 0 9 5 1-7 9-8m57 5q5-1 7 4 2-6 7-6" stroke="#236071" strokeWidth="2.5" strokeLinecap="round"/>
      <path d="M46 166q82-53 138-57 21-1 57 19 72 22 107-12t132-10v136H46Z" fill="#aed4ce"/>
      <path d="M43 171q100-69 202-32t235-18v121H43Z" fill="#5fa7a5"/>
      <path d="m212 139 1-43 42-1 26 19v27Z" fill="#ffefc3"/>
      <path d="m235 96 24-1 25 20h-36Z" fill="#bb5539"/>
      <path d="m206 110 26-23 23 25" stroke="#803e37" strokeWidth="4"/>
      <path d="M196 139V81h25v58Z" fill="#fffbed"/><path d="M221 81h10v56h-10z" fill="#f3cf86"/>
      <path d="m192 83 21-42 21 42Z" fill="#19516b"/><path d="m213 41 8 42h13Z" fill="#0c364b"/>
      <path d="M213 46V30m-6 6h12" stroke="#1b4655" strokeWidth="2.7" strokeLinecap="round"/>
      <path d="M205 102V93a3 3 0 0 1 6 0v9zm27 37v-14a5 5 0 0 1 10 0v14zm28-10v-7a2.5 2.5 0 0 1 5 0v7zm10 0v-7a2.5 2.5 0 0 1 5 0v7z" fill="#18475d"/>
      <use href="#academyTree" x="180" y="139" color="#24636d"/><use href="#academyTree" x="164" y="148" color="#397e73"/>
      <use href="#academyTree" x="310" y="144" color="#296967"/><use href="#academyTree" x="325" y="142" color="#154559"/>
      <path d="M81 167q110-58 231-20t168 3v92H81Z" fill="#3c8877"/>
      <path d="M237 136q45 10 10 23t14 42h40q-80-30-38-40 29-19-26-25" fill="#ffdb8d"/>
      <path d="M254 209q128-97 226-65v98H254Z" fill="#185568"/>
      <path d="M0 215q67-63 146-41t83 68H0Z" fill="#80bdb2"/>
      <use href="#academyTree" x="390" y="177" color="#1f7568"/><use href="#academyTree" x="408" y="171" color="#0d4358"/>
      <path d="M37 200q77-68 166 4l46 38H0v-20Z" fill="#19566a"/>
      <path d="M341 242q53-62 139-71v71Z" fill="#123d56"/>
      <path d="M57 208q76-32 174 8 102-40 178-8l-1 8q-77-27-160 10c-9 10-25 10-34 0q-85-37-156-10Z" fill="#082c49"/>
      <path d="M70 196q94-35 161 13 74-48 165-13l6 12q-86-27-171 15-83-41-169-15Z" fill="#dca661"/>
      <path d="M83 171q75-25 148 33 73-58 148-33l17 31q-83-24-165 16-82-40-165-16Z" fill="url(#academyPages)"/>
      <path d="M231 203v15M74 193q85-22 153 21m164-21q-84-22-155 21" stroke="#d4ab72" strokeWidth="1.8" />
      <path d="M359 185q-28 1-40 5l7 34 8-8 9 4-5-31Z" fill="#cc6044"/>
    </svg>
  );
}
