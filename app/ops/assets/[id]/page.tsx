"use client";
import Link from "next/link";
import { use } from "react";
import { Shell } from "@/components/shell";
import { Badge, ErrorBox, Loading, Section, Table, Td, Th, useAction } from "@/components/ui";
import { post, useData } from "@/lib/api";
import { ago, clock, label } from "@/lib/format";
import { useDemoUser } from "@/lib/session";

type A = {
  id: string; filename: string; status: string; size_bytes: number; duration_s: number | null; width: number | null; height: number | null; error: string | null;
  sha256: string; title: string; title_id: string; episode: string; created_at: string;
  renditions: { id: string; profile: string; width: number; height: number; bitrate_kbps: number }[];
  jobs: { id: string; kind: string; profile: string | null; state: string; attempts: number; max_attempts: number; last_error: string | null; updated_at: string }[];
  thumbnails: { id: string; at_s: number }[];
};

export default function AssetPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const user = useDemoUser();
  const { data: a, error, loading, reload } = useData<A>(`/api/assets/${id}`);
  const { busy, run } = useAction();
  const ops = user?.role === "ops" || user?.role === "admin";
  return (
    <Shell roles={["editor", "ops", "admin"]}>
      {error ? <ErrorBox text={error} retry={reload} /> : loading || !a ? <Loading /> : (
        <div className="space-y-8">
          <div>
            <Link href={ops ? "/ops" : `/studio/${a.title_id}`} className="text-sm text-dim hover:text-ink">{ops ? "Media ops" : a.title}</Link>
            <h1 className="text-3xl font-extrabold tracking-tight flex flex-wrap items-center gap-3">{a.filename} <Badge s={a.status} /></h1>
            <p className="text-muted mt-1">{a.title} · {a.episode} · uploaded {ago(a.created_at)}</p>
            {a.error && <p className="text-bad mt-2">{a.error}</p>}
          </div>
          <dl className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            {[["Length", a.duration_s ? clock(a.duration_s) : "—"], ["Picture", a.width ? `${a.width}×${a.height}` : "—"], ["Size", `${(a.size_bytes / 1024).toFixed(0)} KB`], ["Checksum", a.sha256.slice(0, 12)]].map(([k, v]) => (
              <div key={k} className="card p-4"><dt className="text-sm text-dim">{k}</dt><dd className="text-xl font-bold mt-1 truncate">{v}</dd></div>
            ))}
          </dl>
          <div className="grid lg:grid-cols-2 gap-8">
            <Section title="Jobs">
              <Table>
                <thead><tr><Th>Step</Th><Th>State</Th><Th>Attempts</Th><Th /></tr></thead>
                <tbody>
                  {a.jobs.map((j) => (
                    <tr key={j.id}>
                      <Td className="font-semibold">{label(j.kind)}{j.profile ? ` ${j.profile}` : ""}{j.last_error && <span className="block text-xs font-normal text-dim">{j.last_error}</span>}</Td>
                      <Td><Badge s={j.state} /></Td>
                      <Td>{j.attempts} / {j.max_attempts}</Td>
                      <Td right>{ops && j.state === "dead" && <button className="btn !py-1.5" disabled={!!busy} onClick={() => run(j.id, () => post(`/api/jobs/${j.id}/retry`), "Job queued again").then(() => setTimeout(reload, 3000))}>Retry</button>}</Td>
                    </tr>
                  ))}
                  {!a.jobs.length && <tr><Td className="text-dim">Seeded asset: processed before this demo.</Td><Td /><Td /><Td /></tr>}
                </tbody>
              </Table>
            </Section>
            <Section title="Renditions">
              <Table>
                <thead><tr><Th>Profile</Th><Th>Picture</Th><Th right>Bitrate</Th></tr></thead>
                <tbody>{a.renditions.map((r) => <tr key={r.id}><Td className="font-semibold">{r.profile}</Td><Td>{r.width}×{r.height}</Td><Td right>{r.bitrate_kbps} kbps</Td></tr>)}</tbody>
              </Table>
            </Section>
          </div>
          {a.thumbnails.length > 0 && (
            <Section title="Thumbnails">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                {a.thumbnails.map((t) => (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img key={t.id} src={`/api/thumbnails/${t.id}`} alt={`Frame at ${clock(t.at_s)}`} className="rounded-lg w-full" />
                ))}
              </div>
            </Section>
          )}
        </div>
      )}
    </Shell>
  );
}
