"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { setDemoUser, useDemoUser, homeFor } from "@/lib/session";
import { ROLE_LABEL, type Role } from "@/lib/types";
import { FilmIcon, GearIcon, HomeIcon, LifebuoyIcon, ListIcon, PulseIcon, SearchIcon, UserIcon } from "./icons";

type NavItem = { href: string; label: string; Icon: (p: { className?: string }) => React.ReactNode };
const NAV: Record<Role, NavItem[]> = {
  viewer: [{ href: "/home", label: "Home", Icon: HomeIcon }, { href: "/browse", label: "Browse", Icon: SearchIcon }, { href: "/playlists", label: "Playlists", Icon: ListIcon }, { href: "/account", label: "Account", Icon: UserIcon }],
  editor: [{ href: "/studio", label: "Studio", Icon: FilmIcon }, { href: "/browse", label: "Catalog", Icon: SearchIcon }],
  ops: [{ href: "/ops", label: "Media ops", Icon: GearIcon }, { href: "/admin", label: "Health", Icon: PulseIcon }],
  support: [{ href: "/support", label: "Subscribers", Icon: LifebuoyIcon }, { href: "/browse", label: "Catalog", Icon: SearchIcon }],
  admin: [{ href: "/admin", label: "Overview", Icon: PulseIcon }, { href: "/ops", label: "Media ops", Icon: GearIcon }, { href: "/studio", label: "Studio", Icon: FilmIcon }, { href: "/support", label: "Subscribers", Icon: LifebuoyIcon }],
};

export function Logo() {
  return <span className="font-extrabold text-xl tracking-tight">Stream<span className="text-accent">Sphere</span></span>;
}

export function Shell({ children, roles }: { children: React.ReactNode; roles?: Role[] }) {
  const user = useDemoUser();
  const path = usePathname();
  const router = useRouter();
  const blocked = user === null || (!!roles && !!user && !roles.includes(user.role));
  useEffect(() => {
    if (blocked) router.replace(user ? homeFor(user) : `/login?next=${encodeURIComponent(path)}`);
  }, [blocked, user, router, path]);

  const nav = user ? NAV[user.role] : [];
  const active = (href: string) => path === href || path.startsWith(href + "/");
  return (
    <div className="flex-1 flex flex-col pb-16 sm:pb-0">
      <header className="sticky top-0 z-30 bg-bg/95 backdrop-blur border-b border-line">
        <div className="mx-auto max-w-7xl px-4 sm:px-8 h-16 flex items-center gap-8">
          <Link href={user ? homeFor(user) : "/login"}><Logo /></Link>
          <nav className="hidden sm:flex items-center gap-6 text-[15px]" aria-label="Main">
            {nav.map((n) => (
              <Link key={n.href} href={n.href} aria-current={active(n.href) ? "page" : undefined}
                className={active(n.href) ? "text-ink font-semibold" : "text-muted hover:text-ink"}>{n.label}</Link>
            ))}
          </nav>
          {user && (
            <div className="ml-auto flex items-center gap-3 text-sm">
              <span className="hidden md:block text-right leading-tight"><span className="font-semibold block">{user.name}</span><span className="text-xs text-dim">{ROLE_LABEL[user.role]}</span></span>
              <button className="h-9 w-9 rounded-full bg-accent text-bg font-extrabold text-sm" title="Switch account" aria-label="Switch account"
                onClick={() => { setDemoUser(null); router.push("/login"); }}>{user.name.split(" ").map((x) => x[0]).join("")}</button>
            </div>
          )}
        </div>
      </header>
      <main className="flex-1 w-full mx-auto max-w-7xl px-4 sm:px-8 py-6 sm:py-8">
        {blocked || user === undefined ? null : children}
      </main>
      <nav aria-label="Main" className="sm:hidden fixed bottom-0 inset-x-0 z-30 bg-surface border-t border-line flex">
        {nav.map((n) => (
          <Link key={n.href} href={n.href} aria-current={active(n.href) ? "page" : undefined}
            className={`flex-1 py-2 flex flex-col items-center gap-0.5 text-[11px] font-medium ${active(n.href) ? "text-accent" : "text-dim"}`}>
            <n.Icon className="h-5 w-5" />{n.label}
          </Link>
        ))}
      </nav>
    </div>
  );
}
