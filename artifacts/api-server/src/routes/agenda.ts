import { Router, type IRouter } from "express";
import { db } from "@workspace/db";
import {
  daysTable,
  sessionsTable,
  speakersTable,
  sessionTypesTable,
} from "@workspace/db/schema";
import { eq, asc } from "drizzle-orm";

const DEFAULT_SESSION_TYPES = [
  { id: "keynote",    label: "Keynote",    bgColor: "#E74F3E", textColor: "#FFFFFF", iconEmoji: "🎤", sortOrder: 0 },
  { id: "talk",       label: "Talk",       bgColor: "#f5f5f4", textColor: "#44403c", iconEmoji: "💬", sortOrder: 1 },
  { id: "workshop",   label: "Workshop",   bgColor: "#fef9c3", textColor: "#1c1917", iconEmoji: "🛠️", sortOrder: 2 },
  { id: "panel",      label: "Panel",      bgColor: "#F7E25E", textColor: "#1c1917", iconEmoji: "👥", sortOrder: 3 },
  { id: "break",      label: "Break",      bgColor: "#fafaf9", textColor: "#78716c", iconEmoji: "☕", sortOrder: 4 },
  { id: "networking", label: "Networking", bgColor: "#F7E25E", textColor: "#1c1917", iconEmoji: "🤝", sortOrder: 5 },
];

async function ensureDefaultSessionTypes() {
  const existing = await db.select().from(sessionTypesTable);
  if (existing.length === 0) {
    await db.insert(sessionTypesTable).values(DEFAULT_SESSION_TYPES);
  }
}

const router: IRouter = Router();

async function getDaysWithSessions() {
  const days = await db
    .select()
    .from(daysTable)
    .orderBy(asc(daysTable.sortOrder));

  const sessions = await db
    .select()
    .from(sessionsTable)
    .orderBy(asc(sessionsTable.sortOrder));

  const speakers = await db
    .select()
    .from(speakersTable)
    .orderBy(asc(speakersTable.sortOrder));

  return days.map((day) => ({
    ...day,
    sessions: sessions
      .filter((s) => s.dayId === day.id)
      .map((session) => ({
        ...session,
        speakers: speakers.filter((sp) => sp.sessionId === session.id),
      })),
  }));
}

// GET /api/days
router.get("/days", async (req, res) => {
  try {
    const data = await getDaysWithSessions();
    res.json(data);
  } catch (err) {
    req.log.error({ err }, "Failed to list days");
    res.status(500).json({ error: "Internal server error" });
  }
});

// POST /api/days
router.post("/days", async (req, res) => {
  try {
    const { date, label } = req.body;
    const existing = await db.select().from(daysTable).orderBy(asc(daysTable.sortOrder));
    const sortOrder = existing.length;
    const [day] = await db
      .insert(daysTable)
      .values({ date, label, sortOrder })
      .returning();
    res.status(201).json({ ...day, sessions: [] });
  } catch (err) {
    req.log.error({ err }, "Failed to create day");
    res.status(500).json({ error: "Internal server error" });
  }
});

// PUT /api/days/:dayId
router.put("/days/:dayId", async (req, res) => {
  try {
    const dayId = Number(req.params.dayId);
    const { date, label } = req.body;
    const [day] = await db
      .update(daysTable)
      .set({ date, label })
      .where(eq(daysTable.id, dayId))
      .returning();
    if (!day) return res.status(404).json({ error: "Day not found" });
    const sessions = await db
      .select()
      .from(sessionsTable)
      .where(eq(sessionsTable.dayId, dayId))
      .orderBy(asc(sessionsTable.sortOrder));
    const speakers = await db.select().from(speakersTable).orderBy(asc(speakersTable.sortOrder));
    res.json({
      ...day,
      sessions: sessions.map((s) => ({
        ...s,
        speakers: speakers.filter((sp) => sp.sessionId === s.id),
      })),
    });
  } catch (err) {
    req.log.error({ err }, "Failed to update day");
    res.status(500).json({ error: "Internal server error" });
  }
});

// DELETE /api/days/:dayId
router.delete("/days/:dayId", async (req, res) => {
  try {
    const dayId = Number(req.params.dayId);
    await db.delete(daysTable).where(eq(daysTable.id, dayId));
    res.status(204).send();
  } catch (err) {
    req.log.error({ err }, "Failed to delete day");
    res.status(500).json({ error: "Internal server error" });
  }
});

// POST /api/days/:dayId/sessions
router.post("/days/:dayId/sessions", async (req, res) => {
  try {
    const dayId = Number(req.params.dayId);
    const { time, duration, title, description, type, room, tags, showTime, showDuration, showType, boxColor, dotColor, sessionImage, sessionImageFormat, sessionImageSize, sessionImageFit, sessionImageFocalX, sessionImageFocalY, sessionImageBleedWidth, sessionImageBleedGradient, subTrackLabel, cardBg, titleColor, textColor, bulletColor, tagStyles } = req.body;
    const existing = await db
      .select()
      .from(sessionsTable)
      .where(eq(sessionsTable.dayId, dayId));
    const sortOrder = existing.length;
    const [session] = await db
      .insert(sessionsTable)
      .values({
        dayId, time, duration, title, description, type, room,
        tags: tags ?? [], sortOrder,
        showTime: showTime ?? true,
        showDuration: showDuration ?? true,
        showType: showType ?? true,
        boxColor: boxColor ?? "",
        dotColor: dotColor ?? "",
        sessionImage: sessionImage ?? "",
        sessionImageFormat: sessionImageFormat ?? "landscape",
        sessionImageSize: sessionImageSize ?? "small",
        sessionImageFit: sessionImageFit ?? "cover",
        sessionImageFocalX: sessionImageFocalX ?? 50,
        sessionImageFocalY: sessionImageFocalY ?? 50,
        sessionImageBleedWidth: sessionImageBleedWidth ?? "medium",
        sessionImageBleedGradient: sessionImageBleedGradient ?? "medium",
        subTrackLabel: subTrackLabel ?? "",
        cardBg: cardBg ?? "",
        titleColor: titleColor ?? "",
        textColor: textColor ?? "",
        bulletColor: bulletColor ?? "",
        tagStyles: tagStyles ?? [],
      })
      .returning();
    res.status(201).json({ ...session, speakers: [] });
  } catch (err) {
    req.log.error({ err }, "Failed to create session");
    res.status(500).json({ error: "Internal server error" });
  }
});

// PUT /api/sessions/:sessionId
router.put("/sessions/:sessionId", async (req, res) => {
  try {
    const sessionId = Number(req.params.sessionId);
    const { time, duration, title, description, type, room, tags, showTime, showDuration, showType, boxColor, dotColor, sessionImage, sessionImageFormat, sessionImageSize, sessionImageFit, sessionImageFocalX, sessionImageFocalY, sessionImageBleedWidth, sessionImageBleedGradient, subTrackLabel, cardBg, titleColor, textColor, bulletColor, tagStyles } = req.body;
    const [session] = await db
      .update(sessionsTable)
      .set({
        time, duration, title, description, type, room,
        tags: tags ?? [],
        showTime: showTime ?? true,
        showDuration: showDuration ?? true,
        showType: showType ?? true,
        boxColor: boxColor ?? "",
        dotColor: dotColor ?? "",
        sessionImage: sessionImage ?? "",
        sessionImageFormat: sessionImageFormat ?? "landscape",
        sessionImageSize: sessionImageSize ?? "small",
        sessionImageFit: sessionImageFit ?? "cover",
        sessionImageFocalX: sessionImageFocalX ?? 50,
        sessionImageFocalY: sessionImageFocalY ?? 50,
        sessionImageBleedWidth: sessionImageBleedWidth ?? "medium",
        sessionImageBleedGradient: sessionImageBleedGradient ?? "medium",
        subTrackLabel: subTrackLabel ?? "",
        cardBg: cardBg ?? "",
        titleColor: titleColor ?? "",
        textColor: textColor ?? "",
        bulletColor: bulletColor ?? "",
        tagStyles: tagStyles ?? [],
      })
      .where(eq(sessionsTable.id, sessionId))
      .returning();
    if (!session) return res.status(404).json({ error: "Session not found" });
    const speakers = await db
      .select()
      .from(speakersTable)
      .where(eq(speakersTable.sessionId, sessionId))
      .orderBy(asc(speakersTable.sortOrder));
    res.json({ ...session, speakers });
  } catch (err) {
    req.log.error({ err }, "Failed to update session");
    res.status(500).json({ error: "Internal server error" });
  }
});

// DELETE /api/sessions/:sessionId
router.delete("/sessions/:sessionId", async (req, res) => {
  try {
    const sessionId = Number(req.params.sessionId);
    await db.delete(sessionsTable).where(eq(sessionsTable.id, sessionId));
    res.status(204).send();
  } catch (err) {
    req.log.error({ err }, "Failed to delete session");
    res.status(500).json({ error: "Internal server error" });
  }
});

// POST /api/sessions/reorder
router.post("/sessions/reorder", async (req, res) => {
  try {
    const { dayId, sessionIds } = req.body as { dayId: number; sessionIds: number[] };
    await Promise.all(
      sessionIds.map((id, index) =>
        db
          .update(sessionsTable)
          .set({ sortOrder: index })
          .where(eq(sessionsTable.id, id))
      )
    );
    res.json({ success: true });
  } catch (err) {
    req.log.error({ err }, "Failed to reorder sessions");
    res.status(500).json({ error: "Internal server error" });
  }
});

// POST /api/sessions/:sessionId/speakers
router.post("/sessions/:sessionId/speakers", async (req, res) => {
  try {
    const sessionId = Number(req.params.sessionId);
    const { name, jobTitle, company, photo, companyLogo, bio } = req.body;
    const existing = await db
      .select()
      .from(speakersTable)
      .where(eq(speakersTable.sessionId, sessionId));
    const sortOrder = existing.length;
    const [speaker] = await db
      .insert(speakersTable)
      .values({ sessionId, name, jobTitle, company, photo, companyLogo: companyLogo ?? "", bio, sortOrder })
      .returning();
    res.status(201).json(speaker);
  } catch (err) {
    req.log.error({ err }, "Failed to create speaker");
    res.status(500).json({ error: "Internal server error" });
  }
});

// PUT /api/speakers/:speakerId
router.put("/speakers/:speakerId", async (req, res) => {
  try {
    const speakerId = Number(req.params.speakerId);
    const { name, jobTitle, company, photo, companyLogo, bio } = req.body;
    const [speaker] = await db
      .update(speakersTable)
      .set({ name, jobTitle, company, photo, companyLogo: companyLogo ?? "", bio })
      .where(eq(speakersTable.id, speakerId))
      .returning();
    if (!speaker) return res.status(404).json({ error: "Speaker not found" });
    res.json(speaker);
  } catch (err) {
    req.log.error({ err }, "Failed to update speaker");
    res.status(500).json({ error: "Internal server error" });
  }
});

// DELETE /api/speakers/:speakerId
router.delete("/speakers/:speakerId", async (req, res) => {
  try {
    const speakerId = Number(req.params.speakerId);
    await db.delete(speakersTable).where(eq(speakersTable.id, speakerId));
    res.status(204).send();
  } catch (err) {
    req.log.error({ err }, "Failed to delete speaker");
    res.status(500).json({ error: "Internal server error" });
  }
});

// GET /api/session-types
router.get("/session-types", async (req, res) => {
  try {
    await ensureDefaultSessionTypes();
    const types = await db.select().from(sessionTypesTable).orderBy(asc(sessionTypesTable.sortOrder));
    res.json(types);
  } catch (err) {
    req.log.error({ err }, "Failed to list session types");
    res.status(500).json({ error: "Internal server error" });
  }
});

// POST /api/session-types
router.post("/session-types", async (req, res) => {
  try {
    const { id, label, bgColor, textColor, outlineColor, iconEmoji, sortOrder } = req.body;
    const existing = await db.select().from(sessionTypesTable).orderBy(asc(sessionTypesTable.sortOrder));
    const [sessionType] = await db
      .insert(sessionTypesTable)
      .values({ id, label, bgColor: bgColor ?? "#f5f5f4", textColor: textColor ?? "", outlineColor: outlineColor ?? "", iconEmoji: iconEmoji ?? "", sortOrder: sortOrder ?? existing.length })
      .returning();
    res.status(201).json(sessionType);
  } catch (err) {
    req.log.error({ err }, "Failed to create session type");
    res.status(500).json({ error: "Internal server error" });
  }
});

// PUT /api/session-types/:id
router.put("/session-types/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const { label, bgColor, textColor, outlineColor, iconEmoji, sortOrder } = req.body;
    const update: Record<string, unknown> = {};
    if (label !== undefined) update.label = label;
    if (bgColor !== undefined) update.bgColor = bgColor;
    if (textColor !== undefined) update.textColor = textColor;
    if (outlineColor !== undefined) update.outlineColor = outlineColor;
    if (iconEmoji !== undefined) update.iconEmoji = iconEmoji;
    if (sortOrder !== undefined) update.sortOrder = sortOrder;
    const [sessionType] = await db
      .update(sessionTypesTable)
      .set(update)
      .where(eq(sessionTypesTable.id, id))
      .returning();
    if (!sessionType) return res.status(404).json({ error: "Session type not found" });
    res.json(sessionType);
  } catch (err) {
    req.log.error({ err }, "Failed to update session type");
    res.status(500).json({ error: "Internal server error" });
  }
});

// DELETE /api/session-types/:id
router.delete("/session-types/:id", async (req, res) => {
  try {
    const { id } = req.params;
    await db.delete(sessionTypesTable).where(eq(sessionTypesTable.id, id));
    res.status(204).send();
  } catch (err) {
    req.log.error({ err }, "Failed to delete session type");
    res.status(500).json({ error: "Internal server error" });
  }
});

export default router;
