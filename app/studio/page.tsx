"use client";
import Link from "next/link";
import { Art } from "@/components/art";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Shell } from "@/components/shell";
import { PlusIcon } from "@/components/icons";
import { Badge, Dialog, ErrorBox, Loading, Table, Td, Th, useAction } from "@/components/ui";
import { post, useData } from "@/lib/api";
import type { TitleCard } from "@/lib/client-types";
import { label } from "@/lib/format";

const GENRES = ["documentary", "drama", "family", "thriller", "food", "music"];
const COLORS = [["#3b5bdb", "#f4efe9"], ["#e8d44d", "#121014"], ["#2f9e8f", "#f4efe9"], ["#d9480f", "#f4efe9"], ["#c2255c", "#f4efe9"], ["#a5d8ff", "#121014"]];

export default function Studio() {
  const router = useRouter();
  const [status, setStatus] = useState("");
  const { data, error, loading, reload } = useData<{ items: TitleCard[]; total: number }>(`/api/titles?limit=50${status ? `&status=${status}` : ""}`);
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ name: "", kind: "series", genre: "drama", year: "2026", synopsis: "", tier_required: "1", color: 0 });
  const { busy, run } = useAction();
  const create = () => run("create", async () => {
    const r = await post<{ id: string }>("/api/titles", { name: f.name, kind: f.kind, genre: f.genre, year: Number(f.year), synopsis: f.synopsis, tier_required: Number(f.tier_required), color: COLORS[f.color][0], ink: COLORS[f.color][1] });
    router.push(`/studio/${r.id}`);
  }, "Draft created");

  return (
    <Shell roles={["editor", "admin"]}>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-4xl font-extrabold tracking-tight">Studio</h1>
          <p className="text-muted mt-1">Create titles, upload video and publish when every episode is ready.</p>
        </div>
        <button className="btn btn-primary" onClick={() => setOpen(true)}><PlusIcon className="h-4 w-4" />New title</button>
      </div>
      <div className="flex flex-wrap gap-2 mt-6" role="group" aria-label="Status">
        {["", "draft", "review", "published", "archived"].map((s) => (
          <button key={s || "all"} aria-pressed={status === s} onClick={() => setStatus(s)} className={`rounded-full px-4 py-2 text-sm font-semibold min-h-10 ${status === s ? "bg-ink text-bg" : "bg-raised text-muted hover:text-ink"}`}>{s ? label(s) : "All"}</button>
        ))}
      </div>
      <div className="mt-4">
        {error ? <ErrorBox text={error} retry={reload} /> : loading || !data ? <Loading /> : (
          <Table>
            <thead><tr><Th>Title</Th><Th>Genre</Th><Th>Episodes</Th><Th>Plan</Th><Th>Status</Th></tr></thead>
            <tbody>
              {data.items.map((t) => (
                <tr key={t.id} className="hover:bg-raised/40">
                  <Td><Link href={`/studio/${t.id}`} className="flex items-center gap-3 font-semibold"><span className="relative h-8 w-12 rounded overflow-hidden shrink-0" style={{ background: t.color }} aria-hidden="true"><Art image={t.image} color={t.color} ink={t.ink} sizes="48px" shade="none" /></span>{t.name}</Link></Td>
                  <Td>{label(t.genre)} · {t.year}</Td>
                  <Td>{t.kind === "film" ? "Film" : t.episode_count}</Td>
                  <Td>{t.tier_required > 1 ? "Premium" : "Basic"}</Td>
                  <Td><Badge s={t.status} /></Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </div>

      <Dialog title="New title" open={open} onClose={() => setOpen(false)}>
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void create(); }}>
          <div><label className="label" htmlFor="t-name">Name</label><input id="t-name" className="field" required maxLength={120} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="label" htmlFor="t-kind">Kind</label><select id="t-kind" className="field" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}><option value="series">Series</option><option value="film">Film</option></select></div>
            <div><label className="label" htmlFor="t-genre">Genre</label><select id="t-genre" className="field" value={f.genre} onChange={(e) => setF({ ...f, genre: e.target.value })}>{GENRES.map((g) => <option key={g} value={g}>{label(g)}</option>)}</select></div>
            <div><label className="label" htmlFor="t-year">Year</label><input id="t-year" className="field" inputMode="numeric" value={f.year} onChange={(e) => setF({ ...f, year: e.target.value.replace(/\D/g, "").slice(0, 4) })} /></div>
            <div><label className="label" htmlFor="t-tier">Plan</label><select id="t-tier" className="field" value={f.tier_required} onChange={(e) => setF({ ...f, tier_required: e.target.value })}><option value="1">Basic and up</option><option value="2">Premium only</option></select></div>
          </div>
          <div><label className="label" htmlFor="t-syn">Synopsis</label><textarea id="t-syn" className="field" rows={3} maxLength={600} value={f.synopsis} onChange={(e) => setF({ ...f, synopsis: e.target.value })} /></div>
          <fieldset><legend className="label">Artwork colour</legend>
            <div className="flex gap-2">{COLORS.map(([c], i) => <button type="button" key={c} aria-label={`Colour ${i + 1}`} aria-pressed={f.color === i} onClick={() => setF({ ...f, color: i })} className={`h-10 w-10 rounded-lg ${f.color === i ? "ring-2 ring-accent ring-offset-2 ring-offset-surface" : ""}`} style={{ background: c }} />)}</div>
          </fieldset>
          <button className="btn btn-primary w-full" disabled={!f.name.trim() || busy === "create"}>Create draft</button>
        </form>
      </Dialog>
    </Shell>
  );
}
