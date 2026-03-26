import { useState } from "react";
import { conferenceInfo } from "@/data/config";
import { useListDays } from "@workspace/api-client-react";
import { ChevronDown, MapPin, Clock, Users, Mic, Layout, Coffee, MessageSquare, Loader2 } from "lucide-react";
import type { Session, Day } from "@workspace/api-client-react/src/generated/api.schemas";

const SESSION_TYPE_STYLES: Record<Session["type"], { label: string; color: string; bg: string; icon: React.ReactNode }> = {
  keynote: {
    label: "Keynote",
    color: "text-violet-700",
    bg: "bg-violet-50 border-violet-200",
    icon: <Mic className="w-3.5 h-3.5" />,
  },
  talk: {
    label: "Talk",
    color: "text-blue-700",
    bg: "bg-blue-50 border-blue-200",
    icon: <MessageSquare className="w-3.5 h-3.5" />,
  },
  workshop: {
    label: "Workshop",
    color: "text-emerald-700",
    bg: "bg-emerald-50 border-emerald-200",
    icon: <Layout className="w-3.5 h-3.5" />,
  },
  panel: {
    label: "Panel",
    color: "text-amber-700",
    bg: "bg-amber-50 border-amber-200",
    icon: <Users className="w-3.5 h-3.5" />,
  },
  break: {
    label: "Break",
    color: "text-slate-500",
    bg: "bg-slate-50 border-slate-200",
    icon: <Coffee className="w-3.5 h-3.5" />,
  },
};

function SessionTypeBadge({ type }: { type: Session["type"] }) {
  const s = SESSION_TYPE_STYLES[type] || SESSION_TYPE_STYLES.talk;
  return (
    <span
      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold border ${s.bg} ${s.color}`}
    >
      {s.icon}
      {s.label}
    </span>
  );
}

function SpeakerCard({ speaker }: { speaker: Session["speakers"][number] }) {
  return (
    <div className="flex items-start gap-3 p-4 rounded-xl bg-white border border-slate-100 shadow-sm hover:shadow-md transition-shadow duration-200">
      <img
        src={speaker.photo || "https://api.dicebear.com/9.x/avataaars/svg?seed=placeholder"}
        alt={speaker.name}
        className="w-14 h-14 rounded-full object-cover flex-shrink-0 border-2 border-slate-50 shadow-sm bg-slate-100"
      />
      <div className="min-w-0">
        <p className="font-semibold text-slate-800 leading-tight text-sm">{speaker.name}</p>
        <p className="text-xs text-slate-500 mt-1 leading-tight">
          {speaker.jobTitle} {speaker.company ? `· ${speaker.company}` : ''}
        </p>
        {speaker.bio && (
          <p className="text-sm text-slate-600 mt-2 leading-relaxed">{speaker.bio}</p>
        )}
      </div>
    </div>
  );
}

function SessionItem({ session }: { session: Session }) {
  const [open, setOpen] = useState(false);
  const isBreak = session.type === "break";
  const hasSpeakers = session.speakers && session.speakers.length > 0;
  const canExpand = session.description || hasSpeakers;

  return (
    <div
      className={`rounded-2xl border transition-all duration-300 ${
        isBreak
          ? "border-slate-100 bg-slate-50/80"
          : "border-slate-200 bg-white shadow-sm hover:shadow-md hover:border-indigo-100"
      } ${open ? "shadow-md ring-1 ring-black/5" : ""}`}
    >
      <button
        onClick={() => canExpand && setOpen((v) => !v)}
        className={`w-full text-left px-5 py-5 flex items-start gap-5 ${
          canExpand ? "cursor-pointer" : "cursor-default"
        }`}
        aria-expanded={open}
      >
        {/* Time column */}
        <div className="flex-shrink-0 w-24 text-right pt-0.5">
          <span className="text-sm font-semibold text-slate-700 block leading-tight">{session.time}</span>
          <span className="text-xs font-medium text-slate-400 flex items-center justify-end gap-1 mt-1">
            <Clock className="w-3 h-3" />
            {session.duration}
          </span>
        </div>

        {/* Divider */}
        <div className="flex-shrink-0 flex flex-col items-center pt-1.5 gap-1">
          <div className={`w-3 h-3 rounded-full border-[3px] shadow-sm ${isBreak ? "border-slate-300 bg-slate-50" : "border-indigo-400 bg-white"}`} />
        </div>

        {/* Content */}
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2 mb-2">
            <SessionTypeBadge type={session.type} />
            {session.tags && session.tags.map((tag) => (
              <span
                key={tag}
                className="text-xs px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600 font-medium"
              >
                {tag}
              </span>
            ))}
          </div>
          <h3
            className={`font-bold leading-snug ${
              isBreak ? "text-slate-500 text-base" : "text-slate-900 text-lg"
            }`}
          >
            {session.title}
          </h3>
          {session.room && (
            <div className="flex items-center gap-1.5 mt-2 text-sm font-medium text-slate-500">
              <MapPin className="w-3.5 h-3.5 text-slate-400" />
              {session.room}
            </div>
          )}
          {/* Speaker names preview */}
          {hasSpeakers && !open && (
            <div className="flex items-center gap-2 mt-3">
              <div className="flex -space-x-2">
                {session.speakers.slice(0, 3).map((sp) => (
                  <img
                    key={sp.id}
                    src={sp.photo || "https://api.dicebear.com/9.x/avataaars/svg?seed=placeholder"}
                    alt={sp.name}
                    className="w-7 h-7 rounded-full border-2 border-white object-cover bg-slate-100 shadow-sm"
                  />
                ))}
              </div>
              <span className="text-sm font-medium text-slate-500">
                {session.speakers.map((s) => s.name).join(", ")}
              </span>
            </div>
          )}
        </div>

        {/* Chevron */}
        {canExpand && (
          <div className="flex-shrink-0 pt-1.5">
            <div className={`p-1 rounded-full transition-colors ${open ? 'bg-indigo-50 text-indigo-600' : 'bg-slate-50 text-slate-400 hover:bg-slate-100 hover:text-slate-600'}`}>
              <ChevronDown
                className={`w-4 h-4 transition-transform duration-300 ${
                  open ? "rotate-180" : ""
                }`}
              />
            </div>
          </div>
        )}
      </button>

      {/* Expanded content */}
      {open && canExpand && (
        <div className="px-6 pb-6 pt-2 border-t border-slate-100/60 ml-[120px] space-y-5 animate-in slide-in-from-top-2 duration-300 fade-in">
          {session.description && (
            <p className="text-base text-slate-600 leading-relaxed max-w-2xl">{session.description}</p>
          )}
          {hasSpeakers && (
            <div className="pt-2">
              <p className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-3">
                {session.speakers.length === 1 ? "Speaker" : "Speakers"}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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
      className={`px-6 py-3 rounded-xl text-sm font-semibold transition-all duration-200 ${
        active
          ? "bg-primary text-primary-foreground shadow-md shadow-primary/20"
          : "text-slate-600 hover:text-slate-900 hover:bg-slate-100"
      }`}
    >
      {day.label}
    </button>
  );
}

export default function AgendaPage() {
  const [activeDayIndex, setActiveDayIndex] = useState(0);
  const { data: days, isLoading, error } = useListDays();

  // Sort days and their sessions
  const sortedDays = days?.slice().sort((a, b) => a.sortOrder - b.sortOrder).map(day => ({
    ...day,
    sessions: day.sessions.slice().sort((a, b) => a.sortOrder - b.sortOrder).map(session => ({
      ...session,
      speakers: session.speakers?.slice().sort((a, b) => a.sortOrder - b.sortOrder) || []
    }))
  })) || [];

  const day = sortedDays[activeDayIndex] || sortedDays[0];

  return (
    <div className="min-h-screen bg-[#F8FAFC]">
      {/* Header */}
      <header className="relative pt-20 pb-12 px-4 text-center overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-br from-indigo-50/50 via-white to-purple-50/50 -z-10" />
        <p className="text-sm font-bold text-indigo-600 tracking-widest uppercase mb-3">
          Conference Agenda
        </p>
        <h1 className="text-5xl sm:text-6xl font-extrabold text-slate-900 tracking-tight mb-4">
          {conferenceInfo.name}
        </h1>
        <p className="text-xl text-slate-500 max-w-2xl mx-auto font-medium">
          {conferenceInfo.tagline}
        </p>
        <div className="flex flex-wrap items-center justify-center gap-6 mt-6 text-sm font-medium text-slate-500">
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
          <p className="text-slate-500 font-medium">Loading agenda...</p>
        </div>
      ) : error ? (
        <div className="text-center py-20 text-red-500">
          Failed to load agenda. Please try again later.
        </div>
      ) : sortedDays.length === 0 ? (
        <div className="text-center py-32">
          <div className="w-16 h-16 bg-slate-100 rounded-full flex items-center justify-center mx-auto mb-4">
            <Clock className="w-8 h-8 text-slate-400" />
          </div>
          <h3 className="text-xl font-bold text-slate-900 mb-2">No schedule yet</h3>
          <p className="text-slate-500">The agenda is currently being finalized. Check back soon!</p>
        </div>
      ) : (
        <>
          {/* Day tabs */}
          {sortedDays.length > 1 && (
            <div className="flex justify-center px-4 mb-10 sticky top-4 z-10">
              <div className="flex items-center gap-1 p-1.5 bg-white/80 backdrop-blur-md border border-slate-200/60 shadow-sm rounded-2xl">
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

          {/* Sessions */}
          <main className="max-w-4xl mx-auto px-4 pb-24 space-y-4 relative">
            <div className="absolute left-[110px] top-4 bottom-4 w-px bg-slate-200/80 -z-10 hidden sm:block" />
            
            {day?.sessions.length === 0 ? (
              <div className="text-center py-20 bg-white rounded-2xl border border-dashed border-slate-200">
                <p className="text-slate-500">No sessions scheduled for this day yet.</p>
              </div>
            ) : (
              day?.sessions.map((session) => (
                <SessionItem key={session.id} session={session} />
              ))
            )}
          </main>
        </>
      )}

      {/* Footer */}
      <footer className="text-center py-10 bg-white border-t border-slate-100 text-sm font-medium text-slate-400">
        <p>{conferenceInfo.name} · {conferenceInfo.dates}</p>
      </footer>
    </div>
  );
}
