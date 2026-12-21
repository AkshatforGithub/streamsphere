"use client";
import { useState } from "react";
import { get, post } from "@/lib/api";
import { Dialog, useAction } from "./ui";
import { PlusIcon } from "./icons";

type PL = { id: string; name: string; items: number };

export function AddToPlaylist({ titleId, className = "btn" }: { titleId: string; className?: string }) {
  const [open, setOpen] = useState(false);
  const [lists, setLists] = useState<PL[] | null>(null);
  const [name, setName] = useState("");
  const { busy, run } = useAction();
  const show = async () => { setOpen(true); setLists((await get<{ items: PL[] }>("/api/playlists")).items); };
  const add = (id: string, label: string) => run(id, () => post(`/api/playlists/${id}/items`, { title_id: titleId }), `Added to ${label}`).then((ok) => ok && setOpen(false));
  const create = async () => {
    const ok = await run("new", async () => {
      const p = await post<{ id: string }>("/api/playlists", { name });
      await post(`/api/playlists/${p.id}/items`, { title_id: titleId });
    }, `Added to ${name}`);
    if (ok) { setOpen(false); setName(""); }
  };
  return (
    <>
      <button className={className} onClick={show}><PlusIcon className="h-4 w-4" />Add to playlist</button>
      <Dialog title="Add to playlist" open={open} onClose={() => setOpen(false)}>
        <ul className="space-y-2">
          {lists?.map((l) => (
            <li key={l.id}><button className="btn w-full !justify-between" disabled={!!busy} onClick={() => add(l.id, l.name)}>{l.name}<span className="text-dim font-normal">{l.items} titles</span></button></li>
          ))}
        </ul>
        <form className="mt-4 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (name.trim()) void create(); }}>
          <label className="sr-only" htmlFor="pl-name">New playlist name</label>
          <input id="pl-name" className="field" placeholder="New playlist name" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} />
          <button className="btn btn-primary shrink-0" disabled={!name.trim() || !!busy}>Create</button>
        </form>
      </Dialog>
    </>
  );
}
