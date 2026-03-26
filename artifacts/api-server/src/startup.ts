import { pool } from "@workspace/db";
import { logger } from "./lib/logger";

async function createSchema(client: Awaited<ReturnType<typeof pool.connect>>) {
  await client.query(`
    CREATE TABLE IF NOT EXISTS days (
      id serial PRIMARY KEY,
      date text NOT NULL,
      label text NOT NULL,
      sort_order integer NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id serial PRIMARY KEY,
      day_id integer NOT NULL REFERENCES days(id) ON DELETE CASCADE,
      time text NOT NULL,
      duration text NOT NULL,
      title text NOT NULL,
      description text NOT NULL DEFAULT '',
      type text NOT NULL DEFAULT 'talk',
      room text NOT NULL DEFAULT '',
      tags jsonb NOT NULL DEFAULT '[]',
      sort_order integer NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS speakers (
      id serial PRIMARY KEY,
      session_id integer NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
      name text NOT NULL,
      job_title text NOT NULL DEFAULT '',
      company text NOT NULL DEFAULT '',
      photo text NOT NULL DEFAULT '',
      bio text NOT NULL DEFAULT '',
      sort_order integer NOT NULL DEFAULT 0
    );
  `);
}

async function seedData(client: Awaited<ReturnType<typeof pool.connect>>) {
  // Insert the one conference day
  const dayResult = await client.query(`
    INSERT INTO days (date, label, sort_order)
    VALUES ('2026-06-16', 'Tuesday, 16th June 2026', 0)
    RETURNING id;
  `);
  const dayId: number = dayResult.rows[0].id;

  // All 27 sessions
  const sessions: Array<{
    time: string; duration: string; title: string; description: string;
    type: string; room: string; tags: string[]; sortOrder: number;
  }> = [
    { time: "08:30", duration: "30 min", title: "Registration", description: "Registration opens — badge collection, breakfast and networking", type: "break", room: "Main Lobby", tags: [], sortOrder: 0 },
    { time: "09:00", duration: "10 min", title: "Welcome to AI Experience Live", description: "Opening remarks for the event", type: "talk", room: "Main Stage", tags: ["Welcome"], sortOrder: 1 },
    { time: "09:10", duration: "30 min", title: "Leadership in the Age of Intelligent Systems", description: "Capabilities senior leaders need for AI-driven organizations", type: "keynote", room: "Main Stage", tags: [], sortOrder: 2 },
    { time: "09:40", duration: "30 min", title: "Workforce Readiness Is the New Differentiator", description: "Readiness across leadership, manager confidence and workforce capability", type: "talk", room: "Main Stage", tags: [], sortOrder: 3 },
    { time: "10:10", duration: "30 min", title: "Fireside Chat: From AI Tools to Workforce Capability", description: "Moving from isolated tools to enterprise capability", type: "talk", room: "Main Stage", tags: ["Fireside Chat"], sortOrder: 4 },
    { time: "10:40", duration: "30 min", title: "Coffee and Networking", description: "Networking break with coffee and snacks", type: "break", room: "Foyer", tags: [], sortOrder: 5 },
    { time: "11:10", duration: "30 min", title: "Diagnosing Workforce Readiness Gaps", description: "Identifying barriers across skills, leadership and culture", type: "talk", room: "Readiness & Capability Track", tags: ["Readiness & Capability"], sortOrder: 6 },
    { time: "11:10", duration: "30 min", title: "Designing Human-AI Workflows for Real Work", description: "Designing workflows where humans and AI each play the right role", type: "talk", room: "Work Redesign Track", tags: ["Work Redesign"], sortOrder: 7 },
    { time: "11:10", duration: "30 min", title: "From AI Principles to Workplace Policy", description: "Translating responsible AI principles into practical workplace policy", type: "talk", room: "Governance & Trust Track", tags: ["Governance & Trust"], sortOrder: 8 },
    { time: "11:40", duration: "30 min", title: "Panel: From Awareness to Workforce Fluency", description: "Building practical AI fluency across teams", type: "panel", room: "Readiness & Capability Track", tags: ["Readiness & Capability"], sortOrder: 9 },
    { time: "11:40", duration: "30 min", title: "Panel: From Roles to Tasks to Work Redesign", description: "Shifting from fixed roles to flexible work design", type: "panel", room: "Work Redesign Track", tags: ["Work Redesign"], sortOrder: 10 },
    { time: "11:40", duration: "30 min", title: "Governing AI at Scale", description: "HR role in governing AI at work and policy", type: "talk", room: "Governance & Trust Track", tags: ["Governance & Trust"], sortOrder: 11 },
    { time: "12:10", duration: "30 min", title: "Leading Through AI-Driven Change", description: "Leadership behaviors for navigating AI-driven change", type: "talk", room: "Readiness & Capability Track", tags: ["Readiness & Capability"], sortOrder: 12 },
    { time: "12:10", duration: "30 min", title: "Accountability in AI-Augmented Decisions", description: "Defining decision rights and manager responsibilities", type: "talk", room: "Work Redesign Track", tags: ["Work Redesign"], sortOrder: 13 },
    { time: "12:10", duration: "30 min", title: "Panel: HR Leaders, AI Risk, Policy and Regulation", description: "Practical steps for HR leaders on policy and training", type: "panel", room: "Governance & Trust Track", tags: ["Governance & Trust"], sortOrder: 14 },
    { time: "12:40", duration: "60 min", title: "Networking Lunch", description: "Lunch and networking", type: "break", room: "Dining Area", tags: [], sortOrder: 15 },
    { time: "13:40", duration: "40 min", title: "Panel: Governing AI Without Slowing the Business", description: "Balancing innovation, risk, trust and speed in AI governance", type: "panel", room: "Main Stage", tags: [], sortOrder: 16 },
    { time: "14:20", duration: "30 min", title: "Employee Trust as Infrastructure for AI Adoption", description: "Building trust in AI through transparency and explainability", type: "talk", room: "Main Stage", tags: [], sortOrder: 17 },
    { time: "14:50", duration: "30 min", title: "Coffee and Networking", description: "Networking break", type: "break", room: "Foyer", tags: [], sortOrder: 18 },
    { time: "15:20", duration: "20 min", title: "Designing for Human Judgment and Manager Decisions", description: "Where human judgment adds value in AI-driven work", type: "talk", room: "Main Stage", tags: [], sortOrder: 19 },
    { time: "15:40", duration: "30 min", title: "Measuring Workforce Impact Not Just AI Activity", description: "Measuring adoption, time saved and productivity", type: "talk", room: "Main Stage", tags: [], sortOrder: 20 },
    { time: "16:10", duration: "20 min", title: "Redesigning Work for AI at Scale", description: "Redesigning workflows, team structures and manager roles", type: "talk", room: "Main Stage", tags: [], sortOrder: 21 },
    { time: "16:30", duration: "20 min", title: "Scaling Workplace AI Without Losing Employee Trust", description: "Expanding AI adoption while maintaining safeguards", type: "talk", room: "Main Stage", tags: [], sortOrder: 22 },
    { time: "16:50", duration: "20 min", title: "New AI Interfaces and the Employee Experience", description: "Generative AI in voice, video, image and real-time interaction", type: "talk", room: "Main Stage", tags: [], sortOrder: 23 },
    { time: "17:10", duration: "20 min", title: "Closing Keynote: Proving the Workforce Value of AI", description: "Moving from experimentation to measurable impact", type: "keynote", room: "Main Stage", tags: [], sortOrder: 24 },
    { time: "17:30", duration: "10 min", title: "Closing Thoughts from AI Experience Live 2026", description: "Event wrap-up", type: "talk", room: "Main Stage", tags: ["Closing"], sortOrder: 25 },
    { time: "17:40", duration: "80 min", title: "Networking Drinks", description: "Evening networking and drinks reception", type: "break", room: "Drinks Area", tags: [], sortOrder: 26 },
  ];

  const sessionIds: number[] = [];
  for (const s of sessions) {
    const res = await client.query(
      `INSERT INTO sessions (day_id, time, duration, title, description, type, room, tags, sort_order)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9) RETURNING id`,
      [dayId, s.time, s.duration, s.title, s.description, s.type, s.room, JSON.stringify(s.tags), s.sortOrder]
    );
    sessionIds.push(res.rows[0].id);
  }

  // sessionIds[index] maps to sessions array position (0-based)
  // Speakers keyed by session index (0-based)
  const speakers: Array<{ sessionIdx: number; name: string; jobTitle: string; company: string; photo: string; sortOrder: number }> = [
    // session index 1: Welcome to AI Experience Live
    { sessionIdx: 1, name: "Douglas Leach", jobTitle: "Host", company: "AI Experience Live", photo: "https://api.dicebear.com/9.x/initials/svg?seed=Douglas+Leach&backgroundColor=6366f1", sortOrder: 0 },
    { sessionIdx: 1, name: "Enrique Rubio", jobTitle: "Host", company: "AI Experience Live", photo: "https://api.dicebear.com/9.x/initials/svg?seed=Enrique+Rubio&backgroundColor=8b5cf6", sortOrder: 1 },
    // session index 4: Fireside Chat
    { sessionIdx: 4, name: "Frida Monsén", jobTitle: "Speaker", company: "", photo: "https://api.dicebear.com/9.x/initials/svg?seed=Frida+Monsen&backgroundColor=06b6d4", sortOrder: 0 },
    // session index 9: Panel: From Awareness to Workforce Fluency
    { sessionIdx: 9, name: "Jo Macbeth", jobTitle: "Panelist", company: "", photo: "https://api.dicebear.com/9.x/initials/svg?seed=Jo+Macbeth&backgroundColor=10b981", sortOrder: 0 },
    { sessionIdx: 9, name: "Nicole DuBois", jobTitle: "Panelist", company: "", photo: "https://api.dicebear.com/9.x/initials/svg?seed=Nicole+DuBois&backgroundColor=f59e0b", sortOrder: 1 },
    { sessionIdx: 9, name: "Tina Boules", jobTitle: "Panelist", company: "", photo: "https://api.dicebear.com/9.x/initials/svg?seed=Tina+Boules&backgroundColor=ef4444", sortOrder: 2 },
    // session index 10: Panel: From Roles to Tasks to Work Redesign
    { sessionIdx: 10, name: "Ari Lehavi", jobTitle: "Panelist", company: "", photo: "https://api.dicebear.com/9.x/initials/svg?seed=Ari+Lehavi&backgroundColor=6366f1", sortOrder: 0 },
    { sessionIdx: 10, name: "Tracy Lowe Sheppard", jobTitle: "Panelist", company: "", photo: "https://api.dicebear.com/9.x/initials/svg?seed=Tracy+Lowe&backgroundColor=8b5cf6", sortOrder: 1 },
    // session index 14: Panel: HR Leaders, AI Risk, Policy and Regulation
    { sessionIdx: 14, name: "Clarissa Schuhmacher", jobTitle: "Panelist", company: "", photo: "https://api.dicebear.com/9.x/initials/svg?seed=Clarissa+Schuhmacher&backgroundColor=06b6d4", sortOrder: 0 },
    { sessionIdx: 14, name: "Julia Zavileyskaya", jobTitle: "Panelist", company: "", photo: "https://api.dicebear.com/9.x/initials/svg?seed=Julia+Zavileyskaya&backgroundColor=10b981", sortOrder: 1 },
    { sessionIdx: 14, name: "Anamaria Tudor", jobTitle: "Panelist", company: "", photo: "https://api.dicebear.com/9.x/initials/svg?seed=Anamaria+Tudor&backgroundColor=f59e0b", sortOrder: 2 },
    // session index 16: Panel: Governing AI Without Slowing the Business
    { sessionIdx: 16, name: "Akhilesh Nair", jobTitle: "Panelist", company: "", photo: "https://api.dicebear.com/9.x/initials/svg?seed=Akhilesh+Nair&backgroundColor=ef4444", sortOrder: 0 },
    { sessionIdx: 16, name: "Bob De Caux", jobTitle: "Panelist", company: "", photo: "https://api.dicebear.com/9.x/initials/svg?seed=Bob+De+Caux&backgroundColor=6366f1", sortOrder: 1 },
    { sessionIdx: 16, name: "Ha Cole", jobTitle: "Panelist", company: "", photo: "https://api.dicebear.com/9.x/initials/svg?seed=Ha+Cole&backgroundColor=8b5cf6", sortOrder: 2 },
    // session index 25: Closing Thoughts
    { sessionIdx: 25, name: "Douglas Leach", jobTitle: "Host", company: "AI Experience Live", photo: "https://api.dicebear.com/9.x/initials/svg?seed=Douglas+Leach&backgroundColor=6366f1", sortOrder: 0 },
    { sessionIdx: 25, name: "Enrique Rubio", jobTitle: "Host", company: "AI Experience Live", photo: "https://api.dicebear.com/9.x/initials/svg?seed=Enrique+Rubio&backgroundColor=8b5cf6", sortOrder: 1 },
  ];

  for (const sp of speakers) {
    const sessionId = sessionIds[sp.sessionIdx];
    await client.query(
      `INSERT INTO speakers (session_id, name, job_title, company, photo, bio, sort_order)
       VALUES ($1,$2,$3,$4,$5,'',$6)`,
      [sessionId, sp.name, sp.jobTitle, sp.company, sp.photo, sp.sortOrder]
    );
  }
}

export async function initializeDatabase(): Promise<void> {
  const client = await pool.connect();
  try {
    await createSchema(client);
    logger.info("Database schema ensured");

    // Check if data already exists
    const { rows } = await client.query("SELECT COUNT(*) AS count FROM days");
    const count = parseInt(rows[0].count as string, 10);

    if (count === 0) {
      logger.info("Database is empty — seeding conference data");
      await client.query("BEGIN");
      try {
        await seedData(client);
        await client.query("COMMIT");
        logger.info("Conference data seeded successfully");
      } catch (err) {
        await client.query("ROLLBACK");
        throw err;
      }
    } else {
      logger.info({ days: count }, "Database already has data — skipping seed");
    }
  } finally {
    client.release();
  }
}
