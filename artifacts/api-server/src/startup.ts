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

    CREATE TABLE IF NOT EXISTS session_types (
      id varchar(50) PRIMARY KEY,
      label text NOT NULL,
      bg_color text NOT NULL DEFAULT '#f5f5f4',
      text_color text NOT NULL DEFAULT '',
      icon_emoji text NOT NULL DEFAULT '',
      icon_image text NOT NULL DEFAULT '',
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

    CREATE TABLE IF NOT EXISTS uploads (
      id varchar(36) PRIMARY KEY,
      data bytea NOT NULL,
      mime_type text NOT NULL DEFAULT 'image/webp',
      created_at text NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS streams (
      id serial PRIMARY KEY,
      label text NOT NULL,
      color text NOT NULL DEFAULT '#E74F3E',
      sort_order integer NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS stream_settings (
      id integer PRIMARY KEY DEFAULT 1,
      pill_radius text NOT NULL DEFAULT 'full',
      band_opacity integer NOT NULL DEFAULT 10,
      column_gap integer NOT NULL DEFAULT 12
    );
  `);

  // Idempotent column migrations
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
      ADD COLUMN IF NOT EXISTS session_image_focal_x integer NOT NULL DEFAULT 50,
      ADD COLUMN IF NOT EXISTS session_image_focal_y integer NOT NULL DEFAULT 50,
      ADD COLUMN IF NOT EXISTS card_bg text NOT NULL DEFAULT '',
      ADD COLUMN IF NOT EXISTS title_color text NOT NULL DEFAULT '',
      ADD COLUMN IF NOT EXISTS text_color text NOT NULL DEFAULT '',
      ADD COLUMN IF NOT EXISTS bullet_color text NOT NULL DEFAULT '',
      ADD COLUMN IF NOT EXISTS tag_styles jsonb NOT NULL DEFAULT '[]',
      ADD COLUMN IF NOT EXISTS show_type boolean NOT NULL DEFAULT true,
      ADD COLUMN IF NOT EXISTS session_image_bleed_width text NOT NULL DEFAULT 'medium',
      ADD COLUMN IF NOT EXISTS session_image_bleed_gradient text NOT NULL DEFAULT 'medium',
      ADD COLUMN IF NOT EXISTS sub_track_label text NOT NULL DEFAULT '',
      ADD COLUMN IF NOT EXISTS show_title boolean NOT NULL DEFAULT true,
      ADD COLUMN IF NOT EXISTS show_room boolean NOT NULL DEFAULT true,
      ADD COLUMN IF NOT EXISTS show_tags boolean NOT NULL DEFAULT true,
      ADD COLUMN IF NOT EXISTS show_speakers boolean NOT NULL DEFAULT true,
      ADD COLUMN IF NOT EXISTS show_description boolean NOT NULL DEFAULT true,
      ADD COLUMN IF NOT EXISTS show_bullets boolean NOT NULL DEFAULT true;
  `);

  // Rename header_note → header_title / show_header_note → show_header_title.
  // Three cases handled idempotently:
  //   Case 1 (fresh DB or old DB, both before this rename): header_note exists, header_title
  //           does NOT → RENAME COLUMN preserves every row's value exactly, including
  //           show_header_note = false.
  //   Case 2 (partial migration: both columns exist from a previous startup run that added
  //           header_title before the rename logic was in place): sync all rows from the old
  //           columns to the new ones unconditionally so no boolean state is lost.
  //   Case 3 (rename already ran on a previous startup): neither branch fires; no-op.
  await client.query(`
    DO $$
    BEGIN
      -- Case 1: rename in place (preferred — zero data loss for all rows and types)
      IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'sessions' AND column_name = 'header_note'
      ) AND NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'sessions' AND column_name = 'header_title'
      ) THEN
        ALTER TABLE sessions RENAME COLUMN header_note TO header_title;
        ALTER TABLE sessions RENAME COLUMN show_header_note TO show_header_title;

      -- Case 2: both columns present (partial migration) → sync all rows then drop old columns
      --         so future restarts cannot re-enter this branch and overwrite user edits
      ELSIF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'sessions' AND column_name = 'header_note'
      ) AND EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'sessions' AND column_name = 'header_title'
      ) THEN
        UPDATE sessions
           SET header_title      = header_note,
               show_header_title = show_header_note;
        ALTER TABLE sessions DROP COLUMN header_note;
        ALTER TABLE sessions DROP COLUMN show_header_note;

      -- Case 3: neither old column exists — add the new columns directly (edge case: truly
      --         fresh DB where the ADD COLUMN block above was somehow skipped)
      ELSIF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'sessions' AND column_name = 'header_title'
      ) THEN
        ALTER TABLE sessions
          ADD COLUMN header_title     text    NOT NULL DEFAULT '',
          ADD COLUMN show_header_title boolean NOT NULL DEFAULT true;
      END IF;
    END $$;
  `);

  await client.query(`
    ALTER TABLE speakers
      ADD COLUMN IF NOT EXISTS company_logo text NOT NULL DEFAULT '';
  `);

  await client.query(`
    ALTER TABLE session_types
      ADD COLUMN IF NOT EXISTS outline_color text NOT NULL DEFAULT '';
  `);

  // Ensure default stream_settings row exists
  await client.query(`
    INSERT INTO stream_settings (id, pill_radius, band_opacity, column_gap)
    VALUES (1, 'full', 10, 12)
    ON CONFLICT (id) DO NOTHING;
  `);
}

async function applyDataMigrations(client: Awaited<ReturnType<typeof pool.connect>>) {
  // Update session type colours — runs on every boot so admin edits persist but
  // a code-level palette change will propagate on next restart.
  await client.query(`
    INSERT INTO session_types (id, label, bg_color, text_color, icon_emoji, icon_image, sort_order) VALUES
    ('keynote',    'Keynote',    '#E74F3E', '#FFFFFF',  '🎤', '', 0),
    ('talk',       'Talk',       '#dbeafe', '#1e3a5f',  '💬', '', 1),
    ('workshop',   'Workshop',   '#fef3c7', '#92400e',  '🛠️', '', 2),
    ('panel',      'Panel',      '#fef9c3', '#78350f',  '👥', '', 3),
    ('break',      'Break',      '#f5f5f4', '#78716c',  '☕', '', 4),
    ('networking', 'Networking', '#ede9fe', '#4c1d95',  '🤝', '', 5)
    ON CONFLICT (id) DO UPDATE SET
      bg_color   = EXCLUDED.bg_color,
      text_color = EXCLUDED.text_color;
  `);

  // Rename legacy track room names → canonical track names
  await client.query(`
    UPDATE sessions SET room = 'Decision Forum'
    WHERE room = 'Strategy, Decisions and Influence';
  `);
  await client.query(`
    UPDATE sessions SET room = 'Insight Studio'
    WHERE room = 'Data, Governance and Activation';
  `);
  await client.query(`
    UPDATE sessions SET room = 'Challenge Lab'
    WHERE room = '' AND type = 'workshop';
  `);

  // Assign box_color to Decision Forum sessions that don't have one yet
  await client.query(`
    UPDATE sessions
    SET box_color = '#166534'
    WHERE room = 'Decision Forum'
      AND (box_color = '' OR box_color IS NULL);
  `);
}

async function clearData(client: Awaited<ReturnType<typeof pool.connect>>) {
  await client.query(`TRUNCATE TABLE speakers, sessions, session_types, days RESTART IDENTITY CASCADE`);
}

async function seedData(client: Awaited<ReturnType<typeof pool.connect>>) {
  // --- Day ---
  const dayResult = await client.query(`
    INSERT INTO days (date, label, sort_order)
    VALUES ('2026-09-03', '3rd September 2026', 0)
    RETURNING id;
  `);
  const dayId: number = dayResult.rows[0].id;

  // --- Session Types ---
  await client.query(`
    INSERT INTO session_types (id, label, bg_color, text_color, icon_emoji, icon_image, sort_order) VALUES
    ('keynote',    'Keynote',    '#E74F3E', '#FFFFFF',  '🎤', '', 0),
    ('talk',       'Talk',       '#dbeafe', '#1e3a5f',  '💬', '', 1),
    ('workshop',   'Workshop',   '#fef3c7', '#92400e',  '🛠️', '', 2),
    ('panel',      'Panel',      '#fef9c3', '#78350f',  '👥', '', 3),
    ('break',      'Break',      '#f5f5f4', '#78716c',  '☕', '', 4),
    ('networking', 'Networking', '#ede9fe', '#4c1d95',  '🤝', '', 5)
    ON CONFLICT (id) DO UPDATE SET
      bg_color   = EXCLUDED.bg_color,
      text_color = EXCLUDED.text_color;
  `);

  // --- Sessions ---
  type Session = {
    time: string; duration: string; title: string; description: string;
    type: string; room: string; tags: string[]; sortOrder: number;
    boxColor?: string;
  };

  const sessions: Session[] = [
    {
      time: "08:00", duration: "60",
      title: "Registration",
      description: "A full hour to collect your badge, grab breakfast and coffee, and ease into the day with useful early conversations. The best time to get oriented, settle in, and make a few first introductions before the programme begins. | • Arrive early and ease into the day without rushing | • Meet peers, speakers and sponsors while diaries are still open | • Line up useful follow-ups before the first session begins",
      type: "break", room: "", tags: [], sortOrder: 0,
    },
    {
      time: "09:00", duration: "10",
      title: "Set Your North Star: Welcome to the HR Analytics Summit",
      description: "A short opening to set the tone for a decision-led day. Covers how the streams fit together, where the practical takeaways sit, and how to make the most of the networking built into the agenda. | • Set a clear focus for the day and the questions that matter most | • Understand how the agenda is structured and where each stream goes deep | • Make smarter choices about where to spend your time and who to meet",
      type: "talk", room: "", tags: [], sortOrder: 1,
    },
    {
      time: "09:10", duration: "30",
      title: "From Pilot to Proof: AI That Holds Up in Real Decisions",
      description: "A grounded opening keynote on where AI is genuinely improving people decisions, and what makes its use credible. The focus is not hype, but what holds up under scrutiny when leaders start asking harder questions. | • Separate real value from noise in current AI use cases | • Apply guardrails that make AI defensible: evaluation, monitoring, clear ownership | • Sharpen the questions leaders should ask before moving beyond experimentation",
      type: "keynote", room: "", tags: ["AI in HR", "Governance & Risk", "People Analytics"], sortOrder: 2,
    },
    {
      time: "09:40", duration: "30",
      title: "The Baseline Peace Treaty: How HR and Finance Agreed the Numbers",
      description: "When teams cannot agree on the baseline, decisions stall. This session explores how workforce metrics are stabilised through clear ownership, shared definitions and practical governance that avoids unnecessary bureaucracy. | • Build clearer metric contracts around definitions, refresh and exceptions | • Reduce duelling numbers without creating a governance swamp | • Put in place a rhythm that keeps HR and Finance aligned month after month",
      type: "talk", room: "", tags: ["People Data", "Workforce Finance", "Governance & Risk"], sortOrder: 3,
    },
    {
      time: "10:10", duration: "30",
      title: "The Evidence Layer: Turning People Data into Trusted Workforce Insight",
      description: "A practical look at what it takes to make workforce reporting trusted at scale. The focus is on data foundations, governance disciplines and reporting standards that support faster, more confident decisions. | • Establish the minimum data foundation for consistent workforce insight | • Keep definitions stable with lineage, ownership and refresh discipline | • Expand access to insight without losing consistency or trust",
      type: "talk", room: "", tags: ["People Data", "HR Tech & Systems", "Governance & Risk"], sortOrder: 4,
    },
    {
      time: "10:40", duration: "40",
      title: "Coffee and Networking",
      description: "A longer morning break designed for real conversations. Time to compare notes from the opening plenaries, meet sponsors, and connect with peers facing similar challenges before the streams begin. | • Continue the morning's conversations while ideas are still fresh | • Meet sponsors and explore methods, tools and case examples | • Use the break to make deliberate, useful introductions",
      type: "break", room: "", tags: [], sortOrder: 5,
    },
    {
      time: "11:20", duration: "40",
      title: "The Board Pack Test: What Makes Workforce Insight Decision-Ready?",
      description: "A practical panel on what senior leaders need to see before signing off action. The focus is on what makes a workforce decision pack credible, clear and commercially useful. | • Define what a decision pack must include to secure confident sign-off | • Understand which assumptions, sensitivities and risks matter most | • Compare how different organisations prepare leadership-ready workforce decisions",
      type: "panel", room: "Strategy, Decisions and Influence", tags: ["Workforce Finance", "Strategic Workforce Planning", "People Analytics"], sortOrder: 6,
    },
    {
      time: "11:20", duration: "40",
      title: "From Dashboard to Decision: How People Analytics Gets Used in the Flow of Work",
      description: "A practical look at how insight becomes useful when it shows up inside the moments where leaders and managers make decisions. The focus is on embedding trusted metrics into real workflows, not building more reporting for its own sake. | • Move insight closer to where decisions happen: manager actions, HR operations, approvals and planning | • Reduce shadow reporting by making the governed path faster and easier to use | • Track adoption through changed decisions, not just dashboard clicks",
      type: "talk", room: "Data, Governance and Activation", tags: ["People Analytics", "Operating Model", "HR Tech & Systems"], sortOrder: 7, boxColor: "#1f4e78",
    },
    {
      time: "11:20", duration: "40",
      title: "One Question, One Page: Build a Decision-Ready Workforce Pack",
      description: "A hands-on workshop built around a live workforce question. Small groups will turn a broad challenge into a practical decision pack with options, assumptions, owners and next steps. | • Work through a live decision in a more practical, collaborative format | • Pressure-test assumptions with peers from different organisations | • Leave with a decision-pack structure you can use internally straight away",
      type: "workshop", room: "", tags: ["Strategic Workforce Planning", "Workforce Finance", "Operating Model"], sortOrder: 8, boxColor: "#c88a1a",
    },
    {
      time: "12:00", duration: "40",
      title: "The Trade-Off Triangle: Hire, Redeploy or Outsource Under Pressure",
      description: "A framework for recurring workforce trade-offs, built for real-world constraints rather than ideal conditions. The focus is on making choices clearer when cost, speed and capability all matter at once. | • Structure choices such as hire vs redeploy vs outsource with greater clarity | • Avoid analysis paralysis by setting practical evidence thresholds | • Use a one-page approach that speeds up leadership alignment",
      type: "talk", room: "Strategy, Decisions and Influence", tags: ["Strategic Workforce Planning", "Skills & Mobility", "Workforce Finance"], sortOrder: 9,
    },
    {
      time: "12:00", duration: "40",
      title: "From Insight to Action: Embedding Workforce Signals into Everyday Decisions",
      description: "A practical look at how better workforce signals influence action when they are embedded into day-to-day workflows, not left sitting in dashboards or reports. | • Identify where better signals can change manager and HR decisions fastest | • Connect insight to operational actions, not just reporting | • Improve adoption by making the governed path the easiest path",
      type: "talk", room: "Data, Governance and Activation", tags: ["HR Tech & Systems", "Operating Model", "People Data"], sortOrder: 10, boxColor: "#1f4e78",
    },
    {
      time: "12:00", duration: "40",
      title: "The Rules of the Game: A Working Session on Metrics, Exceptions and Trust",
      description: "An interactive session on the messy reality of governance. Delegates will compare how they define metrics, handle exceptions, and decide what belongs in the official version of the truth. | • Compare real-world approaches to definitions, ownership and exception handling | • Explore where governance adds confidence and where it slows things down | • Leave with practical ideas for reducing metric disputes in your own organisation",
      type: "workshop", room: "", tags: ["People Data", "Governance & Risk", "Operating Model"], sortOrder: 11,
    },
    {
      time: "12:40", duration: "60",
      title: "Lunch",
      description: "A full lunch break for useful conversation and follow-ups. A good moment to benchmark approaches with peers, continue meetings, and pressure-test ideas while the morning sessions are still fresh. | • Continue conversations and compare approaches in a less formal setting | • Use the time for sponsor and peer meetings | • Reset properly before the afternoon stream sessions begin",
      type: "break", room: "", tags: [], sortOrder: 12,
    },
    {
      time: "13:40", duration: "40",
      title: "From \"Soft\" to Signed-Off: Making the Workforce Economics Case",
      description: "A panel discussion on how workforce decisions are translated into a business case leaders recognise. The focus is on cost, capacity, delivery impact, and what actually stands up in front of Finance. | • Connect workforce choices to cost, capacity and delivery outcomes | • Understand what tends to get challenged and how to prepare for it | • Compare how others make the workforce economics case internally",
      type: "panel", room: "Strategy, Decisions and Influence", tags: ["Workforce Finance", "Productivity", "People Analytics"], sortOrder: 13,
    },
    {
      time: "13:40", duration: "40",
      title: "Guardrails with Receipts: AI Governance, Monitoring and Audit Trail",
      description: "A practical look at AI governance for leaders who need confidence after rollout, not just before it. The focus is on evidence, oversight, monitoring and accountability that remain workable over time. | • Define what \"good enough\" evidence looks like before scaling beyond pilots | • Monitor drift, performance and unintended outcomes with more discipline | • Set clear sign-off, ownership, documentation and oversight routines",
      type: "talk", room: "Data, Governance and Activation", tags: ["AI in HR", "Governance & Risk", "People Data"], sortOrder: 14, boxColor: "#1f4e78",
    },
    {
      time: "13:40", duration: "40",
      title: "Measure Friction, Not People: Where Should the Productivity Line Be?",
      description: "A facilitated workshop on one of the most contested topics in people analytics. Designed to surface disagreement, compare boundaries, and explore what responsible productivity measurement really looks like in practice. | • Debate what should and should not be measured in the name of productivity | • Compare how different organisations balance performance and trust | • Leave with clearer principles for fairer, more useful measurement",
      type: "workshop", room: "", tags: ["Productivity", "People Analytics", "Governance & Risk"], sortOrder: 15,
    },
    {
      time: "14:20", duration: "40",
      title: "Skills That Move Capacity: Mobility, Reskilling and Build vs Buy",
      description: "A practical presentation on using skills as a capacity lever rather than a taxonomy exercise. The focus is on the decisions that shift outcomes in-year, not theoretical maturity models. | • Redeploy capacity faster through skills signals and internal movement | • Make build vs buy decisions grounded in speed, cost and feasibility | • Keep skills useful through stronger governance and refresh discipline",
      type: "talk", room: "Strategy, Decisions and Influence", tags: ["Skills & Mobility", "Strategic Workforce Planning", "Productivity"], sortOrder: 16,
    },
    {
      time: "14:20", duration: "40",
      title: "Beyond the Deck: The People Analytics Operating Model That Wins Influence",
      description: "A practical session on how people analytics teams build traction with leaders, not just interest. The focus is on prioritisation, stakeholder ownership and follow-through, so insight changes decisions instead of getting praised and parked. | • Prioritise work around business questions leaders are prepared to act on | • Use decision contracts and clearer ownership to improve follow-through | • Show traction through adoption, action and decision quality, not activity alone",
      type: "talk", room: "Data, Governance and Activation", tags: ["People Analytics", "Operating Model", "People Data"], sortOrder: 17, boxColor: "#1f4e78",
    },
    {
      time: "14:20", duration: "40",
      title: "Beyond the Survey Score: Employee Listening That Actually Changes Action",
      description: "A workshop for testing where employee listening creates value, and where it becomes noise. Built around real examples, debate and peer comparison, this session explores what should be measured, what should be dropped, and what leaders genuinely act on. | • Debate which listening signals deserve attention, and which create more heat than insight | • Compare how organisations move from survey data to action without over-measuring | • Leave with a sharper view of what to keep, what to stop, and what to escalate",
      type: "workshop", room: "", tags: ["Employee Listening", "People Analytics", "Operating Model"], sortOrder: 18,
    },
    {
      time: "15:00", duration: "40",
      title: "Coffee and Networking",
      description: "A longer afternoon break to reconnect, continue key discussions, and reset before the closing block. A good chance to speak with sponsors and peers while the main themes are still fresh. | • Reconnect with people you want to follow up with before the day closes | • Continue sponsor and peer meetings with more time to talk properly | • Use the break to line up next steps while everyone is still together",
      type: "break", room: "", tags: [], sortOrder: 19,
    },
    {
      time: "15:40", duration: "20",
      title: "From What-If to What-Now: Turning a Workforce Question into Action",
      description: "A compact, practical session on moving from a workforce question to a decision-ready action plan. Built to be clear, useful and immediately transferable back into day-to-day work. | • Frame the question in a way leaders can respond to quickly | • Surface the assumptions that matter most | • Translate uncertainty into a clearer next step",
      type: "talk", room: "", tags: ["Strategic Workforce Planning", "Workforce Finance", "Operating Model"], sortOrder: 20,
    },
    {
      time: "16:00", duration: "20",
      title: "Before the Spotlight: Pay Transparency Readiness That Reduces Risk",
      description: "A practical look at what typically breaks first in pay transparency work, and how to sequence remediation without creating noise. Built for organisations that want a sensible, defensible starting point. | • Identify the common fault lines: roles, architecture, data gaps, governance | • Use a readiness checklist that reduces risk and surprises | • Prioritise fixes in a sequence leaders can support and fund",
      type: "talk", room: "", tags: ["Pay Transparency", "Governance & Risk", "People Data"], sortOrder: 21,
    },
    {
      time: "16:20", duration: "20",
      title: "Skills in the Flow of Work: Making Better Decisions Where Work Happens",
      description: "A focused look at how skills signals become useful when they shape day-to-day manager and HR decisions. The emphasis is on action, not administration. | • Focus on decisions where skills delivers value first | • Embed better signals into everyday manager and HRBP workflows | • Improve adoption by making action easier and more consistent",
      type: "talk", room: "", tags: ["Skills & Mobility", "HR Tech & Systems", "Operating Model"], sortOrder: 22,
    },
    {
      time: "16:40", duration: "20",
      title: "Outside In: Using Market Signals Without Losing the Plot",
      description: "A short, practical session on bringing external market signals into workforce decisions without overcomplicating the picture. Useful for leaders weighing skills supply, location and capability constraints. | • Understand where external signals add value and where they distract | • Bring labour market context into planning without over-engineering it | • Use outside-in inputs to sharpen assumptions, not replace judgement",
      type: "talk", room: "", tags: ["Strategic Workforce Planning", "Skills & Mobility", "People Analytics"], sortOrder: 23,
    },
    {
      time: "17:00", duration: "10",
      title: "Closing Thoughts from HRAS 2026",
      description: "A short close to tie together the day's key themes and send delegates away with clear next steps. | • Capture the threads that ran across the day's sessions | • Set a clear direction for what comes next | • Close with energy and focus",
      type: "talk", room: "", tags: [], sortOrder: 24,
    },
    {
      time: "17:10", duration: "80",
      title: "Networking Drinks",
      description: "An informal close to the day. A chance to continue the most important conversations while they are still fresh, meet people you did not get to during the day, and follow up with speakers and sponsors in a more relaxed setting. | • Continue key conversations before everyone heads off | • Connect with speakers, sponsors and peers in a relaxed setting | • Line up the follow-ups that matter most before the day is done",
      type: "networking", room: "", tags: [], sortOrder: 25,
    },
  ];

  // Batch insert all sessions in one query
  await client.query(
    `INSERT INTO sessions
       (day_id, time, duration, title, description, type, room, tags, sort_order,
        show_time, show_duration, box_color, dot_color,
        session_image, session_image_format, session_image_size, session_image_fit,
        card_bg, title_color, text_color, bullet_color, tag_styles)
     SELECT
       $1, unnest($2::text[]), unnest($3::text[]), unnest($4::text[]), unnest($5::text[]),
       unnest($6::text[]), unnest($7::text[]), unnest($8::jsonb[]), unnest($9::int[]),
       true, true, unnest($10::text[]), '',
       '', 'landscape', 'small', 'cover', '', '', '', '', '[]'::jsonb`,
    [
      dayId,
      sessions.map(s => s.time),
      sessions.map(s => s.duration),
      sessions.map(s => s.title),
      sessions.map(s => s.description),
      sessions.map(s => s.type),
      sessions.map(s => s.room),
      sessions.map(s => JSON.stringify(s.tags)),
      sessions.map(s => s.sortOrder),
      sessions.map(s => s.boxColor ?? ""),
    ]
  );
}

export async function initializeDatabase(): Promise<void> {
  const client = await pool.connect();
  try {
    await createSchema(client);
    logger.info("Database schema ensured");

    const forceReseed = process.env.FORCE_RESEED === "true";

    if (forceReseed) {
      logger.info("FORCE_RESEED=true — clearing and reseeding database");
      await client.query("BEGIN");
      try {
        await clearData(client);
        await seedData(client);
        await client.query("COMMIT");
        logger.info("Database reseeded successfully");
      } catch (err) {
        await client.query("ROLLBACK");
        throw err;
      }
    } else {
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
    }

    // Always run idempotent data migrations (colour updates, room renames, etc.)
    await applyDataMigrations(client);
    logger.info("Data migrations applied");
  } finally {
    client.release();
  }
}
