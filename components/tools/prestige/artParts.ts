/* Shared pieces of the Manchester Prestige illustrations (own flat SVG). */
export const camel = (x: number, y: number, s: number, c: string): string =>
  `<path transform="translate(${x} ${y}) scale(${s})" fill="${c}" d="M2 30 4 18Q3 12 8 11 12 4 17 10 22 3 27 10 31 12 32 16L36 9Q38 6 41 8L40 11 37 12 34 20 33 30H31V21H12L10 30H8V21Q5 22 4 30Z"/>`;
export const palm = (x: number, y: number, s: number): string =>
  `<g transform="translate(${x} ${y}) scale(${s})"><path d="M0 0Q4-30 2-60" stroke="#6b4a2b" stroke-width="5" fill="none"/>${[-60, -20, 20, 60, 100, 140].map((a) => `<ellipse cx="2" cy="-60" rx="22" ry="5" fill="#2f8f5b" transform="rotate(${a} 2 -60) translate(18 0)"/>`).join("")}</g>`;
export const dunes = (c1: string, c2: string, c3: string): string =>
  `<path d="M0 130Q90 95 180 120T360 112V190H0Z" fill="${c1}"/><path d="M0 150Q120 120 230 148T360 140V190H0Z" fill="${c2}"/><path d="M0 172Q150 150 360 168V190H0Z" fill="${c3}"/>`;
export const sky = (a: string, b: string, k: string): string =>
  `<defs><linearGradient id="mp-sky-${k}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="360" height="190" fill="url(#mp-sky-${k})"/>`;
export const stars = (): string =>
  Array.from(
    { length: 40 },
    (_, i) =>
      `<circle cx="${(i * 97) % 360}" cy="${(i * 53) % 110}" r="${i % 3 ? 0.8 : 1.4}" fill="#fff" opacity=".8"/>`,
  ).join("");
export const dayDunes = (): string => dunes("#e6ad66", "#d8964f", "#c47f3e");
export const nightDunes = (): string => dunes("#3a3354", "#2e2945", "#231f36");
export const W = '<svg viewBox="0 0 360 190" preserveAspectRatio="xMidYMid slice" aria-hidden="true">';
export const E = "</svg>";
