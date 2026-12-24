import { notFound, redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { asSystem, db, schema } from "@/db";
import { FREQUENCIES, gatewayReady, confirmLink, ownPayUrl, payUrl, priceFor, oneTimeDue, type Frequency } from "@/lib/billing";
import { licenceState } from "@/lib/licence";
import { PayForm } from "./PayForm";

export const dynamic = "force-dynamic";
export const metadata = { title: "Pay for Zentra" };

const nice = (iso: string) => new Date(iso + "T00:00:00").toLocaleDateString("en-AU", { day: "numeric", month: "long", year: "numeric" });

/**
 * A company's own payment page. No sign-in: a stopped workspace can't sign in, and this is where its banner and the
 * sign-in message send people. Cashfree returns here with ?link=..., and we confirm that payment with Cashfree itself.
 */
export default async function PayPage({ params, searchParams }: { params: Promise<{ key: string }>; searchParams: Promise<{ link?: string }> }) {
  const { key } = await params;
  const { link } = await searchParams;
  const data = await asSystem(async () => {
    const [t0] = await db.select().from(schema.tenants).where(eq(schema.tenants.publicId, key));
    if (!t0) return null;
    let paid = false;
    if (link && /^zl_[0-9a-f]{16}$/.test(link)) {
      try {
        const p = await confirmLink(link);
        paid = !!p && p.status === "paid" && p.licenceId === t0.id;
      } catch (e) {
        console.error(e);
      }
    }
    const [t] = await db.select().from(schema.tenants).where(eq(schema.tenants.id, t0.id));
    return { t, paid };
  });
  if (!data) notFound();
  const { t, paid } = data;
  // Payments are taken on the console's page now. Only someone coming back from an earlier Zentra payment stays here.
  if (!link && payUrl(t) !== ownPayUrl(t)) redirect(payUrl(t));
  const lic = licenceState(t);
  const options = (Object.keys(FREQUENCIES) as Frequency[])
    .map((k) => ({ key: k, label: FREQUENCIES[k].label, months: FREQUENCIES[k].months, price: priceFor(t, k) ?? 0 }))
    .filter((o) => o.price > 0);

  let line = "Paid up to " + nice(t.validUntil) + ". You can pay ahead below.";
  let tone = "border-line bg-surface-2";
  if (lic.payment === "due") { line = "Your payment is due on " + nice(t.validUntil) + ". Pay now to keep your services running."; tone = "border-amber-400 bg-amber-400/15"; }
  if (lic.payment === "overdue") { line = "Your payment time is over. Make the payment to continue the services. Zentra will stop in " + lic.graceLeft + (lic.graceLeft === 1 ? " day" : " days") + " if it isn't paid."; tone = "border-rose-500 bg-rose-500/10"; }
  if (lic.payment === "blocked") { line = "Zentra has stopped because the payment is overdue. Please complete the payment to enjoy the services again. It starts as soon as the payment is complete."; tone = "border-rose-500 bg-rose-500/10"; }

  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center gap-5 px-5 py-10">
      <div>
        <p className="text-[13px] font-semibold uppercase tracking-wider text-ink-3">Zentra licence payment</p>
        <h1 className="text-[28px] font-semibold tracking-tight">{t.name}</h1>
      </div>
      {paid ? (
        <p className="rounded-2xl border border-emerald-500 bg-emerald-500/10 p-4 text-[15px]">Payment received, thank you. Your Zentra workspace is active until {nice(t.validUntil)}.</p>
      ) : (
        <>
          {link && <p className="rounded-2xl border border-line bg-surface-2 p-4 text-[14px]">We haven&apos;t had confirmation of that payment yet. If you have just paid, wait a minute and refresh this page.</p>}
          <p className={"rounded-2xl border p-4 text-[15px] font-medium " + tone}>{line}</p>
          {t.status === "suspended" && <p className="text-[14px] text-ink-2">This workspace is paused by your provider. Contact them if you think that is a mistake.</p>}
          <PayForm publicId={t.publicId} currency={t.billingCurrency} options={options} online={gatewayReady()} defaultKey={t.billingFrequency} oneTime={oneTimeDue(t)} oneTimeLabel={t.oneTimeLabel || "One-time cost"} />
        </>
      )}
      {t.bankDetails && (
        <section className="rounded-2xl border border-line bg-surface p-5">
          <h2 className="text-[15px] font-semibold">Pay by bank transfer instead</h2>
          <p className="mt-2 whitespace-pre-wrap text-[14.5px] text-ink-2">{t.bankDetails}</p>
          <p className="mt-3 text-[13px] text-ink-3">Use {t.name} as the reference. Your provider marks the payment received and your workspace starts again.</p>
        </section>
      )}
    </main>
  );
}
