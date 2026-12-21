"use client";
import Link from "next/link";
import { Shell } from "@/components/shell";
import { AddToPlaylist } from "@/components/add-to-playlist";
import { PlayIcon } from "@/components/icons";
import { ErrorBox, Loading, Poster, Progress } from "@/components/ui";
import { useData } from "@/lib/api";
import type { Home } from "@/lib/client-types";
import { clock, label } from "@/lib/format";

export default function HomePage() {
  const { data, error, loading, reload } = useData<Home>("/api/home");
  return (
    <Shell roles={["viewer"]}>
      {error ? <ErrorBox text={error} retry={reload} /> : loading || !data ? <Loading /> : (
        <div className="space-y-10">
          {data.plan_tier === 0 && (
            <div className="card p-4 flex flex-wrap items-center justify-between gap-3 border-accent/50">
              <p><span className="font-semibold">Your plan has ended.</span> <span className="text-muted">You can still browse; renew to keep watching.</span></p>
              <Link href="/account" className="btn btn-primary">Renew plan</Link>
            </div>
          )}
          {data.hero && <Hero h={data.hero} />}
          {data.continue_watching.length > 0 && (
            <Row title="Continue watching">
              {data.continue_watching.slice(0, 5).map((c) => (
                <Poster key={c.title_id} t={{ id: c.title_id, name: c.name, color: c.color, ink: c.ink, locked: c.locked }} href={`/watch/${c.episode_id}`}
                  progress={{ pos: c.position_s, dur: c.duration_s }} meta={`${c.kind === "series" ? c.episode + " · " : ""}${clock(c.duration_s - c.position_s)} left`} />
              ))}
            </Row>
          )}
          <Row title={data.recommendations.strategy === "personal" ? "Picked for you" : "Popular this week"}
            note={data.recommendations.strategy === "personal" ? "Ranked from what you have watched" : "Watch something to get personal picks"}>
            {data.recommendations.items.slice(0, 5).map((r) => <Poster key={r.id} t={r} meta={r.reason} />)}
          </Row>
        </div>
      )}
    </Shell>
  );
}

function Row({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="text-xl font-semibold">{title}{note && <span className="text-sm font-normal text-dim ml-2">· {note}</span>}</h2>
      <div className="mt-4 grid grid-flow-col auto-cols-[minmax(200px,1fr)] sm:auto-cols-auto sm:grid-flow-row sm:grid-cols-3 lg:grid-cols-5 gap-4 overflow-x-auto sm:overflow-visible pb-2 snap-x">
        {children}
      </div>
    </section>
  );
}

function Hero({ h }: { h: NonNullable<Home["hero"]> }) {
  const resume = h.mode === "resume";
  return (
    <section className="grid md:grid-cols-[1fr_minmax(0,560px)] gap-8 items-center">
      <div className="space-y-4 order-2 md:order-1">
        <p className="text-sm text-muted">{label(h.genre ?? "")} · {h.year} · {h.kind === "series" ? "Series" : "Film"}</p>
        <h1 className="text-4xl sm:text-6xl font-extrabold tracking-tight leading-[1.02]">{h.name}</h1>
        <p className="text-[17px] text-muted max-w-md">{h.synopsis}</p>
        {resume && h.duration_s ? (
          <div className="max-w-sm space-y-2">
            <Progress pos={h.position_s ?? 0} dur={h.duration_s} />
            <p className="text-[13px] text-dim">{h.kind === "series" ? `${h.episode} · ` : ""}{clock(h.position_s)} of {clock(h.duration_s)}{h.device ? ` · last on ${h.device}` : ""}</p>
          </div>
        ) : h.reason ? <p className="text-[13px] text-dim">{h.reason}</p> : null}
        <div className="flex flex-wrap gap-3 pt-1">
          <Link href={resume ? `/watch/${h.episode_id}` : `/title/${h.title_id}`} className="btn btn-primary !px-6 !py-3 text-base"><PlayIcon className="h-4 w-4" />{resume ? "Resume" : "Play"}</Link>
          <AddToPlaylist titleId={h.title_id} className="btn !py-3" />
        </div>
      </div>
      <Link href={`/title/${h.title_id}`} className="order-1 md:order-2 block rounded-2xl overflow-hidden aspect-[16/10]" style={{ background: h.color }} aria-label={h.name}>
        <svg viewBox="0 0 560 350" className="h-full w-full" aria-hidden="true" preserveAspectRatio="xMidYMid slice">
          <rect width="560" height="350" fill={h.color} />
          <circle cx="400" cy="120" r="70" fill={h.ink} opacity="0.22" />
          <path d="M0 240 Q140 180 280 230 T560 210 V350 H0z" fill={h.ink} opacity="0.18" />
          <path d="M0 290 Q180 240 340 280 T560 270 V350 H0z" fill={h.ink} opacity="0.3" />
          <text x="32" y="318" fill={h.ink} fontSize="34" fontWeight="800">{h.name}</text>
        </svg>
      </Link>
    </section>
  );
}
