/** Deterministic poster-frame thumbnail: the title's colours, a frame marker and the timestamp. */
export function thumbnailSvg(name: string, color: string, ink: string, atS: number, durationS: number) {
  const pct = durationS > 0 ? Math.min(1, atS / durationS) : 0;
  const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const mm = String(Math.floor(atS / 60)).padStart(2, "0");
  const ss = String(Math.floor(atS % 60)).padStart(2, "0");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180" viewBox="0 0 320 180">
<rect width="320" height="180" fill="${color}"/>
<circle cx="${40 + pct * 240}" cy="70" r="34" fill="${ink}" opacity="0.18"/>
<text x="16" y="150" font-family="Arial, sans-serif" font-size="20" font-weight="700" fill="${ink}">${esc(name)}</text>
<rect x="16" y="162" width="288" height="4" fill="${ink}" opacity="0.25"/>
<rect x="16" y="162" width="${Math.round(288 * pct)}" height="4" fill="${ink}"/>
<text x="304" y="28" text-anchor="end" font-family="Arial, sans-serif" font-size="14" fill="${ink}">${mm}:${ss}</text>
</svg>`;
}
