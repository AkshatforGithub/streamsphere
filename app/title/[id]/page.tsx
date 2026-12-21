"use client";
import Link from "next/link";
import { use } from "react";
import { Shell } from "@/components/shell";
import { AddToPlaylist } from "@/components/add-to-playlist";
import { CheckIcon, LockIcon, PlayIcon } from "@/components/icons";
import { Badge, ErrorBox, Loading, Progress } from "@/components/ui";
import { useData } from "@/lib/api";
import type { TitleDetail } from "@/lib/client-types";
import { clock, label } from "@/lib/format";
import { useDemoUser } from "@/lib/session";

export default function TitlePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const user = useDemoUser();
  const viewer = user?.role === "viewer";
  const { data: t, error, loading, reload } = useData<TitleDetail>(`/api/titles/${id}`);
  const next = t?.episodes.find((e) => !e.completed) ?? t?.episodes[0];
  const blocked = viewer && t ? (t.plan_tier === 0 ? "renew" : t.locked ? "upgrade" : null) : null;

  return (
    <Shell>
      {error ? <ErrorBox text={error} retry={reload} /> : loading || !t ? <Loading /> : (
        <div className="space-y-10">
          <section className="grid md:grid-cols-[minmax(0,1fr)_minmax(0,460px)] gap-8 items-center">
            <div className="space-y-4">
              <p className="text-sm text-muted flex flex-wrap items-center gap-2">
                {label(t.genre)} · {t.year} · {t.kind === "series" ? `${t.episodes.length} episodes` : "Film"}
                {t.tier_required > 1 && <span className="inline-flex items-center gap-1 rounded-md bg-raised px-2 py-0.5 text-xs font-semibold"><LockIcon className="h-3 w-3" />Premium</span>}
                {t.status !== "published" && <Badge s={t.status} />}
              </p>
              <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight leading-[1.02]">{t.name}</h1>
              <p className="text-[17px] text-muted max-w-xl">{t.synopsis}</p>
              {t.tags.length > 0 && <p className="flex flex-wrap gap-2">{t.tags.map((g) => <span key={g} className="rounded-full border border-line px-3 py-1 text-xs text-muted">{g}</span>)}</p>}
              {viewer && (
                <div className="flex flex-wrap gap-3 pt-2">
                  {blocked ? (
                    <Link href="/account" className="btn btn-primary !px-6 !py-3"><LockIcon className="h-4 w-4" />{blocked === "renew" ? "Renew your plan to watch" : "Upgrade to Premium to watch"}</Link>
                  ) : next && next.asset_status === "ready" ? (
                    <Link href={`/watch/${next.id}`} className="btn btn-primary !px-6 !py-3"><PlayIcon className="h-4 w-4" />{next.position_s ? "Resume" : "Play"}{t.kind === "series" ? ` ${next.name}` : ""}</Link>
                  ) : null}
                  <AddToPlaylist titleId={t.id} className="btn !py-3" />
                </div>
              )}
            </div>
            <div className="rounded-2xl overflow-hidden aspect-video" style={{ background: t.color }} aria-hidden="true">
              <svg viewBox="0 0 460 260" className="h-full w-full" preserveAspectRatio="xMidYMid slice">
                <rect width="460" height="260" fill={t.color} />
                <circle cx="330" cy="90" r="56" fill={t.ink} opacity="0.22" />
                <path d="M0 180 Q120 130 230 170 T460 160 V260 H0z" fill={t.ink} opacity="0.2" />
                <path d="M0 220 Q150 180 280 210 T460 205 V260 H0z" fill={t.ink} opacity="0.32" />
              </svg>
            </div>
          </section>

          <section>
            <h2 className="text-xl font-semibold">{t.kind === "series" ? "Episodes" : "Feature"}</h2>
            <ol className="mt-4 divide-y divide-line card">
              {t.episodes.map((e) => {
                const playable = viewer && !blocked && e.asset_status === "ready";
                const inner = (
                  <>
                    <span className="h-10 w-10 shrink-0 rounded-full bg-raised grid place-items-center text-accent">
                      {e.completed ? <CheckIcon className="h-4 w-4" /> : <PlayIcon className="h-4 w-4" />}
                    </span>
                    <span className="flex-1 min-w-0">
                      <span className="block font-semibold">{t.kind === "series" ? `${e.number}. ${e.name}` : t.name}</span>
                      <span className="block text-[13px] text-dim">
                        {e.duration_s ? clock(e.duration_s) : "No video yet"}
                        {e.completed ? " · Watched" : e.position_s ? ` · ${clock(e.position_s)} watched` : ""}
                      </span>
                      {!!e.position_s && !e.completed && e.duration_s && <span className="block mt-2 max-w-xs"><Progress pos={e.position_s} dur={e.duration_s} thin /></span>}
                    </span>
                    {!viewer && <Badge s={e.asset_status ?? "draft"}>{e.asset_status ? label(e.asset_status) : "No video"}</Badge>}
                  </>
                );
                return (
                  <li key={e.id}>
                    {playable ? <Link href={`/watch/${e.id}`} className="flex items-center gap-4 p-4 hover:bg-raised/50">{inner}</Link> : <div className="flex items-center gap-4 p-4 opacity-90">{inner}</div>}
                  </li>
                );
              })}
            </ol>
          </section>
        </div>
      )}
    </Shell>
  );
}
