"use client";
import { useRouter } from "next/navigation";
import { Logo } from "@/components/shell";
import { DEMO_USERS } from "@/lib/demo";
import { homeFor, setDemoUser } from "@/lib/session";
import { ROLE_LABEL } from "@/lib/types";

const viewers = DEMO_USERS.filter((u) => u.role === "viewer");
const staff = DEMO_USERS.filter((u) => u.role !== "viewer");

export default function Login() {
  const router = useRouter();
  const pick = (id: string) => {
    const u = DEMO_USERS.find((x) => x.id === id)!;
    setDemoUser(u);
    const next = new URLSearchParams(window.location.search).get("next");
    router.push(next && next.startsWith("/") ? next : homeFor(u));
  };
  const Card = ({ u }: { u: (typeof DEMO_USERS)[number] }) => (
    <li>
      <button onClick={() => pick(u.id)} className="card w-full text-left p-4 hover:border-accent transition flex items-center gap-3 min-h-[76px]">
        <span className="h-11 w-11 shrink-0 rounded-full bg-raised text-accent grid place-items-center font-extrabold">{u.name.split(" ").map((x) => x[0]).join("")}</span>
        <span className="min-w-0">
          <span className="block font-semibold">{u.name} <span className="text-xs font-medium text-dim ml-1">{ROLE_LABEL[u.role]}</span></span>
          <span className="block text-sm text-muted">{u.title}</span>
        </span>
      </button>
    </li>
  );
  return (
    <main className="flex-1">
      <div className="mx-auto max-w-5xl px-4 py-10 sm:py-14">
        <Logo />
        <div className="grid lg:grid-cols-[1fr_380px] gap-10 mt-10 items-start">
          <div>
            <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight leading-[1.05]">Who&apos;s watching?</h1>
            <p className="text-muted mt-3 max-w-lg">Pick a demo account. Viewers browse and play; staff run the catalog, the media pipeline, subscriptions and operations.</p>
            <h2 className="text-sm font-semibold text-dim mt-8 mb-3">Viewers</h2>
            <ul className="grid sm:grid-cols-2 gap-3">{viewers.map((u) => <Card key={u.id} u={u} />)}</ul>
            <h2 className="text-sm font-semibold text-dim mt-8 mb-3">Staff</h2>
            <ul className="grid sm:grid-cols-2 gap-3">{staff.map((u) => <Card key={u.id} u={u} />)}</ul>
          </div>
          <div className="hidden lg:block rounded-2xl overflow-hidden" style={{ background: "#f0a35e" }} aria-hidden="true">
            <svg viewBox="0 0 380 520" className="w-full h-auto">
              <rect width="380" height="520" fill="#f0a35e" />
              <circle cx="270" cy="150" r="70" fill="#ffd9a0" />
              <path d="M0 340 Q100 280 200 330 T380 310 V520 H0z" fill="#c9653a" />
              <path d="M0 410 Q130 360 240 400 T380 390 V520 H0z" fill="#8f3b24" />
              <g fill="#2b1410"><rect x="90" y="312" width="34" height="14" rx="6" /><rect x="116" y="302" width="6" height="14" /><rect x="94" y="324" width="4" height="16" /><rect x="116" y="324" width="4" height="16" /><rect x="150" y="318" width="28" height="12" rx="5" /><rect x="172" y="309" width="5" height="12" /><rect x="154" y="328" width="3" height="14" /><rect x="172" y="328" width="3" height="14" /></g>
              <text x="28" y="480" fill="#2b1410" fontSize="30" fontWeight="800" fontFamily="inherit">The Salt Road</text>
            </svg>
          </div>
        </div>
      </div>
    </main>
  );
}
