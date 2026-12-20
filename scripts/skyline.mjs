// Draws the last year of GitHub contributions as a city at night: one building per week,
// one window per day. Lit windows are days with commits; busier weeks grow taller.
// Usage: node skyline.mjs <out.svg> [fixture.json]   (no fixture: GraphQL with GITHUB_TOKEN)
import { writeFileSync, readFileSync } from 'node:fs';

const LOGIN = process.env.GH_LOGIN || 'DaStranger06';
const [out, fixture] = process.argv.slice(2);

async function fetchDays() {
  if (fixture) return JSON.parse(readFileSync(fixture, 'utf8'));
  const query = `query($login:String!){user(login:$login){contributionsCollection{contributionCalendar{
    weeks{contributionDays{date contributionCount}}}}}}`;
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { Authorization: `bearer ${process.env.GITHUB_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, variables: { login: LOGIN } }),
  });
  const json = await res.json();
  if (!res.ok || json.errors) throw new Error(`GitHub API: ${res.status} ${JSON.stringify(json.errors || json)}`);
  return json.data.user.contributionsCollection.contributionCalendar.weeks
    .flatMap(w => w.contributionDays).map(d => ({ date: d.date, count: d.contributionCount }));
}

// Seeded random, so the skyline keeps its shape from one day to the next.
const rand = seed => () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);

function moonPhase(date) {
  const synodic = 29.530588853, newMoon = Date.UTC(2000, 0, 6, 18, 14);
  return (((date - newMoon) / 864e5 / synodic) % 1 + 1) % 1; // 0 new, .5 full
}

function moonPath(cx, cy, r, phase) {
  // Lit limb is a half circle; the terminator is a half ellipse whose width follows the phase.
  const waxing = phase < .5, k = Math.cos(phase * 2 * Math.PI), rx = Math.abs(k) * r;
  const top = `${cx} ${cy - r}`, bot = `${cx} ${cy + r}`;
  const limbSweep = waxing ? 1 : 0;
  const termSweep = (waxing ? k > 0 : k < 0) ? 0 : 1;
  return `M${top}A${r} ${r} 0 0 ${limbSweep} ${bot}A${rx.toFixed(2)} ${r} 0 0 ${termSweep} ${top}Z`;
}

export function draw(days, now = new Date()) {
  days = [...days].sort((a, b) => a.date.localeCompare(b.date));
  const total = days.reduce((s, d) => s + d.count, 0);
  const active = days.filter(d => d.count > 0).length;
  const nonzero = days.map(d => d.count).filter(Boolean).sort((a, b) => a - b);
  const q = p => nonzero[Math.floor(p * (nonzero.length - 1))] ?? 1;
  const level = c => !c ? 0 : c <= q(.25) ? 1 : c <= q(.5) ? 2 : c <= q(.75) ? 3 : 4;

  // Group into Sunday-start weeks, like GitHub's own grid.
  const weeks = [];
  for (const d of days) {
    const dow = new Date(d.date + 'T00:00:00Z').getUTCDay();
    if (!weeks.length || dow === 0) weeks.push(Array(7).fill(null));
    weeks.at(-1)[dow] = d;
  }

  const W = 1000, H = 330, ground = 288, left = 44, pitch = (W - 2 * left) / weeks.length;
  const bw = Math.min(14, pitch - 3), win = 6, gap = 3, floor = win + gap;
  const maxWeek = Math.max(1, ...weeks.map(w => w.reduce((s, d) => s + (d?.count || 0), 0)));
  const r = rand(2026);
  const lit = ['#2a3358', '#8a6a3c', '#c98f3f', '#eeb258', '#fff1cf'];

  let stars = '';
  for (let i = 0; i < 70; i++) {
    const x = r() * W, y = 14 + r() * 150, s = r() < .15 ? 1.3 : .7;
    stars += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${s}" class="st" style="animation-delay:${(r() * 6).toFixed(1)}s"/>`;
  }

  let city = '', labels = '', lastMonth = -1, windows = 0, busiest = { x: 0, y: H };
  weeks.forEach((w, i) => {
    const x = left + i * pitch + (pitch - bw) / 2;
    const sum = w.reduce((s, d) => s + (d?.count || 0), 0);
    const extra = 1 + Math.floor(r() * 6) + Math.round(Math.sqrt(sum / maxWeek) * 10);
    const h = 7 * floor + extra * floor + gap;
    const top = ground - h;
    const shade = r() < .5 ? '#151b33' : '#11172c';
    city += `<rect x="${x.toFixed(1)}" y="${top.toFixed(1)}" width="${bw.toFixed(1)}" height="${h}" fill="${shade}"/>`;
    const wx = (x + (bw - win) / 2).toFixed(1);
    // Day windows: Sunday at the bottom, Saturday on top.
    w.forEach((d, dow) => {
      if (!d) return;
      const y = ground - (dow + 1) * floor;
      const l = level(d.count);
      const tip = `<title>${d.date}: ${d.count} contribution${d.count === 1 ? '' : 's'}</title>`;
      const cls = l ? `w l${l}` : 'w';
      const delay = l ? ` style="animation-delay:${(.4 + i * .035 + dow * .02).toFixed(2)}s"` : '';
      city += `<rect x="${wx}" y="${y}" width="${win}" height="${win}" rx="1" fill="${lit[l]}" class="${cls}"${delay}>${tip}</rect>`;
      windows++;
    });
    // Upper floors only show how busy the week was, so they stay dark.
    for (let f = 7; f < 7 + extra - 1; f++) {
      city += `<rect x="${wx}" y="${ground - (f + 1) * floor}" width="${win}" height="${win}" rx="1" fill="#1e2647"/>`;
    }
    const roof = r();
    if (roof < .18) city += `<line x1="${(x + bw / 2).toFixed(1)}" y1="${top}" x2="${(x + bw / 2).toFixed(1)}" y2="${top - 12}" stroke="#151b33" stroke-width="1.5"/>`;
    else if (roof < .3) city += `<rect x="${(x + 2).toFixed(1)}" y="${top - 6}" width="${(bw - 4).toFixed(1)}" height="6" rx="2" fill="#151b33"/>`;
    if (sum === maxWeek && sum > 0) busiest = { x: x + bw / 2, y: top - 14 };
    const m = new Date(w.find(Boolean).date + 'T00:00:00Z').getUTCMonth();
    if (i === 0) lastMonth = m; // the first, partial month gets no label
    if (m !== lastMonth && i > 0 && i < weeks.length - 1) {
      labels += `<text x="${x.toFixed(1)}" y="${ground + 20}" class="mo">${'JFMAMJJASOND'[m]}</text>`;
      lastMonth = m;
    }
  });

  const today = days.at(-1);
  const ph = moonPhase(now);
  const beacon = busiest.y < H
    ? `<line x1="${busiest.x.toFixed(1)}" y1="${busiest.y + 14}" x2="${busiest.x.toFixed(1)}" y2="${busiest.y}" stroke="#151b33" stroke-width="1.5"/><circle cx="${busiest.x.toFixed(1)}" cy="${busiest.y}" r="2.4" class="beacon"><title>Busiest week</title></circle>`
    : '';

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-labelledby="t d">
<title id="t">Sazzad's last year on GitHub, drawn as a city at night</title>
<desc id="d">${total} contributions on ${active} days. Each building is a week and each lit window is a day with commits.</desc>
<style>
.st{fill:#f6ecd6;animation:tw 5s ease-in-out infinite}
@keyframes tw{50%{opacity:.25}}
.w.l1,.w.l2,.w.l3,.w.l4{animation:on .5s ease-out both}
@keyframes on{from{fill:#2a3358}}
.l4{filter:drop-shadow(0 0 3px #ffcf7a)}
.beacon{fill:#ef4a2f;animation:bl 1.6s steps(1) infinite}
@keyframes bl{50%{opacity:.15}}
.shoot{stroke:#fff6e2;stroke-width:1.4;stroke-linecap:round;stroke-dasharray:60 900;stroke-dashoffset:60;animation:sh 9s 3s linear infinite}
@keyframes sh{0%{stroke-dashoffset:60}8%,100%{stroke-dashoffset:-900}}
text{font-family:Georgia,'Times New Roman',serif;fill:#f1e6cf}
.mo{font:10px ui-monospace,Menlo,Consolas,monospace;fill:#7f88b0;letter-spacing:.5px}
.sm{font:12px ui-monospace,Menlo,Consolas,monospace;fill:#9aa3c7}
@media (prefers-reduced-motion:reduce){*{animation:none!important}}
</style>
<defs>
<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0d1226"/><stop offset=".7" stop-color="#1d2650"/><stop offset="1" stop-color="#2a3566"/></linearGradient>
<radialGradient id="glow"><stop offset="0" stop-color="#f6ecd6" stop-opacity=".35"/><stop offset="1" stop-color="#f6ecd6" stop-opacity="0"/></radialGradient>
<clipPath id="card"><rect width="${W}" height="${H}" rx="14"/></clipPath>
</defs>
<g clip-path="url(#card)">
<rect width="${W}" height="${H}" fill="url(#sky)"/>
${stars}
<line x1="980" y1="20" x2="1880" y2="320" class="shoot" transform="translate(-920 0)"/>
<circle cx="880" cy="70" r="46" fill="url(#glow)"/>
<circle cx="880" cy="70" r="20" fill="#2a3358"/>
<path d="${moonPath(880, 70, 20, ph)}" fill="#f6ecd6"><title>Tonight's moon</title></path>
<path d="M0 ${ground - 40} C 160 ${ground - 90}, 300 ${ground - 60}, 430 ${ground - 75} S 700 ${ground - 100}, 1000 ${ground - 55} V ${H} H 0Z" fill="#232d5a" opacity=".7"/>
${city}
${beacon}
<rect y="${ground}" width="${W}" height="${H - ground}" fill="#0b0f20"/>
${labels}
<text x="${left}" y="46" font-size="26">${total.toLocaleString('en-GB')} contributions in the last year</text>
<text x="${left}" y="70" class="sm">every lit window is a day I shipped code · busier weeks build taller · updated ${today.date}</text>
</g>
</svg>`;
  return { svg, windows, total, active };
}

if (out) {
  const days = await fetchDays();
  const { svg, windows, total, active } = draw(days);
  if (windows !== days.length || days.length < 300) throw new Error(`unexpected calendar shape: ${windows} windows for ${days.length} days`);
  writeFileSync(out, svg);
  console.log(`${out}: ${total} contributions, ${active} active days, ${days.length} windows, ${(svg.length / 1024).toFixed(0)} KB`);
}
