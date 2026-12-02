/*
 * Manchester Prestige illustrations (own flat SVG, ported from the approved prototype): one scene per
 * stage, layered dunes and skies, camels, palms, the souk, the sea.
 */
const camel = (x: number, y: number, s: number, c: string): string =>
  `<path transform="translate(${x} ${y}) scale(${s})" fill="${c}" d="M2 30 4 18Q3 12 8 11 12 4 17 10 22 3 27 10 31 12 32 16L36 9Q38 6 41 8L40 11 37 12 34 20 33 30H31V21H12L10 30H8V21Q5 22 4 30Z"/>`;
const palm = (x: number, y: number, s: number): string =>
  `<g transform="translate(${x} ${y}) scale(${s})"><path d="M0 0Q4-30 2-60" stroke="#6b4a2b" stroke-width="5" fill="none"/>${[-60, -20, 20, 60, 100, 140].map((a) => `<ellipse cx="2" cy="-60" rx="22" ry="5" fill="#2f8f5b" transform="rotate(${a} 2 -60) translate(18 0)"/>`).join("")}</g>`;
const dunes = (c1: string, c2: string, c3: string): string =>
  `<path d="M0 130Q90 95 180 120T360 112V190H0Z" fill="${c1}"/><path d="M0 150Q120 120 230 148T360 140V190H0Z" fill="${c2}"/><path d="M0 172Q150 150 360 168V190H0Z" fill="${c3}"/>`;
const sky = (a: string, b: string, k: string): string =>
  `<defs><linearGradient id="mp-sky-${k}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="360" height="190" fill="url(#mp-sky-${k})"/>`;
const stars = (): string =>
  Array.from(
    { length: 40 },
    (_, i) =>
      `<circle cx="${(i * 97) % 360}" cy="${(i * 53) % 110}" r="${i % 3 ? 0.8 : 1.4}" fill="#fff" opacity=".8"/>`,
  ).join("");
const dayDunes = (): string => dunes("#e6ad66", "#d8964f", "#c47f3e");
const nightDunes = (): string => dunes("#3a3354", "#2e2945", "#231f36");
/** The scene for a stage (own flat SVG: camels, palms, landscapes; no people). Static markup, no user data. */
export function sceneSvg(k: string): string {
  const W =
    '<svg viewBox="0 0 360 190" preserveAspectRatio="xMidYMid slice" aria-hidden="true">';
  const E = "</svg>";
  switch (k) {
    case "start":
      return (
        W +
        sky("#f3a86b", "#fbe1b4", k) +
        '<circle cx="270" cy="110" r="28" fill="#fff2c9"/>' +
        dayDunes() +
        camel(70, 92, 1, "#4a2c1a") +
        camel(118, 96, 0.85, "#4a2c1a") +
        camel(158, 100, 0.7, "#4a2c1a") +
        E
      );
    case "souk":
      return (
        W +
        sky("#3b2a4a", "#7a3e3a", k) +
        [0, 1, 2, 3]
          .map((i) => {
            const c = ["#f2c14e", "#e4572e", "#4fb6e8", "#76c893"][i],
              x = i * 88;
            return `<path d="M${10 + x} 190V95Q${50 + x} 50 ${90 + x} 95V190Z" fill="#a4532c"/><path d="M${22 + x} 190V102Q${50 + x} 70 ${78 + x} 102V190Z" fill="#2a1a24"/><line x1="${50 + x}" y1="60" x2="${50 + x}" y2="80" stroke="#d8b25a"/><path d="M${42 + x} 80h16l-3 16h-10Z" fill="${c}"/><circle cx="${50 + x}" cy="90" r="14" fill="${c}" opacity=".18"/>`;
          })
          .join("") +
        '<path d="M0 170h360v20H0Z" fill="#5a2d1c"/>' +
        [0, 1, 2, 3, 4, 5]
          .map(
            (i) =>
              `<path d="M${i * 62} 150h50l-6 20h-38Z" fill="${i % 2 ? "#c9853f" : "#e9b872"}"/>`,
          )
          .join("") +
        E
      );
    case "storm":
      return (
        W +
        sky("#a86a34", "#d9a066", k) +
        dunes("#c88a49", "#b8763a", "#a4662f") +
        `<g class="storm-band" opacity=".55">${Array.from({ length: 9 }, (_, i) => `<path d="M-60 ${20 + i * 19}q90 -14 180 0t180 0t180 0" stroke="#f1d2a2" stroke-width="${3 + (i % 3) * 2}" fill="none" stroke-linecap="round"/>`).join("")}</g>` +
        camel(150, 120, 0.8, "#5c3a22") +
        E
      );
    case "oasis":
      return (
        W +
        sky("#7cc6e8", "#f5dfb3", k) +
        dunes("#e9b872", "#dca35c", "#cf9350") +
        '<ellipse cx="180" cy="150" rx="80" ry="13" fill="#3fa1c9"/><ellipse cx="180" cy="148" rx="60" ry="6" fill="#8fd3ec" opacity=".6"/>' +
        palm(120, 148, 0.9) +
        palm(240, 150, 1.05) +
        palm(200, 146, 0.7) +
        E
      );
    case "pass":
      return (
        W +
        sky("#9cc3df", "#e8eef2", k) +
        '<path d="M0 150 70 60 120 110 190 30 260 105 300 70 360 120V190H0Z" fill="#8a6a55"/><path d="M175 50 190 30 205 52 196 48 190 56 183 48Z" fill="#fff"/><path d="M58 76 70 60 82 76 74 72Z" fill="#fff"/><path d="M0 175 360 160V190H0Z" fill="#6d5141"/><path d="M60 190 120 150 90 130 170 115 140 95 200 80" stroke="#e9d4b0" stroke-width="4" fill="none" stroke-dasharray="8 6"/>' +
        E
      );
    case "kasbah":
      return (
        W +
        sky("#f0b27a", "#fbe7c6", k) +
        dayDunes() +
        '<path d="M70 150V70h30v-8h10v8h20v-8h10v8h20v-8h10v8h20v-8h10v8h30V150Z" fill="#b9602f"/><path d="M180 150v-40q0-18 18-18t18 18v40Z" fill="#3b1f12"/>' +
        [90, 130, 250]
          .map(
            (x) =>
              `<rect x="${x}" y="95" width="10" height="16" rx="5" fill="#3b1f12"/>`,
          )
          .join("") +
        E
      );
    case "night":
      return (
        W +
        sky("#0d1530", "#2a2f5a", k) +
        stars() +
        '<circle cx="290" cy="40" r="14" fill="#f5ecd0"/><circle cx="296" cy="36" r="13" fill="#141d3c"/>' +
        nightDunes() +
        '<path d="M170 168l12-28 12 28Z" fill="#f29e38"/><path d="M176 168l6-16 6 16Z" fill="#ffd76a"/><circle cx="182" cy="150" r="30" fill="#f29e38" opacity=".18"/><path d="M220 168h22v-10q0-8-11-8t-11 8Z" fill="#c9a24a"/><path d="M242 158l10-6" stroke="#c9a24a" stroke-width="3"/>' +
        E
      );
    case "stars":
      return (
        W +
        sky("#0b1128", "#29305e", k) +
        stars() +
        '<path d="M60 30 230 95" stroke="#fff" stroke-width="2.5" stroke-linecap="round" opacity=".9"/><path d="M60 30 150 64" stroke="#ffe9a8" stroke-width="6" stroke-linecap="round" opacity=".35"/><circle cx="230" cy="95" r="4" fill="#fff"/>' +
        nightDunes() +
        camel(250, 130, 0.7, "#151126") +
        E
      );
    case "tents":
      return (
        W +
        sky("#f4b984", "#fde9c9", k) +
        dayDunes() +
        (
          [
            [70, 1],
            [150, 1.25],
            [245, 0.9],
          ] as const
        )
          .map(
            ([x, s]) =>
              `<g transform="translate(${x} 150) scale(${s})"><path d="M-34 0 0-46 34 0Z" fill="#b9602f"/><path d="M-34 0 0-46 0 0Z" fill="#8f4522"/><path d="M-6 0 0-20 6 0Z" fill="#3b1f12"/></g>`,
          )
          .join("") +
        palm(320, 150, 0.8) +
        E
      );
    case "cross":
      return (
        W +
        sky("#f6c68e", "#fff0d6", k) +
        dayDunes() +
        '<path d="M180 190 175 120M175 120 60 190M175 120 330 190" stroke="#f3dcb2" stroke-width="10" stroke-linecap="round"/><line x1="176" y1="125" x2="176" y2="60" stroke="#6b4a2b" stroke-width="5"/><path d="M178 66h48l10 9-10 9h-48Z" fill="#fff3dc" stroke="#6b4a2b"/><path d="M174 88h-48l-10 9 10 9h48Z" fill="#fff3dc" stroke="#6b4a2b"/><text x="202" y="79" font-size="11" font-weight="800" text-anchor="middle" fill="#6b4a2b">?</text><text x="150" y="101" font-size="11" font-weight="800" text-anchor="middle" fill="#6b4a2b">?</text>' +
        E
      );
    case "dune":
      return (
        W +
        sky("#8fc4e6", "#f7e2bd", k) +
        '<path d="M0 190 0 150Q120 140 200 50Q250 40 300 110T360 140V190Z" fill="#e2a55b"/><path d="M200 50Q250 40 300 110T360 140V190H230Z" fill="#c9863f"/><line x1="203" y1="50" x2="203" y2="22" stroke="#4a2c1a" stroke-width="3"/><path d="M203 22h22l-6 6 6 6h-22Z" fill="#e4572e"/>' +
        camel(60, 128, 0.6, "#4a2c1a") +
        camel(100, 118, 0.55, "#4a2c1a") +
        E
      );
    case "quicksand":
      return (
        W +
        sky("#f7c98b", "#fff1d6", k) +
        '<rect y="110" width="360" height="80" fill="#e5b06b"/>' +
        [0, 1, 2, 3]
          .map(
            (i) =>
              `<ellipse cx="180" cy="152" rx="${110 - i * 26}" ry="${26 - i * 6}" fill="none" stroke="#b9783a" stroke-width="3" opacity="${0.4 + i * 0.15}"/>`,
          )
          .join("") +
        '<circle cx="180" cy="150" r="7" fill="#8f5525"/>' +
        E
      );
    case "well":
      return (
        W +
        sky("#93c9e8", "#f3e1bf", k) +
        dayDunes() +
        '<ellipse cx="180" cy="150" rx="46" ry="12" fill="#3b2a1f"/><path d="M134 150v-30h92v30" fill="#a98c6e"/><path d="M134 120h92" stroke="#7d6550" stroke-width="3"/>' +
        [0, 1, 2, 3]
          .map(
            (i) =>
              `<path d="M${140 + i * 22} 121v28" stroke="#8e7359" stroke-width="2"/>`,
          )
          .join("") +
        '<path d="M140 120V70M220 120V70M134 70h92" stroke="#6b4a2b" stroke-width="5"/><line x1="180" y1="70" x2="180" y2="98" stroke="#4a3426" stroke-width="2"/><path d="M172 98h16l-2 12h-12Z" fill="#6b4a2b"/>' +
        E
      );
    case "djinn":
      return (
        W +
        sky("#160f2e", "#3d2a5c", k) +
        stars() +
        nightDunes() +
        '<path d="M140 160h70q8 0 14-10l14-4-8 10q-6 12-20 14h-70q-10 0-10-10Z" fill="#d9a83c"/><path d="M175 150q-30-30 0-50t5-50q30 10 10 40t-15 60" fill="#7fd3c2" opacity=".55"/><circle cx="184" cy="48" r="3" fill="#fff"/>' +
        E
      );
    case "canyon":
      return (
        W +
        sky("#f2a35f", "#fcd9a8", k) +
        '<path d="M0 0H110L95 60 120 110 90 190H0Z" fill="#a44a24"/><path d="M360 0H250L270 70 240 120 275 190H360Z" fill="#a44a24"/><path d="M0 0H80L70 80 0 120Z" fill="#7f3418"/><path d="M360 0H285L300 80 360 110Z" fill="#7f3418"/><path d="M90 190 120 110 240 120 275 190Z" fill="#d48a4c"/>' +
        [0, 1, 2]
          .map(
            (i) =>
              `<path d="M${165 - i * 18} ${80 - i * 8}q15-10 30 0" stroke="#fff" stroke-width="2" fill="none" opacity="${0.8 - i * 0.25}"/>`,
          )
          .join("") +
        E
      );
    case "carpet":
      return (
        W +
        sky("#7fc0e6", "#f8e3bf", k) +
        dayDunes() +
        '<g transform="rotate(-8 180 80)"><path d="M110 70q35-10 70 0t70 0v22q-35 10-70 0t-70 0Z" fill="#b5312b"/><path d="M122 76q30-8 58 0t58 0v10q-29 8-58 0t-58 0Z" fill="none" stroke="#f2c14e" stroke-width="3"/>' +
        [0, 1, 2, 3, 4]
          .map(
            (i) =>
              `<line x1="${250}" y1="${72 + i * 5}" x2="${258}" y2="${72 + i * 5}" stroke="#f2c14e" stroke-width="2"/>`,
          )
          .join("") +
        "</g>" +
        E
      );
    case "scorpion":
      return (
        W +
        sky("#f1b06c", "#fde3bb", k) +
        dayDunes() +
        '<g transform="translate(150 140)" fill="#3b2416">' +
        [0, 1, 2, 3, 4]
          .map((i) => `<ellipse cx="${i * 12}" cy="0" rx="9" ry="7"/>`)
          .join("") +
        '<path d="M54 0q14-4 16-22t-12-26q-6 4 0 8 10 6 4 18t-12 14Z"/><path d="M-6-2q-14-10-26-6l6 4-8 4q12 4 26 2ZM-6 4q-14 10-26 8l6-4-8-2q12-6 28-6Z"/>' +
        [0, 1, 2, 3]
          .map(
            (i) =>
              `<path d="M${6 + i * 10} 5l-4 12M${6 + i * 10} -5l-4 -12" stroke="#3b2416" stroke-width="2"/>`,
          )
          .join("") +
        "</g>" +
        E
      );
    case "sea":
      return (
        W +
        sky("#8fd0f0", "#e9f6fb", k) +
        '<rect y="105" width="360" height="85" fill="#2b7fb5"/><path d="M0 118q30-6 60 0t60 0 60 0 60 0 60 0 60 0" stroke="#bfe6f7" stroke-width="3" fill="none"/><path d="M220 190V90h20v-8h10v8h20v-8h10v8h20v-8h10v8h50V190Z" fill="#d9c4a1"/>' +
        [60, 100, 140]
          .map(
            (x, i) =>
              `<path d="M${x} ${40 + i * 12}q6-6 12 0q6-6 12 0" stroke="#fff" stroke-width="2.5" fill="none"/>`,
          )
          .join("") +
        E
      );
    default:
      return W + sky("#1b2440", "#3a3354", k) + stars() + nightDunes() + E;
  }
}
