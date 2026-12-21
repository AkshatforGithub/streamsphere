"use client";
import { useState } from "react";
import { Shell } from "@/components/shell";
import { SearchIcon } from "@/components/icons";
import { Badge, Dialog, Empty, ErrorBox, Loading, Section, Table, Td, Th, useAction } from "@/components/ui";
import { post, useData } from "@/lib/api";
import { ago, date, label, money, when } from "@/lib/format";

type Row = { id: string; name: string; email: string; status: string | null; plan_name: string | null; current_period_end: string | null; live: boolean; denials_7d: number };
type Detail = {
  user: { id: string; name: string; email: string };
  live: { plan_name: string; current_period_end: string } | null;
  payments: { id: string; kind: string; purpose: string; amount_cents: number; status: string; failure_reason: string | null; created_at: string }[];
  sessions: { id: string; device: string; title: string; started_at: string }[];
  denials: { reason: string; at: string; title: string | null }[];
  subscriptions: { id: string; status: string; plan_name: string; current_period_end: string | null; ended_reason: string | null }[];
};
type Act = { kind: "extend" | "refund" | "end"; paymentId?: string } | null;

export default function Support() {
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  const list = useData<{ items: Row[] }>(`/api/support/subscribers?q=${encodeURIComponent(q)}`);
  const [sel, setSel] = useState<string | null>(null);
  const d = useData<Detail>(sel ? `/api/support/subscribers/${sel}` : null);
  const [act, setAct] = useState<Act>(null);
  const [reason, setReason] = useState("");
  const [days, setDays] = useState("7");
  const { busy, run } = useAction();

  const submit = () => {
    const call = act!.kind === "extend" ? post(`/api/support/subscribers/${sel}/extend`, { days: Number(days), reason })
      : act!.kind === "refund" ? post(`/api/support/payments/${act!.paymentId}/refund`, { reason })
      : post(`/api/support/subscribers/${sel}/end-access`, { reason });
    return run("act", () => call, act!.kind === "extend" ? "Plan extended" : act!.kind === "refund" ? "Refund issued" : "Access ended").then((ok) => {
      if (ok) { setAct(null); setReason(""); void d.reload(); void list.reload(); }
    });
  };

  return (
    <Shell roles={["support", "admin"]}>
      <h1 className="text-4xl font-extrabold tracking-tight">Subscribers</h1>
      <div className="grid lg:grid-cols-[360px_minmax(0,1fr)] gap-8 mt-6 items-start">
        <div className="space-y-3">
          <form role="search" onSubmit={(e) => { e.preventDefault(); setQ(text.trim()); }}>
            <label className="relative block"><span className="sr-only">Search subscribers</span>
              <SearchIcon className="h-4 w-4 absolute left-4 top-1/2 -translate-y-1/2 text-dim" />
              <input className="field !rounded-full !pl-10" placeholder="Name or email" value={text} onChange={(e) => setText(e.target.value)} />
            </label>
          </form>
          {list.error ? <ErrorBox text={list.error} retry={list.reload} /> : !list.data ? <Loading /> : (
            <ul className="card divide-y divide-line">
              {list.data.items.map((r) => (
                <li key={r.id}>
                  <button onClick={() => setSel(r.id)} aria-current={sel === r.id} className={`w-full text-left p-4 flex items-center justify-between gap-3 hover:bg-raised/50 ${sel === r.id ? "bg-raised" : ""}`}>
                    <span className="min-w-0"><span className="font-semibold block">{r.name}</span><span className="text-[13px] text-dim">{r.plan_name ?? "No plan"}{r.current_period_end ? ` · until ${date(r.current_period_end)}` : ""}</span></span>
                    <span className="flex flex-col items-end gap-1">{r.live ? <Badge s="active" /> : <Badge s={r.status ?? "draft"}>{r.status ? label(r.status) : "None"}</Badge>}{r.denials_7d > 0 && <span className="text-xs text-warn">{r.denials_7d} denied plays</span>}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="min-w-0">
          {!sel ? <Empty title="Pick a subscriber" hint="See their plan, payments, open sessions and why playback was refused." /> : d.error ? <ErrorBox text={d.error} retry={d.reload} /> : !d.data ? <Loading /> : (
            <div className="space-y-8">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <h2 className="text-3xl font-extrabold">{d.data.user.name}</h2>
                  <p className="text-muted">{d.data.user.email} · {d.data.live ? `${d.data.live.plan_name} until ${date(d.data.live.current_period_end)}` : "No live plan"}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button className="btn btn-primary" onClick={() => setAct({ kind: "extend" })}>Extend plan</button>
                  {d.data.live && <button className="btn btn-danger" onClick={() => setAct({ kind: "end" })}>End access</button>}
                </div>
              </div>
              <Section title="Payments">
                <Table>
                  <thead><tr><Th>Date</Th><Th>What</Th><Th right>Amount</Th><Th>Status</Th><Th /></tr></thead>
                  <tbody>
                    {d.data.payments.map((p) => (
                      <tr key={p.id}>
                        <Td>{when(p.created_at)}</Td><Td>{label(p.kind === "refund" ? "refund" : p.purpose)}</Td><Td right>{money(p.amount_cents)}</Td>
                        <Td><Badge s={p.status} />{p.failure_reason && <span className="text-xs text-dim ml-2">{label(p.failure_reason)}</span>}</Td>
                        <Td right>{p.kind === "charge" && p.status === "succeeded" && p.amount_cents > 0 && <button className="btn !py-1.5" onClick={() => setAct({ kind: "refund", paymentId: p.id })}>Refund</button>}</Td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
              </Section>
              <div className="grid md:grid-cols-2 gap-8">
                <Section title="Refused playback">
                  {!d.data.denials.length ? <p className="text-sm text-dim">None.</p> : (
                    <ul className="card divide-y divide-line text-sm">{d.data.denials.map((x, i) => <li key={i} className="p-3 px-4"><span className="font-semibold">{label(x.reason)}</span> <span className="text-dim">· {x.title ?? "—"} · {ago(x.at)}</span></li>)}</ul>
                  )}
                </Section>
                <Section title="Plan history">
                  <ul className="card divide-y divide-line text-sm">{d.data.subscriptions.map((s) => <li key={s.id} className="p-3 px-4 flex justify-between gap-2"><span>{s.plan_name} · {date(s.current_period_end)}{s.ended_reason ? ` · ${s.ended_reason}` : ""}</span><Badge s={s.status} /></li>)}</ul>
                </Section>
              </div>
            </div>
          )}
        </div>
      </div>

      <Dialog title={act?.kind === "extend" ? "Extend plan" : act?.kind === "refund" ? "Refund payment" : "End access now"} open={!!act} onClose={() => setAct(null)}>
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
          {act?.kind === "extend" && <div><label className="label" htmlFor="days">Days to add (1–30)</label><input id="days" className="field" inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value.replace(/\D/g, "").slice(0, 2))} /></div>}
          <div><label className="label" htmlFor="reason">Reason (kept in the audit log)</label><input id="reason" className="field" required minLength={3} maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} /></div>
          {act?.kind === "end" && <p className="text-sm text-muted">The plan ends now and every open playback session is revoked.</p>}
          <button className={`btn w-full ${act?.kind === "end" ? "btn-danger" : "btn-primary"}`} disabled={reason.trim().length < 3 || busy === "act"}>Confirm</button>
        </form>
      </Dialog>
    </Shell>
  );
}
