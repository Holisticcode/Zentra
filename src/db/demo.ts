// Sample leads for trying Zentra out. Runs inside withTenant.
import { db, schema } from "@/db";

const FIRST = ["Aarav", "Liam", "Mia", "Noah", "Zara", "Ethan", "Priya", "Lucas", "Amira", "Jack", "Sofia", "Omar", "Chloe", "Ravi", "Isla", "Mateo", "Hana", "Leo", "Fatima", "Kai", "Grace", "Arjun", "Ella", "Yusuf", "Ava", "Tane", "Lily", "Hamza", "Ruby", "Sione", "Maya", "Daniel", "Aisha", "Finn", "Nadia", "Tomás", "Layla", "Kiran", "Ivy", "Malik"];
const LAST = ["Patel", "Nguyen", "Smith", "Khan", "Silva", "Brown", "Singh", "Tupou", "Wilson", "Ahmed", "Rossi", "Kaur", "Taylor", "Fernando", "Lee", "Hassan", "Martin", "Faleolo", "Chen", "Walker", "Iqbal", "Rahman", "Costa", "Murphy", "Sharma"];
const COURSES = ["CPP20218 Cert II in Security Operations", "CPP31318 Cert III in Security Operations", "HLTAID011 Provide First Aid", "Crowd Control Licence"];
const CAMPAIGNS = ["Security Nov Intake", "Price Drop Spring", "Weekend Classes", "Search – Security Licence"];
const ADS = ["Price Drop_BA", "Weekend_Video_15s", "Guard_Testimonial", "Licence_Carousel", "RSA_Combo_Static"];
const WHEN = ["ASAP", "Within 2 weeks", "Next month", "Next intake", "Just researching"];
const BEST = ["Morning", "Midday", "Afternoon", "Evening"];
const CAMPUS = ["North Melbourne", "Dandenong", "Online + practical day"];

let seed = 42;
const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)];

// Rough funnel shape: stage -> [weight, outcome options]
const FUNNEL: [string, number, (string | null)[]][] = [
  ["New", 10, [null]],
  ["Contacted", 9, [null, "Thinking about it"]],
  ["No answer", 34, ["No answer"]],
  ["Answered", 17, ["Thinking about it", "Other", "Timing doesn't suit"]],
  ["Interested", 7, ["Will enrol next intake", "Thinking about it"]],
  ["Qualified", 3, ["Will enrol next intake"]],
  ["Enrolled", 11, ["Enrolled"]],
  ["Not interested", 34, ["Not interested", "Too expensive", "Wrong number / fake", "Too far / can't attend", "Timing doesn't suit", "Already enrolled elsewhere"]],
];
const totalW = FUNNEL.reduce((a, f) => a + f[1], 0);
function pickStage() {
  let r = rnd() * totalW;
  for (const f of FUNNEL) { if ((r -= f[1]) <= 0) return f; }
  return FUNNEL[0];
}


export async function seedDemoData() {
  const team = await db.insert(schema.teamMembers).values([
    { name: "Security", color: "#0EA5E9" },
    { name: "Digital Team", color: "#8B5CF6" },
    { name: "Hannah Brooks", color: "#F59E0B" },
  ]).returning();

  const now = Date.now();
  for (let i = 0; i < 148; i++) {
    const first = pick(FIRST), last = pick(LAST);
    const [stage, , outcomes] = pickStage();
    const ageDays = Math.pow(rnd(), 1.6) * 45;
    const createdAt = new Date(now - ageDays * 86400000);
    const source = rnd() < 0.64 ? "Meta" : rnd() < 0.75 ? "Google" : pick(["Website", "Referral", "Walk-in"]);
    const calls = stage === "New" ? 0 : 1 + Math.floor(rnd() * (stage === "No answer" ? 4 : 3));
    const recent = stage === "New" ? null : new Date(Math.min(now, createdAt.getTime() + rnd() * 3 * 86400000));
    const closed = stage === "Enrolled" || stage === "Not interested";
    const followDelta = (Math.floor(rnd() * 6) - 2) * 86400000;
    const owner = pick(team);
    const phone = `+614${String(Math.floor(10000000 + rnd() * 89999999))}`;
    const email = rnd() < 0.85 ? `${first}.${last}${Math.floor(rnd() * 90 + 10)}@example.com`.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "") : null;

    const [c] = await db.insert(schema.contacts).values({
        fullName: `${first} ${last}`, firstName: first, lastName: last, email, phone,
        stage, outcomeReason: pick(outcomes), callAttempts: calls,
        recentContactAt: recent, stageUpdatedAt: recent ?? createdAt,
        nextFollowUp: closed ? null : new Date(Math.max(createdAt.getTime(), now + followDelta)),
        source,
        enquirySource: source === "Meta" ? pick(["Facebook", "Instagram"]) : source === "Google" ? "Google Ads – Search" : source,
        course: pick(COURSES), whenToStart: pick(WHEN), bestTimeToCall: pick(BEST), campus: pick(CAMPUS),
        adCampaign: source === "Meta" || source === "Google" ? pick(CAMPAIGNS) : null,
        adName: source === "Meta" ? pick(ADS) : null,
        formName: source === "Meta" ? "Security course enquiry" : source === "Google" ? "Lead form – Security" : null,
        metaLeadId: source === "Meta" ? String(1652451143000000 + i * 7919) : null,
        googleLeadId: source === "Google" ? `TeX${(i * 104729).toString(36)}` : null,
        gclid: source === "Google" ? `Cj0KCQiA${(i * 7777).toString(36)}` : null,
        ownerId: owner.id, createdAt,
        tags: rnd() < 0.2 ? [pick(["Weekend", "Payment plan", "Returning", "Priority"])] : [],
    }).returning();
    const acts = [{ contactId: c.id, type: "created", title: `Lead captured from ${source}`, actor: "System", createdAt }];
    for (let k = 0; k < calls; k++) {
      acts.push({ contactId: c.id, type: "call", title: `Call #${k + 1}`, actor: owner.name, createdAt: new Date(Math.min(now, createdAt.getTime() + (k + 1) * 3600000)) });
    }
    if (stage !== "New") acts.push({ contactId: c.id, type: "stage", title: `Stage changed to ${stage}`, actor: owner.name, createdAt: recent ?? createdAt });
    await db.insert(schema.activities).values(acts);
    if (rnd() < 0.35 && stage !== "New") {
      await db.insert(schema.notes).values({
          contactId: c.id, author: owner.name, createdAt: recent ?? createdAt,
          body: pick(["Sent course info by text.", "Asked to call back after 5pm.", "Wants weekend classes only.", "Checking with employer about funding.", "Left voicemail, sent SMS."]),
      });
    }
  }
}
