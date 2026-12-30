import { useEffect, useState, type CSSProperties } from 'react';

const at = (d: number) => ({ '--d': `${d}s` }) as CSSProperties;
/** A drafting-sheet drawing of a small app. With `busy` it keeps redrawing. */
export function Blueprint({ busy, className = '' }: { busy?: boolean; className?: string }) {
  // Start a fresh drawing each time the last one has faded.
  const [n, setN] = useState(0); useEffect(() => { if (!busy) return; const t = setInterval(() => setN(x => x + 1), 7300); return () => clearInterval(t); }, [busy]);
  const L = ({ d, t, w = 1.5 }: { d: string; t: number; w?: number }) => <path d={d} pathLength={1} strokeWidth={w} className="draw" style={at(t)} />;
  return (
    <svg key={`${busy ?? false}${n}`} viewBox="0 0 480 340" fill="none" stroke="#fff" strokeLinecap="round" strokeLinejoin="round" aria-hidden className={`${busy ? 'loop' : ''} ${className}`}>
      <L t={0} w={2.5} d="M46 36H434a8 8 0 0 1 8 8V288a8 8 0 0 1-8 8H46a8 8 0 0 1-8-8V44a8 8 0 0 1 8-8Z" />
      <L t={0.5} d="M38 66H442" /><L t={0.7} d="M136 66V296" />
      <g opacity=".75"><L t={0.6} d="M54 51h52" w={4} /><L t={1} d="M54 90h58" /><L t={1.1} d="M54 112h44" /><L t={1.2} d="M54 134h52" /><L t={1.3} d="M54 156h38" /></g>
      <L t={1.5} d="M158 88h78v48h-78Z" /><L t={1.7} d="M248 88h78v48h-78Z" /><L t={1.9} d="M338 88h82v48h-82Z" />
      <g opacity=".75"><L t={1.9} d="M170 120l12-10 12 5 18-14" /><L t={2.1} d="M262 122v-8M276 122v-16M290 122v-11M304 122v-20" w={4} /><L t={2.3} d="M354 112h40M354 122h26" /></g>
      <L t={2.5} d="M158 156h262v116H158Z" />
      <g opacity=".6"><L t={2.7} d="M158 180h262" /><L t={2.85} d="M158 211h262" /><L t={3} d="M158 242h262" /></g>
      <g opacity=".75"><L t={2.9} d="M172 168h40M250 168h34" /><L t={3.1} d="M172 196h58M250 196h42" /><L t={3.3} d="M172 227h46M250 227h50" /><L t={3.5} d="M172 257h62M250 257h30" /></g>
      <rect className="ink" style={at(3.9)} x="352" y="187" width="54" height="17" rx="4" fill="#ffb61e" stroke="none" />
      <g opacity=".5"><L t={0.9} d="M38 316H442M38 311v10M442 311v10" /><L t={1.1} d="M20 36V296M15 36h10M15 296h10" /></g>
    </svg>
  );
}
