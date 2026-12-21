"use client";
import { useState } from "react";
import { Shell } from "@/components/shell";
import { SearchIcon } from "@/components/icons";
import { Badge, Empty, ErrorBox, Loading, Poster } from "@/components/ui";
import { useData } from "@/lib/api";
import type { TitleCard } from "@/lib/client-types";
import { label } from "@/lib/format";
import { useDemoUser } from "@/lib/session";

type Page = { items: TitleCard[]; total: number; page: number; limit: number; genres: string[] };

export default function Browse() {
  const user = useDemoUser();
  const staff = !!user && user.role !== "viewer";
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  const [genre, setGenre] = useState("");
  const [page, setPage] = useState(1);
  const qs = new URLSearchParams({ ...(q && { q }), ...(genre && { genre }), page: String(page), limit: "18" }).toString();
  const { data, error, loading, reload } = useData<Page>(`/api/titles?${qs}`);
  const pages = data ? Math.max(1, Math.ceil(data.total / data.limit)) : 1;

  return (
    <Shell>
      <h1 className="text-4xl font-extrabold tracking-tight">{staff ? "Catalog" : "Browse"}</h1>
      <div className="mt-5 flex flex-wrap items-center gap-3">
        <form className="flex-1 min-w-[240px] max-w-md" onSubmit={(e) => { e.preventDefault(); setQ(text.trim()); setPage(1); }} role="search">
          <label className="relative block">
            <span className="sr-only">Search titles</span>
            <SearchIcon className="h-4 w-4 absolute left-4 top-1/2 -translate-y-1/2 text-dim" />
            <input className="field !rounded-full !pl-10" placeholder="Search titles, tags or stories" value={text} onChange={(e) => setText(e.target.value)} />
          </label>
        </form>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Genre">
          {["", ...(data?.genres ?? [])].map((g) => (
            <button key={g || "all"} aria-pressed={genre === g} onClick={() => { setGenre(g); setPage(1); }}
              className={`rounded-full px-4 py-2 text-sm font-semibold min-h-10 ${genre === g ? "bg-ink text-bg" : "bg-raised text-muted hover:text-ink"}`}>{g ? label(g) : "All"}</button>
          ))}
        </div>
      </div>
      <p className="text-sm text-dim mt-4" aria-live="polite">{data ? `${data.total} title${data.total === 1 ? "" : "s"}${q ? ` for “${q}”` : ""}` : " "}</p>
      <div className="mt-4">
        {error ? <ErrorBox text={error} retry={reload} /> : loading ? <Loading /> : !data?.items.length ? (
          <Empty title="Nothing matches" hint="Try another word or genre." />
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
            {data.items.map((t) => (
              <Poster key={t.id} t={t} tall meta={<span className="flex items-center gap-2">{staff && t.status !== "published" && <Badge s={t.status} />}{label(t.genre)} · {t.year} · {t.kind === "series" ? `${t.episode_count} eps` : "Film"}</span>} />
            ))}
          </div>
        )}
      </div>
      {pages > 1 && (
        <div className="flex items-center justify-center gap-3 mt-8">
          <button className="btn" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
          <span className="text-sm text-dim">Page {page} of {pages}</span>
          <button className="btn" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</button>
        </div>
      )}
    </Shell>
  );
}
