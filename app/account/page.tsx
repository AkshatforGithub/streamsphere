"use client";
import { useState } from "react";
import { Shell } from "@/components/shell";
import { Badge, Dialog, ErrorBox, Loading, Section, Table, Td, Th, useAction } from "@/components/ui";
import { newKey, post, useData } from "@/lib/api";
import type { Device } from "@/lib/client-types";
import { ago, date, label, money, when } from "@/lib/format";

type Plan = { id: string; name: string; tier: number; max_screens: number; price_cents: number };
type Account = {
  live: { id: string; plan_id: string; plan_name: string; tier: number; max_screens: number; current_period_end: string } | null;
  latest: { status: string; plan_name: string; current_period_end: string | null; ended_reason: string | null } | null;
  payments: { id: string; kind: string; purpose: string; amount_cents: number; status: string; failure_reason: string | null; created_at: string }[];
  sessions: { id: string; device: string; title: string; episode: string; started_at: string }[];
  plans: Plan[];
};
const CARDS = [
  { n: "4242424242424242", t: "Succeeds" },
  { n: "4000000000000002", t: "Declined" },
  { n: "4000000000000119", t: "Provider times out" },
];

export default function AccountPage() {
  const acc = useData<Account>("/api/me/subscription");
  const devs = useData<{ items: Device[] }>("/api/me/devices");
  const [buy, setBuy] = useState<Plan | null>(null);
  const [card, setCard] = useState(CARDS[0].n);
  const [key, setKey] = useState("");
  const [dev, setDev] = useState({ name: "", kind: "tv" });
  const { busy, run } = useAction();
  const a = acc.data;

  const open = (p: Plan) => { setBuy(p); setKey(newKey("checkout")["idempotency-key"]); };
  const pay = () => {
    let settled = false;
    return run("pay", async () => {
    const r = await post<{ payment: { status: string; failure_reason: string | null } }>("/api/subscriptions/checkout", { plan_id: buy!.id, card }, { "idempotency-key": key });
    settled = true;
    if (r.payment.status === "failed") throw new Error(`Payment failed: ${label(r.payment.failure_reason ?? "declined")}`);
    return r;
  }, "Payment received").then((ok) => {
    // A declined payment is settled, so the next try is a new payment with its own key.
    // A network error keeps the key, so retrying cannot charge twice.
    if (ok) setBuy(null); else if (settled) setKey(newKey("checkout")["idempotency-key"]);
    void acc.reload();
  });
  };

  const action = (p: Plan) => !a?.live ? (a?.latest ? "Renew" : "Subscribe") : a.live.plan_id === p.id ? "Pay 30 more days" : p.tier > a.live.tier ? "Upgrade" : "Switch";

  return (
    <Shell roles={["viewer"]}>
      <h1 className="text-4xl font-extrabold tracking-tight">Account</h1>
      {acc.error ? <div className="mt-6"><ErrorBox text={acc.error} retry={acc.reload} /></div> : acc.loading || !a ? <Loading /> : (
        <div className="mt-6 space-y-10">
          <section className="card p-5 flex flex-wrap items-center justify-between gap-4">
            {a.live ? (
              <div>
                <p className="text-sm text-dim">Your plan</p>
                <p className="text-2xl font-extrabold">{a.live.plan_name} <Badge s="active" /></p>
                <p className="text-muted text-sm mt-1">{a.live.max_screens} screen{a.live.max_screens > 1 ? "s" : ""} at once · paid until {date(a.live.current_period_end)}</p>
              </div>
            ) : (
              <div>
                <p className="text-sm text-dim">Your plan</p>
                <p className="text-2xl font-extrabold">{a.latest ? `${a.latest.plan_name} has ended` : "No plan yet"}</p>
                {a.latest && <p className="text-muted text-sm mt-1">{label(a.latest.ended_reason ?? a.latest.status)} · {date(a.latest.current_period_end)}</p>}
              </div>
            )}
            {a.live && <button className="btn btn-danger" disabled={!!busy} onClick={() => run("cancel", () => post("/api/subscriptions/cancel"), "Plan cancelled").then(() => acc.reload())}>Cancel plan</button>}
          </section>

          <Section title="Plans">
            <div className="grid sm:grid-cols-2 gap-4">
              {a.plans.map((p) => (
                <div key={p.id} className={`card p-5 ${a.live?.plan_id === p.id ? "border-accent" : ""}`}>
                  <p className="text-xl font-extrabold">{p.name}</p>
                  <p className="text-3xl font-extrabold mt-2">{money(p.price_cents)}<span className="text-sm font-normal text-dim"> / 30 days</span></p>
                  <ul className="text-sm text-muted mt-3 space-y-1">
                    <li>{p.max_screens} screen{p.max_screens > 1 ? "s" : ""} at the same time</li>
                    <li>{p.tier > 1 ? "Every title, including Premium" : "All titles except Premium"}</li>
                  </ul>
                  <button className={`btn mt-4 w-full ${a.live?.plan_id === p.id ? "" : "btn-primary"}`} onClick={() => open(p)}>{action(p)}</button>
                </div>
              ))}
            </div>
          </Section>

          <div className="grid lg:grid-cols-2 gap-10">
            <Section title="Devices">
              {devs.data ? (
                <ul className="card divide-y divide-line">
                  {devs.data.items.map((d) => (
                    <li key={d.id} className="p-3 px-4 flex items-center justify-between gap-3">
                      <span><span className="font-semibold">{d.name}</span> <span className="text-dim text-sm">{label(d.kind)}</span></span>
                      {d.watching && <Badge s="active">Watching now</Badge>}
                    </li>
                  ))}
                </ul>
              ) : <Loading />}
              <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void run("dev", () => post("/api/me/devices", dev), "Device added").then((ok) => { if (ok) { setDev({ name: "", kind: "tv" }); void devs.reload(); } }); }}>
                <label className="sr-only" htmlFor="dev-name">Device name</label>
                <input id="dev-name" className="field" placeholder="New device name" value={dev.name} onChange={(e) => setDev({ ...dev, name: e.target.value })} maxLength={40} />
                <label className="sr-only" htmlFor="dev-kind">Device type</label>
                <select id="dev-kind" className="field !w-32" value={dev.kind} onChange={(e) => setDev({ ...dev, kind: e.target.value })}>
                  {["tv", "phone", "laptop", "tablet"].map((k) => <option key={k} value={k}>{label(k)}</option>)}
                </select>
                <button className="btn shrink-0" disabled={!dev.name.trim() || !!busy}>Add</button>
              </form>
            </Section>
            <Section title="Playing now">
              {!a.sessions.length ? <p className="text-sm text-dim">Nothing is playing on your account.</p> : (
                <ul className="card divide-y divide-line">
                  {a.sessions.map((s) => <li key={s.id} className="p-3 px-4"><span className="font-semibold">{s.device}</span> <span className="text-muted text-sm">· {s.title}{s.episode !== "Feature" ? `, ${s.episode}` : ""} · started {ago(s.started_at)}</span></li>)}
                </ul>
              )}
            </Section>
          </div>

          <Section title="Payments">
            <Table>
              <thead><tr><Th>Date</Th><Th>What</Th><Th right>Amount</Th><Th>Status</Th></tr></thead>
              <tbody>
                {a.payments.map((p) => (
                  <tr key={p.id}>
                    <Td>{when(p.created_at)}</Td>
                    <Td>{p.kind === "refund" ? "Refund" : { new: "New plan", renew: "Renewal", change: "Plan change", refund: "Refund" }[p.purpose]}</Td>
                    <Td right>{p.kind === "refund" ? "−" : ""}{money(p.amount_cents)}</Td>
                    <Td><Badge s={p.status} />{p.failure_reason && <span className="text-xs text-dim ml-2">{label(p.failure_reason)}</span>}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </Section>
        </div>
      )}

      <Dialog title={buy ? `${buy && a ? action(buy) : ""}: ${buy.name}` : ""} open={!!buy} onClose={() => setBuy(null)}>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void pay(); }}>
          <p className="text-sm text-muted">Sandbox payments: pick a test card. Nothing is charged.</p>
          <fieldset className="space-y-2">
            <legend className="label">Test card</legend>
            {CARDS.map((c) => (
              <label key={c.n} className={`card flex items-center gap-3 p-3 cursor-pointer ${card === c.n ? "border-accent" : ""}`}>
                <input type="radio" name="card" value={c.n} checked={card === c.n} onChange={() => setCard(c.n)} className="accent-[var(--color-accent)]" />
                <span className="font-mono text-sm">{c.n.replace(/(\d{4})(?=\d)/g, "$1 ")}</span><span className="text-sm text-dim ml-auto">{c.t}</span>
              </label>
            ))}
          </fieldset>
          <button className="btn btn-primary w-full" disabled={busy === "pay"}>{busy === "pay" ? "Processing…" : `Pay${buy && a?.live && a.live.plan_id !== buy.id ? "" : ` ${money(buy?.price_cents)}`}`}</button>
          {buy && a?.live && a.live.plan_id !== buy.id && <p className="text-xs text-dim">Upgrades charge the difference for the days left; switching down is free and applies now.</p>}
        </form>
      </Dialog>
    </Shell>
  );
}
