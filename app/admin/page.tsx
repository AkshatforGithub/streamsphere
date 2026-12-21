"use client";
import { useState } from "react";
import { Shell } from "@/components/shell";
import { Badge, ErrorBox, Loading, Section, Stat, Table, Td, Th, useAction } from "@/components/ui";
import { post, useData } from "@/lib/api";
import { ago, label, money } from "@/lib/format";
import { DEMO_USERS } from "@/lib/demo";
import { useDemoUser } from "@/lib/session";

type Analytics = {
  plays_by_day: { day: string; plays: number }[]; plays_7d: number; completion_rate: number;
  denials_7d: { reason: string; n: number }[]; jobs_30d: { total: number; dead: number; retried: number; failure_rate: number };
  top_titles: { id: string; name: string; color: string; plays: number }[]; subscribers: { plan: string; n: number }[];
  net_revenue_30d_cents: number; live_streams: number;
};
type Settings = { storage_outage: boolean; transcoder_outage: boolean; email_outage: boolean; cdn_latency_ms: number };
type Incidents = { settings: Settings; checks: { id: string; name: string; status: "ok" | "warn" | "critical"; detail: string; rows?: unknown[] }[] };
type Audit = { id: number; entity: string; entity_id: string; action: string; actor_name: string | null; detail: Record<string, unknown>; at: string };

const SWITCHES: { key: keyof Settings; text: string }[] = [
  { key: "storage_outage", text: "Media storage outage" },
  { key: "transcoder_outage", text: "Transcoder outage" },
  { key: "email_outage", text: "Email relay outage" },
];

export default function Admin() {
  const user = useDemoUser();
  const admin = user?.role === "admin";
  const an = useData<Analytics>("/api/admin/analytics");
  const inc = useData<Incidents>("/api/admin/incidents");
  const audit = useData<{ items: Audit[] }>(admin ? "/api/admin/audit" : null);
  const { busy, run } = useAction();
  const [victim, setVictim] = useState("u-mira");
  const set = (key: keyof Settings, value: boolean | number) => run(key, () => post("/api/admin/settings", { key, value }), "Switch updated").then(() => inc.reload());
  const max = Math.max(1, ...(an.data?.plays_by_day.map((d) => d.plays) ?? [1]));
  const maxTop = Math.max(1, ...(an.data?.top_titles.map((d) => d.plays) ?? [1]));

  return (
    <Shell roles={["admin", "ops"]}>
      <h1 className="text-4xl font-extrabold tracking-tight">{admin ? "Overview" : "Platform health"}</h1>
      {an.error ? <div className="mt-6"><ErrorBox text={an.error} retry={an.reload} /></div> : !an.data ? <Loading /> : (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mt-6">
          <Stat k="Plays, last 7 days" v={an.data.plays_7d} hint={`${an.data.live_streams} streaming now`} />
          <Stat k="Completion rate" v={`${an.data.completion_rate}%`} hint="Started in the last 30 days" />
          <Stat k="Job failure rate" v={`${an.data.jobs_30d.failure_rate}%`} hint={`${an.data.jobs_30d.dead} dead of ${an.data.jobs_30d.total}, ${an.data.jobs_30d.retried} retried`} tone={an.data.jobs_30d.dead ? "bad" : undefined} />
          <Stat k="Net revenue, 30 days" v={money(an.data.net_revenue_30d_cents)} hint={an.data.subscribers.map((s) => `${s.n} ${s.plan}`).join(" · ")} />
        </div>
      )}

      <div className="mt-10 space-y-10">
        <Section title="Incident checks">
          {inc.error ? <ErrorBox text={inc.error} retry={inc.reload} /> : !inc.data ? <Loading /> : (
            <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
              {inc.data.checks.map((c) => (
                <div key={c.id} className={`card p-4 ${c.status === "critical" ? "border-bad/60" : c.status === "warn" ? "border-warn/50" : ""}`}>
                  <div className="flex items-center justify-between gap-2"><p className="font-semibold">{c.name}</p><Badge s={c.status}>{c.status === "ok" ? "OK" : label(c.status)}</Badge></div>
                  <p className="text-sm text-muted mt-2">{c.detail}</p>
                </div>
              ))}
            </div>
          )}
        </Section>

        {an.data && (
          <div className="grid lg:grid-cols-2 gap-10">
            <Section title="Plays per day">
              <div className="card p-4 flex items-end gap-2 h-48" role="img" aria-label={`Plays per day: ${an.data.plays_by_day.map((d) => `${d.day} ${d.plays}`).join(", ")}`}>
                {an.data.plays_by_day.map((d) => (
                  <div key={d.day} className="flex-1 flex flex-col items-center gap-1 h-full justify-end">
                    <span className="text-xs text-muted">{d.plays}</span>
                    <div className="w-full rounded-t bg-accent" style={{ height: `${(d.plays / max) * 100}%`, minHeight: 2 }} />
                    <span className="text-[11px] text-dim">{new Date(d.day + "T12:00:00").toLocaleDateString("en-US", { weekday: "short" })}</span>
                  </div>
                ))}
              </div>
            </Section>
            <Section title="Top titles this week">
              <ul className="card p-4 space-y-3">
                {an.data.top_titles.map((t) => (
                  <li key={t.id}>
                    <div className="flex justify-between text-sm"><span>{t.name}</span><span className="font-semibold">{t.plays}</span></div>
                    <div className="h-2 rounded-full bg-raised mt-1"><div className="h-2 rounded-full" style={{ width: `${(t.plays / maxTop) * 100}%`, background: t.color }} /></div>
                  </li>
                ))}
              </ul>
            </Section>
          </div>
        )}

        {an.data && (
          <Section title="Refused playback, last 7 days">
            <div className="flex flex-wrap gap-3">
              {an.data.denials_7d.map((d) => <div key={d.reason} className="card px-4 py-3"><p className="text-2xl font-extrabold">{d.n}</p><p className="text-sm text-dim">{label(d.reason)}</p></div>)}
            </div>
          </Section>
        )}

        {admin && inc.data && (
          <div className="grid lg:grid-cols-2 gap-10">
            <Section title="Failure drills">
              <div className="card divide-y divide-line">
                {SWITCHES.map((s) => (
                  <label key={s.key} className="flex items-center justify-between gap-3 p-4 cursor-pointer">
                    <span className="font-semibold">{s.text}</span>
                    <input type="checkbox" className="h-5 w-5 accent-[var(--color-accent)]" checked={inc.data!.settings[s.key] as boolean} disabled={!!busy} onChange={(e) => void set(s.key, e.target.checked)} />
                  </label>
                ))}
                <label className="flex items-center justify-between gap-3 p-4">
                  <span className="font-semibold">Extra CDN latency</span>
                  <select className="field !w-36" value={inc.data.settings.cdn_latency_ms} disabled={!!busy} onChange={(e) => void set("cdn_latency_ms", Number(e.target.value))}>
                    {[0, 500, 1200, 3000].map((n) => <option key={n} value={n}>{n ? `${n} ms` : "None"}</option>)}
                  </select>
                </label>
              </div>
            </Section>
            <Section title="Kill switch">
              <form className="card p-4 space-y-3" onSubmit={(e) => { e.preventDefault(); void run("kill", () => post(`/api/admin/users/${victim}/revoke`, { reason: "Admin kill switch" }), "Sessions revoked").then(() => audit.reload()); }}>
                <p className="text-sm text-muted">Revoke every open playback session of one viewer. Their links stop working on the next request.</p>
                <label className="label" htmlFor="victim">Viewer</label>
                <select id="victim" className="field" value={victim} onChange={(e) => setVictim(e.target.value)}>
                  {DEMO_USERS.filter((u) => u.role === "viewer").map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                </select>
                <button className="btn btn-danger w-full" disabled={!!busy}>Revoke sessions</button>
              </form>
            </Section>
          </div>
        )}

        {admin && (
          <Section title="Audit log">
            {!audit.data ? <Loading /> : (
              <Table>
                <thead><tr><Th>When</Th><Th>Who</Th><Th>What</Th><Th>Detail</Th></tr></thead>
                <tbody>
                  {audit.data.items.slice(0, 15).map((a) => (
                    <tr key={a.id}><Td className="text-dim whitespace-nowrap">{ago(a.at)}</Td><Td>{a.actor_name ?? "System"}</Td><Td className="font-semibold">{label(a.entity)} · {a.action.replace(/_/g, " ")}</Td><Td className="text-dim text-xs max-w-sm truncate">{JSON.stringify(a.detail)}</Td></tr>
                  ))}
                  {!audit.data.items.length && <tr><Td className="text-dim">No changes recorded yet.</Td><Td /><Td /><Td /></tr>}
                </tbody>
              </Table>
            )}
          </Section>
        )}
      </div>
    </Shell>
  );
}
