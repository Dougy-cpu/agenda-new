import { Router, type IRouter } from "express";
import { db } from "@workspace/db";
import {
  daysTable,
  sessionsTable,
  speakersTable,
  sessionTypesTable,
  streamsTable,
  streamSettingsTable,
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
    const { time, duration, title, description, type, room, tags, showTime, showDuration, showType, boxColor, dotColor, sessionImage, sessionImageFormat, sessionImageSize, sessionImageFit, sessionImageFocalX, sessionImageFocalY, sessionImageBleedWidth, sessionImageBleedGradient, subTrackLabel, cardBg, titleColor, textColor, bulletColor, tagStyles, showTitle, showRoom, showTags, showSpeakers, showDescription, showBullets, headerTitle, showHeaderTitle, accentStyle } = req.body;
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
        showTitle: showTitle ?? true,
        showRoom: showRoom ?? true,
        showTags: showTags ?? true,
        showSpeakers: showSpeakers ?? true,
        showDescription: showDescription ?? true,
        showBullets: showBullets ?? true,
        headerTitle: headerTitle ?? "",
        showHeaderTitle: showHeaderTitle ?? true,
        accentStyle: accentStyle ?? "border",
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
    const { time, duration, title, description, type, room, tags, showTime, showDuration, showType, boxColor, dotColor, sessionImage, sessionImageFormat, sessionImageSize, sessionImageFit, sessionImageFocalX, sessionImageFocalY, sessionImageBleedWidth, sessionImageBleedGradient, subTrackLabel, cardBg, titleColor, textColor, bulletColor, tagStyles, showTitle, showRoom, showTags, showSpeakers, showDescription, showBullets, headerTitle, showHeaderTitle, accentStyle } = req.body;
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
        showTitle: showTitle ?? true,
        showRoom: showRoom ?? true,
        showTags: showTags ?? true,
        showSpeakers: showSpeakers ?? true,
        showDescription: showDescription ?? true,
        showBullets: showBullets ?? true,
        headerTitle: headerTitle ?? "",
        showHeaderTitle: showHeaderTitle ?? true,
        accentStyle: accentStyle ?? "border",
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

// PATCH /api/sessions/:sessionId
router.patch("/sessions/:sessionId", async (req, res) => {
  try {
    const sessionId = Number(req.params.sessionId);
    const allowed = [
      "time", "duration", "title", "description", "type", "room", "tags",
      "showTime", "showDuration", "showType", "showTitle", "showRoom",
      "showTags", "showSpeakers", "showDescription", "showBullets",
      "boxColor", "dotColor", "sessionImage", "sessionImageFormat",
      "sessionImageSize", "sessionImageFit", "sessionImageFocalX",
      "sessionImageFocalY", "sessionImageBleedWidth", "sessionImageBleedGradient",
      "subTrackLabel", "cardBg", "titleColor", "textColor", "bulletColor",
      "tagStyles", "headerTitle", "showHeaderTitle", "accentStyle",
    ] as const;
    type AllowedKey = typeof allowed[number];
    const patch: Partial<Record<AllowedKey, unknown>> = {};
    for (const key of allowed) {
      if (key in req.body) {
        patch[key] = req.body[key];
      }
    }
    if (Object.keys(patch).length === 0) {
      return res.status(400).json({ error: "No valid fields provided" });
    }
    const [session] = await db
      .update(sessionsTable)
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .set(patch as any)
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
    req.log.error({ err }, "Failed to patch session");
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

// POST /api/streams/reorder
router.post("/streams/reorder", async (req, res) => {
  try {
    const { streamIds } = req.body as { streamIds: number[] };
    if (!Array.isArray(streamIds)) return res.status(400).json({ error: "streamIds must be an array" });
    await Promise.all(
      streamIds.map((id, index) =>
        db.update(streamsTable).set({ sortOrder: index }).where(eq(streamsTable.id, id))
      )
    );
    res.json({ success: true });
  } catch (err) {
    req.log.error({ err }, "Failed to reorder streams");
    res.status(500).json({ error: "Internal server error" });
  }
});

// GET /api/streams
router.get("/streams", async (req, res) => {
  try {
    const streams = await db.select().from(streamsTable).orderBy(asc(streamsTable.sortOrder));
    res.json(streams);
  } catch (err) {
    req.log.error({ err }, "Failed to list streams");
    res.status(500).json({ error: "Internal server error" });
  }
});

const HEX_COLOR_RE = /^#[0-9a-fA-F]{3}([0-9a-fA-F]{3})?$/;
const VALID_PILL_RADII = new Set(["full", "lg", "md", "sm", "none"]);

// POST /api/streams
router.post("/streams", async (req, res) => {
  try {
    const { label, color } = req.body;
    if (!label || typeof label !== "string" || !label.trim()) {
      return res.status(400).json({ error: "label is required and must be a non-empty string" });
    }
    if (color !== undefined && !HEX_COLOR_RE.test(color)) {
      return res.status(400).json({ error: "color must be a valid hex colour (e.g. #E74F3E)" });
    }
    const existing = await db.select().from(streamsTable).orderBy(asc(streamsTable.sortOrder));
    const normalizedColor = (color ?? "#E74F3E").toLowerCase();
    const [stream] = await db
      .insert(streamsTable)
      .values({ label: label.trim(), color: normalizedColor, sortOrder: existing.length })
      .returning();
    res.status(201).json(stream);
  } catch (err) {
    req.log.error({ err }, "Failed to create stream");
    res.status(500).json({ error: "Internal server error" });
  }
});

// PUT /api/streams/:streamId
router.put("/streams/:streamId", async (req, res) => {
  try {
    const streamId = Number(req.params.streamId);
    const { label, color, sortOrder, bandBgColor, showCardHeaders, showTrackHeading, soloSessionAsPlenary } = req.body;
    if (label !== undefined && (typeof label !== "string" || !label.trim())) {
      return res.status(400).json({ error: "label must be a non-empty string" });
    }
    if (color !== undefined && !HEX_COLOR_RE.test(color)) {
      return res.status(400).json({ error: "color must be a valid hex colour (e.g. #E74F3E)" });
    }
    const update: Record<string, unknown> = {};
    if (label !== undefined) update.label = label.trim();
    if (color !== undefined) update.color = color.toLowerCase();
    if (sortOrder !== undefined) update.sortOrder = sortOrder;
    if (bandBgColor !== undefined) update.bandBgColor = bandBgColor ?? null;
    if (showCardHeaders !== undefined) update.showCardHeaders = showCardHeaders ?? null;
    if (showTrackHeading !== undefined) update.showTrackHeading = showTrackHeading ?? null;
    if (soloSessionAsPlenary !== undefined) update.soloSessionAsPlenary = soloSessionAsPlenary ?? null;
    const [stream] = await db
      .update(streamsTable)
      .set(update)
      .where(eq(streamsTable.id, streamId))
      .returning();
    if (!stream) return res.status(404).json({ error: "Stream not found" });
    res.json(stream);
  } catch (err) {
    req.log.error({ err }, "Failed to update stream");
    res.status(500).json({ error: "Internal server error" });
  }
});

// DELETE /api/streams/:streamId
router.delete("/streams/:streamId", async (req, res) => {
  try {
    const streamId = Number(req.params.streamId);
    await db.delete(streamsTable).where(eq(streamsTable.id, streamId));
    res.status(204).send();
  } catch (err) {
    req.log.error({ err }, "Failed to delete stream");
    res.status(500).json({ error: "Internal server error" });
  }
});

// GET /api/stream-settings
router.get("/stream-settings", async (req, res) => {
  try {
    const rows = await db.select().from(streamSettingsTable).where(eq(streamSettingsTable.id, 1));
    const settings = rows[0] ?? { id: 1, pillRadius: "full", bandOpacity: 10, columnGap: 12, showCardHeaders: true, bandBgColor: "", showTrackHeadings: true, soloSessionAsPlenary: false };
    res.json(settings);
  } catch (err) {
    req.log.error({ err }, "Failed to get stream settings");
    res.status(500).json({ error: "Internal server error" });
  }
});

// PUT /api/stream-settings
router.put("/stream-settings", async (req, res) => {
  try {
    const { pillRadius, bandOpacity, columnGap, showCardHeaders, bandBgColor, showTrackHeadings, soloSessionAsPlenary } = req.body;
    if (pillRadius !== undefined && !VALID_PILL_RADII.has(pillRadius)) {
      return res.status(400).json({ error: "pillRadius must be one of: full, lg, md, sm, none" });
    }
    if (bandOpacity !== undefined && (typeof bandOpacity !== "number" || bandOpacity < 5 || bandOpacity > 20)) {
      return res.status(400).json({ error: "bandOpacity must be a number between 5 and 20" });
    }
    if (columnGap !== undefined && (typeof columnGap !== "number" || columnGap < 8 || columnGap > 20)) {
      return res.status(400).json({ error: "columnGap must be a number between 8 and 20" });
    }
    const [settings] = await db
      .insert(streamSettingsTable)
      .values({ id: 1, pillRadius: pillRadius ?? "full", bandOpacity: bandOpacity ?? 10, columnGap: columnGap ?? 12, showCardHeaders: showCardHeaders ?? true, bandBgColor: bandBgColor ?? "", showTrackHeadings: showTrackHeadings ?? true, soloSessionAsPlenary: soloSessionAsPlenary ?? false })
      .onConflictDoUpdate({
        target: streamSettingsTable.id,
        set: {
          ...(pillRadius !== undefined ? { pillRadius } : {}),
          ...(bandOpacity !== undefined ? { bandOpacity } : {}),
          ...(columnGap !== undefined ? { columnGap } : {}),
          ...(showCardHeaders !== undefined ? { showCardHeaders } : {}),
          ...(bandBgColor !== undefined ? { bandBgColor } : {}),
          ...(showTrackHeadings !== undefined ? { showTrackHeadings } : {}),
          ...(soloSessionAsPlenary !== undefined ? { soloSessionAsPlenary } : {}),
        },
      })
      .returning();
    res.json(settings);
  } catch (err) {
    req.log.error({ err }, "Failed to update stream settings");
    res.status(500).json({ error: "Internal server error" });
  }
});

export default router;
