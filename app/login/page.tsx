"use client";
import Image from "next/image";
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
          <div className="hidden lg:flex relative items-end p-6 rounded-2xl overflow-hidden aspect-[380/520]" aria-hidden="true">
            <Image src="/posters/t-last-caravan.jpg" alt="" fill sizes="380px" priority className="object-cover" />
            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/10 to-transparent" />
            <div className="relative">
              <p className="text-xs font-semibold uppercase tracking-widest text-accent-deep">Now streaming</p>
              <p className="text-3xl font-extrabold mt-1">The Last Caravan</p>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
