"use client";
import Link from "next/link";
import { use, useCallback, useEffect, useRef, useState } from "react";
import { Shell } from "@/components/shell";
import { LockIcon } from "@/components/icons";
import { ErrorBox, Loading } from "@/components/ui";
import { ApiFail, post, useData } from "@/lib/api";
import type { Device, TitleDetail } from "@/lib/client-types";
import { clock } from "@/lib/format";
import { getDemoUser, useDemoUser } from "@/lib/session";

type Auth = {
  session_id: string; stream_url: string; expires_at: string; resume_s: number; duration_s: number;
  rendition: { profile: string; width: number; height: number }; profiles: string[];
  screens: { used: number; max: number }; title: string; episode: string; title_id: string;
};
type Fail = { code: string; message: string; details?: { active?: string[] } };

const HEARTBEAT_MS = 15000;
const deviceKey = (uid: string) => `streamsphere-device-${uid}`;

function stopSession(id: string) {
  const u = getDemoUser();
  void fetch(`/api/playback/${id}/stop`, { method: "POST", keepalive: true, headers: u ? { "x-demo-user": u.id } : {} }).catch(() => {});
}

export default function Watch({ params }: { params: Promise<{ episodeId: string }> }) {
  const { episodeId } = use(params);
  const user = useDemoUser();
  const devices = useData<{ items: Device[] }>("/api/me/devices");
  const [picked, setPicked] = useState<string | null>(() => (typeof window !== "undefined" && getDemoUser() ? localStorage.getItem(deviceKey(getDemoUser()!.id)) : null));
  const list = devices.data?.items ?? [];
  const deviceId = list.find((d) => d.id === picked)?.id ?? list[0]?.id ?? null;

  const [auth, setAuth] = useState<Auth | null>(null);
  const [fail, setFail] = useState<Fail | null>(null);
  const [stopped, setStopped] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [expires, setExpires] = useState<string | null>(null);
  const video = useRef<HTMLVideoElement>(null);
  const latestUrl = useRef<string | null>(null);
  const started = useRef<string | null>(null);

  const start = useCallback(async (device: string, profile?: string) => {
    setFail(null);
    setStopped(null);
    try {
      const a = await post<Auth>("/api/playback/authorize", { episode_id: episodeId, device_id: device, ...(profile && { profile }) });
      latestUrl.current = a.stream_url;
      setExpires(a.expires_at);
      setAuth(a);
    } catch (e) {
      const f = e as ApiFail;
      setAuth(null);
      setFail({ code: f.code, message: f.message, details: f.details as Fail["details"] });
    }
  }, [episodeId]);

  // Start once a device is known.
  useEffect(() => {
    if (!deviceId || started.current === `${episodeId}:${deviceId}`) return;
    started.current = `${episodeId}:${deviceId}`;
    void start(deviceId);
  }, [deviceId, episodeId, start]);

  const sendProgress = useCallback(() => {
    const v = video.current;
    if (!auth || !v || !v.currentTime) return;
    void post("/api/progress", { session_id: auth.session_id, position_s: Math.round(v.currentTime * 10) / 10, client_seq: Date.now() }).catch(() => {});
  }, [auth]);

  // Heartbeats keep the screen reserved; the server answers 403 the moment access ends.
  useEffect(() => {
    if (!auth) return;
    const id = auth.session_id;
    const beat = async () => {
      const v = video.current;
      try {
        const r = await post<{ token?: string; stream_url?: string }>(`/api/playback/${id}/heartbeat`, v?.currentTime ? { position_s: Math.round(v.currentTime * 10) / 10, client_seq: Date.now() } : {});
        if (r.stream_url) { latestUrl.current = r.stream_url; setExpires(new Date(Date.now() + 300000).toISOString()); }
      } catch (e) {
        if ((e as ApiFail).status === 403 || (e as ApiFail).status === 404) {
          video.current?.pause();
          setStopped((e as ApiFail).message);
        }
      }
    };
    const t = setInterval(beat, HEARTBEAT_MS);
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => { clearInterval(t); clearInterval(tick); stopSession(id); };
  }, [auth]);

  // A failed media request carries the reason as JSON; show it instead of a blank player.
  const onError = async () => {
    const v = video.current;
    if (!auth || !v) return;
    const url = latestUrl.current ?? auth.stream_url;
    const r = await fetch(url, { headers: { range: "bytes=0-0" } }).catch(() => null);
    if (r?.ok && url !== v.currentSrc && !v.currentSrc.endsWith(url)) {
      const at = v.currentTime;
      v.src = url;
      v.currentTime = at;
      void v.play().catch(() => {});
      return;
    }
    const j = await r?.json().catch(() => null);
    setStopped(j?.error?.message ?? "Playback stopped. Check your connection and press play again.");
  };

  const pickDevice = (id: string) => {
    if (user) localStorage.setItem(deviceKey(user.id), id);
    setPicked(id);
  };

  const title = useData<TitleDetail>(auth ? `/api/titles/${auth.title_id}` : null);
  const eps = title.data?.episodes ?? [];
  const idx = eps.findIndex((e) => e.id === episodeId);
  const nextEp = idx >= 0 ? eps[idx + 1] : undefined;
  const left = expires ? Math.max(0, Math.round((new Date(expires).getTime() - now) / 1000)) : 0;

  return (
    <Shell roles={["viewer"]}>
      {devices.error ? <ErrorBox text={devices.error} retry={devices.reload} /> : devices.loading ? <Loading text="Getting your devices" /> : (
        <div className="grid lg:grid-cols-[minmax(0,1fr)_300px] gap-6">
          <div className="space-y-4 min-w-0">
            <div className="relative rounded-2xl overflow-hidden bg-black aspect-video">
              {auth && !stopped ? (
                <video key={auth.session_id} ref={video} src={auth.stream_url} controls autoPlay playsInline className="h-full w-full"
                  onLoadedMetadata={(e) => { if (auth.resume_s) e.currentTarget.currentTime = auth.resume_s; }}
                  onPause={sendProgress} onEnded={sendProgress} onError={onError} />
              ) : (
                <div className="absolute inset-0 grid place-items-center p-6 text-center">
                  {fail ? <Blocked f={fail} /> : stopped ? (
                    <div className="space-y-3 max-w-md">
                      <p className="text-lg font-semibold">{stopped}</p>
                      <div className="flex flex-wrap justify-center gap-2">
                        {deviceId && <button className="btn btn-primary" onClick={() => void start(deviceId)}>Try again</button>}
                        <Link href="/account" className="btn">Check my plan</Link>
                      </div>
                    </div>
                  ) : <Loading text="Checking your plan" />}
                </div>
              )}
            </div>
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">{auth?.title ?? title.data?.name ?? " "}</h1>
                {auth && auth.episode !== "Feature" && <p className="text-muted">{auth.episode}</p>}
              </div>
              <div className="flex gap-2">
                {auth && <Link href={`/title/${auth.title_id}`} className="btn btn-ghost">All episodes</Link>}
                {nextEp && nextEp.asset_status === "ready" && <Link href={`/watch/${nextEp.id}`} className="btn">Next: {nextEp.name}</Link>}
              </div>
            </div>
          </div>

          <aside className="space-y-4">
            <div className="card p-4 space-y-3">
              <label className="label" htmlFor="device">Watching on</label>
              <select id="device" className="field" value={deviceId ?? ""} onChange={(e) => pickDevice(e.target.value)}>
                {list.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
              {auth && (
                <>
                  <label className="label !mt-4" htmlFor="quality">Quality</label>
                  <select id="quality" className="field" value={auth.rendition.profile} onChange={(e) => deviceId && void start(deviceId, e.target.value)}>
                    {auth.profiles.map((p) => <option key={p} value={p}>{p}</option>)}
                  </select>
                </>
              )}
            </div>
            {auth && !stopped && (
              <dl className="card p-4 text-sm grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
                <dt className="text-dim">Screens</dt><dd>{auth.screens.used} of {auth.screens.max} in use</dd>
                <dt className="text-dim">Link</dt><dd>Signed, renews in {clock(Math.max(0, left - 120))}</dd>
                <dt className="text-dim">Stream</dt><dd>{auth.rendition.width}×{auth.rendition.height}</dd>
                <dt className="text-dim">Progress</dt><dd>Saved every 15 s and on pause</dd>
              </dl>
            )}
          </aside>
        </div>
      )}
    </Shell>
  );
}

function Blocked({ f }: { f: Fail }) {
  const action = f.code === "subscription_inactive" ? { href: "/account", text: "Renew plan" } : f.code === "plan_tier" ? { href: "/account", text: "Upgrade to Premium" } : null;
  return (
    <div className="space-y-3 max-w-md">
      <span className="mx-auto h-12 w-12 rounded-full bg-raised grid place-items-center text-accent"><LockIcon /></span>
      <p className="text-lg font-semibold">{f.message}</p>
      {f.code === "screen_limit" && <p className="text-sm text-muted">Pick another device on the right, or stop playback on the other screen.</p>}
      {action && <Link href={action.href} className="btn btn-primary">{action.text}</Link>}
    </div>
  );
}
