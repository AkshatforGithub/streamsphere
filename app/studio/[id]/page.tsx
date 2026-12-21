"use client";
import Link from "next/link";
import { use, useState } from "react";
import { Shell } from "@/components/shell";
import { Badge, ErrorBox, Loading, Section, useAction } from "@/components/ui";
import { patch, post, postForm, useData } from "@/lib/api";
import type { TitleDetail } from "@/lib/client-types";
import { clock, label } from "@/lib/format";

const NEXT: Record<string, { to: string; text: string; primary?: boolean }[]> = {
  draft: [{ to: "review", text: "Send to review", primary: true }],
  review: [{ to: "published", text: "Publish", primary: true }, { to: "draft", text: "Back to draft" }],
  published: [{ to: "archived", text: "Archive" }],
  archived: [{ to: "draft", text: "Reopen as draft" }],
};

export default function StudioTitle({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data: t, error, loading, reload } = useData<TitleDetail>(`/api/titles/${id}`);
  const { busy, run } = useAction();
  const [edit, setEdit] = useState<{ name: string; synopsis: string; tags: string } | null>(null);
  const [ep, setEp] = useState("");
  const form = edit ?? (t ? { name: t.name, synopsis: t.synopsis, tags: t.tags.join(", ") } : null);

  const save = () => run("save", () => patch(`/api/titles/${id}`, { version: t!.version, name: form!.name, synopsis: form!.synopsis, tags: form!.tags.split(",").map((s) => s.trim()).filter(Boolean) }), "Saved")
    .then((ok) => { if (ok) setEdit(null); void reload(); });
  const upload = (episodeId: string, file: File) => {
    const fd = new FormData();
    fd.set("file", file);
    return run(`up-${episodeId}`, async () => {
      const r = await postForm<{ duplicate: boolean }>(`/api/episodes/${episodeId}/upload`, fd);
      if (r.duplicate) throw new Error("That exact file is already uploaded for this episode");
    }, "Uploaded. Processing has started.").then(() => setTimeout(reload, 4000));
  };

  return (
    <Shell roles={["editor", "admin"]}>
      {error ? <ErrorBox text={error} retry={reload} /> : loading || !t || !form ? <Loading /> : (
        <div className="space-y-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <Link href="/studio" className="text-sm text-dim hover:text-ink">Studio</Link>
              <h1 className="text-4xl font-extrabold tracking-tight flex items-center gap-3">{t.name} <Badge s={t.status} /></h1>
              <p className="text-muted mt-1">{label(t.genre)} · {t.year} · {t.kind === "film" ? "Film" : "Series"} · {t.tier_required > 1 ? "Premium" : "Basic and up"}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {t.status === "published" && <Link href={`/title/${t.id}`} className="btn btn-ghost">View as viewer</Link>}
              {(NEXT[t.status ?? "draft"] ?? []).map((n) => (
                <button key={n.to} className={`btn ${n.primary ? "btn-primary" : ""}`} disabled={!!busy}
                  onClick={() => run(n.to, () => post(`/api/titles/${id}/status`, { to: n.to }), `Moved to ${n.to}`).then(() => reload())}>{n.text}</button>
              ))}
            </div>
          </div>

          <div className="grid lg:grid-cols-[minmax(0,1fr)_380px] gap-8 items-start">
            <Section title={t.kind === "film" ? "Video" : "Episodes"}>
              <ol className="card divide-y divide-line">
                {t.episodes.map((e) => (
                  <li key={e.id} className="p-4 flex flex-wrap items-center gap-3">
                    <div className="flex-1 min-w-[160px]">
                      <p className="font-semibold">{t.kind === "series" ? `${e.number}. ${e.name}` : "Feature"}</p>
                      <p className="text-[13px] text-dim">{e.duration_s ? `${clock(e.duration_s)} · ` : ""}{e.asset_status ? label(e.asset_status) : "No video uploaded"}</p>
                    </div>
                    <Badge s={e.asset_status ?? "draft"}>{e.asset_status ? label(e.asset_status) : "Missing"}</Badge>
                    {e.asset_id && <Link href={`/ops/assets/${e.asset_id}`} className="btn btn-ghost !py-1.5">Details</Link>}
                    <label className={`btn !py-1.5 cursor-pointer ${busy === `up-${e.id}` ? "opacity-50" : ""}`}>
                      {busy === `up-${e.id}` ? "Uploading…" : e.asset_id ? "Replace" : "Upload MP4"}
                      <input type="file" accept="video/mp4" className="sr-only" disabled={!!busy} onChange={(ev) => { const f = ev.target.files?.[0]; ev.target.value = ""; if (f) void upload(e.id, f); }} />
                    </label>
                  </li>
                ))}
              </ol>
              {t.kind === "series" && (
                <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void run("ep", () => post(`/api/titles/${id}/episodes`, { number: t.episodes.length + 1, name: ep }), "Episode added").then((ok) => { if (ok) setEp(""); void reload(); }); }}>
                  <label className="sr-only" htmlFor="ep-name">Episode name</label>
                  <input id="ep-name" className="field" placeholder={`Episode ${t.episodes.length + 1} name`} value={ep} onChange={(e) => setEp(e.target.value)} maxLength={120} />
                  <button className="btn shrink-0" disabled={!ep.trim() || !!busy}>Add episode</button>
                </form>
              )}
              <p className="text-xs text-dim">MP4 only, up to 4 MB. Each upload is probed for length and picture size, then transcoded to 720p/480p/360p with thumbnails.</p>
            </Section>

            <Section title="Details">
              <form className="card p-4 space-y-3" onSubmit={(e) => { e.preventDefault(); void save(); }}>
                <div><label className="label" htmlFor="name">Name</label><input id="name" className="field" value={form.name} onChange={(e) => setEdit({ ...form, name: e.target.value })} maxLength={120} /></div>
                <div><label className="label" htmlFor="syn">Synopsis</label><textarea id="syn" className="field" rows={4} value={form.synopsis} onChange={(e) => setEdit({ ...form, synopsis: e.target.value })} maxLength={600} /></div>
                <div><label className="label" htmlFor="tags">Tags (comma separated)</label><input id="tags" className="field" value={form.tags} onChange={(e) => setEdit({ ...form, tags: e.target.value })} /></div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-dim">Version {t.version}</span>
                  <button className="btn btn-primary" disabled={!edit || busy === "save"}>Save</button>
                </div>
              </form>
            </Section>
          </div>
        </div>
      )}
    </Shell>
  );
}
