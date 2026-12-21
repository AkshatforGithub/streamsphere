"use client";
import Link from "next/link";
import { useState } from "react";
import { Shell } from "@/components/shell";
import { Badge, ErrorBox, Loading, Section, Stat, Table, Td, Th, useAction } from "@/components/ui";
import { post, useData } from "@/lib/api";
import { ago, label } from "@/lib/format";

type Job = { id: string; asset_id: string; kind: string; profile: string | null; state: string; attempts: number; max_attempts: number; last_error: string | null; updated_at: string; title: string; episode: string };
type Asset = { id: string; filename: string; status: string; title: string; episode: string; renditions: string[]; dead_jobs: number; error: string | null; created_at: string };
type Assets = { items: Asset[]; failed_uploads: { filename: string; reason: string; at: string; user_name: string }[] };
type Mail = { id: string; to_email: string; subject: string; status: string; attempts: number; last_error: string | null; created_at: string };

export default function Ops() {
  const [state, setState] = useState("");
  const jobs = useData<{ items: Job[] }>(`/api/jobs${state ? `?state=${state}` : ""}`);
  const assets = useData<Assets>("/api/assets");
  const mail = useData<{ items: Mail[] }>("/api/notifications");
  const { busy, run } = useAction();
  const reloadAll = () => { void jobs.reload(); void assets.reload(); void mail.reload(); };
  const a = assets.data?.items ?? [];

  return (
    <Shell roles={["ops", "admin"]}>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-4xl font-extrabold tracking-tight">Media ops</h1>
          <p className="text-muted mt-1">Uploads, transcoding jobs and the email outbox.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className="btn" disabled={!!busy} onClick={() => run("sweep", async () => { const r = await post<Record<string, number>>("/api/ops/sweep"); return r; }, "Sweep done").then(reloadAll)}>Run sweep</button>
          <button className="btn btn-primary" disabled={!!busy} onClick={() => run("run", () => post("/api/jobs/run"), "Due jobs ran").then(reloadAll)}>Run due jobs</button>
        </div>
      </div>

      {assets.error ? <div className="mt-6"><ErrorBox text={assets.error} retry={assets.reload} /></div> : !assets.data ? <Loading /> : (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mt-6">
          <Stat k="Ready assets" v={a.filter((x) => x.status === "ready").length} />
          <Stat k="Processing" v={a.filter((x) => x.status === "processing" || x.status === "uploaded").length} />
          <Stat k="Failed assets" v={a.filter((x) => x.status === "failed").length} tone={a.some((x) => x.status === "failed") ? "bad" : undefined} />
          <Stat k="Rejected uploads" v={assets.data.failed_uploads.length} hint="Last 20" />
        </div>
      )}

      <div className="mt-10 space-y-10">
        <Section title="Jobs" action={
          <div className="flex flex-wrap gap-2" role="group" aria-label="Job state">
            {["", "dead", "queued", "running", "done"].map((s) => (
              <button key={s || "all"} aria-pressed={state === s} onClick={() => setState(s)} className={`rounded-full px-3 py-1.5 text-sm font-semibold ${state === s ? "bg-ink text-bg" : "bg-raised text-muted hover:text-ink"}`}>{s ? label(s) : "All"}</button>
            ))}
          </div>
        }>
          {jobs.error ? <ErrorBox text={jobs.error} retry={jobs.reload} /> : !jobs.data ? <Loading /> : (
            <Table>
              <thead><tr><Th>Job</Th><Th>Asset</Th><Th>State</Th><Th>Attempts</Th><Th>Last error</Th><Th /></tr></thead>
              <tbody>
                {jobs.data.items.map((j) => (
                  <tr key={j.id}>
                    <Td className="font-semibold whitespace-nowrap">{label(j.kind)}{j.profile ? ` ${j.profile}` : ""}</Td>
                    <Td><Link href={`/ops/assets/${j.asset_id}`} className="hover:text-accent">{j.title} · {j.episode}</Link></Td>
                    <Td><Badge s={j.state} /></Td>
                    <Td>{j.attempts} / {j.max_attempts}</Td>
                    <Td className="text-dim max-w-xs">{j.last_error ?? "—"}<span className="block text-xs">{ago(j.updated_at)}</span></Td>
                    <Td right>{j.state === "dead" && <button className="btn !py-1.5" disabled={!!busy} onClick={() => run(j.id, () => post(`/api/jobs/${j.id}/retry`), "Job queued again").then(() => setTimeout(reloadAll, 3000))}>Retry</button>}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </Section>

        <Section title="Assets">
          <Table>
            <thead><tr><Th>File</Th><Th>Title</Th><Th>Status</Th><Th>Renditions</Th><Th>Uploaded</Th></tr></thead>
            <tbody>
              {a.slice(0, 20).map((x) => (
                <tr key={x.id}>
                  <Td><Link href={`/ops/assets/${x.id}`} className="font-semibold hover:text-accent">{x.filename}</Link></Td>
                  <Td>{x.title} · {x.episode}</Td>
                  <Td><Badge s={x.status} />{x.error && <span className="block text-xs text-bad mt-1">{x.error}</span>}</Td>
                  <Td>{x.renditions.join(", ") || "—"}</Td>
                  <Td className="text-dim">{ago(x.created_at)}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Section>

        <div className="grid lg:grid-cols-2 gap-10">
          <Section title="Rejected uploads">
            <ul className="card divide-y divide-line text-sm">
              {assets.data?.failed_uploads.map((f, i) => <li key={i} className="p-3 px-4"><span className="font-semibold">{f.filename}</span> <span className="text-dim">· {f.user_name} · {ago(f.at)}</span><span className="block text-bad">{f.reason}</span></li>)}
            </ul>
          </Section>
          <Section title="Email outbox" action={<button className="btn !py-1.5" disabled={!!busy} onClick={() => run("mail", () => post("/api/notifications/dispatch"), "Outbox sent").then(() => mail.reload())}>Send queued</button>}>
            <ul className="card divide-y divide-line text-sm">
              {mail.data?.items.slice(0, 8).map((m) => (
                <li key={m.id} className="p-3 px-4 flex items-start justify-between gap-3">
                  <span className="min-w-0"><span className="font-semibold block truncate">{m.subject}</span><span className="text-dim">{m.to_email} · {ago(m.created_at)}{m.last_error ? ` · ${m.last_error}` : ""}</span></span>
                  <Badge s={m.status} />
                </li>
              ))}
            </ul>
          </Section>
        </div>
      </div>
    </Shell>
  );
}
