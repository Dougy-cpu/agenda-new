import { useState, createContext, useContext, useEffect, useRef } from "react";
import { conferenceInfo } from "@/data/config";
import { useListDays, useListSessionTypes, useGetStreamSettings, useListStreams } from "@workspace/api-client-react";
import {
  ChevronDown,
  MapPin,
  Clock,
  Loader2,
} from "lucide-react";
import type {
  Session,
  Day,
  TagStyle,
  SessionTypeConfig,
  Stream,
} from "@workspace/api-client-react/src/generated/api.schemas";

// Brand colours
const BRAND_RED = "#E74F3E";
const BRAND_YELLOW = "#F7E25E";

/* ─── Utility hooks & helpers ─────────────────────────────────────────────── */

function useInView(): [React.RefObject<HTMLDivElement | null>, boolean] {
  const ref = useRef<HTMLDivElement | null>(null);
  const [inView, setInView] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === "undefined") { setInView(true); return; }
    const obs = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) { setInView(true); obs.disconnect(); }
      },
      { threshold: 0.1, rootMargin: "0px 0px -40px 0px" },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);
  return [ref, inView];
}

function useNowMinutes(): number {
  const [now, setNow] = useState(() => {
    const d = new Date();
    return d.getHours() * 60 + d.getMinutes();
  });
  useEffect(() => {
    const id = setInterval(() => {
      const d = new Date();
      setNow(d.getHours() * 60 + d.getMinutes());
    }, 60_000);
    return () => clearInterval(id);
  }, []);
  return now;
}

function useScrollProgress(): number {
  const [progress, setProgress] = useState(0);
  useEffect(() => {
    const update = () => {
      const scrollTop = window.scrollY || document.documentElement.scrollTop;
      const docHeight = document.documentElement.scrollHeight - window.innerHeight;
      setProgress(docHeight > 0 ? Math.min(scrollTop / docHeight, 1) : 0);
    };
    window.addEventListener("scroll", update, { passive: true });
    update();
    return () => window.removeEventListener("scroll", update);
  }, []);
  return progress;
}

function parseTimeToMinutes(time: string): number {
  const [h, m] = (time ?? "").split(":").map(Number);
  return (isNaN(h) ? 0 : h) * 60 + (isNaN(m) ? 0 : m);
}

function parseDurationToMinutes(duration: string): number {
  const n = parseInt(duration ?? "0", 10);
  return isNaN(n) ? 0 : n;
}

function injectAgendaStyles() {
  if (typeof document === "undefined") return;
  if (document.getElementById("agenda-micro-styles")) return;
  const style = document.createElement("style");
  style.id = "agenda-micro-styles";
  style.textContent = `
    @keyframes agenda-pulse {
      0%, 100% { opacity: 1; }
      50% { opacity: 0.45; }
    }
    .agenda-card {
      transition: box-shadow 0.22s ease, transform 0.22s ease !important;
    }
    @media (hover: hover) {
      .agenda-card:hover {
        box-shadow: 0 8px 28px rgba(0,0,0,0.10), 0 2px 8px rgba(0,0,0,0.05) !important;
        transform: translateY(-2px) !important;
      }
    }
  `;
  document.head.appendChild(style);
}

function getTagStyle(tag: string, tagStyles?: TagStyle[]) {
  return tagStyles?.find((s) => s.tag === tag);
}

// Context for sharing session type configs through the component tree
const SessionTypesCtx = createContext<SessionTypeConfig[]>([]);

// Context for stream appearance settings
const StreamSettingsCtx = createContext<{ pillRadius: string; bandOpacity: number; columnGap: number; showCardHeaders: boolean; bandBgColor: string; showTrackHeadings: boolean; soloSessionAsPlenary: boolean }>({
  pillRadius: "full",
  bandOpacity: 10,
  columnGap: 12,
  showCardHeaders: true,
  bandBgColor: "",
  showTrackHeadings: true,
  soloSessionAsPlenary: false,
});

// Context that provides the embed base URL — set in embed.tsx, empty in main app.
// When set, relative image paths are resolved to absolute URLs (needed when the
// widget is embedded on a different domain, e.g. Squarespace).
export const EmbedBaseUrlContext = createContext<string>("");

function useResolveImgSrc() {
  const base = useContext(EmbedBaseUrlContext);
  return function resolveImgSrc(url: string | null | undefined): string {
    if (!url) return "";
    if (url.startsWith("http://") || url.startsWith("https://")) return url;
    const path = url.startsWith("/objects/") ? `/api/storage${url}` : url;
    if (!base) return path;
    return `${base}${path.startsWith("/") ? "" : "/"}${path}`;
  };
}

function isHexDark(hex: string): boolean {
  const h = (hex ?? "").replace("#", "");
  if (h.length < 6) return false;
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return 0.299 * r + 0.587 * g + 0.114 * b < 128;
}

function SessionTypeBadge({ type }: { type: string }) {
  const sessionTypes = useContext(SessionTypesCtx);
  const resolveImgSrc = useResolveImgSrc();
  const config = sessionTypes.find((t) => t.id === type);
  const label = config?.label ?? (type ? type.charAt(0).toUpperCase() + type.slice(1) : "Session");
  const bgColor = config?.bgColor ?? "#f5f5f4";
  const textColor = config?.textColor || (isHexDark(bgColor) ? "#FFFFFF" : "#44403c");
  const emoji = config?.iconEmoji;
  const image = config?.iconImage;
  const borderColor = isHexDark(bgColor) ? `${bgColor}bb` : `${bgColor}88`;
  return (
    <span
      className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded text-sm font-semibold"
      style={{ backgroundColor: bgColor, color: textColor, outline: `1px solid ${borderColor}` }}
    >
      {image ? (
        <img
          src={resolveImgSrc(image)}
          alt=""
          style={{ width: "0.875rem", height: "0.875rem", objectFit: "contain", flexShrink: 0 }}
        />
      ) : emoji ? (
        <span className="text-[13px] leading-none">{emoji}</span>
      ) : null}
      {label}
    </span>
  );
}

function SessionTypeLabel({
  type,
  showType,
}: {
  type: string;
  showType?: boolean;
}) {
  if (showType === false) return null;
  return <SessionTypeBadge type={type} />;
}

function SessionDescription({ text, bulletColor, showBullets = true, className = "" }: { text: string; bulletColor?: string; showBullets?: boolean; className?: string }) {
  const parts = text.split(" | ").map((p) => p.trim()).filter(Boolean);
  const intro = parts[0]?.startsWith("•") ? null : parts[0];
  const bullets = parts.filter((p) => p.startsWith("•")).map((p) => p.replace(/^•\s*/, ""));
  const dotColor = bulletColor || "#E74F3E";

  return (
    <div className={`space-y-3 ${className}`}>
      {intro && (
        <p className="text-stone-600 leading-relaxed">{intro}</p>
      )}
      {showBullets && bullets.length > 0 && (
        <ul className="space-y-1.5">
          {bullets.map((b, i) => (
            <li key={i} className="flex items-center gap-2.5 text-stone-600">
              <span className="flex-shrink-0 w-1.5 h-1.5 rounded-full" style={{ backgroundColor: dotColor }} />
              <span className="leading-relaxed">{b}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function SpeakerCard({ speaker, compact = false }: { speaker: Session["speakers"][number]; compact?: boolean }) {
  const resolveImgSrc = useResolveImgSrc();
  const s = compact
    ? {
        padding: "0.625rem",
        gap: "0.625rem",
        photoSize: "3.5rem",
        nameFontSize: "0.9375rem",
        metaFontSize: "0.8125rem",
        logoMaxWidth: "100px",
        logoMaxHeight: "3.5rem",
        dividerMarginRight: "0.375rem",
      }
    : {
        padding: "0.75rem",
        gap: "0.75rem",
        photoSize: "5rem",
        nameFontSize: "1.125rem",
        metaFontSize: "1rem",
        logoMaxWidth: "160px",
        logoMaxHeight: "5rem",
        dividerMarginRight: "0.5rem",
      };
  return (
    <div
      style={{
        display: "flex",
        alignItems: "stretch",
        gap: s.gap,
        padding: s.padding,
        borderRadius: "0.25rem",
        backgroundColor: "#ffffff",
        outline: "1px solid #f5f5f4",
        boxShadow: "0px 1px 3px 0px rgba(0,0,0,.07)",
        overflow: "hidden",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: s.gap, flex: "1 1 0%", minWidth: 0, alignSelf: "center" }}>
        <img
          src={
            resolveImgSrc(speaker.photo) ||
            `https://api.dicebear.com/9.x/initials/svg?seed=${encodeURIComponent(speaker.name)}&backgroundColor=E74F3E&fontFamily=Arial`
          }
          alt={speaker.name}
          style={{
            width: s.photoSize,
            height: s.photoSize,
            minWidth: s.photoSize,
            maxWidth: s.photoSize,
            borderRadius: "9999px",
            objectFit: "cover",
            flexShrink: 0,
            outline: "2px solid #f5f5f4",
          }}
        />
        <div style={{ minWidth: 0 }}>
          <p style={{ fontWeight: 600, color: "#1c1917", lineHeight: 1.25, fontSize: s.nameFontSize, margin: 0 }}>
            {speaker.name}
          </p>
          {speaker.jobTitle && (
            <p style={{ color: "#78716c", marginTop: "0.125rem", fontSize: s.metaFontSize, margin: "0.125rem 0 0" }}>{speaker.jobTitle}</p>
          )}
          {speaker.company && (
            <p style={{ fontWeight: 700, color: "#44403c", fontSize: s.metaFontSize, margin: "0.0625rem 0 0" }}>{speaker.company}</p>
          )}
          {!compact && speaker.bio && (
            <p style={{ fontSize: "0.875rem", color: "#57534e", marginTop: "0.375rem", lineHeight: 1.6 }}>
              {speaker.bio}
            </p>
          )}
        </div>
      </div>
      {speaker.companyLogo && (
        <div style={{ display: "flex", alignItems: "stretch", flexShrink: 0 }}>
          {/* Divider: <div> element, not a CSS border */}
          <div style={{ width: "1px", alignSelf: "stretch", backgroundColor: "#f5f5f4", minHeight: "2.5rem", marginRight: s.dividerMarginRight }} />
          <div style={{ display: "flex", alignItems: "center" }}>
            <img
              src={resolveImgSrc(speaker.companyLogo)}
              alt={speaker.company || "Company logo"}
              style={{
                maxWidth: s.logoMaxWidth,
                maxHeight: s.logoMaxHeight,
                width: "auto",
                objectFit: "contain",
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
}

/* ─── Single session row ─────────────────────────────────────────────────── */
function getUniqueCompanyLogoSpeakers(speakers: Session["speakers"]): Session["speakers"] {
  return Array.from(
    new Map(
      speakers
        .filter((speaker) => speaker.companyLogo)
        .map((speaker) => [speaker.companyLogo, speaker])
    ).values()
  );
}

function SpeakerAvatarStack({
  speakers,
  size,
  max = 4,
}: {
  speakers: Session["speakers"];
  size: string;
  max?: number;
}) {
  const resolveImgSrc = useResolveImgSrc();

  return (
    <div className="flex">
      {speakers.slice(0, max).map((speaker, index) => (
        <img
          key={speaker.id}
          src={
            resolveImgSrc(speaker.photo) ||
            `https://api.dicebear.com/9.x/initials/svg?seed=${encodeURIComponent(speaker.name)}&backgroundColor=E74F3E`
          }
          alt={speaker.name}
          style={{
            width: size,
            height: size,
            minWidth: size,
            borderRadius: "9999px",
            objectFit: "cover",
            outline: "2px solid white",
            outlineOffset: "-1px",
            backgroundColor: "#f5f5f4",
            marginLeft: index === 0 ? 0 : "-0.65rem",
            position: "relative",
            zIndex: max - index,
          }}
        />
      ))}
    </div>
  );
}

function CompanyLogoStrip({
  speakers,
  compact = false,
}: {
  speakers: Session["speakers"];
  compact?: boolean;
}) {
  const resolveImgSrc = useResolveImgSrc();
  const logos = getUniqueCompanyLogoSpeakers(speakers);
  if (!logos.length) return null;

  const visibleLogos = logos.slice(0, compact ? 3 : 4);
  const remaining = logos.length - visibleLogos.length;

  return (
    <div style={{ display: "flex", alignItems: "center", gap: compact ? "0.375rem" : "0.5rem", minWidth: 0 }}>
      {visibleLogos.map((speaker) => (
        <div
          key={`${speaker.companyLogo}-${speaker.id}`}
          style={{
            width: compact ? "58px" : "72px",
            height: compact ? "28px" : "32px",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: compact ? "0.1875rem 0.35rem" : "0.25rem 0.45rem",
            borderRadius: "0.25rem",
            backgroundColor: "rgba(255,255,255,0.82)",
            outline: "1px solid #e7e5e4",
            flexShrink: 0,
          }}
        >
          <img
            src={resolveImgSrc(speaker.companyLogo)}
            alt={speaker.company || "Company logo"}
            style={{
              maxWidth: "100%",
              maxHeight: "100%",
              width: "auto",
              height: "auto",
              objectFit: "contain",
              display: "block",
            }}
          />
        </div>
      ))}
      {remaining > 0 && (
        <span
          style={{
            height: compact ? "28px" : "32px",
            minWidth: compact ? "38px" : "44px",
            padding: "0 0.55rem",
            borderRadius: "9999px",
            backgroundColor: "#f5f5f4",
            outline: "1px solid #e7e5e4",
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            color: "#57534e",
            fontSize: compact ? "0.75rem" : "0.8125rem",
            fontWeight: 700,
            flexShrink: 0,
          }}
        >
          +{remaining}
        </span>
      )}
    </div>
  );
}

function SpeakerSummaryRow({
  speakers,
  textColor,
  compact = false,
}: {
  speakers: Session["speakers"];
  textColor?: string;
  compact?: boolean;
}) {
  const resolveImgSrc = useResolveImgSrc();
  const hasMultipleSpeakers = speakers.length > 1;

  if (!hasMultipleSpeakers) {
    const speaker = speakers[0];
    if (!speaker) return null;
    return (
      <div className="flex items-center gap-2 mt-3 min-w-0">
        <img
          src={
            resolveImgSrc(speaker.photo) ||
            `https://api.dicebear.com/9.x/initials/svg?seed=${encodeURIComponent(speaker.name)}&backgroundColor=E74F3E`
          }
          alt={speaker.name}
          style={{
            width: compact ? "2.5rem" : "3rem",
            height: compact ? "2.5rem" : "3rem",
            minWidth: compact ? "2.5rem" : "3rem",
            borderRadius: "9999px",
            objectFit: "cover",
            outline: "2px solid white",
            outlineOffset: "-1px",
            backgroundColor: "#f5f5f4",
            flexShrink: 0,
          }}
        />
        <span
          className={compact ? "text-sm font-medium text-stone-500 truncate" : "font-medium text-stone-500 text-[18px] truncate"}
          style={textColor ? { color: textColor } : undefined}
        >
          {speaker.name}
        </span>
        {speaker.companyLogo && (
          <img
            src={resolveImgSrc(speaker.companyLogo)}
            alt={speaker.company || "Company logo"}
            style={{
              maxHeight: compact ? "30px" : "36px",
              maxWidth: compact ? "112px" : "148px",
              width: "auto",
              height: "auto",
              objectFit: "contain",
              flexShrink: 0,
              marginLeft: compact ? "0.25rem" : "0.5rem",
            }}
          />
        )}
      </div>
    );
  }

  return (
    <div className="mt-3 min-w-0">
      <div className="flex items-center gap-2 min-w-0">
        <SpeakerAvatarStack speakers={speakers} size={compact ? "2.5rem" : "3rem"} max={compact ? 3 : 4} />
        <span
          className={compact ? "text-sm font-medium text-stone-500 truncate" : "font-medium text-stone-500 text-[18px] truncate"}
          style={textColor ? { color: textColor } : undefined}
        >
          {speakers.map((speaker) => speaker.name).join(", ")}
        </span>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: compact ? "0.5rem" : "0.625rem", marginTop: compact ? "0.5rem" : "0.625rem", minWidth: 0 }}>
        <span
          style={{
            color: textColor || "#78716c",
            fontSize: compact ? "0.6875rem" : "0.75rem",
            fontWeight: 800,
            letterSpacing: "0.05em",
            textTransform: "uppercase",
            flexShrink: 0,
          }}
        >
          Companies
        </span>
        <CompanyLogoStrip speakers={speakers} compact={compact} />
      </div>
    </div>
  );
}

function SessionItem({
  session,
  hideTime = false,
  isLive = false,
  animDelay = 0,
}: {
  session: Session;
  hideTime?: boolean;
  isLive?: boolean;
  animDelay?: number;
}) {
  const [open, setOpen] = useState(false);
  const [isHovered, setIsHovered] = useState(false);
  const resolveImgSrc = useResolveImgSrc();
  const sessionTypes = useContext(SessionTypesCtx);
  const [cardRef, inView] = useInView();

  const isBreak = session.type === "break";
  const isKeynote = !isBreak && (session.type === "keynote" ||
    sessionTypes.find((t) => t.id === session.type)?.label?.toLowerCase() === "keynote");

  const hasSpeakers = session.speakers && session.speakers.length > 0;
  const handleToggle = () => {
    if (!canExpand) return;
    setOpen((v) => !v);
    setTimeout(() => window.dispatchEvent(new Event("resize")), 350);
  };
  const showTime = session.showTime ?? true;
  const showDuration = session.showDuration ?? true;
  const showType = session.showType ?? true;
  const showTitle = session.showTitle ?? true;
  const showRoom = session.showRoom ?? true;
  const showTags = session.showTags ?? true;
  const showSpeakers = session.showSpeakers ?? true;
  const showDescription = session.showDescription ?? true;
  const showBullets = session.showBullets ?? true;
  const canExpand = (showDescription && !!session.description) || (showSpeakers && hasSpeakers);
  const boxColor = session.boxColor || "";
  const dotColor = session.dotColor || "";
  const cardBg = session.cardBg || "";
  const titleColor = session.titleColor || "";
  const textColor = session.textColor || "";
  const showTimeCol = !hideTime && (showTime || showDuration);

  const hasCustomStyle = !!(boxColor || cardBg);
  const accentStyle = session.accentStyle || "border";
  const isStripMode = accentStyle === "strip";

  // Derive the session type config (used for outline colour only — not card background)
  const sessionTypeCfg = !hasCustomStyle ? sessionTypes.find(t => t.id === session.type) : null;


  const sessionTypeOutline = sessionTypeCfg?.outlineColor || "";
  // In strip mode the accent colour moves to the top strip, so the card outline stays neutral
  const cardOutlineColor = isLive
    ? "rgba(231,79,62,0.35)"
    : isStripMode
    ? (sessionTypeOutline || (isBreak ? "#f5f5f4" : "#e7e5e4"))
    : (boxColor || sessionTypeOutline || (isBreak ? "#f5f5f4" : "#e7e5e4"));

  // In strip mode the top strip replaces the keynote left border accent
  const keynoteLeftBorder = isKeynote && !hasCustomStyle && !isStripMode
    ? { borderLeft: `4px solid ${BRAND_RED}`, borderRadius: "6px" }
    : {};

  const liveLeftBorder = isLive && !isKeynote && !hasCustomStyle
    ? { borderLeft: `3px solid ${BRAND_RED}` }
    : {};

  const cardBackground = isKeynote && !hasCustomStyle
    ? { background: "linear-gradient(135deg, #fff9f8 0%, #ffffff 60%)" }
    : isLive && !hasCustomStyle
    ? { backgroundColor: "rgba(231,79,62,0.03)" }
    : {};

  return (
    <div
      ref={cardRef}
      data-group-time={session.time}
      style={{
        opacity: inView ? 1 : 0,
        transform: inView ? "translateY(0)" : "translateY(18px)",
        transition: `opacity 0.5s ease ${animDelay}ms, transform 0.5s ease ${animDelay}ms`,
      }}
    >
      <div
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
        className={`rounded transition-all duration-300 ${
          isBreak
            ? `${cardBg ? "" : "bg-stone-50/80"}`
            : `${cardBg ? "" : "bg-white"} shadow-sm agenda-card`
        } ${open ? "shadow-md" : ""}`}
        style={{
          outline: `1px solid ${cardOutlineColor}`,
          position: "relative",
          overflow: "hidden",
          ...(cardBg ? { backgroundColor: cardBg } : undefined),
          ...(open ? { boxShadow: "0 4px 6px -1px rgba(0,0,0,.1), 0 0 0 1px rgba(0,0,0,.05)" } : undefined),
          ...keynoteLeftBorder,
          ...liveLeftBorder,
          ...cardBackground,
        }}
      >
        {/* Accent header strip (strip mode) */}
        {isStripMode && (
          <div style={{ height: "5px", backgroundColor: boxColor || (isKeynote ? BRAND_RED : "#cbd5e1") }} />
        )}

        {/* Keynote watermark */}
        {isKeynote && !hasCustomStyle && (
          <span
            style={{
              position: "absolute",
              right: "1rem",
              top: "0.875rem",
              fontSize: "10px",
              letterSpacing: "0.14em",
              fontWeight: 700,
              color: "rgba(231,79,62,0.18)",
              textTransform: "uppercase",
              pointerEvents: "none",
              userSelect: "none",
            }}
          >
            Keynote
          </span>
        )}

        {/* Live Now badge */}
        {isLive && (
          <span
            style={{
              position: "absolute",
              right: "2.75rem",
              top: "0.875rem",
              display: "inline-flex",
              alignItems: "center",
              gap: "0.3rem",
              fontSize: "11px",
              fontWeight: 700,
              color: BRAND_RED,
              letterSpacing: "0.04em",
              textTransform: "uppercase",
              pointerEvents: "none",
            }}
          >
            <span
              style={{
                display: "inline-block",
                width: "6px",
                height: "6px",
                borderRadius: "50%",
                backgroundColor: BRAND_RED,
                animation: "agenda-pulse 1.5s infinite",
              }}
            />
            Live
          </span>
        )}

        {/* Session image — banner mode: full-width strip above content */}
        {session.sessionImage && session.sessionImageSize === "banner" && (
          <div className={`w-full overflow-hidden rounded-t ${session.sessionImageFormat === "square" ? "aspect-square" : "aspect-video"}`}>
            <img src={resolveImgSrc(session.sessionImage)} alt="" style={{ width: "100%", height: "100%", objectFit: session.sessionImageFit === "contain" ? "contain" : "cover", objectPosition: `${session.sessionImageFocalX ?? 50}% ${session.sessionImageFocalY ?? 50}%` }} />
          </div>
        )}
        {/* Session image — strip mode: fixed-height full-width strip */}
        {session.sessionImage && session.sessionImageSize === "strip" && (
          <div className="w-full overflow-hidden" style={{ height: "120px" }}>
            <img src={resolveImgSrc(session.sessionImage)} alt="" style={{ width: "100%", height: "100%", objectFit: session.sessionImageFit === "contain" ? "contain" : "cover", objectPosition: `${session.sessionImageFocalX ?? 50}% ${session.sessionImageFocalY ?? 50}%` }} />
          </div>
        )}
        {/* Bleed image — flush to right edge, mask fades left so text stays readable */}
        {session.sessionImage && session.sessionImageSize !== "banner" && session.sessionImageSize !== "strip" && (
          <div
            style={{
              position: "absolute",
              right: 0,
              top: 0,
              bottom: 0,
              width: session.sessionImageBleedWidth === "narrow" ? "25%" : session.sessionImageBleedWidth === "wide" ? "45%" : session.sessionImageBleedWidth === "full" ? "55%" : "35%",
              pointerEvents: "none",
              zIndex: 0,
              opacity: open ? 0 : 1,
              transition: "opacity 0.35s ease",
              ...(() => {
                const w = session.sessionImageBleedWidth;
                const [s1, s2] =
                  w === "narrow" ? [10, 45] :
                  w === "wide"   ? [22, 68] :
                  w === "full"   ? [25, 72] :
                                   [18, 62];
                const midAlpha =
                  session.sessionImageBleedGradient === "soft"  ? 0.53 :
                  session.sessionImageBleedGradient === "sharp" ? 0.06 :
                                                                  0.13;
                const mask = `linear-gradient(to right, transparent 0%, rgba(0,0,0,${midAlpha}) ${s1}%, black ${s2}%)`;
                return { maskImage: mask, WebkitMaskImage: mask };
              })(),
            }}
          >
            <img
              src={resolveImgSrc(session.sessionImage)}
              alt=""
              style={{
                width: "100%",
                height: "100%",
                objectFit: session.sessionImageFit === "contain" ? "contain" : "cover",
                objectPosition: `${session.sessionImageFocalX ?? 50}% ${session.sessionImageFocalY ?? 50}%`,
                display: "block",
              }}
            />
          </div>
        )}
        <button
          onClick={handleToggle}
          className="w-full text-left px-5 py-5 flex items-start gap-[18px] cursor-pointer rounded-tl-[20px] rounded-tr-[20px] rounded-br-[20px] rounded-bl-[20px]"
          style={{ position: "relative", zIndex: 1 }}
          aria-expanded={open}
        >
          {/* Dot + Time combined column */}
          {showTimeCol && (
            <div className="flex-shrink-0 flex flex-col pt-0.5">
              {/* Top row: dot alongside time text */}
              <div className="flex items-center gap-5">
                {/* Timeline dot */}
                <div className="flex-shrink-0">
                  <div className="relative">
                    {/* Pulse ring — outline instead of border (Squarespace kills border) */}
                    <div
                      className="absolute rounded-full animate-ping"
                      style={{
                        width: isLive ? "26px" : "20px",
                        height: isLive ? "26px" : "20px",
                        top: isLive ? "-7px" : "-4px",
                        left: isLive ? "-7px" : "-4px",
                        outline: `2px solid ${dotColor || (isBreak ? "#d6d3d1" : BRAND_RED)}`,
                        opacity: isLive ? 0.6 : 0.4,
                        pointerEvents: "none",
                        animationDuration: isLive ? "1.2s" : "2s",
                      }}
                    />
                    <div
                      className="relative w-3 h-3 rounded-full shadow-sm"
                      style={
                        dotColor
                          ? { backgroundColor: "white", outline: `3px solid ${dotColor}`, outlineOffset: "-1px" }
                          : isBreak
                          ? { backgroundColor: "#fafaf9", outline: "3px solid #d6d3d1", outlineOffset: "-1px" }
                          : { backgroundColor: "white", outline: `3px solid ${BRAND_RED}`, outlineOffset: "-1px" }
                      }
                    />
                  </div>
                </div>
                {/* Time text */}
                {showTime && (
                  <span
                    className="font-semibold text-stone-800 text-[18px]"
                    style={textColor ? { color: textColor } : undefined}
                  >
                    {session.time}
                  </span>
                )}
              </div>
              {/* Duration — sits below dot + time, aligned to dot's left edge */}
              {showDuration && (
                <span
                  className="text-sm font-medium text-stone-400 flex items-center justify-start gap-1 mt-1"
                  style={textColor ? { color: textColor } : undefined}
                >
                  <Clock className="w-3 h-3" />
                  {session.duration}
                </span>
              )}
            </div>
          )}

          {/* Content */}
          <div
            className="flex-1 min-w-0"
            style={!open && session.sessionImage && session.sessionImageSize !== "banner" && session.sessionImageSize !== "strip"
              ? { paddingRight: `calc(${session.sessionImageBleedWidth === "narrow" ? "25%" : session.sessionImageBleedWidth === "wide" ? "45%" : session.sessionImageBleedWidth === "full" ? "55%" : "35%"} - 3rem)`, transition: "padding-right 0.35s ease" }
              : { transition: "padding-right 0.35s ease" }}
          >
            {showTitle && (
              <h3
                className="text-[20px] font-bold text-stone-900"
                style={titleColor ? { color: titleColor } : undefined}
              >
                {session.title}
              </h3>
            )}
            <div className={`flex flex-wrap items-center gap-2${showTitle ? " mt-2" : ""}`}>
              {showRoom && session.room && (
                <span
                  className="flex items-center gap-1.5 text-base font-medium text-stone-500 mr-0.5"
                  style={textColor ? { color: textColor } : undefined}
                >
                  <MapPin className="w-3.5 h-3.5 flex-shrink-0" style={textColor ? { color: textColor } : { color: "#a8a29e" }} />
                  {session.room}
                </span>
              )}
              <SessionTypeLabel type={session.type} showType={showType} />
              {showTags && session.tags?.map((tag) => {
                const ts = getTagStyle(tag, session.tagStyles);
                const tagBc = ts?.borderColor || ts?.bgColor || "#d6d3d1";
                return (
                  <span
                    key={tag}
                    className="text-sm px-2.5 py-0.5 rounded font-medium inline-flex items-center gap-1.5"
                    style={ts?.bgColor || ts?.textColor || ts?.borderColor ? {
                      backgroundColor: ts.bgColor || "#f5f5f4",
                      color: ts.textColor || "#57534e",
                      outline: `1px solid ${tagBc}`,
                    } : { backgroundColor: "#f5f5f4", color: "#57534e", outline: "1px solid #d6d3d1" }}
                  >
                    {ts?.image && <img src={resolveImgSrc(ts.image)} alt="" style={{ width: "0.875rem", height: "0.875rem", objectFit: "contain", borderRadius: "0.125rem", flexShrink: 0 }} />}
                    {tag}
                  </span>
                );
              })}
            </div>
            {showSpeakers && hasSpeakers && !open && (
              <SpeakerSummaryRow speakers={session.speakers} textColor={textColor} />
            )}
          </div>


          {canExpand && (
            <div className="flex-shrink-0 pt-2.5">
              <div
                className={`p-1 rounded transition-colors ${open ? "bg-[#E74F3E]/10 text-[#E74F3E]" : isHovered ? "bg-[#E74F3E]/10 text-[#E74F3E]" : "bg-stone-50 text-stone-400 hover:bg-stone-100"}`}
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
            className={`px-6 pb-6 space-y-5 animate-in slide-in-from-top-2 duration-300 fade-in ${showTimeCol ? "ml-[96px]" : ""}`}
            style={{ position: "relative", zIndex: 1 }}
          >
            {/* Divider: <div> not border-t (Squarespace kills CSS borders) */}
            <div style={{ height: "1px", backgroundColor: "#f5f5f4", marginBottom: "0.5rem" }} />
            {showDescription && session.description && (
              <SessionDescription text={session.description} bulletColor={session.bulletColor} showBullets={showBullets} className="text-[17px]" />
            )}
            {showSpeakers && hasSpeakers && (
              <div className="pt-1">
                <p className="text-sm font-bold text-stone-400 uppercase tracking-widest mb-3">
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
    </div>
  );
}

/* ─── Parallel track card (compact, inside a 3-col grid) ────────────────── */
function TrackCard({ session, isLive = false, hideLabelInHeader = false, showCardHeadersOverride }: { session: Session; isLive?: boolean; hideLabelInHeader?: boolean; showCardHeadersOverride?: boolean }) {
  const [open, setOpen] = useState(false);
  const [isHovered, setIsHovered] = useState(false);
  const resolveImgSrc = useResolveImgSrc();
  const sessionTypes = useContext(SessionTypesCtx);
  const { showCardHeaders: globalShowCardHeaders } = useContext(StreamSettingsCtx);
  const showCardHeaders = showCardHeadersOverride ?? globalShowCardHeaders;
  const hasSpeakers = session.speakers && session.speakers.length > 0;
  const showType = session.showType ?? true;
  const showTitle = session.showTitle ?? true;
  const showRoom = session.showRoom ?? true;
  const showTags = session.showTags ?? true;
  const showSpeakers = session.showSpeakers ?? true;
  const showDescription = session.showDescription ?? true;
  const showBullets = session.showBullets ?? true;
  const canExpand = (showDescription && !!session.description) || (showSpeakers && hasSpeakers);
  const handleToggle = () => {
    if (!canExpand) return;
    setOpen((v) => !v);
    setTimeout(() => window.dispatchEvent(new Event("resize")), 350);
  };
  const headerColor = session.boxColor || "";
  const cardBg = session.cardBg || "";
  const titleColor = session.titleColor || "";
  const textColor = session.textColor || "";
  const showTime = session.showTime ?? true;
  const showDuration = session.showDuration ?? true;
  const hasCustomStyle = !!(headerColor || cardBg);
  const isKeynote = !hasCustomStyle && (
    session.type === "keynote" ||
    sessionTypes.find((t) => t.id === session.type)?.label?.toLowerCase() === "keynote"
  );

  // session boxColor → session type bgColor → brand red
  const sessionTypeCfgStrip = !headerColor && !isKeynote
    ? sessionTypes.find(t => t.id === session.type)
    : null;
  const sessionTypeStripBg = sessionTypeCfgStrip?.bgColor || "";
  const sessionTypeStripText = sessionTypeCfgStrip?.textColor || "";
  const typeStripHasTint = !!sessionTypeStripBg &&
    sessionTypeStripBg !== "#f5f5f4" &&
    sessionTypeStripBg !== "#fafaf9" &&
    sessionTypeStripBg !== "#ffffff";

  const headerBg = headerColor
    ? { backgroundColor: headerColor }
    : isKeynote
    ? { background: `linear-gradient(135deg, ${BRAND_RED} 0%, #c0392b 100%)` }
    : typeStripHasTint
    ? { backgroundColor: sessionTypeStripBg }
    : { backgroundColor: BRAND_RED };

  // Use dark text from session type when using a light bgColor tint; white otherwise
  const headerTextColor = typeStripHasTint && sessionTypeStripText
    ? sessionTypeStripText
    : "#ffffff";


  return (
    <div
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      className={`rounded ${cardBg ? "" : "bg-white"} shadow-sm flex flex-col transition-all duration-300 agenda-card overflow-hidden`}
      style={{
        position: "relative",
        outline: isLive ? "1px solid rgba(231,79,62,0.35)" : `1px solid ${sessionTypeCfgStrip?.outlineColor || "#e7e5e4"}`,
        ...(cardBg ? { backgroundColor: cardBg } : undefined),
        ...(isKeynote && !cardBg ? { background: "linear-gradient(135deg, #fff9f8 0%, #ffffff 70%)" } : undefined),
        ...(open ? { boxShadow: "0 4px 6px -1px rgba(0,0,0,.1), 0 0 0 1px rgba(0,0,0,.05)" } : undefined),
        ...(isLive && !cardBg ? { backgroundColor: "rgba(231,79,62,0.025)" } : undefined),
        ...(isKeynote && !hasCustomStyle ? { borderLeft: `3px solid ${BRAND_RED}`, borderRadius: "0 6px 6px 0" } : undefined),
      }}
    >
      {/* Coloured header strip — time + duration left, room label right; only when showCardHeaders */}
      {showCardHeaders && (
        <div
          className="px-3 py-2 flex items-center gap-2 justify-between"
          style={headerBg}
        >
          <div className="flex flex-col flex-shrink-0">
            <div className="flex items-center gap-2">
              <div className="relative flex-shrink-0" style={{ width: "10px", height: "10px" }}>
                <div
                  className="absolute rounded-full animate-ping"
                  style={{
                    width: isLive ? "20px" : "16px",
                    height: isLive ? "20px" : "16px",
                    top: isLive ? "-5px" : "-3px",
                    left: isLive ? "-5px" : "-3px",
                    outline: `2px solid ${headerTextColor}`,
                    opacity: isLive ? 0.55 : 0.3,
                    pointerEvents: "none",
                    animationDuration: isLive ? "1.2s" : "2s",
                  }}
                />
                <div
                  className="relative rounded-full"
                  style={{ width: "10px", height: "10px", backgroundColor: "transparent", outline: `2px solid ${headerTextColor}`, outlineOffset: "-1px" }}
                />
              </div>
              {showTime && (
                <span className="text-sm font-bold leading-none" style={{ color: headerTextColor }}>
                  {session.time}
                </span>
              )}
            </div>
            {showDuration && (
              <span className="text-xs flex items-center gap-0.5 mt-0.5 self-start" style={{ color: `${headerTextColor}bb` }}>
                <Clock className="w-2.5 h-2.5 flex-shrink-0" />
                {session.duration}
              </span>
            )}
          </div>
          {(session.showHeaderTitle ?? true) && (session.headerTitle?.trim() || session.subTrackLabel?.trim()) ? (
            <span className="text-[17px] font-bold ml-2 leading-snug flex-1 text-left" style={{ color: headerTextColor }}>
              {session.headerTitle?.trim() || session.subTrackLabel?.trim()}
            </span>
          ) : (
            !hideLabelInHeader && session.room && (
              <span className="text-xs font-semibold text-right ml-2 truncate flex-1" style={{ color: headerTextColor }}>
                {session.room}
              </span>
            )
          )}
          {isLive && (
            <span style={{ flexShrink: 0, marginLeft: "0.5rem", fontSize: "10px", fontWeight: 700, color: `${headerTextColor}cc`, textTransform: "uppercase", letterSpacing: "0.06em" }}>
              ● Live
            </span>
          )}
        </div>
      )}
      {/* Session image — banner mode */}
      {session.sessionImage && session.sessionImageSize === "banner" && (
        <div className={`w-full overflow-hidden ${session.sessionImageFormat === "square" ? "aspect-square" : "aspect-video"}`}>
          <img src={resolveImgSrc(session.sessionImage)} alt="" style={{ width: "100%", height: "100%", objectFit: session.sessionImageFit === "contain" ? "contain" : "cover", objectPosition: `${session.sessionImageFocalX ?? 50}% ${session.sessionImageFocalY ?? 50}%` }} />
        </div>
      )}
      {/* Session image — strip mode: fixed-height full-width strip */}
      {session.sessionImage && session.sessionImageSize === "strip" && (
        <div className="w-full overflow-hidden" style={{ height: "120px" }}>
          <img src={resolveImgSrc(session.sessionImage)} alt="" style={{ width: "100%", height: "100%", objectFit: session.sessionImageFit === "contain" ? "contain" : "cover", objectPosition: `${session.sessionImageFocalX ?? 50}% ${session.sessionImageFocalY ?? 50}%` }} />
        </div>
      )}
      {/* Bleed image — flush to right edge, mask fades left so text stays readable */}
      {session.sessionImage && session.sessionImageSize !== "banner" && session.sessionImageSize !== "strip" && (
        <div
          style={{
            position: "absolute",
            right: 0,
            top: 0,
            bottom: 0,
            width: session.sessionImageBleedWidth === "narrow" ? "25%" : session.sessionImageBleedWidth === "wide" ? "45%" : session.sessionImageBleedWidth === "full" ? "55%" : "35%",
            pointerEvents: "none",
            zIndex: 0,
            opacity: open ? 0 : 1,
            transition: "opacity 0.35s ease",
            ...(() => {
              const w = session.sessionImageBleedWidth;
              const [s1, s2] =
                w === "narrow" ? [10, 45] :
                w === "wide"   ? [22, 68] :
                w === "full"   ? [25, 72] :
                                 [18, 62];
              const midAlpha =
                session.sessionImageBleedGradient === "soft"  ? 0.53 :
                session.sessionImageBleedGradient === "sharp" ? 0.06 :
                                                                0.13;
              const mask = `linear-gradient(to right, transparent 0%, rgba(0,0,0,${midAlpha}) ${s1}%, black ${s2}%)`;
              return { maskImage: mask, WebkitMaskImage: mask };
            })(),
          }}
        >
          <img
            src={resolveImgSrc(session.sessionImage)}
            alt=""
            style={{
              width: "100%",
              height: "100%",
              objectFit: session.sessionImageFit === "contain" ? "contain" : "cover",
              objectPosition: `${session.sessionImageFocalX ?? 50}% ${session.sessionImageFocalY ?? 50}%`,
              display: "block",
            }}
          />
        </div>
      )}
      <button
        onClick={handleToggle}
        className={`flex-1 text-left p-3 flex flex-col gap-2 ${canExpand ? "cursor-pointer" : "cursor-default"}`}
        style={{ position: "relative", zIndex: 1 }}
        aria-expanded={open}
      >
        {/* Inline time row — only when header strip is off; mirrors plenary session styling */}
        {!showCardHeaders && (showTime || showDuration) && (
          <div className="flex items-center gap-2">
            <div className="relative flex-shrink-0">
              <div
                className="absolute rounded-full animate-ping"
                style={{
                  width: isLive ? "26px" : "20px",
                  height: isLive ? "26px" : "20px",
                  top: isLive ? "-7px" : "-4px",
                  left: isLive ? "-7px" : "-4px",
                  outline: `2px solid ${BRAND_RED}`,
                  opacity: isLive ? 0.6 : 0.4,
                  pointerEvents: "none",
                  animationDuration: isLive ? "1.2s" : "2s",
                }}
              />
              <div
                className="relative w-3 h-3 rounded-full shadow-sm"
                style={{ backgroundColor: "white", outline: `3px solid ${BRAND_RED}`, outlineOffset: "-1px" }}
              />
            </div>
            <div className="ml-0">
              {showTime && (
                <span
                  className="text-sm font-semibold leading-none block"
                  style={{ color: titleColor || "#1c1917" }}
                >
                  {session.time}
                </span>
              )}
              {showDuration && (
                <span className="text-xs flex items-center gap-1 mt-0.5 text-stone-400">
                  <Clock className="w-3 h-3 flex-shrink-0" />
                  {session.duration}
                </span>
              )}
            </div>
          </div>
        )}
        {/* Title row with expand chevron */}
        <div className="flex items-start gap-2">
          {showTitle && (
            <h3
              className="text-[20px] font-bold text-stone-900 leading-snug flex-1"
              style={titleColor ? { color: titleColor } : undefined}
            >
              {session.title}
            </h3>
          )}
          {!showTitle && <div className="flex-1" />}
          {canExpand && (
            <div
              className={`flex-shrink-0 p-0.5 rounded transition-colors ${open ? "bg-[#E74F3E]/10 text-[#E74F3E]" : isHovered ? "bg-[#E74F3E]/10 text-[#E74F3E]" : "text-stone-300 hover:text-stone-500"}`}
            >
              <ChevronDown
                className={`w-4 h-4 transition-transform duration-300 ${open ? "rotate-180" : ""}`}
              />
            </div>
          )}
        </div>

        {/* Room + type + tags row */}
        <div className="flex flex-wrap items-center gap-1.5">
          {showRoom && session.room && (
            <span className="flex items-center gap-1 text-sm text-stone-500 mr-0.5">
              <MapPin className="w-3 h-3 text-stone-400 flex-shrink-0" />
              {session.room}
            </span>
          )}
          <SessionTypeLabel type={session.type} showType={showType} />
          {showTags && session.tags
            ?.filter((t) => !t.includes("Track"))
            .map((tag) => {
              const ts = getTagStyle(tag, session.tagStyles);
              const tagBc = ts?.borderColor || ts?.bgColor || "#d6d3d1";
              return (
                <span
                  key={tag}
                  className="text-sm px-2 py-0.5 rounded font-medium inline-flex items-center gap-1.5"
                  style={ts?.bgColor || ts?.textColor || ts?.borderColor ? {
                    backgroundColor: ts.bgColor || "#f5f5f4",
                    color: ts.textColor || "#57534e",
                    outline: `1px solid ${tagBc}`,
                  } : { backgroundColor: "#f5f5f4", color: "#57534e", outline: "1px solid #d6d3d1" }}
                >
                  {ts?.image && <img src={resolveImgSrc(ts.image)} alt="" style={{ width: "0.875rem", height: "0.875rem", objectFit: "contain", borderRadius: "0.125rem", flexShrink: 0 }} />}
                  {tag}
                </span>
              );
            })}
        </div>

        {showSpeakers && hasSpeakers && !open && (
          <SpeakerSummaryRow speakers={session.speakers} textColor={textColor} compact />
        )}
      </button>
      {open && canExpand && (
        <div className="px-4 pb-4 pt-0 space-y-4 animate-in slide-in-from-top-2 duration-200 fade-in">
          {/* Divider: <div> not border-t (Squarespace kills CSS borders) */}
          <div style={{ height: "1px", backgroundColor: "#f5f5f4", marginBottom: "0.75rem" }} />
          {showDescription && session.description && (
            <SessionDescription text={session.description} bulletColor={session.bulletColor} showBullets={showBullets} className="text-[16px]" />
          )}
          {showSpeakers && hasSpeakers && (
            <div>
              <p className="text-sm font-bold text-stone-400 uppercase tracking-widest mb-2">
                {session.speakers.length === 1 ? "Speaker" : "Speakers"}
              </p>
              <div className="space-y-2">
                {session.speakers.map((speaker) => (
                  <SpeakerCard key={speaker.id} speaker={speaker} compact />
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/* ─── Detect narrow/mobile viewport ─────────────────────────────────────── */
function useIsMobile(breakpoint = 640): boolean {
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== "undefined" ? window.innerWidth < breakpoint : false
  );
  useEffect(() => {
    const handler = () => setIsMobile(window.innerWidth < breakpoint);
    window.addEventListener("resize", handler, { passive: true });
    return () => window.removeEventListener("resize", handler);
  }, [breakpoint]);
  return isMobile;
}

/* ─── Stream block — merges consecutive parallel time-slots into columns ─── */
function StreamBlock({
  groups,
  streams = [],
  animDelay = 0,
  nowMinutes = -1,
}: {
  groups: Array<{ time: string; duration: string; sessions: Session[] }>;
  streams?: Stream[];
  animDelay?: number;
  nowMinutes?: number;
}) {
  const [blockRef, inView] = useInView();
  const isMobile = useIsMobile();
  const scrollRef = useRef<HTMLDivElement>(null);
  const [canScrollRight, setCanScrollRight] = useState(true);
  const [activeCol, setActiveCol] = useState(0);
  const { pillRadius, bandOpacity, columnGap, bandBgColor, showCardHeaders: globalShowCardHeaders, showTrackHeadings, soloSessionAsPlenary: globalSoloAsPlenary } = useContext(StreamSettingsCtx);
  const streamCount = groups[0]?.sessions.length ?? 0;

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const check = () => {
      setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 1);
      // Determine which column is most visible (snap target)
      const colWidth = 220 + columnGap;
      const col = Math.round(el.scrollLeft / colWidth);
      setActiveCol(Math.max(0, Math.min(col, streamCount - 1)));
    };
    check();
    el.addEventListener("scroll", check, { passive: true });
    window.addEventListener("resize", check, { passive: true });
    return () => {
      el.removeEventListener("scroll", check);
      window.removeEventListener("resize", check);
    };
  }, [isMobile, streamCount, columnGap]);

  // Pill border-radius
  const pillBr =
    pillRadius === "full" ? "9999px" :
    pillRadius === "lg"   ? "12px" :
    pillRadius === "md"   ? "8px" :
    pillRadius === "sm"   ? "4px" :
    pillRadius === "none" ? "0px" : "9999px";

  // Band opacity as hex (e.g. 10% → "1a", 20% → "33")
  const bandAlphaHex = Math.round((bandOpacity / 100) * 255).toString(16).padStart(2, "0");

  // First session in each column — used for stream pill labels/colours
  const colReps: (Session | undefined)[] = Array.from({ length: streamCount }, (_, i) =>
    groups.find(g => g.sessions[i])?.sessions[i]
  );

  // Match each column rep to a Stream object (for per-stream overrides)
  const colStreams: (Stream | undefined)[] = colReps.map(rep => {
    if (!rep) return undefined;
    return streams.find(s => s.color === (rep.boxColor ?? "") && s.label === (rep.subTrackLabel?.trim() ?? ""))
      ?? streams.find(s => s.color === (rep.boxColor ?? ""));
  });

  const totalRows = groups.length;

  // Per-column effective band background (stream override → global → null)
  const colBandBg = (colIdx: number): string | null => {
    const streamOverride = colStreams[colIdx]?.bandBgColor;
    if (streamOverride !== undefined && streamOverride !== null) return streamOverride;
    return bandBgColor?.trim() || null;
  };

  // Per-column effective showCardHeaders (stream override → global)
  const colShowHeaders = (colIdx: number): boolean =>
    colStreams[colIdx]?.showCardHeaders ?? globalShowCardHeaders;

  // Per-column effective track heading visibility (stream override → global)
  const colShowTrackHeading = (colIdx: number): boolean =>
    colStreams[colIdx]?.showTrackHeading ?? showTrackHeadings;

  // Per-column effective solo-as-plenary (stream override → global)
  const colSoloAsPlenary = (colIdx: number): boolean =>
    colStreams[colIdx]?.soloSessionAsPlenary ?? globalSoloAsPlenary;

  // Cell border-radius: connected look — only round top of first row / bottom of last row
  function cellBr(groupIdx: number, hasSolidBg: boolean): string {
    if (hasSolidBg) return "8px";
    if (totalRows === 1) return "10px";
    if (groupIdx === 0) return "10px 10px 0 0";
    if (groupIdx === totalRows - 1) return "0 0 10px 10px";
    return "0";
  }

  // Pill row — per-column, respecting per-stream track heading override
  const anyHeadings = Array.from({ length: streamCount }, (_, i) => colShowTrackHeading(i)).some(Boolean);
  const pillRow = colReps.map((rep, colIdx) => {
    if (!colShowTrackHeading(colIdx) || !rep) return <div key={`pill-${colIdx}`} />;
    const streamColor = rep.boxColor || BRAND_RED;
    const streamLabel = rep.subTrackLabel?.trim() || rep.room || "";
    return (
      <div
        key={`pill-${colIdx}`}
        style={{
          backgroundColor: streamColor,
          borderRadius: pillBr,
          padding: "10px 18px",
          textAlign: "center",
        }}
      >
        <span style={{ color: "#ffffff", fontWeight: 700, fontSize: "14px", letterSpacing: "0.01em" }}>
          {streamLabel}
        </span>
      </div>
    );
  });

  // ── Desktop: row-major CSS grid (unchanged) ──────────────────────────────
  const desktopGrid = (
    <>
      {anyHeadings && (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: `repeat(${streamCount}, minmax(0, 1fr))`,
            columnGap: `${columnGap}px`,
          }}
        >
          {pillRow}
        </div>
      )}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: `repeat(${streamCount}, minmax(0, 1fr))`,
          columnGap: `${columnGap}px`,
          rowGap: "2px",
          alignItems: "stretch",
        }}
      >
        {groups.flatMap((group, groupIdx) =>
          Array.from({ length: streamCount }, (_, colIdx) => {
            const session = group.sessions[colIdx];
            const rep = colReps[colIdx];
            const streamColor = rep?.boxColor || BRAND_RED;
            const bg = colBandBg(colIdx);
            const hasSolidBg = !!bg;
            const showCardHeader = colShowHeaders(colIdx);
            const showTrackHeading = colShowTrackHeading(colIdx);
            if (!session) {
              return (
                <div
                  key={`empty-${groupIdx}-${colIdx}`}
                  style={{
                    backgroundColor: hasSolidBg ? bg : `${streamColor}${bandAlphaHex}`,
                    borderRadius: cellBr(groupIdx, hasSolidBg),
                    minHeight: "24px",
                  }}
                />
              );
            }
            const sStart = parseTimeToMinutes(session.time);
            const sDur = parseDurationToMinutes(session.duration);
            const sLive = nowMinutes >= 0 && nowMinutes >= sStart && nowMinutes < sStart + sDur;
            const renderAsPlenary = streamCount === 1 && colSoloAsPlenary(colIdx);
            return (
              <div
                key={session.id}
                data-group-time={colIdx === 0 ? session.time : undefined}
                style={{
                  backgroundColor: hasSolidBg ? bg : `${streamColor}${bandAlphaHex}`,
                  borderRadius: cellBr(groupIdx, hasSolidBg),
                  padding: renderAsPlenary ? "6px" : "8px",
                  display: "flex",
                  flexDirection: "column",
                }}
              >
                {renderAsPlenary
                  ? <SessionItem session={session} isLive={sLive} animDelay={0} nowMinutes={nowMinutes} />
                  : <TrackCard session={session} isLive={sLive} hideLabelInHeader={!showTrackHeading} showCardHeadersOverride={showCardHeader} />
                }
              </div>
            );
          })
        )}
      </div>
    </>
  );

  // ── Mobile: column-major flex row so each stream col is a snap target ────
  const mobileColumns = Array.from({ length: streamCount }, (_, colIdx) => {
    const rep = colReps[colIdx];
    const streamColor = rep?.boxColor || BRAND_RED;
    const bg = colBandBg(colIdx);
    const hasSolidBg = !!bg;
    const showCardHeader = colShowHeaders(colIdx);
    const showTrackHeading = colShowTrackHeading(colIdx);
    return (
      <div
        key={`col-${colIdx}`}
        style={{
          minWidth: "220px",
          flex: "0 0 220px",
          display: "flex",
          flexDirection: "column",
          gap: "8px",
          scrollSnapAlign: "start",
        }}
      >
        {/* Per-column pill */}
        {anyHeadings && (
          colShowTrackHeading(colIdx) && rep
            ? (
              <div
                style={{
                  backgroundColor: streamColor,
                  borderRadius: pillBr,
                  padding: "10px 18px",
                  textAlign: "center",
                }}
              >
                <span style={{ color: "#ffffff", fontWeight: 700, fontSize: "14px", letterSpacing: "0.01em" }}>
                  {rep.subTrackLabel?.trim() || rep.room || ""}
                </span>
              </div>
            )
            : <div />
        )}
        {/* Sessions in this column, top to bottom */}
        <div style={{ display: "flex", flexDirection: "column", gap: "2px", flex: 1 }}>
          {groups.map((group, groupIdx) => {
            const session = group.sessions[colIdx];
            if (!session) {
              return (
                <div
                  key={`empty-${groupIdx}-${colIdx}`}
                  style={{
                    backgroundColor: hasSolidBg ? bg! : `${streamColor}${bandAlphaHex}`,
                    borderRadius: cellBr(groupIdx, hasSolidBg),
                    minHeight: "24px",
                  }}
                />
              );
            }
            const sStart = parseTimeToMinutes(session.time);
            const sDur = parseDurationToMinutes(session.duration);
            const sLive = nowMinutes >= 0 && nowMinutes >= sStart && nowMinutes < sStart + sDur;
            return (
              <div
                key={session.id}
                data-group-time={colIdx === 0 ? session.time : undefined}
                style={{
                  backgroundColor: hasSolidBg ? bg! : `${streamColor}${bandAlphaHex}`,
                  borderRadius: cellBr(groupIdx, hasSolidBg),
                  padding: "8px",
                  display: "flex",
                  flexDirection: "column",
                  flex: 1,
                }}
              >
                <TrackCard
                  session={session}
                  isLive={sLive}
                  hideLabelInHeader={!showTrackHeading}
                  showCardHeadersOverride={showCardHeader}
                />
              </div>
            );
          })}
        </div>
      </div>
    );
  });

  return (
    <div
      ref={blockRef}
      style={{
        opacity: inView ? 1 : 0,
        transform: inView ? "translateY(0)" : "translateY(18px)",
        transition: `opacity 0.5s ease ${animDelay}ms, transform 0.5s ease ${animDelay}ms`,
        display: "flex",
        flexDirection: "column",
        gap: "8px",
      }}
    >
      {isMobile && streamCount > 1 ? (
        <>
          <div style={{ position: "relative" }}>
            {/* Horizontally-scrollable snap container — each stream column is a snap target */}
            <div
              ref={scrollRef}
              style={{
                overflowX: "auto",
                WebkitOverflowScrolling: "touch",
                scrollSnapType: "x mandatory",
                scrollPaddingLeft: "0px",
                display: "flex",
                flexDirection: "row",
                gap: `${columnGap}px`,
                paddingBottom: "6px",
              }}
            >
              {mobileColumns}
            </div>
            {/* Right-edge fade — only shown when content overflows to the right */}
            {canScrollRight && (
              <div
                aria-hidden
                style={{
                  position: "absolute",
                  top: 0,
                  right: 0,
                  bottom: 6,
                  width: "40px",
                  background: "linear-gradient(to right, transparent, rgba(252,251,250,0.85))",
                  pointerEvents: "none",
                }}
              />
            )}
          </div>
          {/* Scroll-position dots — one per stream, active one is filled and wider */}
          <div
            role="tablist"
            aria-label="Stream selector"
            style={{
              display: "flex",
              justifyContent: "center",
              alignItems: "center",
              gap: "6px",
              paddingTop: "2px",
            }}
          >
            {Array.from({ length: streamCount }, (_, i) => (
              <button
                key={i}
                role="tab"
                aria-selected={i === activeCol}
                aria-label={`Stream ${i + 1}`}
                onClick={() => {
                  const el = scrollRef.current;
                  if (!el) return;
                  const colWidth = 220 + columnGap;
                  el.scrollTo({ left: i * colWidth, behavior: "smooth" });
                }}
                style={{
                  width: i === activeCol ? "18px" : "7px",
                  height: "7px",
                  borderRadius: "9999px",
                  border: "none",
                  padding: 0,
                  cursor: "pointer",
                  transition: "width 0.25s ease, background-color 0.25s ease",
                  backgroundColor: i === activeCol
                    ? (colReps[i]?.boxColor || BRAND_RED)
                    : "rgba(0,0,0,0.18)",
                }}
              />
            ))}
          </div>
        </>
      ) : (
        desktopGrid
      )}
    </div>
  );
}

/* ─── Now indicator — absolutely positioned overlay on the timeline ───────── */
function NowOverlay({ top }: { top: number }) {
  return (
    <div
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        top: `${top}px`,
        display: "flex",
        alignItems: "center",
        gap: "20px",
        padding: "0 20px",
        zIndex: 10,
        pointerEvents: "none",
      }}
    >
      {/* Spacer matching the w-24 time column so the pill sits on the timeline */}
      <div style={{ flexShrink: 0, width: "96px" }} />
      {/* "Now" pill */}
      <span
        style={{
          flexShrink: 0,
          display: "inline-flex",
          alignItems: "center",
          gap: "4px",
          fontSize: "10px",
          fontWeight: 700,
          color: "white",
          backgroundColor: BRAND_RED,
          borderRadius: "9999px",
          padding: "3px 10px",
          letterSpacing: "0.08em",
          textTransform: "uppercase",
          whiteSpace: "nowrap",
          boxShadow: "0 1px 6px rgba(231,79,62,0.35)",
        }}
      >
        <span style={{ fontSize: "7px", display: "inline-block" }}>●</span>
        Now
      </span>
      {/* Red gradient line crossing the timeline to the right */}
      <div
        style={{
          flex: 1,
          height: "1.5px",
          background: `linear-gradient(90deg, ${BRAND_RED} 0%, transparent 100%)`,
          borderRadius: "2px",
          opacity: 0.55,
        }}
      />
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

/* ─── Merge consecutive parallel time-groups into stream blocks ──────────── */
type TimeGroup = { time: string; duration: string; sessions: Session[] };
type SingleItem = { kind: "single"; group: TimeGroup };
type StreamBlockItem = { kind: "stream-block"; groups: TimeGroup[] };
type RenderItem = SingleItem | StreamBlockItem;

function streamFingerprint(group: TimeGroup): string {
  return group.sessions
    .map(s => {
      const color = s.boxColor ?? "";
      const label = s.subTrackLabel?.trim() ?? "";
      const identity = label || s.room || "";
      return color + "|" + identity;
    })
    .join("||");
}

function sessionHasStreamMetadata(session: Session): boolean {
  return !!(session.subTrackLabel?.trim());
}

function sortGroupByStreams(group: TimeGroup, streams: Stream[]): TimeGroup {
  if (streams.length === 0) return group;
  const matchStream = (session: Session) =>
    streams.find(
      s =>
        s.color === (session.boxColor ?? "") &&
        s.label === (session.subTrackLabel?.trim() ?? "")
    ) ?? streams.find(s => s.color === (session.boxColor ?? ""));
  const sorted = group.sessions.slice().sort((a, b) => {
    const sa = matchStream(a);
    const sb = matchStream(b);
    return (sa?.sortOrder ?? 999) - (sb?.sortOrder ?? 999);
  });
  return { ...group, sessions: sorted };
}

function groupIntoStreamBlocks(timeGroups: TimeGroup[], streams: Stream[] = []): RenderItem[] {
  const items: RenderItem[] = [];
  let i = 0;
  while (i < timeGroups.length) {
    const g = sortGroupByStreams(timeGroups[i], streams);
    const isStreamGroup =
      g.sessions.length > 1 ||
      (g.sessions.length === 1 && sessionHasStreamMetadata(g.sessions[0]));
    if (!isStreamGroup) {
      items.push({ kind: "single", group: g });
      i++;
    } else {
      const streamCount = g.sessions.length;
      const blockFingerprint = streamFingerprint(g);
      const blockGroups: TimeGroup[] = [g];
      i++;
      while (i < timeGroups.length) {
        const next = sortGroupByStreams(timeGroups[i], streams);
        const nextIsStream =
          next.sessions.length > 1 ||
          (next.sessions.length === 1 && sessionHasStreamMetadata(next.sessions[0]));
        if (
          nextIsStream &&
          next.sessions.length === streamCount &&
          streamFingerprint(next) === blockFingerprint
        ) {
          blockGroups.push(next);
          i++;
        } else {
          break;
        }
      }
      items.push({ kind: "stream-block", groups: blockGroups });
    }
  }
  return items;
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
      className={`px-6 py-3 rounded text-base font-semibold transition-all duration-200 ${
        active
          ? "bg-[#E74F3E] text-white shadow-md"
          : "text-stone-600 hover:text-stone-900 hover:bg-stone-100"
      }`}
    >
      {day.label}
    </button>
  );
}

export default function AgendaPage({ isEmbed: isEmbedProp }: { isEmbed?: boolean } = {}) {
  const [activeDayIndex, setActiveDayIndex] = useState(0);
  const { data: days, isLoading, error } = useListDays();
  const { data: sessionTypes = [] } = useListSessionTypes();
  const { data: streamSettingsData } = useGetStreamSettings();
  const { data: streams = [] } = useListStreams();
  const streamSettings = {
    pillRadius: streamSettingsData?.pillRadius ?? "full",
    bandOpacity: streamSettingsData?.bandOpacity ?? 10,
    columnGap: streamSettingsData?.columnGap ?? 12,
    showCardHeaders: streamSettingsData?.showCardHeaders ?? true,
    bandBgColor: streamSettingsData?.bandBgColor ?? "",
    showTrackHeadings: streamSettingsData?.showTrackHeadings ?? true,
    soloSessionAsPlenary: streamSettingsData?.soloSessionAsPlenary ?? false,
  };
  const nowMinutes = useNowMinutes();
  const scrollProgress = useScrollProgress();
  const mainRef = useRef<HTMLElement | null>(null);
  const [indicatorTop, setIndicatorTop] = useState<number | null>(null);

  useEffect(() => {
    injectAgendaStyles();
  }, []);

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
  const isEmbed = isEmbedProp ?? new URLSearchParams(window.location.search).get("embed") === "1";
  const isProdDomain = window.location.hostname.endsWith(".replit.app");

  // Use local date string to avoid UTC/timezone day mismatch
  const now = new Date();
  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const isToday = day?.date === todayStr;

  // Compute absolute-positioned NowOverlay top after every render where isToday applies
  useEffect(() => {
    if (!isToday || !mainRef.current || groups.length === 0) {
      setIndicatorTop(null);
      return;
    }
    const mainEl = mainRef.current;
    const mainRect = mainEl.getBoundingClientRect();

    // 1. Check if there is a currently live group
    const liveGroup = groups.find((g) => {
      const start = parseTimeToMinutes(g.time);
      const dur = parseDurationToMinutes(g.duration);
      return nowMinutes >= start && nowMinutes < start + dur;
    }) ?? null;

    if (liveGroup) {
      const el = mainEl.querySelector<HTMLElement>(`[data-group-time="${liveGroup.time}"]`);
      if (!el) { setIndicatorTop(null); return; }
      const start = parseTimeToMinutes(liveGroup.time);
      const dur = parseDurationToMinutes(liveGroup.duration);
      const progress = Math.max(0, Math.min(1, dur > 0 ? (nowMinutes - start) / dur : 0));
      const elRect = el.getBoundingClientRect();
      const top = elRect.top - mainRect.top + progress * el.offsetHeight;
      setIndicatorTop(top);
      return;
    }

    // 2. Between sessions — anchor to the top of the next upcoming group
    const nextGroup = groups.find((g) => parseTimeToMinutes(g.time) > nowMinutes);
    if (nextGroup) {
      const el = mainEl.querySelector<HTMLElement>(`[data-group-time="${nextGroup.time}"]`);
      if (!el) { setIndicatorTop(null); return; }
      const elRect = el.getBoundingClientRect();
      setIndicatorTop(elRect.top - mainRect.top - 4);
      return;
    }

    // 3. After all sessions — anchor below the last group
    const lastGroup = groups[groups.length - 1];
    const el = mainEl.querySelector<HTMLElement>(`[data-group-time="${lastGroup.time}"]`);
    if (!el) { setIndicatorTop(null); return; }
    const elRect = el.getBoundingClientRect();
    setIndicatorTop(elRect.top - mainRect.top + el.offsetHeight + 4);
  }, [isToday, nowMinutes, activeDayIndex, groups.length]);

  return (
    <StreamSettingsCtx.Provider value={streamSettings}>
    <SessionTypesCtx.Provider value={sessionTypes}>
    <div
      className={isEmbed ? "" : "min-h-screen"}
      style={{
        backgroundColor: "#FCFBFA",
        fontFamily: "'Figtree', sans-serif",
      }}
    >
      {/* Scroll progress bar */}
      <div
        style={{
          position: "fixed",
          top: 0,
          left: 0,
          height: "3px",
          background: `linear-gradient(90deg, ${BRAND_RED}, ${BRAND_YELLOW})`,
          width: `${scrollProgress * 100}%`,
          transition: "width 0.1s linear",
          zIndex: 99999,
          pointerEvents: "none",
        }}
      />

      {isLoading ? (
        <div className="flex flex-col items-center justify-center py-32 space-y-4">
          <Loader2
            className="w-8 h-8 animate-spin"
            style={{ color: BRAND_RED }}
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
          <h3 className="text-[20px] font-bold text-stone-900 mb-2">
            No schedule yet
          </h3>
          <p className="text-stone-500">
            The agenda is currently being finalized. Check back soon!
          </p>
        </div>
      ) : (
        <>
          {!isEmbed && (
            <header className="border-b border-stone-100 bg-white/80 backdrop-blur-sm sticky top-0 z-20">
              <div className="max-w-6xl mx-auto px-4 py-4 flex items-center">
                <img src="/logo.webp" alt="HR Analytics Summit" className="h-10 w-auto" />
              </div>
            </header>
          )}

          {sortedDays.length > 1 && (
            <div className="flex justify-center px-4 mb-10 sticky top-16 z-10">
              <div className="flex items-center gap-1 p-1.5 bg-white/90 backdrop-blur-md shadow-sm rounded" style={{ outline: "1px solid #e7e5e4" }}>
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

          <main ref={mainRef} className={`${isEmbed ? "w-full px-2 pb-6" : "max-w-6xl mx-auto px-4 pb-24"} pt-2 space-y-4 relative`}>
            {/* Vertical timeline line */}
            <div
              className="absolute top-4 bottom-4 w-px bg-stone-200 -z-10 hidden sm:block"
              style={{ left: "124px" }}
            />

            {/* Now live absolute overlay */}
            {isToday && indicatorTop !== null && <NowOverlay top={indicatorTop} />}

            {groupIntoStreamBlocks(groups, streams).map((item, idx) => {
              const animDelay = Math.min(idx * 40, 200);
              if (item.kind === "stream-block") {
                return (
                  <StreamBlock
                    key={item.groups[0].time}
                    groups={item.groups}
                    streams={streams}
                    animDelay={animDelay}
                    nowMinutes={isToday ? nowMinutes : -1}
                  />
                );
              }
              const { group } = item;
              const session = group.sessions[0];
              const sessionStart = parseTimeToMinutes(session.time);
              const sessionDur = parseDurationToMinutes(session.duration);
              const isLive = isToday && nowMinutes >= sessionStart && nowMinutes < sessionStart + sessionDur;
              return (
                <SessionItem
                  key={session.id}
                  session={session}
                  isLive={isLive}
                  animDelay={animDelay}
                />
              );
            })}
          </main>
        </>
      )}

      {!isEmbed && (
        <footer className="text-center py-10 bg-white border-t border-stone-100 text-sm font-medium text-stone-400">
          <p>
            {conferenceInfo.name} · {conferenceInfo.dates}
          </p>
          {!isProdDomain && (
            <a
              href="/admin"
              className="inline-block mt-3 text-xs text-stone-300 hover:text-stone-500 transition-colors"
            >
              Admin
            </a>
          )}
        </footer>
      )}
    </div>
    </SessionTypesCtx.Provider>
    </StreamSettingsCtx.Provider>
  );
}
