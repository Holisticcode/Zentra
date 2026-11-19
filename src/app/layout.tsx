import type { Metadata, Viewport } from "next";
import { GeistSans } from "geist/font/sans";
import { withTenant } from "@/db";
import { getSettings } from "@/lib/settings";
import { getMe } from "@/lib/auth";

/** Branding of the signed-in company (none on sign-in pages and the platform console). */
async function brand() {
  const me = await getMe().catch(() => null);
  return me ? withTenant(me.tenant.id, getSettings).catch(() => null) : null;
}
import "@fontsource/great-vibes/latin-400.css"; // tagline script, served from this server
import "./globals.css";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const s = await brand();
  return {
    title: { default: s?.companyName && s.companyName !== "Zentra" ? `${s.companyName} · Zentra` : "Zentra", template: `%s · ${s?.companyName ?? "Zentra"}` },
    description: "Capture, call and convert course enquiries from Meta and Google.",
    // Installable web app (Add to Home Screen) and the iOS/Android apps, which load this same site.
    manifest: "/manifest.webmanifest",
    appleWebApp: { capable: true, title: "Zentra", statusBarStyle: "default" },
    icons: { apple: "/zentra-mark.png" },
  };
}

export const viewport: Viewport = { themeColor: "#5B47E0" };

const themeScript = `try{var t=localStorage.getItem('zentra-theme');if(t==='dark'||(!t&&matchMedia('(prefers-color-scheme: dark)').matches))document.documentElement.classList.add('dark')}catch(e){}`;
// Offline copies of recently opened pages and lists (public/sw.js). Online, pages always come from the server.
const swScript = `if('serviceWorker' in navigator){addEventListener('load',function(){navigator.serviceWorker.register('/sw.js').catch(function(){})})}`;

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const s = await brand();
  return (
    <html lang="en" className={GeistSans.variable} suppressHydrationWarning style={{ ["--brand" as string]: s?.brandColor ?? "#5B47E0" }}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        <script dangerouslySetInnerHTML={{ __html: swScript }} />
      </head>
      <body className="font-sans antialiased">{children}</body>
    </html>
  );
}
