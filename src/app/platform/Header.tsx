"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";

const NAV = [
  { href: "/platform", label: "Licences", match: (p: string) => p === "/platform" || p.startsWith("/platform/licences") },
  { href: "/platform/backups", label: "Backups" },
  { href: "/platform/admins", label: "Platform admins" },
  { href: "/platform/account", label: "My account" },
];

export function PlatformHeader({ name }: { name: string }) {
  const pathname = usePathname();
  const router = useRouter();
  const signOut = async () => { await fetch("/api/platform/auth/logout", { method: "POST" }); router.push("/platform/login"); };
  return (
    <header className="bg-[linear-gradient(100deg,#4338CA_0%,#5B47E0_30%,#7C3AED_62%,#C0398C_100%)] text-white">
      <div className="mx-auto flex max-w-[1400px] flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3 md:px-8 md:py-4">
        <Link href="/platform" className="flex items-baseline gap-2.5">
          <span className="text-[22px] font-bold tracking-tight">Zentra</span>
          <span className="text-[12px] font-semibold uppercase tracking-[0.2em] text-white/80">Platform</span>
        </Link>
        <nav className="order-3 -mx-1 flex w-full gap-1 overflow-x-auto md:order-none md:w-auto">
          {NAV.map((n) => {
            const active = n.match ? n.match(pathname) : pathname.startsWith(n.href);
            return (
              <Link key={n.href} href={n.href} aria-current={active ? "page" : undefined}
                className={`shrink-0 rounded-xl px-4 py-2 text-[15px] font-medium transition-colors ${active ? "bg-white/20 text-white" : "text-white/85 hover:bg-white/10 hover:text-white"}`}>
                {n.label}
              </Link>
            );
          })}
        </nav>
        <div className="ml-auto flex items-center gap-4">
          <span className="hidden text-[15px] text-white/85 sm:inline">{name}</span>
          <button onClick={signOut} className="rounded-full bg-white px-4 py-2 text-[14px] font-semibold text-[#2D2A6E] shadow-sm hover:bg-white/90">Sign out</button>
        </div>
      </div>
    </header>
  );
}
