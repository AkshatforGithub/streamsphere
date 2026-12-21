"use client";
import Link from "next/link";
import { Art } from "@/components/art";
import { useRouter } from "next/navigation";
import { use } from "react";
import { Shell } from "@/components/shell";
import { ArrowDownIcon, ArrowUpIcon, LockIcon, XIcon } from "@/components/icons";
import { Empty, ErrorBox, Loading, useAction } from "@/components/ui";
import { del, post, useData } from "@/lib/api";
import { label } from "@/lib/format";

type Item = { id: string; name: string; kind: string; genre: string; year: number; color: string; ink: string; image: string | null; locked: boolean };
type PL = { id: string; name: string; items: Item[] };

export default function PlaylistPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const { data, error, loading, reload } = useData<PL>(`/api/playlists/${id}`);
  const { busy, run } = useAction();
  const move = (i: number, d: -1 | 1) => {
    const ids = data!.items.map((x) => x.id);
    [ids[i], ids[i + d]] = [ids[i + d], ids[i]];
    return run("move", () => post(`/api/playlists/${id}/reorder`, { title_ids: ids })).then(() => reload());
  };
  return (
    <Shell roles={["viewer"]}>
      {error ? <ErrorBox text={error} retry={reload} /> : loading || !data ? <Loading /> : (
        <>
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div><Link href="/playlists" className="text-sm text-dim hover:text-ink">Playlists</Link><h1 className="text-4xl font-extrabold tracking-tight">{data.name}</h1></div>
            <button className="btn btn-danger" disabled={!!busy} onClick={() => run("del", () => del(`/api/playlists/${id}`), "Playlist deleted").then((ok) => ok && router.push("/playlists"))}>Delete playlist</button>
          </div>
          <div className="mt-6">
            {!data.items.length ? <Empty title="This playlist is empty" hint="Use Add to playlist on any title." action={<Link href="/browse" className="btn btn-primary">Browse titles</Link>} /> : (
              <ol className="card divide-y divide-line">
                {data.items.map((t, i) => (
                  <li key={t.id} className="flex items-center gap-4 p-3">
                    <span className="w-6 text-center text-dim font-semibold">{i + 1}</span>
                    <Link href={`/title/${t.id}`} className="relative h-14 w-24 shrink-0 rounded-lg overflow-hidden" style={{ background: t.color }} aria-hidden="true" tabIndex={-1}><Art image={t.image} color={t.color} ink={t.ink} sizes="96px" shade="none" /></Link>
                    <Link href={`/title/${t.id}`} className="flex-1 min-w-0">
                      <span className="block font-semibold truncate">{t.name}</span>
                      <span className="text-[13px] text-dim flex items-center gap-1">{t.locked && <LockIcon className="h-3 w-3" />}{label(t.genre)} · {t.year}</span>
                    </Link>
                    <div className="flex gap-1">
                      <button className="btn btn-ghost !px-2.5" aria-label={`Move ${t.name} up`} disabled={i === 0 || !!busy} onClick={() => move(i, -1)}><ArrowUpIcon className="h-4 w-4" /></button>
                      <button className="btn btn-ghost !px-2.5" aria-label={`Move ${t.name} down`} disabled={i === data.items.length - 1 || !!busy} onClick={() => move(i, 1)}><ArrowDownIcon className="h-4 w-4" /></button>
                      <button className="btn btn-ghost !px-2.5" aria-label={`Remove ${t.name}`} disabled={!!busy} onClick={() => run("rm", () => del(`/api/playlists/${id}/items/${t.id}`), "Removed").then(() => reload())}><XIcon className="h-4 w-4" /></button>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </div>
        </>
      )}
    </Shell>
  );
}
