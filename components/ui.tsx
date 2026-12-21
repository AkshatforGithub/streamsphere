"use client";
import Link from "next/link";
import { useState } from "react";
import { useToast } from "./toast";
import { label, pct } from "@/lib/format";
import { LockIcon } from "./icons";

const TONES: Record<string, string> = {
  good: "bg-good/15 text-good", warn: "bg-warn/15 text-warn", bad: "bg-bad/15 text-bad", accent: "bg-accent/15 text-accent-deep", grey: "bg-raised text-muted",
};
const STATUS_TONE: Record<string, keyof typeof TONES> = {
  published: "good", ready: "good", done: "good", active: "good", succeeded: "good", sent: "good", ok: "good",
  review: "warn", processing: "accent", uploaded: "accent", running: "accent", queued: "warn", pending: "warn", warn: "warn",
  failed: "bad", dead: "bad", expired: "bad", cancelled: "grey", critical: "bad", revoked: "bad",
  draft: "grey", archived: "grey", refunded: "grey", ended: "grey",
};

export function Badge({ s, children }: { s?: string; children?: React.ReactNode }) {
  const tone = TONES[STATUS_TONE[s ?? ""] ?? "grey"];
  return <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap ${tone}`}>{children ?? label(s ?? "")}</span>;
}

export const Loading = ({ text = "Loading" }: { text?: string }) => (
  <div className="py-10 text-center text-dim text-sm" role="status"><span className="inline-block h-4 w-4 mr-2 align-[-2px] rounded-full border-2 border-accent border-t-transparent animate-spin" />{text}…</div>
);
export const ErrorBox = ({ text, retry }: { text: string; retry?: () => void }) => (
  <div role="alert" className="card border-bad/40 p-4 text-sm text-bad flex items-center justify-between gap-3">
    <span>{text}</span>{retry && <button className="btn" onClick={retry}>Try again</button>}
  </div>
);
export const Empty = ({ title, hint, action }: { title: string; hint?: string; action?: React.ReactNode }) => (
  <div className="rounded-2xl border border-dashed border-line p-8 text-center">
    <p className="font-semibold">{title}</p>{hint && <p className="text-sm text-dim mt-1">{hint}</p>}{action && <div className="mt-4">{action}</div>}
  </div>
);

export function Section({ title, action, children }: { title: React.ReactNode; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="space-y-3 min-w-0">
      <div className="flex items-end justify-between gap-3"><h2 className="text-xl font-semibold">{title}</h2>{action}</div>
      {children}
    </section>
  );
}

export const Stat = ({ k, v, hint, tone }: { k: string; v: React.ReactNode; hint?: string; tone?: "bad" | "good" }) => (
  <div className="card p-4">
    <p className="text-sm text-dim">{k}</p>
    <p className={`text-3xl font-extrabold mt-1 ${tone === "bad" ? "text-bad" : tone === "good" ? "text-good" : ""}`}>{v}</p>
    {hint && <p className="text-xs text-dim mt-1">{hint}</p>}
  </div>
);

export const Progress = ({ pos, dur, thin }: { pos: number; dur: number; thin?: boolean }) => (
  <div className={`${thin ? "h-1" : "h-1.5"} rounded-full bg-raised`} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(dur ? (pos / dur) * 100 : 0)}>
    <div className={`${thin ? "h-1" : "h-1.5"} rounded-full bg-accent`} style={{ width: pct(pos, dur) }} />
  </div>
);

type PosterT = { id: string; name: string; color: string; ink: string; locked?: boolean; kind?: string; year?: number; genre?: string };

/** Flat colour artwork in the title's own colours. */
export function Poster({ t, tall, meta, progress, href }: { t: PosterT; tall?: boolean; meta?: React.ReactNode; progress?: { pos: number; dur: number }; href?: string }) {
  return (
    <Link href={href ?? `/title/${t.id}`} className="group flex flex-col gap-2 min-w-0">
      <div className={`relative rounded-xl overflow-hidden flex items-end p-3 ${tall ? "aspect-[2/3]" : "aspect-video"} transition group-hover:brightness-110`} style={{ background: t.color, color: t.ink }}>
        <svg aria-hidden="true" viewBox="0 0 100 60" preserveAspectRatio="none" className="absolute inset-0 h-full w-full opacity-25">
          <circle cx="78" cy="18" r="14" fill={t.ink} /><path d="M0 46 Q30 30 55 42 T100 38 V60 H0z" fill={t.ink} />
        </svg>
        <span className="relative font-extrabold text-lg leading-tight line-clamp-2">{t.name}</span>
        {t.locked && <span className="absolute top-2 right-2 inline-flex items-center gap-1 rounded-md bg-bg/90 text-ink text-xs font-semibold px-2 py-1"><LockIcon className="h-3 w-3" />Premium</span>}
      </div>
      {progress && <Progress pos={progress.pos} dur={progress.dur} thin />}
      {meta && <div className="text-[13px] text-dim truncate">{meta}</div>}
    </Link>
  );
}

/** Runs an action with a busy state and a toast for the outcome. */
export function useAction() {
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const run = async (id: string, fn: () => Promise<unknown>, ok?: string) => {
    setBusy(id);
    try { await fn(); if (ok) toast(ok); return true; }
    catch (e) { toast((e as Error).message, "error"); return false; }
    finally { setBusy(null); }
  };
  return { busy, run };
}

export function Dialog({ title, open, onClose, children }: { title: string; open: boolean; onClose: () => void; children: React.ReactNode }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-40 flex items-end sm:items-center justify-center bg-black/60 p-0 sm:p-4" onClick={onClose} onKeyDown={(e) => e.key === "Escape" && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={title} className="w-full sm:max-w-md bg-surface border border-line rounded-t-2xl sm:rounded-2xl p-5 shadow-xl max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-bold">{title}</h3>
          <button className="text-dim hover:text-ink text-2xl leading-none px-2" onClick={onClose} aria-label="Close">×</button>
        </div>
        {children}
      </div>
    </div>
  );
}

export const Table = ({ children }: { children: React.ReactNode }) => (
  <div className="card overflow-x-auto"><table className="w-full text-sm">{children}</table></div>
);
export const Th = ({ children, right }: { children?: React.ReactNode; right?: boolean }) => <th className={`px-4 py-2.5 font-semibold text-dim ${right ? "text-right" : "text-left"} whitespace-nowrap`}>{children}</th>;
export const Td = ({ children, right, className = "" }: { children?: React.ReactNode; right?: boolean; className?: string }) => <td className={`px-4 py-3 border-t border-line ${right ? "text-right" : ""} ${className}`}>{children}</td>;
