import type { Metadata } from "next";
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
  };
}

const themeScript = `try{var t=localStorage.getItem('zentra-theme');if(t==='dark'||(!t&&matchMedia('(prefers-color-scheme: dark)').matches))document.documentElement.classList.add('dark')}catch(e){}`;

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const s = await brand();
  return (
    <html lang="en" className={GeistSans.variable} suppressHydrationWarning style={{ ["--brand" as string]: s?.brandColor ?? "#5B47E0" }}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="font-sans antialiased">{children}</body>
    </html>
  );
}
