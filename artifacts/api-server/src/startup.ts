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

  // Add display-control columns if they don't exist yet (idempotent migration)
  await client.query(`
    ALTER TABLE sessions
      ADD COLUMN IF NOT EXISTS show_time boolean NOT NULL DEFAULT true,
      ADD COLUMN IF NOT EXISTS show_duration boolean NOT NULL DEFAULT true,
      ADD COLUMN IF NOT EXISTS box_color text NOT NULL DEFAULT '',
      ADD COLUMN IF NOT EXISTS dot_color text NOT NULL DEFAULT '',
      ADD COLUMN IF NOT EXISTS session_image text NOT NULL DEFAULT '',
      ADD COLUMN IF NOT EXISTS session_image_format text NOT NULL DEFAULT 'landscape',
      ADD COLUMN IF NOT EXISTS session_image_size text NOT NULL DEFAULT 'small',
      ADD COLUMN IF NOT EXISTS session_image_fit text NOT NULL DEFAULT 'cover',
      ADD COLUMN IF NOT EXISTS card_bg text NOT NULL DEFAULT '',
      ADD COLUMN IF NOT EXISTS title_color text NOT NULL DEFAULT '',
      ADD COLUMN IF NOT EXISTS text_color text NOT NULL DEFAULT '';
  `);
}

function avatar(name: string) {
  return `https://api.dicebear.com/9.x/initials/svg?seed=${encodeURIComponent(name)}&backgroundColor=8D2189&fontFamily=Figtree&textColor=ffffff`;
}

async function seedData(client: Awaited<ReturnType<typeof pool.connect>>) {
  const dayResult = await client.query(`
    INSERT INTO days (date, label, sort_order)
    VALUES ('2026-06-16', 'Tuesday, 16th June 2026', 0)
    RETURNING id;
  `);
  const dayId: number = dayResult.rows[0].id;

  const sessions: Array<{
    time: string; duration: string; title: string; description: string;
    type: string; room: string; tags: string[]; sortOrder: number;
  }> = [
    { time: "08:30", duration: "30 min", title: "Registration", description: "Registration opens, be sure to arrive early to collect your badge, enjoy a selection of hot and cold breakfast items, gourmet coffee and begin networking!", type: "break", room: "Main Lobby", tags: [], sortOrder: 0 },
    { time: "09:00", duration: "10 min", title: "Welcome to AI Experience Live", description: "", type: "talk", room: "Main Stage", tags: ["Welcome"], sortOrder: 1 },
    { time: "09:10", duration: "30 min", title: "Leadership in the Age of Intelligent Systems", description: "As AI becomes part of everyday work, HR leaders are being asked to lead differently. This opening session explores the capabilities senior leaders now need to build: judgment, trust, clear guardrails, and the ability to redesign work without losing the human core of the organisation. Expect a practical view of what responsible leadership looks like when AI starts to shape decisions, workflows and performance.", type: "keynote", room: "Main Stage", tags: [], sortOrder: 2 },
    { time: "09:40", duration: "30 min", title: "Workforce Readiness Is the New Differentiator", description: "AI success depends less on the tools themselves and more on whether the organisation is ready to adopt them well. This session explores readiness across leadership alignment, manager confidence, workforce capability, culture and operating discipline. Learn how HR can spot readiness gaps early and build the conditions for faster adoption, stronger trust and better long-term outcomes.", type: "talk", room: "Main Stage", tags: [], sortOrder: 3 },
    { time: "10:10", duration: "30 min", title: "Fireside Chat: From AI Tools to Workforce Capability", description: "Too many organisations treat AI as a series of disconnected experiments. This fireside chat looks at how HR leaders can move from isolated tools to enterprise capability, embedding AI into workflows, manager routines, learning, job design and decision-making. The focus is not technology for its own sake, but building sustainable capability that improves performance while strengthening human judgment.", type: "talk", room: "Main Stage", tags: ["Fireside Chat"], sortOrder: 4 },
    { time: "10:40", duration: "30 min", title: "Coffee and Networking", description: "Take a well-earned break in our dedicated networking space, where gourmet coffee and a curated selection of snacks await.", type: "break", room: "Foyer", tags: [], sortOrder: 5 },
    { time: "11:10", duration: "30 min", title: "From Awareness to Workforce Fluency", description: "Moving from curiosity to confident use is now a leadership challenge, not just a learning challenge. This panel explores how HR leaders can build practical AI fluency across teams without overwhelming the business. The discussion will cover manager enablement, learning design, behavioural adoption, and the difference between awareness, experimentation and real capability.", type: "panel", room: "Readiness & Capability Track", tags: ["Readiness & Capability"], sortOrder: 6 },
    { time: "11:10", duration: "30 min", title: "Designing Human-AI Workflows for Real Work", description: "AI is starting to execute work, not just support it. This session looks at how HR, operations and business leaders should design workflows where humans and AI each play the right role. It will cover oversight, escalation, decision rights and the points where manager judgment still matters most. Better workflow design is essential to trust, accountability and day-to-day performance.", type: "talk", room: "Work Redesign Track", tags: ["Work Redesign"], sortOrder: 7 },
    { time: "11:10", duration: "30 min", title: "From AI Principles to Workplace Policy", description: "Many organisations have principles for responsible AI, but fewer have workable policy. This session shows how HR leaders can translate intent into practical guardrails for employees, managers and the wider business. Expect a focus on acceptable use, permissions, oversight, escalation and how to set rules that enable adoption without losing control.", type: "talk", room: "Governance & Trust Track", tags: ["Governance & Trust"], sortOrder: 8 },
    { time: "11:40", duration: "30 min", title: "Diagnosing Workforce Readiness Gaps", description: "AI programmes often stall for people reasons, not technical ones. This session explores how to identify hidden barriers across skills, leadership behaviour, communication, culture and manager confidence before they slow progress. Learn how HR can diagnose where readiness is weak, prioritise interventions and create the conditions for stronger adoption.", type: "panel", room: "Readiness & Capability Track", tags: ["Readiness & Capability"], sortOrder: 9 },
    { time: "11:40", duration: "30 min", title: "From Roles to Tasks to Work Redesign", description: "AI is accelerating the shift from fixed roles to more flexible work design. This panel explores what that means for job architecture, task allocation, internal mobility and workforce agility. Learn how HR leaders can rethink work in a way that improves adaptability without creating confusion over accountability, performance or ownership.", type: "panel", room: "Work Redesign Track", tags: ["Work Redesign"], sortOrder: 10 },
    { time: "11:40", duration: "30 min", title: "Governing AI at Scale", description: "As adoption grows, governance can no longer sit only in IT or risk. This session explores the role HR leaders need to play in governing AI at work across policy, workforce impact, vendor exposure, model change, accountability and employee trust. Learn how governance needs to evolve once AI moves from pilot activity to everyday use across the organisation.", type: "talk", room: "Governance & Trust Track", tags: ["Governance & Trust"], sortOrder: 11 },
    { time: "12:10", duration: "30 min", title: "Leading Through AI-Driven Change", description: "AI adoption creates uncertainty, resistance and mixed confidence across the workforce. This session looks at the leadership behaviours that help people move through change with clarity. Topics include communication, psychological safety, manager capability and trust. Learn how HR leaders can shape the human side of AI transformation so adoption sticks.", type: "talk", room: "Readiness & Capability Track", tags: ["Readiness & Capability"], sortOrder: 12 },
    { time: "12:10", duration: "30 min", title: "Accountability in AI-Augmented Decisions", description: "When AI influences or executes work, accountability can become blurred very quickly. This session explores how HR leaders can help define decision rights, manager responsibilities, escalation paths and clear ownership. Learn how to avoid diffusion of accountability and build confidence in how AI-supported decisions are made.", type: "talk", room: "Work Redesign Track", tags: ["Work Redesign"], sortOrder: 13 },
    { time: "12:10", duration: "30 min", title: "What HR Leaders Need to Do Now on AI Risk, Policy and Regulation", description: "Regulatory expectations are rising, but HR cannot wait for legal teams to solve everything. This panel explores what HR leaders need to put in place now across policy, documentation, training, governance and workforce safeguards. The focus is practical: how to stay ready, reduce risk and support responsible adoption without slowing the business.", type: "panel", room: "Governance & Trust Track", tags: ["Governance & Trust"], sortOrder: 14 },
    { time: "12:40", duration: "60 min", title: "Networking Lunch", description: "Enjoy a generous spread of great food while catching up with peers and continuing the day's conversations in a relaxed, social setting. It's the perfect moment to meet our sponsors, connect with new faces, and build relationships that last beyond the event.", type: "break", room: "Dining Area", tags: [], sortOrder: 15 },
    { time: "13:40", duration: "40 min", title: "Governing AI Without Slowing the Business", description: "The challenge is not whether to govern AI, but how to do it without killing momentum. This panel looks at the real tensions leaders face between innovation, risk, trust and speed. Hear how organisations are handling those trade-offs in practice, and where HR has a critical role in setting guardrails, building confidence and keeping the business moving.", type: "panel", room: "Main Stage", tags: [], sortOrder: 16 },
    { time: "14:20", duration: "30 min", title: "Employee Trust as Infrastructure for AI Adoption", description: "Trust is not a communications issue, it is an operating requirement. This session explores how organisations earn trust in AI through transparency, explainability, human oversight and consistent decision-making. Learn what HR leaders can do to build confidence among employees and managers, and why trust is essential to sustained adoption.", type: "talk", room: "Main Stage", tags: [], sortOrder: 17 },
    { time: "14:50", duration: "30 min", title: "Measuring Workforce Impact Not Just AI Activity", description: "Too many AI programmes report activity instead of value. This session explores how HR leaders can measure the impact that matters: adoption, time saved, manager effectiveness, productivity, capability growth, workforce risk and business outcomes. Better measurement supports clearer decision-making, stronger investment cases and more disciplined scaling.", type: "talk", room: "Main Stage", tags: [], sortOrder: 18 },
    { time: "15:20", duration: "20 min", title: "Designing for Human Judgment and Manager Decision-Making", description: "As AI gets more capable, the value of human judgment becomes more important, not less. This session explores where leaders, managers and experts still add distinctive value, and how work should be designed to protect those moments. Learn how to combine automation with judgment in a way that improves decisions rather than weakening them.", type: "talk", room: "Main Stage", tags: [], sortOrder: 19 },
    { time: "15:40", duration: "30 min", title: "Coffee and Networking", description: "Grab a fresh coffee and a sweet treat as you take a moment to recharge, reconnect with peers, and explore sponsor stands.\n\nThis is your final chance to network before the Power Pulse Sessions begin, refuel now for a high-energy finale packed with sharp insights and bold ideas.", type: "break", room: "Foyer", tags: [], sortOrder: 20 },
    { time: "16:10", duration: "20 min", title: "New AI Interfaces and the Employee Experience", description: "Generative AI is moving beyond chat into voice, video, image and real-time interaction. This session explores what that means for employee experience, learning, collaboration and manager workflows. Learn where new interfaces could improve access and productivity, and where HR leaders need to think carefully about authenticity, consent and trust.", type: "talk", room: "Main Stage", tags: ["Power Pulse"], sortOrder: 21 },
    { time: "16:30", duration: "20 min", title: "Scaling Workplace AI Without Losing Employee Trust", description: "Scaling AI is not just a technical challenge, it is a leadership and trust challenge. This session explores how organisations expand adoption while keeping safeguards, transparency and employee confidence intact. Learn how to pace rollout, communicate clearly and avoid the trust gaps that often appear when early pilots become enterprise programmes.", type: "talk", room: "Main Stage", tags: ["Power Pulse"], sortOrder: 22 },
    { time: "16:50", duration: "20 min", title: "Redesigning Work for AI at Scale: Productivity, Performance, and Accountability", description: "Moving from pilots to scale means redesigning real work, not just adding tools on top. This session examines workflows, team structures, manager roles and decision rights as AI becomes embedded in everyday operations. Learn why many investments fail to translate into measurable productivity, and how intentional work design helps unlock performance, accountability and lasting value.", type: "talk", room: "Main Stage", tags: ["Power Pulse"], sortOrder: 23 },
    { time: "17:10", duration: "20 min", title: "Closing Keynote: Proving the Workforce Value of AI in 2026", description: "Boards are now asking harder questions about value, and HR leaders need sharper answers. This closing keynote explores how to move from experimentation to measurable impact across productivity, capability, cost, risk and business performance. Learn why AI investments often underperform, what strong value cases look like, and how to link AI strategy to outcomes the executive team actually cares about.", type: "keynote", room: "Main Stage", tags: [], sortOrder: 24 },
    { time: "17:30", duration: "10 min", title: "Closing Thoughts from AI Experience Live 2026", description: "", type: "talk", room: "Main Stage", tags: ["Closing"], sortOrder: 25 },
    { time: "17:40", duration: "80 min", title: "Networking Drinks", description: "Unwind and celebrate the day's insights with a well-earned drink and great company. Enjoy a curated selection of beverages and lively conversation as you connect with peers, speakers, and sponsors in a relaxed, sociable atmosphere. It's the perfect way to wrap up the summit and spark lasting connections.", type: "break", room: "Drinks Area", tags: [], sortOrder: 26 },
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

  // sessionIds index matches sessions array (0-based)
  const speakers: Array<{ sessionIdx: number; name: string; jobTitle: string; company: string; sortOrder: number }> = [
    // idx 1: Welcome
    { sessionIdx: 1, name: "Douglas Leach", jobTitle: "Founder", company: "People Strategy Hub", sortOrder: 0 },
    { sessionIdx: 1, name: "Enrique Rubio", jobTitle: "Founder", company: "Hacking HR", sortOrder: 1 },
    // idx 4: Fireside Chat
    { sessionIdx: 4, name: "Frida Monsén", jobTitle: "Global Head of L&D Strategy & Portfolio", company: "Vattenfall", sortOrder: 0 },
    // idx 6: From Awareness to Workforce Fluency (panel)
    { sessionIdx: 6, name: "Jo Macbeth", jobTitle: "(former) Head of Talent, Capability & EVP", company: "Linnaeus", sortOrder: 0 },
    { sessionIdx: 6, name: "Nicole DuBois", jobTitle: "Chief Human Resources Officer", company: "Graham Windham", sortOrder: 1 },
    { sessionIdx: 6, name: "Tina Boules", jobTitle: "Head of AI", company: "J.P. Morgan Private Bank", sortOrder: 2 },
    // idx 10: From Roles to Tasks to Work Redesign (panel)
    { sessionIdx: 10, name: "Ari Lehavi", jobTitle: "Head of Applied AI", company: "Moody's", sortOrder: 0 },
    { sessionIdx: 10, name: "Tracy Lowe Sheppard", jobTitle: "Head of Human Resources", company: "2 Sisters Food Group", sortOrder: 1 },
    // idx 12: Leading Through AI-Driven Change
    { sessionIdx: 12, name: "Clarissa Schuhmacher", jobTitle: "Head of Capabilities, Leadership & Culture", company: "Imperial Brands", sortOrder: 0 },
    { sessionIdx: 12, name: "Julia Zavileyskaya", jobTitle: "Chief People Officer", company: "DataArt", sortOrder: 1 },
    { sessionIdx: 12, name: "Anamaria Tudor", jobTitle: "SVP - Global Human Resources Director", company: "Global Blue", sortOrder: 2 },
    // idx 14: What HR Leaders Need to Do Now (panel)
    { sessionIdx: 14, name: "Julia Zavileyskaya", jobTitle: "Chief People Officer", company: "DataArt", sortOrder: 0 },
    { sessionIdx: 14, name: "Anamaria Tudor", jobTitle: "SVP - Global Human Resources Director", company: "Global Blue", sortOrder: 1 },
    // idx 16: Governing AI Without Slowing the Business (panel)
    { sessionIdx: 16, name: "Akhilesh Nair", jobTitle: "Senior Executive, Global Head of Talent Supply Chain", company: "NTT Data", sortOrder: 0 },
    { sessionIdx: 16, name: "Bob De Caux", jobTitle: "Chief AI Officer", company: "IFS", sortOrder: 1 },
    { sessionIdx: 16, name: "Ha Cole", jobTitle: "Chief AI Officer EMEA", company: "Microsoft Elevate", sortOrder: 2 },
    // idx 25: Closing Thoughts
    { sessionIdx: 25, name: "Douglas Leach", jobTitle: "Founder", company: "People Strategy Hub", sortOrder: 0 },
    { sessionIdx: 25, name: "Enrique Rubio", jobTitle: "Founder", company: "Hacking HR", sortOrder: 1 },
  ];

  for (const sp of speakers) {
    const sessionId = sessionIds[sp.sessionIdx];
    await client.query(
      `INSERT INTO speakers (session_id, name, job_title, company, photo, bio, sort_order)
       VALUES ($1,$2,$3,$4,$5,'',$6)`,
      [sessionId, sp.name, sp.jobTitle, sp.company, avatar(sp.name), sp.sortOrder]
    );
  }
}

export async function initializeDatabase(): Promise<void> {
  const client = await pool.connect();
  try {
    await createSchema(client);
    logger.info("Database schema ensured");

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
