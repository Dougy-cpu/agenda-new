import { pgTable, serial, text, integer, jsonb, boolean, varchar, customType } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

const bytea = customType<{ data: Buffer }>({
  dataType() { return "bytea"; },
});

export const daysTable = pgTable("days", {
  id: serial("id").primaryKey(),
  date: text("date").notNull(),
  label: text("label").notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
});

export const sessionsTable = pgTable("sessions", {
  id: serial("id").primaryKey(),
  dayId: integer("day_id").notNull().references(() => daysTable.id, { onDelete: "cascade" }),
  time: text("time").notNull(),
  duration: text("duration").notNull(),
  title: text("title").notNull(),
  description: text("description").notNull().default(""),
  type: text("type").notNull().default("talk"),
  room: text("room").notNull().default(""),
  tags: jsonb("tags").$type<string[]>().notNull().default([]),
  sortOrder: integer("sort_order").notNull().default(0),
  showTime: boolean("show_time").notNull().default(true),
  showDuration: boolean("show_duration").notNull().default(true),
  showType: boolean("show_type").notNull().default(true),
  boxColor: text("box_color").notNull().default(""),
  dotColor: text("dot_color").notNull().default(""),
  sessionImage: text("session_image").notNull().default(""),
  sessionImageFormat: text("session_image_format").notNull().default("landscape"),
  sessionImageSize: text("session_image_size").notNull().default("small"),
  sessionImageFit: text("session_image_fit").notNull().default("cover"),
  sessionImageFocalX: integer("session_image_focal_x").notNull().default(50),
  sessionImageFocalY: integer("session_image_focal_y").notNull().default(50),
  sessionImageBleedWidth: text("session_image_bleed_width").notNull().default("medium"),
  sessionImageBleedGradient: text("session_image_bleed_gradient").notNull().default("medium"),
  subTrackLabel: text("sub_track_label").notNull().default(""),
  cardBg: text("card_bg").notNull().default(""),
  titleColor: text("title_color").notNull().default(""),
  textColor: text("text_color").notNull().default(""),
  bulletColor: text("bullet_color").notNull().default(""),
  tagStyles: jsonb("tag_styles").$type<{ tag: string; textColor?: string; bgColor?: string; borderColor?: string; image?: string }[]>().notNull().default([]),
  showTitle: boolean("show_title").notNull().default(true),
  showRoom: boolean("show_room").notNull().default(true),
  showTags: boolean("show_tags").notNull().default(true),
  showSpeakers: boolean("show_speakers").notNull().default(true),
  showDescription: boolean("show_description").notNull().default(true),
  showBullets: boolean("show_bullets").notNull().default(true),
  headerTitle: text("header_title").notNull().default(""),
  showHeaderTitle: boolean("show_header_title").notNull().default(true),
  accentStyle: text("accent_style").notNull().default("border"),
});

export const speakersTable = pgTable("speakers", {
  id: serial("id").primaryKey(),
  sessionId: integer("session_id").notNull().references(() => sessionsTable.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  jobTitle: text("job_title").notNull().default(""),
  company: text("company").notNull().default(""),
  photo: text("photo").notNull().default(""),
  companyLogo: text("company_logo").notNull().default(""),
  bio: text("bio").notNull().default(""),
  sortOrder: integer("sort_order").notNull().default(0),
});

export const sessionTypesTable = pgTable("session_types", {
  id: varchar("id", { length: 50 }).primaryKey(),
  label: text("label").notNull(),
  bgColor: text("bg_color").notNull().default("#f5f5f4"),
  textColor: text("text_color").notNull().default(""),
  outlineColor: text("outline_color").notNull().default(""),
  iconEmoji: text("icon_emoji").notNull().default(""),
  iconImage: text("icon_image").notNull().default(""),
  sortOrder: integer("sort_order").notNull().default(0),
});

export const streamsTable = pgTable("streams", {
  id: serial("id").primaryKey(),
  label: text("label").notNull(),
  color: text("color").notNull().default("#E74F3E"),
  sortOrder: integer("sort_order").notNull().default(0),
  bandBgColor: text("band_bg_color"),
  showCardHeaders: boolean("show_card_headers"),
  showTrackHeading: boolean("show_track_heading"),
  soloSessionAsPlenary: boolean("solo_session_as_plenary"),
});

export const streamSettingsTable = pgTable("stream_settings", {
  id: integer("id").primaryKey().default(1),
  pillRadius: text("pill_radius").notNull().default("full"),
  bandOpacity: integer("band_opacity").notNull().default(10),
  columnGap: integer("column_gap").notNull().default(12),
  showCardHeaders: boolean("show_card_headers").notNull().default(true),
  bandBgColor: text("band_bg_color").notNull().default(""),
  showTrackHeadings: boolean("show_track_headings").notNull().default(true),
  soloSessionAsPlenary: boolean("solo_session_as_plenary").notNull().default(false),
});

export const uploadsTable = pgTable("uploads", {
  id: varchar("id", { length: 36 }).primaryKey(),
  data: bytea("data").notNull(),
  mimeType: text("mime_type").notNull().default("image/webp"),
  createdAt: text("created_at").notNull().default(""),
});

export const insertDaySchema = createInsertSchema(daysTable).omit({ id: true });
export const insertSessionSchema = createInsertSchema(sessionsTable).omit({ id: true });
export const insertSpeakerSchema = createInsertSchema(speakersTable).omit({ id: true });
export const insertSessionTypeSchema = createInsertSchema(sessionTypesTable);

export type Day = typeof daysTable.$inferSelect;
export type Session = typeof sessionsTable.$inferSelect;
export type Speaker = typeof speakersTable.$inferSelect;
export type SessionTypeConfig = typeof sessionTypesTable.$inferSelect;
export type InsertDay = z.infer<typeof insertDaySchema>;
export type InsertSession = z.infer<typeof insertSessionSchema>;
export type InsertSpeaker = z.infer<typeof insertSpeakerSchema>;
export type InsertSessionType = z.infer<typeof insertSessionTypeSchema>;
export type Stream = typeof streamsTable.$inferSelect;
export type StreamSettings = typeof streamSettingsTable.$inferSelect;
