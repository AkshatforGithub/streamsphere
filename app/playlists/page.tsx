"use client";
import Link from "next/link";
import { Art } from "@/components/art";
import { useState } from "react";
import { Shell } from "@/components/shell";
import { Empty, ErrorBox, Loading, useAction } from "@/components/ui";
import { post, useData } from "@/lib/api";

type PL = { id: string; name: string; items: number; colors: string[]; images: (string | null)[] };

export default function Playlists() {
  const { data, error, loading, reload } = useData<{ items: PL[] }>("/api/playlists");
  const [name, setName] = useState("");
  const { busy, run } = useAction();
  const create = () => run("create", () => post("/api/playlists", { name }), "Playlist created").then((ok) => { if (ok) { setName(""); void reload(); } });

  return (
    <Shell roles={["viewer"]}>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-4xl font-extrabold tracking-tight">Playlists</h1>
        <form className="flex gap-2 w-full sm:w-auto" onSubmit={(e) => { e.preventDefault(); if (name.trim()) void create(); }}>
          <label className="sr-only" htmlFor="new-pl">New playlist</label>
          <input id="new-pl" className="field sm:w-64" placeholder="New playlist name" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} />
          <button className="btn btn-primary shrink-0" disabled={!name.trim() || busy === "create"}>Create</button>
        </form>
      </div>
      <div className="mt-6">
        {error ? <ErrorBox text={error} retry={reload} /> : loading || !data ? <Loading /> : !data.items.length ? (
          <Empty title="No playlists yet" hint="Create one here, or use Add to playlist on any title." />
        ) : (
          <ul className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {data.items.map((p) => (
              <li key={p.id}>
                <Link href={`/playlists/${p.id}`} className="card block p-4 hover:border-accent transition">
                  <div className="flex h-24 rounded-lg overflow-hidden bg-raised" aria-hidden="true">
                    {p.colors.slice(0, 4).map((c, i) => <div key={i} className="relative flex-1" style={{ background: c }}><Art image={p.images[i]} color={c} ink="#f4efe9" sizes="120px" shade="none" /></div>)}
                  </div>
                  <p className="font-semibold text-lg mt-3">{p.name}</p>
                  <p className="text-sm text-dim">{p.items} title{p.items === 1 ? "" : "s"}</p>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Shell>
  );
}
