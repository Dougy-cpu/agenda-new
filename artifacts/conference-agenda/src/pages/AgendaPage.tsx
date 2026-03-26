import { useState } from "react";
import { agendaData, conferenceInfo, type Session, type DaySchedule } from "@/data/agenda";
import { ChevronDown, MapPin, Clock, Users, Mic, Layout, Coffee, MessageSquare } from "lucide-react";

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
  const s = SESSION_TYPE_STYLES[type];
  return (
    <span
      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold border ${s.bg} ${s.color}`}
    >
      {s.icon}
      {s.label}
    </span>
  );
}

function SpeakerCard({ speaker }: { speaker: NonNullable<Session["speakers"]>[number] }) {
  return (
    <div className="flex items-start gap-3 p-3 rounded-xl bg-white border border-slate-100 shadow-sm">
      <img
        src={speaker.photo}
        alt={speaker.name}
        className="w-14 h-14 rounded-full object-cover flex-shrink-0 border-2 border-white shadow-sm bg-slate-100"
      />
      <div className="min-w-0">
        <p className="font-semibold text-slate-800 leading-tight text-sm">{speaker.name}</p>
        <p className="text-xs text-slate-500 mt-0.5 leading-tight">
          {speaker.title} · {speaker.company}
        </p>
        {speaker.bio && (
          <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">{speaker.bio}</p>
        )}
      </div>
    </div>
  );
}

function SessionItem({ session }: { session: Session }) {
  const [open, setOpen] = useState(false);
  const isBreak = session.type === "break";
  const hasSpeakers = session.speakers.length > 0;
  const canExpand = session.description || hasSpeakers;

  return (
    <div
      className={`rounded-2xl border transition-all duration-200 ${
        isBreak
          ? "border-slate-100 bg-slate-50/60"
          : "border-slate-200 bg-white shadow-sm hover:shadow-md"
      } ${open ? "shadow-md" : ""}`}
    >
      <button
        onClick={() => canExpand && setOpen((v) => !v)}
        className={`w-full text-left px-5 py-4 flex items-start gap-4 ${
          canExpand ? "cursor-pointer" : "cursor-default"
        }`}
        aria-expanded={open}
      >
        {/* Time column */}
        <div className="flex-shrink-0 w-20 text-right pt-0.5">
          <span className="text-sm font-semibold text-slate-500 block leading-tight">{session.time}</span>
          <span className="text-xs text-slate-400 flex items-center justify-end gap-1 mt-0.5">
            <Clock className="w-3 h-3" />
            {session.duration}
          </span>
        </div>

        {/* Divider */}
        <div className="flex-shrink-0 flex flex-col items-center pt-1.5 gap-1">
          <div className={`w-2.5 h-2.5 rounded-full border-2 ${isBreak ? "border-slate-300 bg-slate-100" : "border-violet-400 bg-violet-100"}`} />
        </div>

        {/* Content */}
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2 mb-1.5">
            <SessionTypeBadge type={session.type} />
            {session.tags?.map((tag) => (
              <span
                key={tag}
                className="text-xs px-2 py-0.5 rounded-full bg-slate-100 text-slate-500 font-medium"
              >
                {tag}
              </span>
            ))}
          </div>
          <h3
            className={`font-semibold leading-snug ${
              isBreak ? "text-slate-500 text-sm" : "text-slate-800 text-base"
            }`}
          >
            {session.title}
          </h3>
          {session.room && (
            <div className="flex items-center gap-1 mt-1.5 text-xs text-slate-400">
              <MapPin className="w-3 h-3 flex-shrink-0" />
              {session.room}
            </div>
          )}
          {/* Speaker names preview */}
          {hasSpeakers && !open && (
            <div className="flex items-center gap-1.5 mt-2">
              <div className="flex -space-x-2">
                {session.speakers.map((sp) => (
                  <img
                    key={sp.name}
                    src={sp.photo}
                    alt={sp.name}
                    className="w-6 h-6 rounded-full border-2 border-white object-cover bg-slate-100"
                  />
                ))}
              </div>
              <span className="text-xs text-slate-500">
                {session.speakers.map((s) => s.name).join(" & ")}
              </span>
            </div>
          )}
        </div>

        {/* Chevron */}
        {canExpand && (
          <div className="flex-shrink-0 pt-1">
            <ChevronDown
              className={`w-4 h-4 text-slate-400 transition-transform duration-200 ${
                open ? "rotate-180" : ""
              }`}
            />
          </div>
        )}
      </button>

      {/* Expanded content */}
      {open && canExpand && (
        <div className="px-5 pb-5 pt-1 border-t border-slate-100 ml-24 space-y-4">
          {session.description && (
            <p className="text-sm text-slate-600 leading-relaxed">{session.description}</p>
          )}
          {hasSpeakers && (
            <div>
              <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">
                {session.speakers.length === 1 ? "Speaker" : "Speakers"}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {session.speakers.map((speaker) => (
                  <SpeakerCard key={speaker.name} speaker={speaker} />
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
  day: DaySchedule;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className={`px-5 py-2.5 rounded-xl text-sm font-semibold transition-all duration-150 ${
        active
          ? "bg-violet-600 text-white shadow-sm"
          : "text-slate-500 hover:text-slate-800 hover:bg-slate-100"
      }`}
    >
      {day.label}
    </button>
  );
}

export default function AgendaPage() {
  const [activeDay, setActiveDay] = useState(0);
  const day = agendaData[activeDay];

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-violet-50/30 to-slate-50">
      {/* Header */}
      <header className="pt-12 pb-8 px-4 text-center">
        <p className="text-sm font-semibold text-violet-600 tracking-widest uppercase mb-2">
          Conference Agenda
        </p>
        <h1 className="text-4xl sm:text-5xl font-bold text-slate-900 tracking-tight">
          {conferenceInfo.name}
        </h1>
        <p className="mt-3 text-lg text-slate-500 max-w-xl mx-auto">
          {conferenceInfo.tagline}
        </p>
        <div className="flex flex-wrap items-center justify-center gap-4 mt-4 text-sm text-slate-400">
          <span className="flex items-center gap-1.5">
            <Clock className="w-4 h-4" />
            {conferenceInfo.dates}
          </span>
          <span className="flex items-center gap-1.5">
            <MapPin className="w-4 h-4" />
            {conferenceInfo.venue}
          </span>
        </div>
      </header>

      {/* Day tabs */}
      {agendaData.length > 1 && (
        <div className="flex justify-center px-4 mb-8">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-2xl">
            {agendaData.map((d, i) => (
              <DayTab
                key={d.date}
                day={d}
                active={activeDay === i}
                onClick={() => setActiveDay(i)}
              />
            ))}
          </div>
        </div>
      )}

      {/* Sessions */}
      <main className="max-w-3xl mx-auto px-4 pb-20 space-y-3">
        {day.sessions.map((session) => (
          <SessionItem key={session.id} session={session} />
        ))}
      </main>

      {/* Footer */}
      <footer className="text-center pb-8 text-xs text-slate-400">
        {conferenceInfo.name} · {conferenceInfo.dates}
      </footer>
    </div>
  );
}
