/**
 * Makes a separate "Zentra Demo" company with sample leads, for App Store and Google Play reviewers
 * to sign in to. It has its own licence, so it can't see any other company's data.
 * Run on the server with deploy/review-demo.sh. Running it again prints a fresh password.
 */
import "dotenv/config";
import { eq } from "drizzle-orm";
import { asSystem, closePools, db, schema } from "./index";
import { addMonths, todayISO } from "../lib/licence";
import { generatePassword, hashPassword } from "../lib/password";

const NAME = "Zentra Demo";
const EMAIL = "appreview@zentra.demo";

async function main() {
  const [existing] = await asSystem(() => db.select().from(schema.tenants).where(eq(schema.tenants.name, NAME)));
  if (existing) {
    const pw = generatePassword();
    const n = await asSystem(() => db.update(schema.users).set({ passwordHash: hashPassword(pw) }).where(eq(schema.users.email, EMAIL)).returning());
    if (!n.length) throw new Error(`"${NAME}" exists but has no ${EMAIL} sign-in`);
    console.log(`REVIEW_LOGIN ${EMAIL} ${pw}`);
    return;
  }
  const { createLicence } = await import("../lib/provision");
  const pw = generatePassword();
  const r = await createLicence({ name: NAME, country: "Australia", plan: "Custom", maxUsers: 5, validUntil: addMonths(todayISO(), 24), ownerName: "App Reviewer", ownerEmail: EMAIL, ownerPassword: pw, notes: "Sample data for App Store / Google Play review" }, { demo: true });
  console.log(`REVIEW_LOGIN ${EMAIL} ${r.password ?? pw}`);
}

main().then(() => closePools()).catch(async (e) => { console.error(e instanceof Error ? e.message : e); await closePools(); process.exit(1); });
