// Product visuals: studio-style vector scenes (stone plinth, soft leaf shadows) used until a real photo is placed in public/img/<SKU>.jpg
let uid = 0;
const bilerp = (q, u, v) => [
  q[0][0] * (1 - u) * (1 - v) + q[1][0] * u * (1 - v) + q[2][0] * (1 - u) * v + q[3][0] * u * v,
  q[0][1] * (1 - u) * (1 - v) + q[1][1] * u * (1 - v) + q[2][1] * (1 - u) * v + q[3][1] * u * v,
];
const poly = (pts, attrs) => `<polygon points="${pts.map((p) => p.map((n) => n.toFixed(1)).join(",")).join(" ")}" ${attrs}/>`;

const PRODUCTS = {
  watch: () => `
    <ellipse cx="200" cy="228" rx="82" ry="9" fill="#2a3a2f" opacity=".28" filter="url(#blur)"/>
    <rect x="172" y="22" width="56" height="74" rx="12" fill="url(#strap)"/>
    <rect x="172" y="196" width="56" height="34" rx="10" fill="url(#strap)"/>
    <g stroke="#0e1a14" stroke-opacity=".35" stroke-width="2"><path d="M180 40h40M180 52h40M180 64h40"/><path d="M180 208h40M180 218h40"/></g>
    <rect x="256" y="122" width="9" height="26" rx="4" fill="#9aa59d"/>
    <rect x="134" y="78" width="124" height="132" rx="36" fill="url(#case)"/>
    <rect x="143" y="87" width="106" height="114" rx="28" fill="#070d0b"/>
    <circle cx="196" cy="140" r="38" fill="none" stroke="#1d2a24" stroke-width="9"/>
    <path d="M196 102a38 38 0 0 1 36 26" fill="none" stroke="#7fe0a8" stroke-width="9" stroke-linecap="round"/>
    <path d="M232 154a38 38 0 0 1-48 22" fill="none" stroke="#f4b860" stroke-width="9" stroke-linecap="round"/>
    <path d="M178 172a38 38 0 0 1-14-34" fill="none" stroke="#6ab0ff" stroke-width="9" stroke-linecap="round"/>
    <text x="196" y="149" text-anchor="middle" font-family="system-ui,sans-serif" font-size="26" font-weight="700" fill="#f4f7f2">10:09</text>
    <path d="M148 94q20-8 40-8" fill="none" stroke="#fff" stroke-opacity=".18" stroke-width="3" stroke-linecap="round"/>`,
  keyboard: () => {
    const plate = [[96, 178], [330, 178], [64, 218], [356, 218]]; // TL, TR, BL, BR
    const caps = [];
    const accents = new Set(["0-0", "1-9", "3-9", "3-0"]);
    for (let r = 0; r < 4; r++) for (let c = 0; c < 10; c++) {
      const u0 = 0.045 + c * 0.0925, u1 = u0 + 0.078, v0 = 0.1 + r * 0.215, v1 = v0 + 0.17;
      const q = [bilerp(plate, u0, v0), bilerp(plate, u1, v0), bilerp(plate, u1, v1), bilerp(plate, u0, v1)];
      caps.push(poly(q, `fill="${accents.has(`${r}-${c}`) ? "#d4a24a" : "#f2eee3"}" stroke="#b9b3a2" stroke-width=".6"`));
    }
    const space = [bilerp(plate, 0.25, 0.1 + 3 * 0.215), bilerp(plate, 0.75, 0.1 + 3 * 0.215), bilerp(plate, 0.75, 0.1 + 3 * 0.215 + 0.17), bilerp(plate, 0.25, 0.1 + 3 * 0.215 + 0.17)];
    return `
    <ellipse cx="205" cy="232" rx="170" ry="9" fill="#2a3a2f" opacity=".3" filter="url(#blur)"/>
    <polygon points="64,218 356,218 360,230 60,230" fill="#1a2620"/>
    <polygon points="96,178 330,178 356,218 64,218" fill="url(#kbplate)"/>
    ${caps.slice(0, 30).join("")}
    ${poly(space, `fill="#f2eee3" stroke="#b9b3a2" stroke-width=".6"`)}
    <polygon points="96,178 330,178 332,181 94,181" fill="#fff" opacity=".12"/>`;
  },
  speaker: () => `
    <ellipse cx="200" cy="230" rx="84" ry="9" fill="#2a3a2f" opacity=".3" filter="url(#blur)"/>
    <path d="M262 116c32 4 40 40 24 76" fill="none" stroke="#c0763f" stroke-width="7" stroke-linecap="round"/>
    <rect x="136" y="86" width="128" height="144" rx="40" fill="url(#spk)"/>
    <ellipse cx="200" cy="92" rx="62" ry="10" fill="#4a5d54"/>
    <rect x="148" y="108" width="104" height="104" rx="30" fill="url(#mesh)"/>
    <rect x="148" y="108" width="104" height="104" rx="30" fill="none" stroke="#0d1612" stroke-opacity=".5" stroke-width="2"/>
    <rect x="136" y="170" width="128" height="14" fill="#c0763f" opacity=".92"/>
    <circle cx="178" cy="92" r="4.5" fill="#d9dfd9"/><circle cx="200" cy="92" r="4.5" fill="#c0763f"/><circle cx="222" cy="92" r="4.5" fill="#d9dfd9"/>
    <path d="M142 112q4-18 24-20" fill="none" stroke="#fff" stroke-opacity=".16" stroke-width="3" stroke-linecap="round"/>`,
  bag: () => `
    <ellipse cx="200" cy="230" rx="92" ry="9" fill="#2a3a2f" opacity=".3" filter="url(#blur)"/>
    <path d="M168 94c0-30 64-30 64 0" fill="none" stroke="#8a6a42" stroke-width="9" stroke-linecap="round"/>
    <rect x="132" y="86" width="136" height="144" rx="46" fill="url(#canvas)"/>
    <path d="M132 130c0-30 18-44 68-44s68 14 68 44c-20 20-116 20-136 0z" fill="#7a8553"/>
    <rect x="188" y="124" width="24" height="26" rx="6" fill="#b98b57"/><circle cx="200" cy="138" r="3" fill="#6b4c28"/>
    <rect x="150" y="164" width="100" height="60" rx="22" fill="#5f6a40"/>
    <path d="M162 176h76" stroke="#d9d2b3" stroke-width="3" stroke-linecap="round" stroke-dasharray="2 6"/>
    <rect x="193" y="170" width="14" height="10" rx="4" fill="#b98b57"/>
    <path d="M140 100q6-8 20-10" fill="none" stroke="#fff" stroke-opacity=".18" stroke-width="3" stroke-linecap="round"/>`,
};

export function art(kind, tint = "#224d36") {
  const body = PRODUCTS[kind]?.();
  const id = `s${++uid}`;
  const defs = `<defs>
    <linearGradient id="${id}bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c3d5b1"/><stop offset=".75" stop-color="#e6eddb"/></linearGradient>
    <linearGradient id="${id}pl" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#eadfc8"/><stop offset="1" stop-color="#cdbf9f"/></linearGradient>
    <linearGradient id="${id}strap" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#34463c"/><stop offset=".5" stop-color="#4a5f52"/><stop offset="1" stop-color="#2c3b33"/></linearGradient>
    <linearGradient id="${id}case" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#d7ddd8"/><stop offset=".5" stop-color="#8f9a93"/><stop offset="1" stop-color="#c5ccc7"/></linearGradient>
    <linearGradient id="${id}kbplate" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#26332c"/><stop offset="1" stop-color="#3b4d43"/></linearGradient>
    <linearGradient id="${id}spk" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#2a3730"/><stop offset=".45" stop-color="#4b5f55"/><stop offset="1" stop-color="#222d27"/></linearGradient>
    <linearGradient id="${id}canvas" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#8d9a62"/><stop offset="1" stop-color="#6a7549"/></linearGradient>
    <pattern id="${id}mesh" width="6" height="6" patternUnits="userSpaceOnUse"><rect width="6" height="6" fill="#15201b"/><circle cx="3" cy="3" r="1.5" fill="#6f857a"/></pattern>
    <filter id="${id}blur" x="-20%" y="-50%" width="140%" height="200%"><feGaussianBlur stdDeviation="5"/></filter>
    <filter id="${id}leaf" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="7"/></filter>
  </defs>`;
  const fixed = (body ?? "").replace(/url\(#(blur|strap|case|kbplate|spk|canvas|mesh)\)/g, `url(#${id}$1)`);
  const scene = `<rect width="400" height="300" fill="url(#${id}bg)"/>
    <g filter="url(#${id}leaf)" fill="#6f9159" opacity=".38"><ellipse cx="330" cy="40" rx="46" ry="14" transform="rotate(35 330 40)"/><ellipse cx="365" cy="95" rx="40" ry="12" transform="rotate(-20 365 95)"/><ellipse cx="290" cy="20" rx="34" ry="10" transform="rotate(60 290 20)"/><ellipse cx="60" cy="30" rx="30" ry="9" transform="rotate(-30 60 30)"/></g>
    <rect x="0" y="222" width="400" height="78" fill="url(#${id}pl)"/>
    <rect x="0" y="222" width="400" height="3" fill="#fff" opacity=".35"/>
    <g fill="#a99a78" opacity=".35"><circle cx="40" cy="262" r="1.6"/><circle cx="96" cy="282" r="1.2"/><circle cx="150" cy="258" r="1.4"/><circle cx="260" cy="276" r="1.5"/><circle cx="318" cy="256" r="1.2"/><circle cx="372" cy="284" r="1.6"/><circle cx="210" cy="266" r="1"/></g>
    ${fixed}`;
  if (!body) return `<svg class="scene" viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice" role="img" aria-hidden="true">${defs.replace(/id="/g, 'id="x')}<rect width="400" height="300" fill="#e6eddb"/><circle cx="200" cy="140" r="52" fill="${tint}"/></svg>`;
  return `<svg class="scene" viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice" role="img" aria-hidden="true">${defs}${scene.replace(/url\(#(bg|pl)\)/g, `url(#${id}$1)`)}</svg>`;
}
export const monogram = (name) => String(name).trim().slice(0, 1).toUpperCase();
