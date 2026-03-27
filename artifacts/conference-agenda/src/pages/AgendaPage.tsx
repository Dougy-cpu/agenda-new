import { useState, useRef, useEffect } from "react";
import { conferenceInfo } from "@/data/config";
import { useListDays } from "@workspace/api-client-react";
import {
  ChevronDown,
  MapPin,
  Clock,
  Users,
  Mic,
  Layout,
  Coffee,
  MessageSquare,
  Loader2,
} from "lucide-react";
import type {
  Session,
  Day,
} from "@workspace/api-client-react/src/generated/api.schemas";

// Brand colours
const BRAND_PURPLE = "#8D2189";
const BRAND_YELLOW = "#F7E25E";

const SESSION_TYPE_STYLES: Record<
  Session["type"],
  {
    label: string;
    color: string;
    bg: string;
    border: string;
    icon: React.ReactNode;
  }
> = {
  keynote: {
    label: "Keynote",
    color: "text-white",
    bg: "bg-[#8D2189]",
    border: "border-[#8D2189]",
    icon: <Mic className="w-3.5 h-3.5" />,
  },
  talk: {
    label: "Talk",
    color: "text-stone-700",
    bg: "bg-stone-100",
    border: "border-stone-300",
    icon: <MessageSquare className="w-3.5 h-3.5" />,
  },
  workshop: {
    label: "Workshop",
    color: "text-orange-800",
    bg: "bg-orange-50",
    border: "border-orange-200",
    icon: <Layout className="w-3.5 h-3.5" />,
  },
  panel: {
    label: "Panel",
    color: "text-stone-900",
    bg: "bg-[#F7E25E]",
    border: "border-yellow-300",
    icon: <Users className="w-3.5 h-3.5" />,
  },
  break: {
    label: "Break",
    color: "text-stone-500",
    bg: "bg-stone-50",
    border: "border-stone-200",
    icon: <Coffee className="w-3.5 h-3.5" />,
  },
};

// Track header colours for parallel breakout columns
const TRACK_COLORS: Record<string, { header: string }> = {
  "Readiness & Capability Track": { header: "bg-[#8D2189]" },
  "Work Redesign Track": { header: "bg-[#6b1868]" },
  "Governance & Trust Track": { header: "bg-stone-800" },
};
const DEFAULT_TRACK_COLOR = { header: "bg-[#8D2189]" };

function SessionTypeBadge({ type }: { type: Session["type"] }) {
  const s = SESSION_TYPE_STYLES[type] || SESSION_TYPE_STYLES.talk;
  return (
    <span
      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded text-xs font-semibold border ${s.bg} ${s.border} ${s.color}`}
    >
      {s.icon}
      {s.label}
    </span>
  );
}

function SpeakerCard({ speaker }: { speaker: Session["speakers"][number] }) {
  return (
    <div className="flex items-start gap-3 p-3 rounded bg-white border border-stone-100 shadow-sm">
      <img
        src={
          speaker.photo ||
          `https://api.dicebear.com/9.x/initials/svg?seed=${encodeURIComponent(speaker.name)}&backgroundColor=8D2189&fontFamily=Arial`
        }
        alt={speaker.name}
        className="w-16 h-16 rounded-full object-cover flex-shrink-0 border-2 border-stone-100 shadow-sm bg-stone-100"
      />
      <div className="min-w-0">
        <p className="font-semibold text-stone-900 leading-tight text-sm">
          {speaker.name}
        </p>
        <p className="text-stone-500 mt-0.5 text-[14px]">
          {speaker.jobTitle}
          {speaker.company ? (
            <> · <span className="font-bold text-stone-700">{speaker.company}</span></>
          ) : ""}
        </p>
        {speaker.bio && (
          <p className="text-xs text-stone-600 mt-1.5 leading-relaxed">
            {speaker.bio}
          </p>
        )}
      </div>
    </div>
  );
}

/* ─── Scroll-in wrapper (Effect 1) ──────────────────────────────────────── */
function InViewWrapper({
  children,
  delay = "0ms",
}: {
  children: React.ReactNode;
  delay?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setVisible(true);
          io.disconnect();
        }
      },
      { threshold: 0.05, rootMargin: "0px 0px -20px 0px" }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      className={visible ? "agenda-enter" : "opacity-0"}
      style={visible ? { animationDelay: delay } : undefined}
    >
      {children}
    </div>
  );
}

/* ─── Single session row ─────────────────────────────────────────────────── */
function SessionItem({
  session,
  hideTime = false,
}: {
  session: Session;
  hideTime?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const isBreak = session.type === "break";
  const hasSpeakers = session.speakers && session.speakers.length > 0;
  const canExpand = !!session.description || hasSpeakers;
  const showTime = session.showTime ?? true;
  const showDuration = session.showDuration ?? true;
  const boxColor = session.boxColor || "";
  const dotColor = session.dotColor || "";
  const cardBg = session.cardBg || "";
  const titleColor = session.titleColor || "";
  const textColor = session.textColor || "";
  const showTimeCol = !hideTime && (showTime || showDuration);

  return (
    <div
      className={`rounded border transition-all duration-300 overflow-hidden ${
        isBreak
          ? `border-stone-100 ${cardBg ? "" : "bg-stone-50/80"}`
          : `border-stone-200 ${cardBg ? "" : "bg-white"} shadow-sm agenda-card`
      } ${open ? "shadow-md ring-1 ring-black/5" : ""}`}
      style={{
        ...(boxColor ? { borderColor: boxColor } : undefined),
        ...(cardBg ? { backgroundColor: cardBg } : undefined),
      }}
    >
      {/* Session image — banner mode: full-width strip above content */}
      {session.sessionImage && session.sessionImageSize === "banner" && (
        <div className={`w-full overflow-hidden ${session.sessionImageFormat === "square" ? "aspect-square" : "aspect-video"}`}>
          <img src={session.sessionImage} alt="" className={`w-full h-full ${session.sessionImageFit === "contain" ? "object-contain bg-stone-50" : "object-cover"}`} />
        </div>
      )}
      <button
        onClick={() => canExpand && setOpen((v) => !v)}
        className={`w-full text-left px-5 py-5 flex items-start gap-5 ${canExpand ? "cursor-pointer" : "cursor-default"}`}
        aria-expanded={open}
      >
        {/* Time column */}
        {showTimeCol && (
          <div className="flex-shrink-0 w-24 text-right pt-0.5">
            {showTime && (
              <span
                className="text-sm font-semibold text-stone-800 block leading-tight"
                style={textColor ? { color: textColor } : undefined}
              >
                {session.time}
              </span>
            )}
            {showDuration && (
              <span
                className="text-xs font-medium text-stone-400 flex items-center justify-end gap-1 mt-1"
                style={textColor ? { color: textColor } : undefined}
              >
                <Clock className="w-3 h-3" />
                {session.duration}
              </span>
            )}
          </div>
        )}

        {/* Timeline dot */}
        {showTimeCol && (
          <div className="flex-shrink-0 flex flex-col items-center pt-1.5">
            <div className="relative">
              {/* Pulse ring (Effect 3) */}
              {!isBreak && (
                <div
                  className="absolute inset-0 rounded-full agenda-dot-ring"
                  style={{
                    borderColor: dotColor || "#8D2189",
                    border: "2px solid",
                  }}
                />
              )}
              <div
                className="relative w-3 h-3 rounded-full border-[3px] shadow-sm"
                style={
                  dotColor
                    ? { borderColor: dotColor, backgroundColor: "white" }
                    : isBreak
                    ? { borderColor: "#d6d3d1", backgroundColor: "#fafaf9" }
                    : { borderColor: "#8D2189", backgroundColor: "white" }
                }
              />
            </div>
          </div>
        )}

        {/* Content */}
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2 mb-2">
            <SessionTypeBadge type={session.type} />
            {session.tags?.map((tag) => (
              <span
                key={tag}
                className="text-xs px-2.5 py-0.5 rounded bg-stone-100 text-stone-600 font-medium border border-stone-200"
              >
                {tag}
              </span>
            ))}
          </div>
          <h3
            className="font-bold text-stone-500 text-[18px]"
            style={titleColor ? { color: titleColor } : undefined}
          >
            {session.title}
          </h3>
          {session.room && (
            <div
              className="flex items-center gap-1.5 mt-1.5 text-sm font-medium text-stone-500"
              style={textColor ? { color: textColor } : undefined}
            >
              <MapPin className="w-3.5 h-3.5 flex-shrink-0" style={textColor ? { color: textColor } : { color: "#a8a29e" }} />
              {session.room}
            </div>
          )}
          {hasSpeakers && !open && (
            <div className="flex items-center gap-2 mt-3">
              <div className="flex -space-x-2">
                {session.speakers.slice(0, 4).map((sp) => (
                  <img
                    key={sp.id}
                    src={
                      sp.photo ||
                      `https://api.dicebear.com/9.x/initials/svg?seed=${encodeURIComponent(sp.name)}&backgroundColor=8D2189`
                    }
                    alt={sp.name}
                    className="w-10 h-10 rounded-full border-2 border-white object-cover bg-stone-100 shadow-sm"
                  />
                ))}
              </div>
              <span
                className="font-medium text-stone-500 text-[16px]"
                style={textColor ? { color: textColor } : undefined}
              >
                {session.speakers.map((s) => s.name).join(", ")}
              </span>
            </div>
          )}
        </div>

        {/* Thumbnail (non-banner sizes) */}
        {session.sessionImage && session.sessionImageSize !== "banner" && (
          <div className={`flex-shrink-0 overflow-hidden rounded-md border border-stone-100 ${
            session.sessionImageFormat === "square" ? "aspect-square" : "aspect-video"
          } ${session.sessionImageSize === "small" ? "w-20" : session.sessionImageSize === "medium" ? "w-[130px]" : "w-[190px]"}`}>
            <img
              src={session.sessionImage}
              alt=""
              className={`w-full h-full ${session.sessionImageFit === "contain" ? "object-contain bg-stone-50" : "object-cover"}`}
            />
          </div>
        )}

        {canExpand && (
          <div className="flex-shrink-0 pt-1.5">
            <div
              className={`p-1 rounded transition-colors ${open ? "bg-[#8D2189]/10 text-[#8D2189]" : "bg-stone-50 text-stone-400 hover:bg-stone-100"}`}
            >
              <ChevronDown
                className={`w-4 h-4 transition-transform duration-300 ${open ? "rotate-180" : ""}`}
              />
            </div>
          </div>
        )}
      </button>
      {open && canExpand && (
        <div
          className={`px-6 pb-6 pt-2 border-t border-stone-100 space-y-5 animate-in slide-in-from-top-2 duration-300 fade-in ${showTimeCol ? "ml-[120px]" : ""}`}
        >
          {session.description && (
            <p className="text-base text-stone-600 leading-relaxed max-w-2xl">
              {session.description}
            </p>
          )}
          {hasSpeakers && (
            <div className="pt-1">
              <p className="text-xs font-bold text-stone-400 uppercase tracking-widest mb-3">
                {session.speakers.length === 1 ? "Speaker" : "Speakers"}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {session.speakers.map((speaker) => (
                  <SpeakerCard key={speaker.id} speaker={speaker} />
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/* ─── Parallel track card (compact, inside a 3-col grid) ────────────────── */
function TrackCard({ session }: { session: Session }) {
  const [open, setOpen] = useState(false);
  const hasSpeakers = session.speakers && session.speakers.length > 0;
  const canExpand = !!session.description || hasSpeakers;
  const trackColor = TRACK_COLORS[session.room] ?? DEFAULT_TRACK_COLOR;
  const headerColor = session.boxColor || "";
  const cardBg = session.cardBg || "";
  const titleColor = session.titleColor || "";
  const textColor = session.textColor || "";

  return (
    <div
      className={`rounded border border-stone-200 ${cardBg ? "" : "bg-white"} shadow-sm flex flex-col transition-all duration-300 agenda-card overflow-hidden ${open ? "shadow-md ring-1 ring-black/5" : ""}`}
      style={cardBg ? { backgroundColor: cardBg } : undefined}
    >
      {/* Track header strip */}
      <div
        className={`${headerColor ? "" : trackColor.header} px-4 py-2.5 flex items-center gap-2`}
        style={headerColor ? { backgroundColor: headerColor } : undefined}
      >
        <div className="w-2 h-2 rounded-full bg-white/50" />
        <span className="text-xs font-bold text-white tracking-wide uppercase truncate" title={session.room}>
          {session.room}
        </span>
      </div>

      {/* Session image — banner mode */}
      {session.sessionImage && session.sessionImageSize === "banner" && (
        <div className={`w-full overflow-hidden ${session.sessionImageFormat === "square" ? "aspect-square" : "aspect-video"}`}>
          <img src={session.sessionImage} alt="" className={`w-full h-full ${session.sessionImageFit === "contain" ? "object-contain bg-stone-50" : "object-cover"}`} />
        </div>
      )}

      <button
        onClick={() => canExpand && setOpen((v) => !v)}
        className={`flex-1 text-left p-4 flex flex-col gap-3 ${canExpand ? "cursor-pointer" : "cursor-default"}`}
        aria-expanded={open}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex flex-wrap gap-1.5 flex-1 min-w-0">
            <SessionTypeBadge type={session.type} />
            {session.tags
              ?.filter((t) => !t.includes("Track"))
              .map((tag) => (
                <span
                  key={tag}
                  className="text-xs px-2 py-0.5 rounded bg-stone-100 text-stone-600 font-medium border border-stone-200"
                >
                  {tag}
                </span>
              ))}
          </div>
          {/* Thumbnail (non-banner) — shown in the top-right of the button */}
          {session.sessionImage && session.sessionImageSize !== "banner" && (
            <div className={`flex-shrink-0 overflow-hidden rounded border border-stone-100 ${
              session.sessionImageFormat === "square" ? "aspect-square" : "aspect-video"
            } ${session.sessionImageSize === "small" ? "w-16" : session.sessionImageSize === "medium" ? "w-24" : "w-36"}`}>
              <img
                src={session.sessionImage}
                alt=""
                className={`w-full h-full ${session.sessionImageFit === "contain" ? "object-contain bg-stone-50" : "object-cover"}`}
              />
            </div>
          )}
          {canExpand && (
            <div
              className={`flex-shrink-0 p-0.5 rounded transition-colors ${open ? "bg-[#8D2189]/10 text-[#8D2189]" : "text-stone-300 hover:text-stone-500"}`}
            >
              <ChevronDown
                className={`w-4 h-4 transition-transform duration-300 ${open ? "rotate-180" : ""}`}
              />
            </div>
          )}
        </div>

        <h3
          className="font-bold text-stone-900 text-base leading-snug"
          style={titleColor ? { color: titleColor } : undefined}
        >
          {session.title}
        </h3>

        {hasSpeakers && !open && (
          <div className="flex items-center gap-2 mt-auto pt-1">
            <div className="flex -space-x-1.5">
              {session.speakers.slice(0, 3).map((sp) => (
                <img
                  key={sp.id}
                  src={
                    sp.photo ||
                    `https://api.dicebear.com/9.x/initials/svg?seed=${encodeURIComponent(sp.name)}&backgroundColor=8D2189`
                  }
                  alt={sp.name}
                  className="w-6 h-6 rounded-full border-2 border-white object-cover bg-stone-100"
                />
              ))}
            </div>
            <span
              className="text-xs font-medium text-stone-500 truncate"
              style={textColor ? { color: textColor } : undefined}
            >
              {session.speakers.map((s) => s.name).join(", ")}
            </span>
          </div>
        )}
      </button>

      {open && canExpand && (
        <div className="px-4 pb-4 border-t border-stone-100 pt-3 space-y-4 animate-in slide-in-from-top-2 duration-200 fade-in">
          {session.description && (
            <p className="text-sm text-stone-600 leading-relaxed">
              {session.description}
            </p>
          )}
          {hasSpeakers && (
            <div>
              <p className="text-xs font-bold text-stone-400 uppercase tracking-widest mb-2">
                {session.speakers.length === 1 ? "Speaker" : "Speakers"}
              </p>
              <div className="space-y-2">
                {session.speakers.map((speaker) => (
                  <SpeakerCard key={speaker.id} speaker={speaker} />
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/* ─── Parallel track row ─────────────────────────────────────────────────── */
function ParallelTrackGroup({
  time,
  duration,
  sessions,
}: {
  time: string;
  duration: string;
  sessions: Session[];
}) {
  return (
    <div className="space-y-2.5">
      {/* Time + dot header row — same visual language as single sessions */}
      <div className="flex items-center gap-5">
        <div className="flex-shrink-0 w-24 text-right">
          <span className="text-sm font-semibold text-stone-800 block leading-tight">
            {time}
          </span>
          <span className="text-xs font-medium text-stone-400 flex items-center justify-end gap-1 mt-1">
            <Clock className="w-3 h-3" />
            {duration}
          </span>
        </div>
        <div className="flex-shrink-0 flex items-center">
          <div className="w-3 h-3 rounded-full border-[3px] border-[#8D2189] bg-white shadow-sm" />
        </div>
        {/* Thin rule extending to the right — ties the row into the timeline */}
        <div className="flex-1 h-px bg-stone-200" />
      </div>

      {/* Track cards — full container width */}
      <div
        className="grid gap-3"
        style={{
          gridTemplateColumns: `repeat(${sessions.length}, minmax(0, 1fr))`,
        }}
      >
        {sessions.map((session) => (
          <TrackCard key={session.id} session={session} />
        ))}
      </div>
    </div>
  );
}

/* ─── Group sessions by timeslot ─────────────────────────────────────────── */
function groupByTime(
  sessions: Session[],
): Array<{ time: string; duration: string; sessions: Session[] }> {
  const map = new Map<string, Session[]>();
  for (const s of sessions) {
    const existing = map.get(s.time) ?? [];
    existing.push(s);
    map.set(s.time, existing);
  }
  return Array.from(map.entries()).map(([time, group]) => ({
    time,
    duration: group[0].duration,
    sessions: group,
  }));
}

function DayTab({
  day,
  active,
  onClick,
}: {
  day: Day;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className={`px-6 py-3 rounded text-sm font-semibold transition-all duration-200 ${
        active
          ? "bg-[#8D2189] text-white shadow-md"
          : "text-stone-600 hover:text-stone-900 hover:bg-stone-100"
      }`}
    >
      {day.label}
    </button>
  );
}

export default function AgendaPage() {
  const [activeDayIndex, setActiveDayIndex] = useState(0);
  const { data: days, isLoading, error } = useListDays();

  const sortedDays =
    days
      ?.slice()
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((day) => ({
        ...day,
        sessions: day.sessions
          .slice()
          .sort((a, b) => a.sortOrder - b.sortOrder)
          .map((s) => ({
            ...s,
            speakers:
              s.speakers?.slice().sort((a, b) => a.sortOrder - b.sortOrder) ??
              [],
          })),
      })) ?? [];

  const day = sortedDays[activeDayIndex] ?? sortedDays[0];
  const groups = day ? groupByTime(day.sessions) : [];

  return (
    <div
      className="min-h-screen"
      style={{
        backgroundColor: "#FCFBFA",
        fontFamily: "'Figtree', sans-serif",
      }}
    >
      {/* Header */}
      <header className="relative pt-12 pb-12 px-4 text-center overflow-hidden">
        {/* Animated hero background (Effect 2) */}
        <div className="absolute inset-0 -z-10 overflow-hidden pointer-events-none" aria-hidden>
          <div
            className="absolute inset-0"
            style={{
              background:
                "linear-gradient(135deg, rgba(141,33,137,0.06) 0%, #FCFBFA 50%, rgba(247,226,94,0.08) 100%)",
            }}
          />
          {/* Purple orb — top-left */}
          <div
            className="absolute agenda-orb-a rounded-full"
            style={{
              width: 640,
              height: 640,
              top: -220,
              left: -140,
              background:
                "radial-gradient(circle, rgba(141,33,137,0.13) 0%, transparent 70%)",
            }}
          />
          {/* Yellow orb — bottom-right */}
          <div
            className="absolute agenda-orb-b rounded-full"
            style={{
              width: 420,
              height: 420,
              bottom: -130,
              right: -100,
              background:
                "radial-gradient(circle, rgba(247,226,94,0.22) 0%, transparent 70%)",
            }}
          />
          {/* Small purple orb — mid-right */}
          <div
            className="absolute agenda-orb-c rounded-full"
            style={{
              width: 280,
              height: 280,
              top: "40%",
              right: "8%",
              background:
                "radial-gradient(circle, rgba(141,33,137,0.09) 0%, transparent 70%)",
            }}
          />
        </div>
        <div className="flex justify-center mb-6">
          <img
            src="/logo.webp"
            alt="AI Experience Live"
            className="h-20 w-20 object-contain"
          />
        </div>
        <p
          className="text-xs font-bold tracking-widest uppercase mb-4"
          style={{ color: BRAND_PURPLE }}
        >
          Conference Agenda
        </p>
        <h1
          className="text-5xl sm:text-6xl font-black tracking-tight mb-4"
          style={{ color: "#000000" }}
        >
          {conferenceInfo.name}
        </h1>
        <p
          className="text-lg max-w-2xl mx-auto font-medium"
          style={{ color: "#555" }}
        >
          {conferenceInfo.tagline}
        </p>
        <div
          className="flex flex-wrap items-center justify-center gap-4 mt-6 text-sm font-medium"
          style={{ color: "#555" }}
        >
          <span className="flex items-center gap-2 bg-white px-4 py-2 rounded border border-stone-200 shadow-sm">
            <Clock className="w-4 h-4" style={{ color: BRAND_PURPLE }} />
            {conferenceInfo.dates}
          </span>
          {conferenceInfo.venue && (
            <span className="flex items-center gap-2 bg-white px-4 py-2 rounded border border-stone-200 shadow-sm">
              <MapPin className="w-4 h-4" style={{ color: BRAND_PURPLE }} />
              {conferenceInfo.venue}
            </span>
          )}
        </div>
        {/* Yellow accent bar */}
        <div
          className="w-16 h-1 mx-auto mt-8 rounded-full"
          style={{ backgroundColor: BRAND_YELLOW }}
        />
      </header>

      {isLoading ? (
        <div className="flex flex-col items-center justify-center py-32 space-y-4">
          <Loader2
            className="w-8 h-8 animate-spin"
            style={{ color: BRAND_PURPLE }}
          />
          <p className="font-medium text-stone-500">Loading agenda…</p>
        </div>
      ) : error ? (
        <div className="text-center py-20 text-red-500">
          Failed to load agenda. Please try again later.
        </div>
      ) : sortedDays.length === 0 ? (
        <div className="text-center py-32">
          <Clock className="w-12 h-12 text-stone-300 mx-auto mb-4" />
          <h3 className="text-xl font-bold text-stone-900 mb-2">
            No schedule yet
          </h3>
          <p className="text-stone-500">
            The agenda is currently being finalized. Check back soon!
          </p>
        </div>
      ) : (
        <>
          {sortedDays.length > 1 && (
            <div className="flex justify-center px-4 mb-10 sticky top-4 z-10">
              <div className="flex items-center gap-1 p-1.5 bg-white/90 backdrop-blur-md border border-stone-200 shadow-sm rounded">
                {sortedDays.map((d, i) => (
                  <DayTab
                    key={d.id}
                    day={d}
                    active={activeDayIndex === i}
                    onClick={() => setActiveDayIndex(i)}
                  />
                ))}
              </div>
            </div>
          )}

          <main className="max-w-6xl mx-auto px-4 pb-24 space-y-4 relative">
            {/* Vertical timeline line */}
            <div
              className="absolute top-4 bottom-4 w-px bg-stone-200 -z-10 hidden sm:block"
              style={{ left: "124px" }}
            />

            {groups.map((group, i) => {
              const delay = `${Math.min(i * 55, 380)}ms`;
              return group.sessions.length > 1 ? (
                <InViewWrapper key={group.time} delay={delay}>
                  <ParallelTrackGroup
                    time={group.time}
                    duration={group.duration}
                    sessions={group.sessions}
                  />
                </InViewWrapper>
              ) : (
                <InViewWrapper key={group.sessions[0].id} delay={delay}>
                  <SessionItem session={group.sessions[0]} />
                </InViewWrapper>
              );
            })}
          </main>
        </>
      )}

      <footer className="text-center py-10 bg-white border-t border-stone-100 text-sm font-medium text-stone-400">
        <p>
          {conferenceInfo.name} · {conferenceInfo.dates}
        </p>
        <a
          href="/admin"
          className="inline-block mt-3 text-xs text-stone-300 hover:text-stone-500 transition-colors"
        >
          Admin
        </a>
      </footer>
    </div>
  );
}
