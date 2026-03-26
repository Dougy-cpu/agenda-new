import { useState } from "react";
import { conferenceInfo } from "@/data/config";
import { useListDays } from "@workspace/api-client-react";
import { ChevronDown, MapPin, Clock, Users, Mic, Layout, Coffee, MessageSquare, Loader2 } from "lucide-react";
import type { Session, Day } from "@workspace/api-client-react/src/generated/api.schemas";

const SESSION_TYPE_STYLES: Record<Session["type"], { label: string; color: string; bg: string; border: string; icon: React.ReactNode }> = {
  keynote: {
    label: "Keynote",
    color: "text-violet-700",
    bg: "bg-violet-50",
    border: "border-violet-200",
    icon: <Mic className="w-3.5 h-3.5" />,
  },
  talk: {
    label: "Talk",
    color: "text-blue-700",
    bg: "bg-blue-50",
    border: "border-blue-200",
    icon: <MessageSquare className="w-3.5 h-3.5" />,
  },
  workshop: {
    label: "Workshop",
    color: "text-emerald-700",
    bg: "bg-emerald-50",
    border: "border-emerald-200",
    icon: <Layout className="w-3.5 h-3.5" />,
  },
  panel: {
    label: "Panel",
    color: "text-amber-700",
    bg: "bg-amber-50",
    border: "border-amber-200",
    icon: <Users className="w-3.5 h-3.5" />,
  },
  break: {
    label: "Break",
    color: "text-slate-500",
    bg: "bg-slate-50",
    border: "border-slate-200",
    icon: <Coffee className="w-3.5 h-3.5" />,
  },
};

// Track accent colours for the parallel column headers
const TRACK_COLORS: Record<string, { header: string; dot: string }> = {
  "Readiness & Capability Track": { header: "bg-blue-600", dot: "bg-blue-500" },
  "Work Redesign Track":          { header: "bg-violet-600", dot: "bg-violet-500" },
  "Governance & Trust Track":     { header: "bg-emerald-600", dot: "bg-emerald-500" },
};
const DEFAULT_TRACK_COLOR = { header: "bg-indigo-600", dot: "bg-indigo-500" };

function SessionTypeBadge({ type }: { type: Session["type"] }) {
  const s = SESSION_TYPE_STYLES[type] || SESSION_TYPE_STYLES.talk;
  return (
    <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold border ${s.bg} ${s.border} ${s.color}`}>
      {s.icon}
      {s.label}
    </span>
  );
}

function SpeakerCard({ speaker }: { speaker: Session["speakers"][number] }) {
  return (
    <div className="flex items-start gap-3 p-3 rounded-xl bg-white border border-slate-100 shadow-sm">
      <img
        src={speaker.photo || "https://api.dicebear.com/9.x/initials/svg?seed=placeholder"}
        alt={speaker.name}
        className="w-12 h-12 rounded-full object-cover flex-shrink-0 border-2 border-white shadow-sm bg-slate-100"
      />
      <div className="min-w-0">
        <p className="font-semibold text-slate-800 leading-tight text-sm">{speaker.name}</p>
        <p className="text-xs text-slate-500 mt-0.5 leading-tight">
          {speaker.jobTitle}{speaker.company ? ` · ${speaker.company}` : ""}
        </p>
        {speaker.bio && <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">{speaker.bio}</p>}
      </div>
    </div>
  );
}

/* ─── Single session row ─────────────────────────────────────────────────── */
function SessionItem({ session, hideTime = false }: { session: Session; hideTime?: boolean }) {
  const [open, setOpen] = useState(false);
  const isBreak = session.type === "break";
  const hasSpeakers = session.speakers && session.speakers.length > 0;
  const canExpand = !!session.description || hasSpeakers;

  return (
    <div className={`rounded-2xl border transition-all duration-300 ${
      isBreak
        ? "border-slate-100 bg-slate-50/80"
        : "border-slate-200 bg-white shadow-sm hover:shadow-md hover:border-indigo-100"
    } ${open ? "shadow-md ring-1 ring-black/5" : ""}`}>
      <button
        onClick={() => canExpand && setOpen((v) => !v)}
        className={`w-full text-left px-5 py-5 flex items-start gap-5 ${canExpand ? "cursor-pointer" : "cursor-default"}`}
        aria-expanded={open}
      >
        {/* Time column */}
        {!hideTime && (
          <div className="flex-shrink-0 w-24 text-right pt-0.5">
            <span className="text-sm font-semibold text-slate-700 block leading-tight">{session.time}</span>
            <span className="text-xs font-medium text-slate-400 flex items-center justify-end gap-1 mt-1">
              <Clock className="w-3 h-3" />
              {session.duration}
            </span>
          </div>
        )}

        {/* Timeline dot */}
        {!hideTime && (
          <div className="flex-shrink-0 flex flex-col items-center pt-1.5">
            <div className={`w-3 h-3 rounded-full border-[3px] shadow-sm ${isBreak ? "border-slate-300 bg-slate-50" : "border-indigo-400 bg-white"}`} />
          </div>
        )}

        {/* Content */}
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2 mb-2">
            <SessionTypeBadge type={session.type} />
            {session.tags?.map((tag) => (
              <span key={tag} className="text-xs px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600 font-medium">{tag}</span>
            ))}
          </div>
          <h3 className={`font-bold leading-snug ${isBreak ? "text-slate-500 text-base" : "text-slate-900 text-lg"}`}>
            {session.title}
          </h3>
          {session.room && (
            <div className="flex items-center gap-1.5 mt-1.5 text-sm font-medium text-slate-500">
              <MapPin className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
              {session.room}
            </div>
          )}
          {hasSpeakers && !open && (
            <div className="flex items-center gap-2 mt-3">
              <div className="flex -space-x-2">
                {session.speakers.slice(0, 4).map((sp) => (
                  <img key={sp.id} src={sp.photo || `https://api.dicebear.com/9.x/initials/svg?seed=${encodeURIComponent(sp.name)}`}
                    alt={sp.name} className="w-7 h-7 rounded-full border-2 border-white object-cover bg-slate-100 shadow-sm" />
                ))}
              </div>
              <span className="text-sm font-medium text-slate-500">{session.speakers.map((s) => s.name).join(", ")}</span>
            </div>
          )}
        </div>

        {canExpand && (
          <div className="flex-shrink-0 pt-1.5">
            <div className={`p-1 rounded-full transition-colors ${open ? "bg-indigo-50 text-indigo-600" : "bg-slate-50 text-slate-400 hover:bg-slate-100"}`}>
              <ChevronDown className={`w-4 h-4 transition-transform duration-300 ${open ? "rotate-180" : ""}`} />
            </div>
          </div>
        )}
      </button>

      {open && canExpand && (
        <div className={`px-6 pb-6 pt-2 border-t border-slate-100/60 space-y-5 animate-in slide-in-from-top-2 duration-300 fade-in ${!hideTime ? "ml-[120px]" : ""}`}>
          {session.description && (
            <p className="text-base text-slate-600 leading-relaxed max-w-2xl">{session.description}</p>
          )}
          {hasSpeakers && (
            <div className="pt-1">
              <p className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-3">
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

  return (
    <div className={`rounded-2xl border border-slate-200 bg-white shadow-sm flex flex-col transition-all duration-300 hover:shadow-md ${open ? "shadow-md ring-1 ring-black/5" : ""}`}>
      {/* Track header strip */}
      <div className={`${trackColor.header} rounded-t-2xl px-4 py-2.5 flex items-center gap-2`}>
        <div className="w-2 h-2 rounded-full bg-white/60" />
        <span className="text-xs font-bold text-white tracking-wide uppercase truncate">{session.room}</span>
      </div>

      <button
        onClick={() => canExpand && setOpen((v) => !v)}
        className={`flex-1 text-left p-4 flex flex-col gap-3 ${canExpand ? "cursor-pointer" : "cursor-default"}`}
        aria-expanded={open}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
            <SessionTypeBadge type={session.type} />
            {session.tags?.filter(t => !t.includes("Track")).map((tag) => (
              <span key={tag} className="text-xs px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-medium">{tag}</span>
            ))}
          </div>
          {canExpand && (
            <div className={`flex-shrink-0 p-0.5 rounded-full transition-colors ${open ? "bg-indigo-50 text-indigo-600" : "text-slate-300 hover:text-slate-500"}`}>
              <ChevronDown className={`w-4 h-4 transition-transform duration-300 ${open ? "rotate-180" : ""}`} />
            </div>
          )}
        </div>

        <h3 className="font-bold text-slate-900 text-base leading-snug">{session.title}</h3>

        {hasSpeakers && !open && (
          <div className="flex items-center gap-2 mt-auto pt-1">
            <div className="flex -space-x-1.5">
              {session.speakers.slice(0, 3).map((sp) => (
                <img key={sp.id}
                  src={sp.photo || `https://api.dicebear.com/9.x/initials/svg?seed=${encodeURIComponent(sp.name)}`}
                  alt={sp.name}
                  className="w-6 h-6 rounded-full border-2 border-white object-cover bg-slate-100" />
              ))}
            </div>
            <span className="text-xs font-medium text-slate-500 truncate">{session.speakers.map((s) => s.name).join(", ")}</span>
          </div>
        )}
      </button>

      {open && canExpand && (
        <div className="px-4 pb-4 border-t border-slate-100 pt-3 space-y-4 animate-in slide-in-from-top-2 duration-200 fade-in">
          {session.description && (
            <p className="text-sm text-slate-600 leading-relaxed">{session.description}</p>
          )}
          {hasSpeakers && (
            <div>
              <p className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-2">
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

/* ─── Parallel track row (time label + 3-col grid) ──────────────────────── */
function ParallelTrackGroup({ time, duration, sessions }: { time: string; duration: string; sessions: Session[] }) {
  return (
    <div className="flex items-start gap-5">
      {/* Time column */}
      <div className="flex-shrink-0 w-24 text-right pt-3">
        <span className="text-sm font-semibold text-slate-700 block leading-tight">{time}</span>
        <span className="text-xs font-medium text-slate-400 flex items-center justify-end gap-1 mt-1">
          <Clock className="w-3 h-3" />
          {duration}
        </span>
      </div>

      {/* Timeline dot */}
      <div className="flex-shrink-0 flex flex-col items-center pt-4">
        <div className="w-3 h-3 rounded-full border-[3px] border-indigo-400 bg-white shadow-sm" />
      </div>

      {/* 3-column grid of track cards */}
      <div className="flex-1 min-w-0">
        <div className="grid gap-3" style={{ gridTemplateColumns: `repeat(${sessions.length}, minmax(0, 1fr))` }}>
          {sessions.map((session) => (
            <TrackCard key={session.id} session={session} />
          ))}
        </div>
      </div>
    </div>
  );
}

/* ─── Group sessions by timeslot, then render ────────────────────────────── */
function groupByTime(sessions: Session[]): Array<{ time: string; duration: string; sessions: Session[] }> {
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

function DayTab({ day, active, onClick }: { day: Day; active: boolean; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className={`px-6 py-3 rounded-xl text-sm font-semibold transition-all duration-200 ${
        active ? "bg-primary text-primary-foreground shadow-md shadow-primary/20" : "text-slate-600 hover:text-slate-900 hover:bg-slate-100"
      }`}
    >
      {day.label}
    </button>
  );
}

export default function AgendaPage() {
  const [activeDayIndex, setActiveDayIndex] = useState(0);
  const { data: days, isLoading, error } = useListDays();

  const sortedDays = days
    ?.slice()
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((day) => ({
      ...day,
      sessions: day.sessions
        .slice()
        .sort((a, b) => a.sortOrder - b.sortOrder)
        .map((s) => ({ ...s, speakers: s.speakers?.slice().sort((a, b) => a.sortOrder - b.sortOrder) ?? [] })),
    })) ?? [];

  const day = sortedDays[activeDayIndex] ?? sortedDays[0];
  const groups = day ? groupByTime(day.sessions) : [];

  return (
    <div className="min-h-screen bg-[#F8FAFC]">
      {/* Header */}
      <header className="relative pt-20 pb-12 px-4 text-center overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-br from-indigo-50/50 via-white to-purple-50/50 -z-10" />
        <p className="text-sm font-bold text-indigo-600 tracking-widest uppercase mb-3">Conference Agenda</p>
        <h1 className="text-5xl sm:text-6xl font-extrabold text-slate-900 tracking-tight mb-4">{conferenceInfo.name}</h1>
        <p className="text-xl text-slate-500 max-w-2xl mx-auto font-medium">{conferenceInfo.tagline}</p>
        <div className="flex flex-wrap items-center justify-center gap-4 mt-6 text-sm font-medium text-slate-500">
          <span className="flex items-center gap-2 bg-white px-4 py-2 rounded-full shadow-sm border border-slate-100">
            <Clock className="w-4 h-4 text-indigo-500" />
            {conferenceInfo.dates}
          </span>
          {conferenceInfo.venue && (
            <span className="flex items-center gap-2 bg-white px-4 py-2 rounded-full shadow-sm border border-slate-100">
              <MapPin className="w-4 h-4 text-indigo-500" />
              {conferenceInfo.venue}
            </span>
          )}
        </div>
      </header>

      {isLoading ? (
        <div className="flex flex-col items-center justify-center py-32 space-y-4">
          <Loader2 className="w-8 h-8 animate-spin text-indigo-500" />
          <p className="text-slate-500 font-medium">Loading agenda…</p>
        </div>
      ) : error ? (
        <div className="text-center py-20 text-red-500">Failed to load agenda. Please try again later.</div>
      ) : sortedDays.length === 0 ? (
        <div className="text-center py-32">
          <Clock className="w-12 h-12 text-slate-300 mx-auto mb-4" />
          <h3 className="text-xl font-bold text-slate-900 mb-2">No schedule yet</h3>
          <p className="text-slate-500">The agenda is currently being finalized. Check back soon!</p>
        </div>
      ) : (
        <>
          {sortedDays.length > 1 && (
            <div className="flex justify-center px-4 mb-10 sticky top-4 z-10">
              <div className="flex items-center gap-1 p-1.5 bg-white/80 backdrop-blur-md border border-slate-200/60 shadow-sm rounded-2xl">
                {sortedDays.map((d, i) => (
                  <DayTab key={d.id} day={d} active={activeDayIndex === i} onClick={() => setActiveDayIndex(i)} />
                ))}
              </div>
            </div>
          )}

          <main className="max-w-6xl mx-auto px-4 pb-24 space-y-4 relative">
            {/* Vertical timeline line */}
            <div className="absolute left-[124px] top-4 bottom-4 w-px bg-slate-200/80 -z-10 hidden sm:block" />

            {groups.map((group) =>
              group.sessions.length > 1 ? (
                <ParallelTrackGroup
                  key={group.time}
                  time={group.time}
                  duration={group.duration}
                  sessions={group.sessions}
                />
              ) : (
                <SessionItem key={group.sessions[0].id} session={group.sessions[0]} />
              )
            )}
          </main>
        </>
      )}

      <footer className="text-center py-10 bg-white border-t border-slate-100 text-sm font-medium text-slate-400">
        <p>{conferenceInfo.name} · {conferenceInfo.dates}</p>
      </footer>
    </div>
  );
}
