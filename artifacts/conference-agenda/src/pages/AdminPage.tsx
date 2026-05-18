import { useState, useRef, useEffect, useMemo, type ReactNode } from "react";
import { Link } from "wouter";
import { conferenceInfo } from "@/data/config";
import { 
  useListDays, 
  useCreateDay, 
  useDeleteDay, 
  useUpdateDay,
  useCreateSession,
  usePatchSession,
  useDeleteSession,
  useReorderSessions,
  useCreateSpeaker,
  useUpdateSpeaker,
  useDeleteSpeaker,
  useListSessionTypes,
  useCreateSessionType,
  useUpdateSessionType,
  useDeleteSessionType,
  useListStreams,
  useCreateStream,
  useUpdateStream,
  useDeleteStream,
  useReorderStreams,
  useGetStreamSettings,
  useUpdateStreamSettings,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { 
  Calendar, LayoutDashboard, Plus,
  ExternalLink, Edit2, Trash2, GripVertical, 
  Users, X, Loader2, Save, Palette, Layers, Image as ImageIcon, Tag, FileText, Download
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { Day, Session, Speaker, TagStyle, CreateDayInput, CreateSessionInput, PatchSessionInput, CreateSpeakerInput, SessionType, SessionTypeConfig, Stream, StreamSettings } from "@workspace/api-client-react/src/generated/api.schemas";
import { 
  DndContext, closestCenter, KeyboardSensor, PointerSensor, 
  useSensor, useSensors, DragEndEvent, DragStartEvent, DragOverlay 
} from '@dnd-kit/core';
import { 
  arrayMove, SortableContext, sortableKeyboardCoordinates, 
  verticalListSortingStrategy, useSortable 
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useToast } from "@/hooks/use-toast";

// --- Direct image upload (no GCS — stores in DB) ---
async function uploadImageFile(file: File): Promise<{ path: string } | null> {
  const formData = new FormData();
  formData.append("file", file);
  const res = await fetch("/api/uploads", { method: "POST", body: formData });
  if (!res.ok) return null;
  return res.json();
}

// --- Image compression utility ---
async function compressImage(file: File, maxWidth: number, quality = 0.85): Promise<File> {
  return new Promise((resolve) => {
    const img = new Image();
    const blobUrl = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(blobUrl);
      const scale = Math.min(1, maxWidth / img.width);
      const w = Math.round(img.width * scale);
      const h = Math.round(img.height * scale);
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) { resolve(file); return; }
      ctx.drawImage(img, 0, 0, w, h);
      canvas.toBlob(
        (blob) => {
          if (!blob) { resolve(file); return; }
          resolve(new File([blob], file.name.replace(/\.[^.]+$/, ".webp"), { type: "image/webp" }));
        },
        "image/webp",
        quality
      );
    };
    img.onerror = () => { URL.revokeObjectURL(blobUrl); resolve(file); };
    img.src = blobUrl;
  });
}

function escapeXml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function compactText(value: unknown): string {
  return String(value ?? "").replace(/\s+/g, " ").trim();
}

function stripBulletPrefix(value: string): string {
  return value.replace(/^[\s\-*•]+/, "").trim();
}

function splitSessionDescription(description: string): { summary: string; bullets: string[] } {
  const parts = description
    .split("|")
    .map((part) => compactText(part))
    .filter(Boolean);

  return {
    summary: parts[0] ?? "",
    bullets: parts.slice(1).map(stripBulletPrefix).filter(Boolean),
  };
}

function sessionTypeLabel(typeId: string, sessionTypes: SessionTypeConfig[]): string {
  return sessionTypes.find((type) => type.id === typeId)?.label ?? typeId;
}

function sessionTrackLabel(session: Session): string {
  return compactText(session.subTrackLabel) || compactText(session.room) || "Plenary";
}

function docxText(value: unknown): string {
  return `<w:r><w:t xml:space="preserve">${escapeXml(value)}</w:t></w:r>`;
}

function docxParagraph(text: unknown, style = "Normal"): string {
  const styleXml = style === "Normal" ? "" : `<w:pPr><w:pStyle w:val="${style}"/></w:pPr>`;
  return `<w:p>${styleXml}${docxText(text)}</w:p>`;
}

function docxListItem(text: unknown): string {
  return docxParagraph(`- ${compactText(text)}`, "ListParagraph");
}

function buildAgendaExportDocumentXml(days: Day[], sessionTypes: SessionTypeConfig[], streams: Stream[]): string {
  const sortedDays = days.slice().sort((a, b) => a.sortOrder - b.sortOrder);
  const allSessions = sortedDays.flatMap((day) => day.sessions);
  const allTags = Array.from(new Set(allSessions.flatMap((session) => session.tags ?? []))).sort();
  const exportedAt = new Date().toLocaleString("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
  });

  const body: string[] = [
    docxParagraph(conferenceInfo.name, "Title"),
    docxParagraph(conferenceInfo.tagline, "Subtitle"),
    docxParagraph(conferenceInfo.dates, "Meta"),
    docxParagraph(`Exported ${exportedAt}`, "Meta"),
    docxParagraph("AI marketing brief", "Heading1"),
    docxParagraph("Purpose: AI-ready agenda brief for social media planning and event promotion."),
    docxParagraph(`Sessions: ${allSessions.length}`),
    docxParagraph(`Speakers: ${allSessions.reduce((count, session) => count + (session.speakers?.length ?? 0), 0)}`),
    docxParagraph(`Streams: ${streams.length ? streams.slice().sort((a, b) => a.sortOrder - b.sortOrder).map((stream) => stream.label).join(", ") : "No streams configured."}`),
    docxParagraph(`Topic tags: ${allTags.length ? allTags.join(", ") : "No tags entered."}`),
  ];

  for (const day of sortedDays) {
    body.push(docxParagraph(day.label, "Heading1"));
    const sessions = day.sessions.slice().sort((a, b) => a.sortOrder - b.sortOrder);

    if (sessions.length === 0) {
      body.push(docxParagraph("No sessions entered for this day."));
      continue;
    }

    for (const session of sessions) {
      const { summary, bullets } = splitSessionDescription(session.description);
      const speakers = (session.speakers ?? []).slice().sort((a, b) => a.sortOrder - b.sortOrder);
      const tags = session.tags?.length ? session.tags.join(", ") : "";
      const headerTitle = compactText(session.headerTitle);
      const sessionImage = compactText(session.sessionImage);

      body.push(docxParagraph(session.title, "Heading2"));
      body.push(docxParagraph(`Time: ${session.time} | Duration: ${session.duration} minutes | Type: ${sessionTypeLabel(session.type, sessionTypes)} | Track: ${sessionTrackLabel(session)}`, "Meta"));
      if (headerTitle) body.push(docxParagraph(`Header title: ${headerTitle}`));
      if (tags) body.push(docxParagraph(`Tags: ${tags}`));
      if (summary) body.push(docxParagraph(`Session summary: ${summary}`));
      if (bullets.length) {
        body.push(docxParagraph("Key takeaways", "Heading3"));
        for (const bullet of bullets) body.push(docxListItem(bullet));
      }
      if (sessionImage) body.push(docxParagraph(`Session image URL: ${sessionImage}`, "Meta"));

      body.push(docxParagraph("Speakers", "Heading3"));
      if (speakers.length === 0) {
        body.push(docxParagraph("No speakers entered yet."));
      } else {
        for (const speaker of speakers) {
          const role = [speaker.jobTitle, speaker.company].filter(Boolean).join(", ");
          body.push(docxParagraph(role ? `${speaker.name} - ${role}` : speaker.name, "Speaker"));
          if (speaker.bio) body.push(docxParagraph(`Bio: ${speaker.bio}`));
          if (speaker.photo) body.push(docxParagraph(`Photo URL: ${speaker.photo}`, "Meta"));
          if (speaker.companyLogo) body.push(docxParagraph(`Company logo URL: ${speaker.companyLogo}`, "Meta"));
        }
      }
    }
  }

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    ${body.join("\n")}
    <w:sectPr>
      <w:pgSz w:w="11906" w:h="16838"/>
      <w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="708" w:footer="708" w:gutter="0"/>
    </w:sectPr>
  </w:body>
</w:document>`;
}

function buildDocxStylesXml(): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:style w:type="paragraph" w:default="1" w:styleId="Normal">
    <w:name w:val="Normal"/>
    <w:qFormat/>
    <w:pPr><w:spacing w:after="120"/></w:pPr>
    <w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/><w:sz w:val="22"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Title">
    <w:name w:val="Title"/>
    <w:basedOn w:val="Normal"/>
    <w:qFormat/>
    <w:pPr><w:spacing w:after="120"/></w:pPr>
    <w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/><w:b/><w:color w:val="E74F3E"/><w:sz w:val="52"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Subtitle">
    <w:name w:val="Subtitle"/>
    <w:basedOn w:val="Normal"/>
    <w:qFormat/>
    <w:rPr><w:color w:val="57534E"/><w:sz w:val="26"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading1">
    <w:name w:val="heading 1"/>
    <w:basedOn w:val="Normal"/>
    <w:qFormat/>
    <w:pPr><w:spacing w:before="360" w:after="160"/></w:pPr>
    <w:rPr><w:b/><w:color w:val="1C1917"/><w:sz w:val="34"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading2">
    <w:name w:val="heading 2"/>
    <w:basedOn w:val="Normal"/>
    <w:qFormat/>
    <w:pPr><w:spacing w:before="280" w:after="80"/></w:pPr>
    <w:rPr><w:b/><w:color w:val="1C1917"/><w:sz w:val="28"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading3">
    <w:name w:val="heading 3"/>
    <w:basedOn w:val="Normal"/>
    <w:qFormat/>
    <w:pPr><w:spacing w:before="160" w:after="60"/></w:pPr>
    <w:rPr><w:b/><w:color w:val="44403C"/><w:sz w:val="22"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Meta">
    <w:name w:val="Meta"/>
    <w:basedOn w:val="Normal"/>
    <w:rPr><w:color w:val="57534E"/><w:sz w:val="19"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Speaker">
    <w:name w:val="Speaker"/>
    <w:basedOn w:val="Normal"/>
    <w:rPr><w:b/><w:color w:val="1C1917"/><w:sz w:val="22"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="ListParagraph">
    <w:name w:val="List Paragraph"/>
    <w:basedOn w:val="Normal"/>
    <w:pPr><w:ind w:left="360"/></w:pPr>
  </w:style>
</w:styles>`;
}

function dateToDosTime(date: Date): { time: number; date: number } {
  return {
    time: (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2),
    date: ((date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate(),
  };
}

const crcTable = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of data) crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function writeUint16(output: number[], value: number) {
  output.push(value & 0xff, (value >>> 8) & 0xff);
}

function writeUint32(output: number[], value: number) {
  output.push(value & 0xff, (value >>> 8) & 0xff, (value >>> 16) & 0xff, (value >>> 24) & 0xff);
}

function appendBytes(output: number[], bytes: Uint8Array) {
  for (const byte of bytes) output.push(byte);
}

function createZip(files: Array<{ path: string; content: string }>): Blob {
  const encoder = new TextEncoder();
  const now = dateToDosTime(new Date());
  const output: number[] = [];
  const centralDirectory: number[] = [];

  for (const file of files) {
    const nameBytes = encoder.encode(file.path);
    const contentBytes = encoder.encode(file.content);
    const crc = crc32(contentBytes);
    const offset = output.length;

    writeUint32(output, 0x04034b50);
    writeUint16(output, 20);
    writeUint16(output, 0x0800);
    writeUint16(output, 0);
    writeUint16(output, now.time);
    writeUint16(output, now.date);
    writeUint32(output, crc);
    writeUint32(output, contentBytes.length);
    writeUint32(output, contentBytes.length);
    writeUint16(output, nameBytes.length);
    writeUint16(output, 0);
    appendBytes(output, nameBytes);
    appendBytes(output, contentBytes);

    writeUint32(centralDirectory, 0x02014b50);
    writeUint16(centralDirectory, 20);
    writeUint16(centralDirectory, 20);
    writeUint16(centralDirectory, 0x0800);
    writeUint16(centralDirectory, 0);
    writeUint16(centralDirectory, now.time);
    writeUint16(centralDirectory, now.date);
    writeUint32(centralDirectory, crc);
    writeUint32(centralDirectory, contentBytes.length);
    writeUint32(centralDirectory, contentBytes.length);
    writeUint16(centralDirectory, nameBytes.length);
    writeUint16(centralDirectory, 0);
    writeUint16(centralDirectory, 0);
    writeUint16(centralDirectory, 0);
    writeUint16(centralDirectory, 0);
    writeUint32(centralDirectory, 0);
    writeUint32(centralDirectory, offset);
    appendBytes(centralDirectory, nameBytes);
  }

  const centralOffset = output.length;
  output.push(...centralDirectory);
  writeUint32(output, 0x06054b50);
  writeUint16(output, 0);
  writeUint16(output, 0);
  writeUint16(output, files.length);
  writeUint16(output, files.length);
  writeUint32(output, centralDirectory.length);
  writeUint32(output, centralOffset);
  writeUint16(output, 0);

  return new Blob([new Uint8Array(output)], {
    type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  });
}

function downloadAgendaWordExport(days: Day[], sessionTypes: SessionTypeConfig[], streams: Stream[]) {
  const createdAt = new Date().toISOString();
  const blob = createZip([
    {
      path: "[Content_Types].xml",
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
  <Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>
  <Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>
</Types>`,
    },
    {
      path: "_rels/.rels",
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>
</Relationships>`,
    },
    {
      path: "word/_rels/document.xml.rels",
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`,
    },
    { path: "word/document.xml", content: buildAgendaExportDocumentXml(days, sessionTypes, streams) },
    { path: "word/styles.xml", content: buildDocxStylesXml() },
    {
      path: "docProps/core.xml",
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
  <dc:title>${escapeXml(conferenceInfo.name)} Agenda AI Brief</dc:title>
  <dc:creator>HR Analytics Summit Agenda Admin</dc:creator>
  <cp:lastModifiedBy>HR Analytics Summit Agenda Admin</cp:lastModifiedBy>
  <dcterms:created xsi:type="dcterms:W3CDTF">${createdAt}</dcterms:created>
  <dcterms:modified xsi:type="dcterms:W3CDTF">${createdAt}</dcterms:modified>
</cp:coreProperties>`,
    },
    {
      path: "docProps/app.xml",
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes">
  <Application>HR Analytics Summit Agenda Admin</Application>
</Properties>`,
    },
  ]);
  const url = URL.createObjectURL(blob);
  const date = new Date().toISOString().slice(0, 10);
  const link = document.createElement("a");
  link.href = url;
  link.download = `HR-Analytics-Summit-2026-Agenda-AI-Brief-${date}.docx`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

// --- Company Logo Uploader ---
function CompanyLogoUploader({ defaultValue, name }: { defaultValue?: string; name: string }) {
  const [logoUrl, setLogoUrl] = useState(defaultValue ?? "");
  const [preview, setPreview] = useState(defaultValue ?? "");
  const [isDragOver, setIsDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [isUploading, setIsUploading] = useState(false);

  const handleFile = async (file: File) => {
    if (!file.type.startsWith("image/")) return;
    const compressed = await compressImage(file, 600);
    setPreview(URL.createObjectURL(compressed));
    setIsUploading(true);
    const result = await uploadImageFile(compressed);
    setIsUploading(false);
    if (result?.path) { setLogoUrl(result.path); setPreview(result.path); }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) await handleFile(file);
  };

  return (
    <div className="space-y-2">
      <label className="block text-sm font-semibold text-slate-700">Company / Brand Logo</label>
      <div className="flex items-start gap-3">
        {/* Preview / drop zone — rectangular landscape */}
        <div
          className={`w-32 h-14 rounded-lg border-2 border-dashed flex-shrink-0 overflow-hidden flex items-center justify-center cursor-pointer transition-colors ${
            isDragOver ? "border-primary bg-primary/10 scale-105" : "border-slate-200 bg-slate-50 hover:border-primary/50"
          }`}
          onClick={() => fileInputRef.current?.click()}
          onDragOver={(e) => { e.preventDefault(); setIsDragOver(true); }}
          onDragEnter={(e) => { e.preventDefault(); setIsDragOver(true); }}
          onDragLeave={() => setIsDragOver(false)}
          onDrop={async (e) => {
            e.preventDefault();
            setIsDragOver(false);
            const file = e.dataTransfer.files?.[0];
            if (file) await handleFile(file);
          }}
        >
          {preview ? (
            <img src={preview} alt="Company logo" className="w-full h-full object-contain p-1" />
          ) : (
            <span className="text-xs text-slate-400 text-center leading-tight px-2">
              {isDragOver ? "Drop!" : "Upload logo"}
            </span>
          )}
        </div>

        <div className="flex-1 space-y-2">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isUploading}
            className="w-full px-3 py-2 text-sm font-medium rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 transition-colors disabled:opacity-50"
          >
            {isUploading ? "Uploading…" : preview ? "Change logo" : "Upload logo"}
          </button>
          <input
            type="text"
            placeholder="or paste a URL…"
            value={logoUrl}
            onChange={(e) => { setLogoUrl(e.target.value); setPreview(e.target.value); }}
            className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none transition-all"
          />
        </div>
      </div>

      <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={handleFileChange} />
      <input type="hidden" name={name} value={logoUrl} />
    </div>
  );
}

// --- Speaker Photo Uploader ---
function SpeakerPhotoUploader({ defaultValue, name }: { defaultValue?: string; name: string }) {
  const [photoUrl, setPhotoUrl] = useState(defaultValue ?? "");
  const [preview, setPreview] = useState(defaultValue ?? "");
  const [isDragOver, setIsDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [isUploading, setIsUploading] = useState(false);

  const handleFile = async (file: File) => {
    if (!file.type.startsWith("image/")) return;
    const compressed = await compressImage(file, 800);
    setPreview(URL.createObjectURL(compressed));
    setIsUploading(true);
    const result = await uploadImageFile(compressed);
    setIsUploading(false);
    if (result?.path) { setPhotoUrl(result.path); setPreview(result.path); }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) await handleFile(file);
  };

  return (
    <div className="space-y-2">
      <label className="block text-sm font-semibold text-slate-700">Photo</label>
      <div className="flex items-start gap-3">
        {/* Preview / drop zone */}
        <div
          className={`w-16 h-16 rounded-xl border-2 border-dashed flex-shrink-0 overflow-hidden flex items-center justify-center cursor-pointer transition-colors ${
            isDragOver ? "border-primary bg-primary/10 scale-105" : "border-slate-200 bg-slate-50 hover:border-primary/50"
          }`}
          onClick={() => fileInputRef.current?.click()}
          onDragOver={(e) => { e.preventDefault(); setIsDragOver(true); }}
          onDragEnter={(e) => { e.preventDefault(); setIsDragOver(true); }}
          onDragLeave={() => setIsDragOver(false)}
          onDrop={async (e) => {
            e.preventDefault();
            setIsDragOver(false);
            const file = e.dataTransfer.files?.[0];
            if (file) await handleFile(file);
          }}
        >
          {preview ? (
            <img src={preview} alt="Speaker photo" className="w-full h-full object-cover" />
          ) : (
            <span className="text-xs text-slate-400 text-center leading-tight px-1">
              {isDragOver ? "Drop!" : "Upload photo"}
            </span>
          )}
        </div>

        <div className="flex-1 space-y-2">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isUploading}
            className="w-full px-3 py-2 text-sm font-medium rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 transition-colors disabled:opacity-50"
          >
            {isUploading ? "Uploading…" : preview ? "Change photo" : "Upload photo"}
          </button>
          <input
            type="text"
            placeholder="or paste a URL…"
            value={photoUrl}
            onChange={(e) => { setPhotoUrl(e.target.value); setPreview(e.target.value); }}
            className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none transition-all"
          />
        </div>
      </div>

      <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={handleFileChange} />
      <input type="hidden" name={name} value={photoUrl} />
    </div>
  );
}

// --- Session Image Uploader ---
function SessionImageUploader({
  value,
  onChange,
  focalX = 50,
  focalY = 50,
  onFocalChange,
}: {
  value: string;
  onChange: (url: string) => void;
  focalX?: number;
  focalY?: number;
  onFocalChange?: (x: number, y: number) => void;
}) {
  const [preview, setPreview] = useState(value ?? "");
  const [isDragOver, setIsDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const focalContainerRef = useRef<HTMLDivElement>(null);
  const isDraggingFocalRef = useRef(false);
  const onFocalChangeRef = useRef(onFocalChange);
  useEffect(() => { onFocalChangeRef.current = onFocalChange; });
  useEffect(() => { setPreview(value); }, [value]);

  const [isUploading, setIsUploading] = useState(false);

  const handleFile = async (file: File) => {
    if (!file.type.startsWith("image/")) return;
    const compressed = await compressImage(file, 1200);
    setPreview(URL.createObjectURL(compressed));
    setIsUploading(true);
    const result = await uploadImageFile(compressed);
    setIsUploading(false);
    if (result?.path) { onChange(result.path); setPreview(result.path); }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) await handleFile(file);
  };

  const dragHandlers = {
    onDragOver: (e: React.DragEvent) => { e.preventDefault(); setIsDragOver(true); },
    onDragEnter: (e: React.DragEvent) => { e.preventDefault(); setIsDragOver(true); },
    onDragLeave: () => setIsDragOver(false),
    onDrop: async (e: React.DragEvent) => {
      e.preventDefault();
      setIsDragOver(false);
      const file = e.dataTransfer.files?.[0];
      if (file) await handleFile(file);
    },
  };

  const calcFocalFromPos = (clientX: number, clientY: number) => {
    const el = focalContainerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const x = Math.round(Math.max(0, Math.min(100, ((clientX - rect.left) / rect.width) * 100)));
    const y = Math.round(Math.max(0, Math.min(100, ((clientY - rect.top) / rect.height) * 100)));
    onFocalChangeRef.current?.(x, y);
  };

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (isDraggingFocalRef.current) calcFocalFromPos(e.clientX, e.clientY);
    };
    const onUp = () => { isDraggingFocalRef.current = false; };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
  }, []);

  return (
    <div className="space-y-2">
      {preview ? (
        onFocalChange ? (
          <div className="space-y-1.5">
            <div
              ref={focalContainerRef}
              className={`relative rounded-lg overflow-hidden border-2 cursor-crosshair select-none transition-colors ${isDragOver ? "border-primary" : "border-slate-200"}`}
              style={{ height: "140px" }}
              onMouseDown={(e) => {
                e.preventDefault();
                isDraggingFocalRef.current = true;
                calcFocalFromPos(e.clientX, e.clientY);
              }}
              {...dragHandlers}
            >
              <img
                src={preview}
                alt="Session"
                draggable={false}
                className="w-full h-full object-cover pointer-events-none"
                style={{ objectPosition: `${focalX}% ${focalY}%` }}
              />
              {isDragOver && (
                <div className="absolute inset-0 bg-primary/20 flex items-center justify-center">
                  <span className="text-white font-semibold text-sm bg-primary/80 px-3 py-1 rounded-full">Drop to replace</span>
                </div>
              )}
              {/* Focal crosshair */}
              <div
                className="absolute pointer-events-none"
                style={{ left: `${focalX}%`, top: `${focalY}%`, transform: "translate(-50%, -50%)" }}
              >
                <div className="relative w-7 h-7 drop-shadow-md">
                  <div className="absolute inset-0 rounded-full border-2 border-white" />
                  <div className="absolute top-1/2 left-1 right-1 h-px bg-white -translate-y-1/2" />
                  <div className="absolute left-1/2 top-1 bottom-1 w-px bg-white -translate-x-1/2" />
                </div>
              </div>
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); onChange(""); setPreview(""); }}
                className="absolute top-2 right-2 bg-white/90 hover:bg-white text-slate-600 hover:text-red-500 rounded-full p-1 shadow-sm transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <p className="text-xs text-slate-400">
              Click or drag to reposition the focal point &middot; {focalX}%&nbsp;/&nbsp;{focalY}%
            </p>
          </div>
        ) : (
          <div
            className={`relative rounded-lg overflow-hidden border-2 transition-colors ${isDragOver ? "border-primary" : "border-slate-200"}`}
            {...dragHandlers}
          >
            <img src={preview} alt="Session" className="w-full h-32 object-cover" />
            {isDragOver && (
              <div className="absolute inset-0 bg-primary/20 flex items-center justify-center">
                <span className="text-white font-semibold text-sm bg-primary/80 px-3 py-1 rounded-full">Drop to replace</span>
              </div>
            )}
            <button
              type="button"
              onClick={() => { onChange(""); setPreview(""); }}
              className="absolute top-2 right-2 bg-white/90 hover:bg-white text-slate-600 hover:text-red-500 rounded-full p-1 shadow-sm transition-colors"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )
      ) : (
        <div
          className={`w-full h-24 rounded-lg border-2 border-dashed flex items-center justify-center cursor-pointer transition-colors ${
            isDragOver ? "border-primary bg-primary/10" : "border-slate-200 bg-slate-50 hover:border-primary/50"
          }`}
          onClick={() => fileInputRef.current?.click()}
          {...dragHandlers}
        >
          <span className="text-sm text-slate-400">{isDragOver ? "Drop image here" : "Drag & drop or click to upload"}</span>
        </div>
      )}
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={isUploading}
          className="flex-1 px-3 py-2 text-sm font-medium rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 transition-colors disabled:opacity-50"
        >
          {isUploading ? "Uploading…" : preview ? "Replace image" : "Upload image"}
        </button>
        <input
          type="text"
          placeholder="or paste URL…"
          value={preview && !preview.startsWith("blob:") ? preview : ""}
          onChange={(e) => { onChange(e.target.value); setPreview(e.target.value); }}
          className="flex-1 min-w-0 px-3 py-2 text-sm rounded-lg border border-slate-200 focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none transition-all"
        />
      </div>
      <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={handleFileChange} />
    </div>
  );
}

// --- Tag Icon Uploader (compact) ---
function TagIconUploader({ value, onChange }: { value: string; onChange: (url: string) => void }) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isUploading, setIsUploading] = useState(false);
  const handleFile = async (file: File) => {
    if (!file.type.startsWith("image/")) return;
    const compressed = await compressImage(file, 200);
    setIsUploading(true);
    const result = await uploadImageFile(compressed);
    setIsUploading(false);
    if (result?.path) onChange(result.path);
  };
  return (
    <div className="flex items-center gap-2">
      {value ? (
        <div className="relative flex-shrink-0">
          <img src={value} alt="" className="w-8 h-8 rounded border border-slate-200 object-contain bg-slate-50" />
          <button type="button" onClick={() => onChange("")} className="absolute -top-1 -right-1 bg-white border border-slate-200 rounded-full p-0.5 shadow-sm text-slate-400 hover:text-red-500">
            <X className="w-2.5 h-2.5" />
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={isUploading}
          className="w-8 h-8 rounded border-2 border-dashed border-slate-200 flex items-center justify-center text-slate-400 hover:border-slate-400 transition-colors flex-shrink-0 text-xs"
        >
          {isUploading ? "…" : "+"}
        </button>
      )}
      <input
        type="text"
        placeholder="or paste image URL…"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="flex-1 min-w-0 px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none transition-all"
      />
      <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFile(f); }} />
    </div>
  );
}

// --- Color Picker ---
const COLOR_PRESETS = [
  { label: "Brand Red", value: "#E74F3E" },
  { label: "Brand Yellow", value: "#F7E25E" },
  { label: "Blue", value: "#3B82F6" },
  { label: "Green", value: "#10B981" },
  { label: "Amber", value: "#F59E0B" },
  { label: "Red", value: "#EF4444" },
  { label: "Indigo", value: "#6366F1" },
  { label: "Pink", value: "#EC4899" },
  { label: "Slate", value: "#64748B" },
];

function hexToRgb(hex: string): { r: number; g: number; b: number } | null {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!m) return null;
  return { r: parseInt(m[1], 16), g: parseInt(m[2], 16), b: parseInt(m[3], 16) };
}

function parseColorValue(value: string): { hex: string; alpha: number } {
  if (!value) return { hex: "#E74F3E", alpha: 100 };
  const rgba = /^rgba\((\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\)$/.exec(value);
  if (rgba) {
    const [, r, g, b, a] = rgba;
    const hex = "#" + [r, g, b].map((v) => parseInt(v).toString(16).padStart(2, "0")).join("");
    return { hex, alpha: Math.round(parseFloat(a) * 100) };
  }
  if (/^#[0-9a-f]{6}$/i.test(value)) return { hex: value, alpha: 100 };
  return { hex: "#E74F3E", alpha: 100 };
}

function buildColorValue(hex: string, alpha: number): string {
  if (alpha >= 100) return hex;
  const rgb = hexToRgb(hex);
  if (!rgb) return hex;
  return `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${(alpha / 100).toFixed(2)})`;
}

function ColorPicker({ label, value, onChange }: { label?: string; value: string; onChange: (v: string) => void }) {
  const parsed = useMemo(() => parseColorValue(value), [value]);
  const [alpha, setAlpha] = useState(parsed.alpha);

  useEffect(() => {
    setAlpha(parseColorValue(value).alpha);
  }, [value]);

  const currentHex = parsed.hex;

  const applyColor = (hex: string, a = alpha) => onChange(buildColorValue(hex, a));
  const applyAlpha = (a: number) => { setAlpha(a); onChange(buildColorValue(currentHex, a)); };

  const isPreset = (hex: string) => parseColorValue(value).hex.toLowerCase() === hex.toLowerCase();

  const controls = (
    <div className="flex items-center gap-2 flex-shrink-0">
      {value && (
        <button type="button" onClick={() => { setAlpha(100); onChange(""); }} className="text-xs text-slate-400 hover:text-slate-600 underline">
          Clear
        </button>
      )}

      <Popover>
        <PopoverTrigger asChild>
          <button
            type="button"
            className="w-8 h-8 rounded-lg border-2 border-slate-200 shadow-sm hover:border-slate-400 transition-colors flex-shrink-0 overflow-hidden"
            style={{ backgroundColor: value ? currentHex : "#f1f5f9" }}
            title={value || "No colour set"}
          >
            {!value && <span className="text-slate-400 text-xs font-bold w-full h-full flex items-center justify-center">–</span>}
          </button>
        </PopoverTrigger>
        <PopoverContent
          className="w-64 p-3 space-y-3"
          side="top"
          align="end"
          collisionPadding={12}
        >
          {/* Preset swatches */}
          <div className="flex items-center gap-1.5 flex-wrap">
            {COLOR_PRESETS.map((p) => (
              <button
                key={p.value}
                type="button"
                title={p.label}
                onClick={() => applyColor(p.value)}
                className={`w-7 h-7 rounded-full border-2 transition-transform hover:scale-110 ${value && isPreset(p.value) && alpha >= 100 ? "border-slate-900 scale-110" : "border-white shadow-sm"}`}
                style={{ backgroundColor: p.value }}
              />
            ))}
            {/* Custom colour picker */}
            <label
              className="w-7 h-7 rounded-full border-2 border-dashed border-slate-300 flex items-center justify-center cursor-pointer hover:border-slate-400 overflow-hidden flex-shrink-0"
              title="Custom colour"
            >
              {value && !COLOR_PRESETS.find((p) => p.value.toLowerCase() === currentHex.toLowerCase()) ? (
                <span className="w-full h-full block rounded-full" style={{ backgroundColor: currentHex }} />
              ) : (
                <span className="text-slate-400 text-xs font-bold leading-none">+</span>
              )}
              <input
                type="color"
                value={currentHex}
                onChange={(e) => applyColor(e.target.value)}
                className="sr-only"
              />
            </label>
          </div>

          {/* Opacity slider */}
          {value && (
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-500">Opacity</span>
                <span className="text-xs font-semibold text-slate-600 tabular-nums">{alpha}%</span>
              </div>
              <div className="relative h-4 flex items-center">
                <div
                  className="absolute inset-0 rounded-full overflow-hidden"
                  style={{ backgroundImage: "repeating-conic-gradient(#e2e8f0 0% 25%, white 0% 50%) 0 0 / 8px 8px" }}
                />
                <div
                  className="absolute inset-0 rounded-full"
                  style={{ background: `linear-gradient(to right, transparent, ${currentHex})` }}
                />
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={alpha}
                  onChange={(e) => applyAlpha(Number(e.target.value))}
                  className="relative w-full h-4 appearance-none bg-transparent cursor-pointer [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-4 [&::-webkit-slider-thumb]:h-4 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-slate-400 [&::-webkit-slider-thumb]:shadow-md [&::-moz-range-thumb]:w-4 [&::-moz-range-thumb]:h-4 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:bg-white [&::-moz-range-thumb]:border-2 [&::-moz-range-thumb]:border-slate-400 [&::-moz-range-thumb]:shadow-md [&::-moz-range-thumb]:border-none"
                />
              </div>
            </div>
          )}
        </PopoverContent>
      </Popover>
    </div>
  );

  if (!label) return controls;

  return (
    <div className="flex items-center justify-between gap-3">
      <label className="text-sm font-semibold text-slate-700 flex-1 min-w-0 truncate">{label}</label>
      {controls}
    </div>
  );
}

// --- Sortable Session Item ---
function SortableSessionItem({ 
  session, 
  onEdit, 
  onDelete, 
  onManageSpeakers,
  onStyleSession,
  onImageSession,
  onTagsSession,
}: { 
  session: Session, 
  onEdit: () => void, 
  onDelete: () => void, 
  onManageSpeakers: () => void,
  onStyleSession: () => void,
  onImageSession: () => void,
  onTagsSession: () => void,
}) {
  const {
    attributes, listeners, setNodeRef, transform, transition, isDragging
  } = useSortable({ id: session.id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  const hasSpeakers = (session.speakers?.length ?? 0) > 0;
  const hasAccentColor = !!session.boxColor;
  const hasDotColor = !!session.dotColor;
  const hasTags = (session.tags?.length ?? 0) > 0;

  if (isDragging) {
    return (
      <div
        ref={setNodeRef}
        style={style}
        className="border-2 border-dashed border-primary/40 rounded-xl mb-3 bg-primary/5 h-20"
      />
    );
  }

  return (
    <div 
      ref={setNodeRef} 
      style={style} 
      className="bg-white border rounded-xl mb-3 overflow-hidden shadow-sm border-slate-200 hover:border-slate-300"
    >
      {/* Accent colour strip at top if set */}
      {hasAccentColor && (
        <div className="h-1 w-full" style={{ backgroundColor: session.boxColor }} />
      )}

      <div className="flex items-start gap-3 p-4">
        {/* Drag handle */}
        <div 
          {...attributes} 
          {...listeners} 
          className="cursor-grab p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded mt-0.5 flex-shrink-0"
        >
          <GripVertical className="w-5 h-5" />
        </div>

        {/* Main content */}
        <div className="flex-1 min-w-0 space-y-2">
          {/* Row 1: time / type / room */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-semibold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-md">
              {session.time} · {session.duration}
            </span>
            <span className="text-xs font-medium text-primary bg-primary/10 px-2 py-0.5 rounded-md capitalize">
              {session.type}
            </span>
            {session.room && (
              <span className="text-xs text-slate-500 bg-slate-50 border border-slate-200 px-2 py-0.5 rounded-md truncate max-w-[200px]">
                {session.room}
              </span>
            )}
            {/* Visibility flags */}
            {!session.showTime && (
              <span className="text-xs text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-md">time hidden</span>
            )}
            {!session.showDuration && (
              <span className="text-xs text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-md">duration hidden</span>
            )}
          </div>

          {/* Row 2: title */}
          <h4 className="font-bold text-slate-900 leading-snug">{session.title}</h4>

          {/* Row 3: description preview */}
          {session.description && (
            <p className="text-xs text-slate-500 leading-relaxed line-clamp-2">{session.description}</p>
          )}

          {/* Row 4: tags */}
          {hasTags && (
            <div className="flex flex-wrap gap-1">
              {session.tags.map(tag => (
                <span key={tag} className="text-xs px-1.5 py-0.5 rounded bg-slate-100 text-slate-500 border border-slate-200">{tag}</span>
              ))}
            </div>
          )}

          {/* Row 5: session image thumbnail */}
          {session.sessionImage && (
            <div className="flex items-center gap-2 pt-0.5">
              <img
                src={session.sessionImage}
                alt="Session"
                className={`rounded border border-slate-200 object-cover ${session.sessionImageFormat === "square" ? "w-10 h-10" : "w-16 h-10"}`}
              />
              <span className="text-xs text-slate-400 capitalize">{session.sessionImageSize ?? "small"} · {session.sessionImageFormat === "square" ? "square" : "landscape"}</span>
            </div>
          )}

          {/* Row 6: speakers */}
          {hasSpeakers && (
            <div className="flex items-center gap-2 pt-0.5">
              <div className="flex -space-x-1.5">
                {session.speakers.slice(0, 5).map(sp => (
                  <img
                    key={sp.id}
                    src={sp.photo || `https://api.dicebear.com/9.x/initials/svg?seed=${encodeURIComponent(sp.name)}&backgroundColor=E74F3E`}
                    alt={sp.name}
                    className="w-6 h-6 rounded-full border-2 border-white object-cover bg-slate-100"
                  />
                ))}
              </div>
              <span className="text-xs text-slate-500 truncate">
                {session.speakers.map(s => s.name).join(', ')}
              </span>
            </div>
          )}

          {/* Row 6: colour swatches */}
          {(hasAccentColor || hasDotColor) && (
            <div className="flex items-center gap-3 pt-0.5">
              {hasAccentColor && (
                <div className="flex items-center gap-1.5">
                  <div className="w-3.5 h-3.5 rounded border border-slate-300 flex-shrink-0" style={{ backgroundColor: session.boxColor }} />
                  <span className="text-xs text-slate-400">accent</span>
                </div>
              )}
              {hasDotColor && (
                <div className="flex items-center gap-1.5">
                  <div className="w-3.5 h-3.5 rounded-full border-2 flex-shrink-0" style={{ borderColor: session.dotColor, backgroundColor: 'white' }} />
                  <span className="text-xs text-slate-400">dot</span>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Action buttons */}
        <div className="flex flex-col items-end gap-1 flex-shrink-0">
          <div className="flex items-center gap-1">
            <Button variant="ghost" size="icon" onClick={onEdit} className="h-8 w-8 text-slate-500 hover:text-indigo-600">
              <Edit2 className="w-4 h-4" />
            </Button>
            <Button variant="ghost" size="icon" onClick={onDelete} className="h-8 w-8 text-slate-500 hover:text-red-600 hover:bg-red-50">
              <Trash2 className="w-4 h-4" />
            </Button>
          </div>
          <div className="flex gap-1 flex-wrap justify-end">
            <Button variant="outline" size="sm" onClick={onManageSpeakers} className="h-7 text-xs font-medium text-slate-600 hover:text-primary hover:border-primary gap-1">
              <Users className="w-3 h-3" />
              Speakers
            </Button>
            <Button variant="outline" size="sm" onClick={onStyleSession} className="h-7 text-xs font-medium text-slate-600 hover:text-violet-600 hover:border-violet-400 gap-1">
              <Palette className="w-3 h-3" />
              Style
            </Button>
            <Button variant="outline" size="sm" onClick={onImageSession} className="h-7 text-xs font-medium text-slate-600 hover:text-sky-600 hover:border-sky-400 gap-1">
              <ImageIcon className="w-3 h-3" />
              Image
            </Button>
            <Button variant="outline" size="sm" onClick={onTagsSession} className="h-7 text-xs font-medium text-slate-600 hover:text-amber-600 hover:border-amber-400 gap-1">
              <Tag className="w-3 h-3" />
              Tags
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

// Colour + transparency helpers used by the session-type editor
const colorHex = (c: string) => c && c.length >= 7 ? c.slice(0, 7) : (c || '#000000');
const colorAlpha = (c: string): number => c && c.length === 9 ? Math.round(parseInt(c.slice(7, 9), 16) / 255 * 100) : 100;
const withAlpha = (c: string, a: number): string =>
  a >= 100 ? (c || '#000000').slice(0, 7) : `${(c || '#000000').slice(0, 7)}${Math.round(a / 100 * 255).toString(16).padStart(2, '0')}`;

function HintRow({ children }: { children: ReactNode }) {
  return (
    <p className="text-xs text-sky-600 mt-1 flex items-start gap-1">
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-3.5 h-3.5 mt-px shrink-0">
        <path fillRule="evenodd" d="M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0Zm-7-4a1 1 0 1 1-2 0 1 1 0 0 1 2 0ZM9 9a.75.75 0 0 0 0 1.5h.253a.25.25 0 0 1 .244.304l-.459 2.066A1.75 1.75 0 0 0 10.747 15H11a.75.75 0 0 0 0-1.5h-.253a.25.25 0 0 1-.244-.304l.459-2.066A1.75 1.75 0 0 0 9.253 9H9Z" clipRule="evenodd" />
      </svg>
      <span>{children}</span>
    </p>
  );
}

type StreamDraft = { label: string; color: string; bandBgColor: string | null; showCardHeaders: boolean | null; showTrackHeading: boolean | null; soloSessionAsPlenary: boolean | null };

function SortableStreamRow({
  stream,
  editingStreamId,
  editingStreamDraft,
  setEditingStreamId,
  setEditingStreamDraft,
  onSave,
  onDelete,
}: {
  stream: Stream;
  editingStreamId: number | null;
  editingStreamDraft: StreamDraft;
  setEditingStreamId: (id: number | null) => void;
  setEditingStreamDraft: (d: StreamDraft) => void;
  onSave: () => void;
  onDelete: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: stream.id });
  const style = { transform: CSS.Transform.toString(transform), transition, zIndex: isDragging ? 10 : 1 };
  const isEditing = editingStreamId === stream.id;

  const visibilityOptions: Array<{ value: boolean | null; label: string }> = [
    { value: null, label: "Global" },
    { value: true, label: "Show" },
    { value: false, label: "Hide" },
  ];

  const plenaryOptions: Array<{ value: boolean | null; label: string }> = [
    { value: null, label: "Global" },
    { value: true, label: "Enable" },
    { value: false, label: "Disable" },
  ];

  function SegmentedControl<T extends boolean | null>({
    value,
    options,
    onChange,
  }: {
    value: T;
    options: Array<{ value: T; label: string }>;
    onChange: (v: T) => void;
  }) {
    return (
      <div className="flex rounded-lg border border-slate-200 overflow-hidden w-fit">
        {options.map(opt => (
          <button
            key={String(opt.value)}
            type="button"
            onClick={() => onChange(opt.value)}
            className={`px-2.5 py-1 text-xs font-medium transition-colors ${value === opt.value ? "bg-primary text-white" : "bg-white text-slate-500 hover:bg-slate-50"}`}
          >
            {opt.label}
          </button>
        ))}
      </div>
    );
  }

  const hasOverrides = stream.bandBgColor || stream.showCardHeaders !== null || stream.showTrackHeading !== null || stream.soloSessionAsPlenary !== null;

  return (
    <div ref={setNodeRef} style={style} className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
      {isEditing ? (
        <div className="space-y-3">
          {/* Row 1 — label, colour, save/cancel */}
          <div className="flex items-end gap-3">
            <div className="flex-1">
              <label className="block text-xs font-medium text-slate-500 mb-1">Label</label>
              <input
                className="w-full border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
                value={editingStreamDraft.label}
                onChange={e => setEditingStreamDraft({ ...editingStreamDraft, label: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">Colour</label>
              <input type="color" value={editingStreamDraft.color} onChange={e => setEditingStreamDraft({ ...editingStreamDraft, color: e.target.value })} className="w-9 h-9 rounded border border-slate-200 cursor-pointer p-0.5 bg-white" />
            </div>
            <Button size="sm" onClick={onSave} className="gap-1 flex-shrink-0">
              <Save className="w-3.5 h-3.5" /> Save
            </Button>
            <Button size="sm" variant="outline" onClick={() => setEditingStreamId(null)} className="flex-shrink-0">Cancel</Button>
          </div>

          {/* Row 2 — per-stream overrides (2×2 grid) */}
          <div className="border-t border-slate-100 pt-3 grid grid-cols-2 gap-4">
            {/* Band Background override */}
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1.5">
                Band Colour
                {editingStreamDraft.bandBgColor === null && <span className="ml-1 font-normal text-slate-400">(global)</span>}
              </label>
              <p className="text-xs text-slate-400 mb-2">Clear to inherit from global settings.</p>
              <ColorPicker
                value={editingStreamDraft.bandBgColor ?? ""}
                onChange={v => setEditingStreamDraft({ ...editingStreamDraft, bandBgColor: v || null })}
              />
            </div>

            {/* Card Headers override */}
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1.5">Card Headers</label>
              <SegmentedControl
                value={editingStreamDraft.showCardHeaders}
                options={visibilityOptions}
                onChange={v => setEditingStreamDraft({ ...editingStreamDraft, showCardHeaders: v })}
              />
            </div>

            {/* Track Heading override */}
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1.5">Track Heading</label>
              <SegmentedControl
                value={editingStreamDraft.showTrackHeading}
                options={visibilityOptions}
                onChange={v => setEditingStreamDraft({ ...editingStreamDraft, showTrackHeading: v })}
              />
            </div>

            {/* Solo as Plenary override */}
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1.5">Solo as Plenary</label>
              <SegmentedControl
                value={editingStreamDraft.soloSessionAsPlenary}
                options={plenaryOptions}
                onChange={v => setEditingStreamDraft({ ...editingStreamDraft, soloSessionAsPlenary: v })}
              />
            </div>
          </div>
        </div>
      ) : (
        <div className="flex items-center gap-3">
          <button {...attributes} {...listeners} className="cursor-grab text-slate-300 hover:text-slate-500 flex-shrink-0">
            <GripVertical className="w-4 h-4" />
          </button>
          <div className="w-4 h-4 rounded-full flex-shrink-0" style={{ backgroundColor: stream.color }} />
          <div className="flex-1 min-w-0">
            <span className="font-semibold text-slate-800">{stream.label}</span>
            {hasOverrides && (
              <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                {stream.bandBgColor && (
                  <span className="flex items-center gap-1 text-xs text-slate-400">
                    <span className="w-2.5 h-2.5 rounded-sm inline-block flex-shrink-0" style={{ backgroundColor: stream.bandBgColor }} />
                    Band
                  </span>
                )}
                {stream.showCardHeaders !== null && (
                  <span className="text-xs text-slate-400">Headers: {stream.showCardHeaders ? "Shown" : "Hidden"}</span>
                )}
                {stream.showTrackHeading !== null && (
                  <span className="text-xs text-slate-400">Heading: {stream.showTrackHeading ? "Shown" : "Hidden"}</span>
                )}
                {stream.soloSessionAsPlenary !== null && (
                  <span className="text-xs text-slate-400">Solo: {stream.soloSessionAsPlenary ? "Plenary" : "Stream"}</span>
                )}
              </div>
            )}
          </div>
          <Button variant="ghost" size="icon" className="h-8 w-8 text-slate-400 hover:text-slate-700" onClick={() => { setEditingStreamId(stream.id); setEditingStreamDraft({ label: stream.label, color: stream.color, bandBgColor: stream.bandBgColor ?? null, showCardHeaders: stream.showCardHeaders ?? null, showTrackHeading: stream.showTrackHeading ?? null, soloSessionAsPlenary: stream.soloSessionAsPlenary ?? null }); }}>
            <Edit2 className="w-4 h-4" />
          </Button>
          <Button variant="ghost" size="icon" className="h-8 w-8 text-slate-400 hover:text-red-600 hover:bg-red-50" onClick={onDelete}>
            <Trash2 className="w-4 h-4" />
          </Button>
        </div>
      )}
    </div>
  );
}

export default function AdminPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { data: days, isLoading } = useListDays();
  const [activeDayId, setActiveDayId] = useState<number | null>(null);
  const [activeSessionId, setActiveSessionId] = useState<number | null>(null);
  
  // States for forms
  const [editingDay, setEditingDay] = useState<Day | 'new' | null>(null);
  const [editingSession, setEditingSession] = useState<{ dayId: number, session?: Session } | null>(null);
  const [descriptionIntro, setDescriptionIntro] = useState("");
  const [descriptionBullets, setDescriptionBullets] = useState("");
  const [managingSpeakersFor, setManagingSpeakersFor] = useState<Session | null>(null);
  const [editingSpeaker, setEditingSpeaker] = useState<{ sessionId: number, speaker?: Speaker } | null>(null);

  // Style sheet state
  const [stylingSession, setStylingSession] = useState<Session | null>(null);
  const [styleShowTime, setStyleShowTime] = useState(true);
  const [styleShowDuration, setStyleShowDuration] = useState(true);
  const [styleShowType, setStyleShowType] = useState(true);
  const [styleSubTrackLabel, setStyleSubTrackLabel] = useState("");
  const [styleBoxColor, setStyleBoxColor] = useState("");
  const [styleDotColor, setStyleDotColor] = useState("");
  const [styleImage, setStyleImage] = useState("");
  const [styleImageFormat, setStyleImageFormat] = useState<"landscape" | "square">("landscape");
  const [styleImageSize, setStyleImageSize] = useState<"small" | "medium" | "large" | "extraLarge" | "strip" | "banner">("small");
  const [styleImageFit, setStyleImageFit] = useState<"cover" | "contain">("cover");
  const [styleImageBleedWidth, setStyleImageBleedWidth] = useState<"narrow" | "medium" | "wide" | "full">("medium");
  const [styleImageBleedGradient, setStyleImageBleedGradient] = useState<"soft" | "medium" | "sharp">("medium");
  const [styleImageFocalX, setStyleImageFocalX] = useState(50);
  const [styleImageFocalY, setStyleImageFocalY] = useState(50);
  const [styleCardBg, setStyleCardBg] = useState("");
  const [styleTitleColor, setStyleTitleColor] = useState("");
  const [styleTextColor, setStyleTextColor] = useState("");
  const [styleBulletColor, setStyleBulletColor] = useState("");
  const [styleTagStyles, setStyleTagStyles] = useState<{ tag: string; textColor: string; bgColor: string; borderColor: string; image: string }[]>([]);
  const [styleShowTitle, setStyleShowTitle] = useState(true);
  const [styleShowRoom, setStyleShowRoom] = useState(true);
  const [styleShowTags, setStyleShowTags] = useState(true);
  const [styleShowSpeakers, setStyleShowSpeakers] = useState(true);
  const [styleShowDescription, setStyleShowDescription] = useState(true);
  const [styleShowBullets, setStyleShowBullets] = useState(true);
  const [styleSelectedStreamId, setStyleSelectedStreamId] = useState<number | null>(null);
  const [styleHeaderTitle, setStyleHeaderTitle] = useState("");
  const [styleShowHeaderTitle, setStyleShowHeaderTitle] = useState(true);
  const [styleAccentStyle, setStyleAccentStyle] = useState<"border" | "strip">("border");

  // Image panel state
  const [imagingSession, setImagingSession] = useState<Session | null>(null);
  const [imgImage, setImgImage] = useState("");
  const [imgFormat, setImgFormat] = useState<"landscape" | "square">("landscape");
  const [imgSize, setImgSize] = useState<"small" | "medium" | "large" | "extraLarge" | "strip" | "banner">("small");
  const [imgFit, setImgFit] = useState<"cover" | "contain">("cover");
  const [imgBleedWidth, setImgBleedWidth] = useState<"narrow" | "medium" | "wide" | "full">("medium");
  const [imgBleedGradient, setImgBleedGradient] = useState<"soft" | "medium" | "sharp">("medium");
  const [imgFocalX, setImgFocalX] = useState(50);
  const [imgFocalY, setImgFocalY] = useState(50);

  // Tags panel state
  const [taggingSession, setTaggingSession] = useState<Session | null>(null);
  const [tagsInput, setTagsInput] = useState<string[]>([]);
  const [tagsNewTag, setTagsNewTag] = useState("");
  const [tagsTagStyles, setTagsTagStyles] = useState<{ tag: string; textColor: string; bgColor: string; borderColor: string; image: string }[]>([]);

  // Streams (declared early so the stylingSession effect can reference them)
  const { data: streams = [] } = useListStreams();
  const { data: streamSettings } = useGetStreamSettings();

  useEffect(() => {
    if (stylingSession) {
      setStyleShowTime(stylingSession.showTime ?? true);
      setStyleShowDuration(stylingSession.showDuration ?? true);
      setStyleShowType(stylingSession.showType ?? true);
      setStyleShowTitle(stylingSession.showTitle ?? true);
      setStyleShowRoom(stylingSession.showRoom ?? true);
      setStyleShowTags(stylingSession.showTags ?? true);
      setStyleShowSpeakers(stylingSession.showSpeakers ?? true);
      setStyleShowDescription(stylingSession.showDescription ?? true);
      setStyleShowBullets(stylingSession.showBullets ?? true);
      setStyleHeaderTitle(stylingSession.headerTitle ?? "");
      setStyleShowHeaderTitle(stylingSession.showHeaderTitle ?? true);
      setStyleAccentStyle((stylingSession.accentStyle as "border" | "strip") ?? "border");
      setStyleSubTrackLabel(stylingSession.subTrackLabel ?? "");
      setStyleBoxColor(stylingSession.boxColor ?? "");
      setStyleDotColor(stylingSession.dotColor ?? "");
      setStyleImage(stylingSession.sessionImage ?? "");
      setStyleImageFormat((stylingSession.sessionImageFormat as "landscape" | "square") ?? "landscape");
      setStyleImageSize((stylingSession.sessionImageSize as "small" | "medium" | "large" | "extraLarge" | "strip" | "banner") ?? "small");
      setStyleImageFit((stylingSession.sessionImageFit as "cover" | "contain") ?? "cover");
      setStyleImageBleedWidth((stylingSession.sessionImageBleedWidth as "narrow" | "medium" | "wide" | "full") ?? "medium");
      setStyleImageBleedGradient((stylingSession.sessionImageBleedGradient as "soft" | "medium" | "sharp") ?? "medium");
      setStyleImageFocalX(stylingSession.sessionImageFocalX ?? 50);
      setStyleImageFocalY(stylingSession.sessionImageFocalY ?? 50);
      setStyleCardBg(stylingSession.cardBg ?? "");
      setStyleTitleColor(stylingSession.titleColor ?? "");
      setStyleTextColor(stylingSession.textColor ?? "");
      setStyleBulletColor(stylingSession.bulletColor ?? "");
      const existing = stylingSession.tagStyles ?? [];
      setStyleTagStyles(
        (stylingSession.tags ?? []).map(tag => {
          const s = existing.find((x: TagStyle) => x.tag === tag);
          return { tag, textColor: s?.textColor ?? "", bgColor: s?.bgColor ?? "", borderColor: s?.borderColor ?? "", image: s?.image ?? "" };
        })
      );
      // Detect if subTrackLabel + boxColor match a known stream
      const matchingStream = streams?.find(s =>
        s.label === (stylingSession.subTrackLabel ?? "").trim() && s.color === (stylingSession.boxColor ?? "")
      );
      setStyleSelectedStreamId(matchingStream?.id ?? null);
    }
  }, [stylingSession, streams]);

  useEffect(() => {
    if (imagingSession) {
      setImgImage(imagingSession.sessionImage ?? "");
      setImgFormat((imagingSession.sessionImageFormat as "landscape" | "square") ?? "landscape");
      setImgSize((imagingSession.sessionImageSize as "small" | "medium" | "large" | "extraLarge" | "strip" | "banner") ?? "small");
      setImgFit((imagingSession.sessionImageFit as "cover" | "contain") ?? "cover");
      setImgBleedWidth((imagingSession.sessionImageBleedWidth as "narrow" | "medium" | "wide" | "full") ?? "medium");
      setImgBleedGradient((imagingSession.sessionImageBleedGradient as "soft" | "medium" | "sharp") ?? "medium");
      setImgFocalX(imagingSession.sessionImageFocalX ?? 50);
      setImgFocalY(imagingSession.sessionImageFocalY ?? 50);
    }
  }, [imagingSession]);

  useEffect(() => {
    if (taggingSession) {
      setTagsInput([...(taggingSession.tags ?? [])]);
      setTagsNewTag("");
      const existing = taggingSession.tagStyles ?? [];
      setTagsTagStyles(
        (taggingSession.tags ?? []).map(tag => {
          const s = existing.find((x: TagStyle) => x.tag === tag);
          return { tag, textColor: s?.textColor ?? "", bgColor: s?.bgColor ?? "", borderColor: s?.borderColor ?? "", image: s?.image ?? "" };
        })
      );
    }
  }, [taggingSession]);

  useEffect(() => {
    if (editingSession) {
      const raw = editingSession.session?.description ?? "";
      const parts = raw.split(" | ");
      const intro = parts[0] ?? "";
      const bullets = parts.slice(1).map(b => b.replace(/^• /, "")).join("\n");
      setDescriptionIntro(intro);
      setDescriptionBullets(bullets);
    } else {
      setDescriptionIntro("");
      setDescriptionBullets("");
    }
  }, [editingSession]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setManagingSpeakersFor(null);
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  // Mutations
  const createDay = useCreateDay({ mutation: { onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['/api/days'] }); setEditingDay(null); } }});
  const updateDay = useUpdateDay({ mutation: { onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['/api/days'] }); setEditingDay(null); } }});
  const deleteDay = useDeleteDay({ mutation: { onSuccess: () => queryClient.invalidateQueries({ queryKey: ['/api/days'] }) }});
  
  const createSession = useCreateSession({ mutation: { onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['/api/days'] }); setEditingSession(null); } }});
  const patchSessionMutation = usePatchSession();
  const deleteSession = useDeleteSession({ mutation: { onSuccess: () => queryClient.invalidateQueries({ queryKey: ['/api/days'] }) }});
  const reorderSessions = useReorderSessions({ mutation: { onSuccess: () => queryClient.invalidateQueries({ queryKey: ['/api/days'] }) }});

  const createSpeaker = useCreateSpeaker({ mutation: { onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['/api/days'] }); setEditingSpeaker(null); } }});
  const updateSpeaker = useUpdateSpeaker({ mutation: { onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['/api/days'] }); setEditingSpeaker(null); } }});
  const deleteSpeaker = useDeleteSpeaker({ mutation: { onSuccess: () => queryClient.invalidateQueries({ queryKey: ['/api/days'] }) }});

  // Streams
  const [streamsDraft, setStreamsDraft] = useState({ label: "", color: "#E74F3E" });
  const [editingStreamId, setEditingStreamId] = useState<number | null>(null);
  const [editingStreamDraft, setEditingStreamDraft] = useState<StreamDraft>({ label: "", color: "#E74F3E", bandBgColor: null, showCardHeaders: null, showTrackHeading: null, soloSessionAsPlenary: null });
  const [streamSettingsDraft, setStreamSettingsDraft] = useState({ pillRadius: "full", bandOpacity: 10, columnGap: 12, showCardHeaders: true, bandBgColor: "", showTrackHeadings: true, soloSessionAsPlenary: false });
  useEffect(() => {
    if (streamSettings) {
      setStreamSettingsDraft({
        pillRadius: streamSettings.pillRadius ?? "full",
        bandOpacity: streamSettings.bandOpacity ?? 10,
        columnGap: streamSettings.columnGap ?? 12,
        showCardHeaders: streamSettings.showCardHeaders ?? true,
        bandBgColor: streamSettings.bandBgColor ?? "",
        showTrackHeadings: streamSettings.showTrackHeadings ?? true,
        soloSessionAsPlenary: streamSettings.soloSessionAsPlenary ?? false,
      });
    }
  }, [streamSettings]);

  const invalidateStreams = () => queryClient.invalidateQueries({ queryKey: ['/api/streams'] });
  const invalidateStreamSettings = () => queryClient.invalidateQueries({ queryKey: ['/api/stream-settings'] });
  const createStreamMut = useCreateStream({ mutation: { onSuccess: () => { invalidateStreams(); setStreamsDraft({ label: "", color: "#E74F3E" }); } }});
  const updateStreamMut = useUpdateStream({ mutation: { onSuccess: () => { invalidateStreams(); setEditingStreamId(null); } }});
  const deleteStreamMut = useDeleteStream({ mutation: { onSuccess: invalidateStreams }});
  const reorderStreamsMut = useReorderStreams({ mutation: { onSuccess: invalidateStreams }});
  const updateStreamSettingsMut = useUpdateStreamSettings({ mutation: { onSuccess: invalidateStreamSettings }});

  // Session types
  const [adminView, setAdminView] = useState<"sessions" | "session-types" | "streams" | "export">("sessions");
  const { data: sessionTypes = [] } = useListSessionTypes();
  const [editingTypeId, setEditingTypeId] = useState<string | null>(null);
  const [isAddingType, setIsAddingType] = useState(false);
  const [typeDraft, setTypeDraft] = useState({ id: "", label: "", bgColor: "#f5f5f4", textColor: "#1c1917", outlineColor: "", iconEmoji: "", iconImage: "" });
  const [iconImagePreviewUrl, setIconImagePreviewUrl] = useState("");
  const [isIconUploading, setIsIconUploading] = useState(false);

  const invalidateSessionTypes = () => queryClient.invalidateQueries({ queryKey: ['/api/session-types'] });
  const createSessionType = useCreateSessionType({ mutation: { onSuccess: () => { invalidateSessionTypes(); setIsAddingType(false); setTypeDraft({ id: "", label: "", bgColor: "#f5f5f4", textColor: "#1c1917", outlineColor: "", iconEmoji: "", iconImage: "" }); setIconImagePreviewUrl(""); } }});
  const updateSessionType = useUpdateSessionType({ mutation: { onSuccess: () => { invalidateSessionTypes(); setEditingTypeId(null); setIconImagePreviewUrl(""); } }});
  const deleteSessionType = useDeleteSessionType({ mutation: { onSuccess: invalidateSessionTypes }});

  // Derived state
  const sortedDays = days?.slice().sort((a, b) => a.sortOrder - b.sortOrder) || [];
  const activeDay = sortedDays.find(d => d.id === activeDayId) || sortedDays[0];
  const activeSessions = activeDay?.sessions.slice().sort((a, b) => a.sortOrder - b.sortOrder) || [];

  // DND Setup
  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const handleDragStart = (event: DragStartEvent) => {
    setActiveSessionId(event.active.id as number);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    setActiveSessionId(null);
    const { active, over } = event;
    if (over && active.id !== over.id && activeDay) {
      const oldIndex = activeSessions.findIndex((s) => s.id === active.id);
      const newIndex = activeSessions.findIndex((s) => s.id === over.id);
      
      const newSessions = arrayMove(activeSessions, oldIndex, newIndex);
      
      // Optimistic update
      queryClient.setQueryData(['/api/days'], (old: Day[] | undefined) => {
        if (!old) return old;
        return old.map(d => {
          if (d.id === activeDay.id) {
            return { ...d, sessions: newSessions.map((s, i) => ({ ...s, sortOrder: i })) };
          }
          return d;
        });
      });

      // API call
      reorderSessions.mutate({
        data: {
          dayId: activeDay.id,
          sessionIds: newSessions.map(s => s.id)
        }
      });
    }
  };

  const handleStreamDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (over && active.id !== over.id) {
      const sortedStreams = streams.slice().sort((a, b) => a.sortOrder - b.sortOrder);
      const oldIndex = sortedStreams.findIndex(s => s.id === active.id);
      const newIndex = sortedStreams.findIndex(s => s.id === over.id);
      const reordered = arrayMove(sortedStreams, oldIndex, newIndex);
      queryClient.setQueryData(['/api/streams'], reordered.map((s, i) => ({ ...s, sortOrder: i })));
      reorderStreamsMut.mutate({ data: { streamIds: reordered.map(s => s.id) } });
    }
  };

  if (isLoading) return <div className="flex h-screen items-center justify-center"><Loader2 className="w-8 h-8 animate-spin text-primary" /></div>;

  return (
    <div className="flex h-screen bg-slate-50 font-sans">
      {/* Sidebar */}
      <aside className="w-72 bg-slate-900 text-slate-300 flex flex-col shadow-xl z-20">
        <div className="p-6 border-b border-slate-800">
          <h1 className="text-xl font-bold text-white tracking-tight flex items-center gap-2">
            <LayoutDashboard className="w-5 h-5 text-indigo-400" />
            Agenda Admin
          </h1>
          <p className="text-xs text-slate-500 mt-1">{conferenceInfo.name}</p>
        </div>
        
        <div className="flex-1 overflow-y-auto p-4 space-y-6">
          <div>
            <div className="flex items-center justify-between mb-3 px-2">
              <h2 className="text-xs font-bold text-slate-500 uppercase tracking-wider">Conference Days</h2>
              <button 
                onClick={() => setEditingDay('new')}
                className="text-slate-400 hover:text-white transition-colors"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-1">
              {sortedDays.map(day => (
                <div key={day.id} className="group flex items-center">
                  <button
                    onClick={() => { setActiveDayId(day.id); setAdminView("sessions"); }}
                    className={`flex-1 text-left flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-all ${
                      (activeDay?.id === day.id) ? 'bg-indigo-500/10 text-indigo-400' : 'hover:bg-slate-800 hover:text-white'
                    }`}
                  >
                    <Calendar className="w-4 h-4 opacity-70" />
                    <span className="truncate">{day.label}</span>
                  </button>
                  <button 
                    onClick={() => setEditingDay(day)}
                    className="p-2 opacity-0 group-hover:opacity-100 text-slate-500 hover:text-white transition-all"
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
              {sortedDays.length === 0 && (
                <p className="text-sm text-slate-500 px-3 py-2 italic">No days added.</p>
              )}
            </div>
          </div>

          <div>
            <div className="px-2 mb-3">
              <h2 className="text-xs font-bold text-slate-500 uppercase tracking-wider">Settings</h2>
            </div>
            <button
              onClick={() => setAdminView("session-types")}
              className={`w-full text-left flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-all ${
                adminView === "session-types" ? 'bg-indigo-500/10 text-indigo-400' : 'hover:bg-slate-800 hover:text-white text-slate-300'
              }`}
            >
              <Layers className="w-4 h-4 opacity-70" />
              Session Types
            </button>
            <button
              onClick={() => setAdminView("streams")}
              className={`w-full text-left flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-all ${
                adminView === "streams" ? 'bg-indigo-500/10 text-indigo-400' : 'hover:bg-slate-800 hover:text-white text-slate-300'
              }`}
            >
              <Tag className="w-4 h-4 opacity-70" />
              Streams
            </button>
            <button
              onClick={() => setAdminView("export")}
              className={`w-full text-left flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-all ${
                adminView === "export" ? 'bg-indigo-500/10 text-indigo-400' : 'hover:bg-slate-800 hover:text-white text-slate-300'
              }`}
            >
              <FileText className="w-4 h-4 opacity-70" />
              Export
            </button>
          </div>
        </div>

        <div className="p-4 border-t border-slate-800">
          <Link href="/" className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-white/5 hover:bg-white/10 text-white rounded-lg text-sm font-medium transition-colors">
            <ExternalLink className="w-4 h-4" />
            View Public Agenda
          </Link>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 flex flex-col overflow-hidden relative">
        {adminView === "export" ? (
          // --- Export View ---
          <div className="flex-1 overflow-y-auto p-8 animate-in slide-in-from-right-4 duration-300">
            <div className="max-w-2xl mx-auto">
              <div className="flex items-center justify-between mb-8">
                <div>
                  <h2 className="text-2xl font-bold text-slate-900 tracking-tight">Export Agenda</h2>
                  <p className="text-slate-500 mt-1">Download a Word document for AI-assisted marketing planning</p>
                </div>
                <Button
                  onClick={() => {
                    downloadAgendaWordExport(sortedDays, sessionTypes, streams);
                    toast({ title: "Export created", description: "The Word document has been downloaded." });
                  }}
                  disabled={sortedDays.length === 0}
                  className="gap-2"
                >
                  <Download className="w-4 h-4" />
                  Download Word Document
                </Button>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
                <div className="p-5 border-b border-slate-100">
                  <h3 className="font-semibold text-slate-900">Included Content</h3>
                </div>
                <div className="divide-y divide-slate-100">
                  <div className="p-5 flex items-center justify-between">
                    <div>
                      <p className="font-medium text-slate-800">Conference details</p>
                      <p className="text-sm text-slate-500">{conferenceInfo.name} · {conferenceInfo.dates}</p>
                    </div>
                    <FileText className="w-5 h-5 text-slate-400" />
                  </div>
                  <div className="p-5 flex items-center justify-between">
                    <div>
                      <p className="font-medium text-slate-800">Sessions</p>
                      <p className="text-sm text-slate-500">{activeSessions.length} on selected day · {sortedDays.reduce((count, day) => count + day.sessions.length, 0)} total</p>
                    </div>
                    <Calendar className="w-5 h-5 text-slate-400" />
                  </div>
                  <div className="p-5 flex items-center justify-between">
                    <div>
                      <p className="font-medium text-slate-800">Speakers</p>
                      <p className="text-sm text-slate-500">{sortedDays.reduce((count, day) => count + day.sessions.reduce((sessionCount, session) => sessionCount + (session.speakers?.length ?? 0), 0), 0)} speaker profiles</p>
                    </div>
                    <Users className="w-5 h-5 text-slate-400" />
                  </div>
                  <div className="p-5 flex items-center justify-between">
                    <div>
                      <p className="font-medium text-slate-800">Marketing context</p>
                      <p className="text-sm text-slate-500">Tags, tracks, session summaries, key takeaways, and image URLs</p>
                    </div>
                    <Tag className="w-5 h-5 text-slate-400" />
                  </div>
                </div>
              </div>
            </div>
          </div>
        ) : adminView === "session-types" ? (
          // --- Session Types View ---
          <div className="flex-1 overflow-y-auto p-8 animate-in slide-in-from-right-4 duration-300">
            <div className="max-w-2xl mx-auto">
              <div className="flex items-center justify-between mb-8">
                <div>
                  <h2 className="text-2xl font-bold text-slate-900 tracking-tight">Session Types</h2>
                  <p className="text-slate-500 mt-1">Manage labels, colours, and icons for each session type</p>
                </div>
                <Button onClick={() => { setIsAddingType(true); setEditingTypeId(null); setIconImagePreviewUrl(""); }} disabled={isAddingType}>
                  <Plus className="w-4 h-4 mr-2" />
                  Add Type
                </Button>
              </div>

              {isAddingType && (
                <div className="bg-white border border-slate-200 rounded-xl p-5 mb-4 shadow-sm">
                  <h3 className="font-semibold text-slate-800 mb-4 text-sm">New Session Type</h3>
                  <div className="grid grid-cols-2 gap-3 mb-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-500 mb-1">ID (slug, e.g. "lightning")</label>
                      <input
                        className="w-full border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
                        placeholder="my-type"
                        value={typeDraft.id}
                        onChange={e => setTypeDraft(d => ({ ...d, id: e.target.value.toLowerCase().replace(/\s+/g, "-") }))}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-500 mb-1">Label</label>
                      <input
                        className="w-full border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
                        placeholder="My Type"
                        value={typeDraft.label}
                        onChange={e => setTypeDraft(d => ({ ...d, label: e.target.value }))}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-500 mb-1">Icon Emoji</label>
                      <input
                        className="w-full border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
                        placeholder="🎤"
                        value={typeDraft.iconEmoji}
                        onChange={e => setTypeDraft(d => ({ ...d, iconEmoji: e.target.value }))}
                      />
                    </div>
                    <div className="col-span-2">
                      <label className="block text-xs font-medium text-slate-500 mb-2">Icon Image (or leave blank for emoji)</label>
                      <div className="flex items-center gap-3">
                        <label className="inline-flex items-center gap-2 px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer transition-colors">
                          <svg xmlns="http://www.w3.org/2000/svg" className="w-4 h-4 text-slate-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
                          Choose image
                          <input
                            type="file"
                            accept="image/*"
                            className="sr-only"
                            onChange={async (e) => {
                              const file = e.currentTarget.files?.[0];
                              if (file) {
                                const compressed = await compressImage(file, 200);
                                setIconImagePreviewUrl(URL.createObjectURL(compressed));
                                setIsIconUploading(true);
                                const result = await uploadImageFile(compressed);
                                setIsIconUploading(false);
                                if (result?.path) {
                                  setTypeDraft(d => ({ ...d, iconImage: result.path }));
                                }
                              }
                            }}
                          />
                        </label>
                        {iconImagePreviewUrl && (
                          <div className="flex items-center gap-2 px-3 py-1.5 bg-slate-50 rounded-lg border border-slate-200">
                            <img src={iconImagePreviewUrl} alt="" className="w-8 h-8 object-contain rounded" />
                            <button
                              type="button"
                              onClick={() => { setIconImagePreviewUrl(""); setTypeDraft(d => ({ ...d, iconImage: "" })); }}
                              className="text-xs font-medium text-red-500 hover:text-red-700 transition-colors"
                            >
                              Remove
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-500 mb-1">Background Colour</label>
                      <div className="flex items-center gap-2">
                        <input type="color" value={colorHex(typeDraft.bgColor)} onChange={e => setTypeDraft(d => ({ ...d, bgColor: withAlpha(e.target.value, colorAlpha(d.bgColor)) }))} className="w-8 h-8 rounded border cursor-pointer p-0.5" />
                        <input className="flex-1 border rounded-lg px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-indigo-400" value={typeDraft.bgColor} onChange={e => setTypeDraft(d => ({ ...d, bgColor: e.target.value }))} />
                      </div>
                      <div className="flex items-center gap-2 mt-1.5">
                        <span className="text-xs text-slate-400 w-14 flex-shrink-0">Opacity</span>
                        <input type="range" min="0" max="100" value={colorAlpha(typeDraft.bgColor)} onChange={e => setTypeDraft(d => ({ ...d, bgColor: withAlpha(d.bgColor, parseInt(e.target.value)) }))} className="flex-1 accent-indigo-500" />
                        <span className="text-xs text-slate-500 w-8 text-right flex-shrink-0">{colorAlpha(typeDraft.bgColor)}%</span>
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-500 mb-1">Text Colour</label>
                      <div className="flex items-center gap-2">
                        <input type="color" value={colorHex(typeDraft.textColor)} onChange={e => setTypeDraft(d => ({ ...d, textColor: withAlpha(e.target.value, colorAlpha(d.textColor)) }))} className="w-8 h-8 rounded border cursor-pointer p-0.5" />
                        <input className="flex-1 border rounded-lg px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-indigo-400" value={typeDraft.textColor} onChange={e => setTypeDraft(d => ({ ...d, textColor: e.target.value }))} />
                      </div>
                      <div className="flex items-center gap-2 mt-1.5">
                        <span className="text-xs text-slate-400 w-14 flex-shrink-0">Opacity</span>
                        <input type="range" min="0" max="100" value={colorAlpha(typeDraft.textColor)} onChange={e => setTypeDraft(d => ({ ...d, textColor: withAlpha(d.textColor, parseInt(e.target.value)) }))} className="flex-1 accent-indigo-500" />
                        <span className="text-xs text-slate-500 w-8 text-right flex-shrink-0">{colorAlpha(typeDraft.textColor)}%</span>
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-500 mb-1">Outline Colour <span className="text-slate-300 font-normal">(optional)</span></label>
                      <div className="flex items-center gap-2">
                        <input type="color" value={colorHex(typeDraft.outlineColor || '#e7e5e4')} onChange={e => setTypeDraft(d => ({ ...d, outlineColor: withAlpha(e.target.value, colorAlpha(d.outlineColor || '#e7e5e4ff')) }))} className="w-8 h-8 rounded border cursor-pointer p-0.5" />
                        <input className="flex-1 border rounded-lg px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-indigo-400" value={typeDraft.outlineColor} onChange={e => setTypeDraft(d => ({ ...d, outlineColor: e.target.value }))} placeholder="Leave empty for default" />
                      </div>
                      {typeDraft.outlineColor && (
                        <div className="flex items-center gap-2 mt-1.5">
                          <span className="text-xs text-slate-400 w-14 flex-shrink-0">Opacity</span>
                          <input type="range" min="0" max="100" value={colorAlpha(typeDraft.outlineColor)} onChange={e => setTypeDraft(d => ({ ...d, outlineColor: withAlpha(d.outlineColor, parseInt(e.target.value)) }))} className="flex-1 accent-indigo-500" />
                          <span className="text-xs text-slate-500 w-8 text-right flex-shrink-0">{colorAlpha(typeDraft.outlineColor)}%</span>
                        </div>
                      )}
                    </div>
                    <div className="flex items-end">
                      <div
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-sm font-semibold border"
                        style={{ backgroundColor: typeDraft.bgColor, color: typeDraft.textColor, borderColor: typeDraft.outlineColor || typeDraft.bgColor }}
                      >
                        {(iconImagePreviewUrl || typeDraft.iconImage) ? (
                          <img src={iconImagePreviewUrl || typeDraft.iconImage} alt="" className="w-4 h-4 object-contain" />
                        ) : typeDraft.iconEmoji ? (
                          <span>{typeDraft.iconEmoji}</span>
                        ) : null}
                        <span>{typeDraft.label || "Preview"}</span>
                      </div>
                    </div>
                  </div>
                  <div className="flex gap-2 justify-end pt-3 border-t border-slate-100">
                    <Button variant="outline" size="sm" onClick={() => { setIsAddingType(false); setIconImagePreviewUrl(""); }}>Cancel</Button>
                    <Button
                      size="sm"
                      disabled={!typeDraft.id || !typeDraft.label || createSessionType.isPending}
                      onClick={() => createSessionType.mutate({ data: { id: typeDraft.id, label: typeDraft.label, bgColor: typeDraft.bgColor, textColor: typeDraft.textColor, outlineColor: typeDraft.outlineColor, iconEmoji: typeDraft.iconEmoji, iconImage: typeDraft.iconImage } })}
                    >
                      {createSessionType.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <><Plus className="w-4 h-4 mr-1" />Add Type</>}
                    </Button>
                  </div>
                </div>
              )}

              <div className="space-y-2">
                {sessionTypes.slice().sort((a, b) => a.sortOrder - b.sortOrder).map((type: SessionTypeConfig) => (
                  <div key={type.id} className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
                    {editingTypeId !== type.id ? (
                      <div className="flex items-center gap-4 p-4">
                        <span
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-sm font-semibold border shrink-0"
                          style={{ backgroundColor: type.bgColor, color: type.textColor, borderColor: type.bgColor }}
                        >
                          {type.iconImage ? (
                            <img src={type.iconImage} alt="" className="w-4 h-4 object-contain" />
                          ) : type.iconEmoji ? (
                            <span>{type.iconEmoji}</span>
                          ) : null}
                          <span>{type.label}</span>
                        </span>
                        <div className="flex-1 min-w-0">
                          <p className="font-medium text-slate-800 text-sm">{type.label}</p>
                          <p className="text-xs text-slate-400 font-mono">{type.id}</p>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => { setEditingTypeId(type.id); setTypeDraft({ id: type.id, label: type.label, bgColor: type.bgColor, textColor: type.textColor, outlineColor: type.outlineColor ?? "", iconEmoji: type.iconEmoji, iconImage: type.iconImage }); setIconImagePreviewUrl(type.iconImage || ""); setIsAddingType(false); }}
                            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => { if (confirm(`Delete type "${type.label}"?`)) deleteSessionType.mutate({ id: type.id }); }}
                            className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="p-5 bg-slate-50/60 space-y-3">
                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <label className="block text-xs font-medium text-slate-500 mb-1">Label</label>
                            <input className="w-full border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400 bg-white" value={typeDraft.label} onChange={e => setTypeDraft(d => ({ ...d, label: e.target.value }))} />
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-slate-500 mb-1">Icon Emoji</label>
                            <input className="w-full border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400 bg-white" value={typeDraft.iconEmoji} onChange={e => setTypeDraft(d => ({ ...d, iconEmoji: e.target.value }))} />
                          </div>
                          <div className="col-span-2">
                            <label className="block text-xs font-medium text-slate-500 mb-2">Icon Image (or leave blank for emoji)</label>
                            <div className="flex items-center gap-3">
                              <label className="inline-flex items-center gap-2 px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer transition-colors">
                                <svg xmlns="http://www.w3.org/2000/svg" className="w-4 h-4 text-slate-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
                                Choose image
                                <input
                                  type="file"
                                  accept="image/*"
                                  className="sr-only"
                                  onChange={async (e) => {
                                    const file = e.currentTarget.files?.[0];
                                    if (file) {
                                      setIconImagePreviewUrl(URL.createObjectURL(file));
                                      setIsIconUploading(true);
                                      const result = await uploadImageFile(file);
                                      setIsIconUploading(false);
                                      if (result?.path) {
                                        setTypeDraft(d => ({ ...d, iconImage: result.path }));
                                      }
                                    }
                                  }}
                                />
                              </label>
                              {iconImagePreviewUrl && (
                                <div className="flex items-center gap-2 px-3 py-1.5 bg-slate-50 rounded-lg border border-slate-200">
                                  <img src={iconImagePreviewUrl} alt="" className="w-8 h-8 object-contain rounded" />
                                  <button
                                    type="button"
                                    onClick={() => { setIconImagePreviewUrl(""); setTypeDraft(d => ({ ...d, iconImage: "" })); }}
                                    className="text-xs font-medium text-red-500 hover:text-red-700 transition-colors"
                                  >
                                    Remove
                                  </button>
                                </div>
                              )}
                            </div>
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-slate-500 mb-1">Background Colour</label>
                            <div className="flex items-center gap-2">
                              <input type="color" value={colorHex(typeDraft.bgColor)} onChange={e => setTypeDraft(d => ({ ...d, bgColor: withAlpha(e.target.value, colorAlpha(d.bgColor)) }))} className="w-8 h-8 rounded border cursor-pointer p-0.5 bg-white" />
                              <input className="flex-1 border rounded-lg px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-indigo-400 bg-white" value={typeDraft.bgColor} onChange={e => setTypeDraft(d => ({ ...d, bgColor: e.target.value }))} />
                            </div>
                            <div className="flex items-center gap-2 mt-1.5">
                              <span className="text-xs text-slate-400 w-14 flex-shrink-0">Opacity</span>
                              <input type="range" min="0" max="100" value={colorAlpha(typeDraft.bgColor)} onChange={e => setTypeDraft(d => ({ ...d, bgColor: withAlpha(d.bgColor, parseInt(e.target.value)) }))} className="flex-1 accent-indigo-500" />
                              <span className="text-xs text-slate-500 w-8 text-right flex-shrink-0">{colorAlpha(typeDraft.bgColor)}%</span>
                            </div>
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-slate-500 mb-1">Text Colour</label>
                            <div className="flex items-center gap-2">
                              <input type="color" value={colorHex(typeDraft.textColor)} onChange={e => setTypeDraft(d => ({ ...d, textColor: withAlpha(e.target.value, colorAlpha(d.textColor)) }))} className="w-8 h-8 rounded border cursor-pointer p-0.5 bg-white" />
                              <input className="flex-1 border rounded-lg px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-indigo-400 bg-white" value={typeDraft.textColor} onChange={e => setTypeDraft(d => ({ ...d, textColor: e.target.value }))} />
                            </div>
                            <div className="flex items-center gap-2 mt-1.5">
                              <span className="text-xs text-slate-400 w-14 flex-shrink-0">Opacity</span>
                              <input type="range" min="0" max="100" value={colorAlpha(typeDraft.textColor)} onChange={e => setTypeDraft(d => ({ ...d, textColor: withAlpha(d.textColor, parseInt(e.target.value)) }))} className="flex-1 accent-indigo-500" />
                              <span className="text-xs text-slate-500 w-8 text-right flex-shrink-0">{colorAlpha(typeDraft.textColor)}%</span>
                            </div>
                          </div>
                          <div className="col-span-2">
                            <label className="block text-xs font-medium text-slate-500 mb-1">Outline Colour <span className="text-slate-300 font-normal">(optional)</span></label>
                            <div className="flex items-center gap-2">
                              <input type="color" value={colorHex(typeDraft.outlineColor || '#e7e5e4')} onChange={e => setTypeDraft(d => ({ ...d, outlineColor: withAlpha(e.target.value, colorAlpha(d.outlineColor || '#e7e5e4ff')) }))} className="w-8 h-8 rounded border cursor-pointer p-0.5 bg-white" />
                              <input className="flex-1 border rounded-lg px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-indigo-400 bg-white" value={typeDraft.outlineColor} onChange={e => setTypeDraft(d => ({ ...d, outlineColor: e.target.value }))} placeholder="Leave empty for default" />
                            </div>
                            {typeDraft.outlineColor && (
                              <div className="flex items-center gap-2 mt-1.5">
                                <span className="text-xs text-slate-400 w-14 flex-shrink-0">Opacity</span>
                                <input type="range" min="0" max="100" value={colorAlpha(typeDraft.outlineColor)} onChange={e => setTypeDraft(d => ({ ...d, outlineColor: withAlpha(d.outlineColor, parseInt(e.target.value)) }))} className="flex-1 accent-indigo-500" />
                                <span className="text-xs text-slate-500 w-8 text-right flex-shrink-0">{colorAlpha(typeDraft.outlineColor)}%</span>
                              </div>
                            )}
                          </div>
                          <div className="flex items-end">
                            <div
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-sm font-semibold border"
                              style={{ backgroundColor: typeDraft.bgColor, color: typeDraft.textColor, borderColor: typeDraft.outlineColor || typeDraft.bgColor }}
                            >
                              {(iconImagePreviewUrl || typeDraft.iconImage) ? (
                                <img src={iconImagePreviewUrl || typeDraft.iconImage} alt="" className="w-4 h-4 object-contain" />
                              ) : typeDraft.iconEmoji ? (
                                <span>{typeDraft.iconEmoji}</span>
                              ) : null}
                              <span>{typeDraft.label || "Preview"}</span>
                            </div>
                          </div>
                        </div>
                        <div className="flex gap-2 justify-end pt-3 border-t border-slate-200">
                          <Button variant="outline" size="sm" onClick={() => { setEditingTypeId(null); setIconImagePreviewUrl(""); }}>Cancel</Button>
                          <Button
                            size="sm"
                            disabled={!typeDraft.label || updateSessionType.isPending}
                            onClick={() => updateSessionType.mutate({ id: type.id, data: { label: typeDraft.label, bgColor: typeDraft.bgColor, textColor: typeDraft.textColor, outlineColor: typeDraft.outlineColor, iconEmoji: typeDraft.iconEmoji, iconImage: typeDraft.iconImage } })}
                          >
                            {updateSessionType.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <><Save className="w-4 h-4 mr-1" />Save</>}
                          </Button>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
                {sessionTypes.length === 0 && (
                  <div className="text-center py-16 text-slate-400">
                    <Layers className="w-10 h-10 mx-auto mb-3 opacity-30" />
                    <p className="text-sm">No session types found.</p>
                  </div>
                )}
              </div>
            </div>
          </div>
        ) : adminView === "streams" ? (
          // --- Streams View ---
          <div className="flex-1 overflow-y-auto p-8 animate-in slide-in-from-right-4 duration-300">
            <div className="max-w-2xl mx-auto space-y-8">
              {/* Streams list */}
              <div>
                <div className="flex items-center justify-between mb-6">
                  <div>
                    <h2 className="text-2xl font-bold text-slate-900 tracking-tight">Streams</h2>
                    <p className="text-slate-500 mt-1">Define parallel tracks that group sessions in columns</p>
                  </div>
                </div>
                {/* Add new stream */}
                <div className="bg-white border border-slate-200 rounded-xl p-5 mb-4 shadow-sm">
                  <h3 className="font-semibold text-slate-800 mb-4 text-sm">Add Stream</h3>
                  <div className="flex items-end gap-3">
                    <div className="flex-1">
                      <label className="block text-xs font-medium text-slate-500 mb-1">Label</label>
                      <input
                        className="w-full border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
                        placeholder="e.g. Decision Forum"
                        value={streamsDraft.label}
                        onChange={e => setStreamsDraft(d => ({ ...d, label: e.target.value }))}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-500 mb-1">Colour</label>
                      <div className="flex items-center gap-2">
                        <input type="color" value={streamsDraft.color} onChange={e => setStreamsDraft(d => ({ ...d, color: e.target.value }))} className="w-9 h-9 rounded border border-slate-200 cursor-pointer p-0.5 bg-white" />
                        <span className="text-xs text-slate-400 font-mono">{streamsDraft.color}</span>
                      </div>
                    </div>
                    <Button
                      disabled={!streamsDraft.label.trim() || createStreamMut.isPending}
                      onClick={() => createStreamMut.mutate({ data: { label: streamsDraft.label.trim(), color: streamsDraft.color } })}
                      className="gap-1.5 flex-shrink-0"
                    >
                      <Plus className="w-4 h-4" />
                      Add
                    </Button>
                  </div>
                </div>
                {/* Streams list */}
                <div className="space-y-2">
                  {streams.length > 0 && (
                    <p className="text-xs text-slate-400 flex items-center gap-1">
                      <span>Drag to set column order on the agenda</span>
                      <span className="font-medium text-slate-500">(top = leftmost column)</span>
                    </p>
                  )}
                  <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleStreamDragEnd}>
                    <SortableContext items={streams.slice().sort((a, b) => a.sortOrder - b.sortOrder).map(s => s.id)} strategy={verticalListSortingStrategy}>
                      {streams.slice().sort((a, b) => a.sortOrder - b.sortOrder).map((stream) => (
                        <SortableStreamRow
                          key={stream.id}
                          stream={stream}
                          editingStreamId={editingStreamId}
                          editingStreamDraft={editingStreamDraft}
                          setEditingStreamId={setEditingStreamId}
                          setEditingStreamDraft={setEditingStreamDraft}
                          onSave={() => updateStreamMut.mutate({ streamId: stream.id, data: { label: editingStreamDraft.label.trim(), color: editingStreamDraft.color, bandBgColor: editingStreamDraft.bandBgColor, showCardHeaders: editingStreamDraft.showCardHeaders, showTrackHeading: editingStreamDraft.showTrackHeading, soloSessionAsPlenary: editingStreamDraft.soloSessionAsPlenary } })}
                          onDelete={() => { if (confirm(`Delete stream "${stream.label}"?`)) deleteStreamMut.mutate({ streamId: stream.id }); }}
                        />
                      ))}
                    </SortableContext>
                  </DndContext>
                  {streams.length === 0 && (
                    <div className="text-center py-12 text-slate-400 border-2 border-dashed border-slate-200 rounded-xl">
                      <Tag className="w-8 h-8 mx-auto mb-2 opacity-30" />
                      <p className="text-sm">No streams yet. Add one above.</p>
                    </div>
                  )}
                </div>
              </div>

              {/* Stream appearance settings */}
              <div>
                <h3 className="text-lg font-bold text-slate-900 mb-4">Appearance Settings</h3>
                <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-5">
                  <div>
                    <label className="block text-sm font-semibold text-slate-700 mb-2">Pill Radius</label>
                    <div className="flex gap-2">
                      {(["full", "lg", "md", "sm", "none"] as const).map(opt => (
                        <button key={opt} type="button"
                          onClick={() => setStreamSettingsDraft(d => ({ ...d, pillRadius: opt }))}
                          className={`flex-1 py-1.5 text-sm font-medium rounded-lg border transition-colors ${streamSettingsDraft.pillRadius === opt ? "bg-primary text-white border-primary" : "bg-white text-slate-600 border-slate-200 hover:border-slate-300"}`}>
                          {opt.charAt(0).toUpperCase() + opt.slice(1)}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <label className="block text-sm font-semibold text-slate-700 mb-2">Band Opacity: {streamSettingsDraft.bandOpacity}%</label>
                    <input type="range" min={5} max={20} step={1} value={streamSettingsDraft.bandOpacity} onChange={e => setStreamSettingsDraft(d => ({ ...d, bandOpacity: Number(e.target.value) }))} className="w-full" />
                  </div>
                  <div>
                    <label className="block text-sm font-semibold text-slate-700 mb-2">Column Gap: {streamSettingsDraft.columnGap}px</label>
                    <input type="range" min={8} max={20} step={2} value={streamSettingsDraft.columnGap} onChange={e => setStreamSettingsDraft(d => ({ ...d, columnGap: Number(e.target.value) }))} className="w-full" />
                  </div>
                  <div>
                    <label className="block text-sm font-semibold text-slate-700 mb-2">Band Background Color</label>
                    <p className="text-xs text-slate-500 mb-2">Sets a background behind all sessions in a stream. Supports transparency. Leave empty to use the automatic colour tint.</p>
                    <ColorPicker
                      label="Band colour"
                      value={streamSettingsDraft.bandBgColor}
                      onChange={v => setStreamSettingsDraft(d => ({ ...d, bandBgColor: v }))}
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-semibold text-slate-700 mb-2">Card Headers</label>
                    <p className="text-xs text-slate-500 mb-2">The coloured header strip above each session card showing time and room. Turn off for a plain, document-style look.</p>
                    <button
                      type="button"
                      onClick={() => setStreamSettingsDraft(d => ({ ...d, showCardHeaders: !d.showCardHeaders }))}
                      className={`px-4 py-2 text-sm font-medium rounded-lg border transition-colors ${streamSettingsDraft.showCardHeaders ? "bg-primary text-white border-primary" : "bg-white text-slate-600 border-slate-200 hover:border-slate-300"}`}
                    >
                      {streamSettingsDraft.showCardHeaders ? "Shown" : "Hidden"}
                    </button>
                  </div>
                  <div>
                    <label className="block text-sm font-semibold text-slate-700 mb-2">Track Headings</label>
                    <p className="text-xs text-slate-500 mb-2">The coloured pill labels above each stream column showing the track name. Hide to let the cards speak for themselves.</p>
                    <button
                      type="button"
                      onClick={() => setStreamSettingsDraft(d => ({ ...d, showTrackHeadings: !d.showTrackHeadings }))}
                      className={`px-4 py-2 text-sm font-medium rounded-lg border transition-colors ${streamSettingsDraft.showTrackHeadings ? "bg-primary text-white border-primary" : "bg-white text-slate-600 border-slate-200 hover:border-slate-300"}`}
                    >
                      {streamSettingsDraft.showTrackHeadings ? "Shown" : "Hidden"}
                    </button>
                  </div>
                  <div>
                    <label className="block text-sm font-semibold text-slate-700 mb-2">Solo Sessions as Plenary</label>
                    <p className="text-xs text-slate-500 mb-2">When a stream time slot has only one session (no parallel sessions), display it in the full-width plenary style instead of as a stream card.</p>
                    <button
                      type="button"
                      onClick={() => setStreamSettingsDraft(d => ({ ...d, soloSessionAsPlenary: !d.soloSessionAsPlenary }))}
                      className={`px-4 py-2 text-sm font-medium rounded-lg border transition-colors ${streamSettingsDraft.soloSessionAsPlenary ? "bg-primary text-white border-primary" : "bg-white text-slate-600 border-slate-200 hover:border-slate-300"}`}
                    >
                      {streamSettingsDraft.soloSessionAsPlenary ? "Enabled" : "Disabled"}
                    </button>
                  </div>
                  <div className="pt-2">
                    <Button
                      onClick={() => updateStreamSettingsMut.mutate({ data: { pillRadius: streamSettingsDraft.pillRadius, bandOpacity: streamSettingsDraft.bandOpacity, columnGap: streamSettingsDraft.columnGap, showCardHeaders: streamSettingsDraft.showCardHeaders, bandBgColor: streamSettingsDraft.bandBgColor, showTrackHeadings: streamSettingsDraft.showTrackHeadings, soloSessionAsPlenary: streamSettingsDraft.soloSessionAsPlenary } })}
                      disabled={updateStreamSettingsMut.isPending}
                      className="gap-2"
                    >
                      <Save className="w-4 h-4" />
                      {updateStreamSettingsMut.isPending ? "Saving…" : "Save Settings"}
                    </Button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        ) : (
          // --- Sessions View ---
          <div className="flex-1 overflow-y-auto p-8 animate-in fade-in duration-300">
            <div className="max-w-4xl mx-auto">
              {!activeDay ? (
                <div className="text-center py-32 bg-white rounded-2xl shadow-sm border border-slate-200 mt-10">
                  <Calendar className="w-12 h-12 text-slate-300 mx-auto mb-4" />
                  <h3 className="text-xl font-bold text-slate-900 mb-2">Welcome to Agenda Admin</h3>
                  <p className="text-slate-500 mb-6">Create a day in the sidebar to start adding sessions.</p>
                  <Button onClick={() => setEditingDay('new')}>Create First Day</Button>
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-between mb-8">
                    <div>
                      <h2 className="text-3xl font-extrabold text-slate-900 tracking-tight">{activeDay.label}</h2>
                      <p className="text-slate-500 font-medium mt-1">{activeDay.date}</p>
                    </div>
                    <Button onClick={() => setEditingSession({ dayId: activeDay.id })} className="gap-2 shadow-md shadow-primary/20">
                      <Plus className="w-4 h-4" /> Add Session
                    </Button>
                  </div>

                  <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6">
                    {activeSessions.length === 0 ? (
                      <div className="text-center py-16 border-2 border-dashed border-slate-200 rounded-xl">
                        <p className="text-slate-500 font-medium">No sessions scheduled for this day.</p>
                        <Button variant="link" onClick={() => setEditingSession({ dayId: activeDay.id })} className="mt-2 text-primary">
                          Add your first session
                        </Button>
                      </div>
                    ) : (
                      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragStart={handleDragStart} onDragEnd={handleDragEnd}>
                        <SortableContext items={activeSessions.map(s => s.id)} strategy={verticalListSortingStrategy}>
                          <div className="space-y-1">
                            {activeSessions.map((session) => (
                              <SortableSessionItem 
                                key={session.id} 
                                session={session} 
                                onEdit={() => { setStylingSession(null); setEditingSession({ dayId: activeDay.id, session }); }}
                                onDelete={() => confirm('Are you sure you want to delete this session?') && deleteSession.mutate({ sessionId: session.id })}
                                onManageSpeakers={() => setManagingSpeakersFor(session)}
                                onStyleSession={() => { setEditingSession(null); setStylingSession(session); }}
                                onImageSession={() => { setImagingSession(session); }}
                                onTagsSession={() => { setTaggingSession(session); }}
                              />
                            ))}
                          </div>
                        </SortableContext>
                        <DragOverlay dropAnimation={{ duration: 200, easing: 'ease' }}>
                          {activeSessionId != null ? (() => {
                            const s = activeSessions.find(s => s.id === activeSessionId);
                            if (!s) return null;
                            const hasAccent = !!s.boxColor;
                            const hasSpeakers = (s.speakers?.length ?? 0) > 0;
                            return (
                              <div className="bg-white border border-primary rounded-xl overflow-hidden shadow-2xl opacity-90 rotate-1 cursor-grabbing">
                                {hasAccent && <div className="h-1 w-full" style={{ backgroundColor: s.boxColor }} />}
                                <div className="flex items-start gap-3 p-4">
                                  <div className="p-1.5 text-primary flex-shrink-0">
                                    <GripVertical className="w-5 h-5" />
                                  </div>
                                  <div className="flex-1 min-w-0 space-y-1.5">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <span className="text-xs font-semibold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-md">
                                        {s.time} · {s.duration}
                                      </span>
                                      <span className="text-xs font-medium text-primary bg-primary/10 px-2 py-0.5 rounded-md capitalize">
                                        {s.type}
                                      </span>
                                      {s.room && (
                                        <span className="text-xs text-slate-500 bg-slate-50 border border-slate-200 px-2 py-0.5 rounded-md truncate max-w-[200px]">
                                          {s.room}
                                        </span>
                                      )}
                                    </div>
                                    <h4 className="font-bold text-slate-900 leading-snug">{s.title}</h4>
                                    {hasSpeakers && (
                                      <div className="flex -space-x-1.5">
                                        {s.speakers.slice(0, 5).map(sp => (
                                          <img
                                            key={sp.id}
                                            src={sp.photo || `https://api.dicebear.com/9.x/initials/svg?seed=${encodeURIComponent(sp.name)}&backgroundColor=E74F3E`}
                                            alt={sp.name}
                                            className="w-6 h-6 rounded-full border-2 border-white object-cover bg-slate-100"
                                          />
                                        ))}
                                      </div>
                                    )}
                                  </div>
                                </div>
                              </div>
                            );
                          })() : null}
                        </DragOverlay>
                      </DndContext>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        )}
      </main>

      {/* --- Speakers Side Drawer --- */}
      {managingSpeakersFor && (
        <>
          {/* Backdrop */}
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-40 animate-in fade-in duration-200"
            onClick={() => setManagingSpeakersFor(null)}
          />
          {/* Drawer panel */}
          <div className="fixed inset-y-0 right-0 w-full max-w-lg bg-white shadow-2xl z-50 flex flex-col animate-in slide-in-from-right duration-300">
            {/* Drawer header */}
            <div className="flex items-start justify-between px-6 py-5 border-b border-slate-100">
              <div>
                <h2 className="text-xl font-bold text-slate-900 tracking-tight">Manage Speakers</h2>
                <p className="text-slate-500 text-sm mt-0.5">
                  For session: <span className="font-semibold text-slate-700">{managingSpeakersFor.title}</span>
                </p>
              </div>
              <div className="flex items-center gap-2 ml-4 flex-shrink-0">
                <Button onClick={() => setEditingSpeaker({ sessionId: managingSpeakersFor.id })} className="gap-2">
                  <Plus className="w-4 h-4" /> Add Speaker
                </Button>
                <button
                  onClick={() => setManagingSpeakersFor(null)}
                  className="text-slate-400 hover:text-slate-600 transition-colors p-1"
                  aria-label="Close"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
            {/* Drawer body */}
            <div className="flex-1 overflow-y-auto p-6 space-y-4">
              {managingSpeakersFor.speakers?.length === 0 ? (
                <div className="text-center py-12 bg-slate-50 rounded-xl border border-dashed border-slate-200">
                  <Users className="w-8 h-8 text-slate-400 mx-auto mb-3" />
                  <p className="text-slate-500 font-medium">No speakers added yet.</p>
                </div>
              ) : (
                managingSpeakersFor.speakers?.map(speaker => (
                  <div key={speaker.id} className="flex items-start gap-4 p-4 rounded-xl border border-slate-100 bg-slate-50/50 hover:bg-white transition-colors group">
                    <img
                      src={speaker.photo || "https://api.dicebear.com/9.x/avataaars/svg?seed=placeholder"}
                      alt={speaker.name}
                      className="w-12 h-12 rounded-full object-cover border border-slate-200 flex-shrink-0"
                    />
                    <div className="flex-1 min-w-0">
                      <h4 className="font-bold text-slate-900">{speaker.name}</h4>
                      <p className="text-sm text-slate-500">{speaker.jobTitle} · {speaker.company}</p>
                      {speaker.bio && <p className="text-sm text-slate-600 mt-2 line-clamp-2">{speaker.bio}</p>}
                    </div>
                    <div className="flex items-center opacity-0 group-hover:opacity-100 transition-opacity">
                      <Button variant="ghost" size="icon" onClick={() => setEditingSpeaker({ sessionId: managingSpeakersFor.id, speaker })} className="text-slate-400 hover:text-primary">
                        <Edit2 className="w-4 h-4" />
                      </Button>
                      <Button variant="ghost" size="icon" onClick={() => confirm('Delete speaker?') && deleteSpeaker.mutate({ speakerId: speaker.id })} className="text-slate-400 hover:text-destructive">
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </>
      )}

      {/* --- Overlays (Modals & Sheets) --- */}
      
      {/* Day Form */}
      {editingDay && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden animate-in zoom-in-95 duration-200">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">{editingDay === 'new' ? 'Create Day' : 'Edit Day'}</h3>
              <button onClick={() => setEditingDay(null)} className="text-slate-400 hover:text-slate-600"><X className="w-5 h-5" /></button>
            </div>
            <form 
              onSubmit={(e) => {
                e.preventDefault();
                const fd = new FormData(e.currentTarget);
                const data = { date: fd.get('date') as string, label: fd.get('label') as string };
                if (editingDay === 'new') createDay.mutate({ data });
                else updateDay.mutate({ dayId: editingDay.id, data });
              }}
              className="p-6 space-y-4"
            >
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1.5">Label</label>
                <input name="label" defaultValue={editingDay !== 'new' ? editingDay.label : ''} required placeholder="e.g., Day 1 — Monday, June 15" className="w-full px-4 py-2.5 rounded-xl border border-slate-300 focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none transition-all" />
              </div>
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1.5">Date</label>
                <input name="date" type="date" defaultValue={editingDay !== 'new' ? editingDay.date : ''} required className="w-full px-4 py-2.5 rounded-xl border border-slate-300 focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none transition-all" />
              </div>
              <div className="pt-4 flex items-center justify-between">
                {editingDay !== 'new' ? (
                  <Button type="button" variant="destructive" onClick={() => { if(confirm('Delete entire day and all sessions?')) { deleteDay.mutate({ dayId: editingDay.id }); setEditingDay(null); }}}>Delete Day</Button>
                ) : <div />}
                <div className="flex gap-3">
                  <Button type="button" variant="outline" onClick={() => setEditingDay(null)}>Cancel</Button>
                  <Button type="submit" disabled={createDay.isPending || updateDay.isPending}>
                    {createDay.isPending || updateDay.isPending ? 'Saving...' : 'Save Day'}
                  </Button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Session Form (Slide-out Sheet style) */}
      {editingSession && (
        <>
          <div className="fixed inset-0 bg-slate-900/20 backdrop-blur-sm z-40 animate-in fade-in" onClick={() => setEditingSession(null)} />
          <div className="fixed inset-y-0 right-0 w-full max-w-md bg-white shadow-2xl z-50 flex flex-col border-l border-slate-200 animate-in slide-in-from-right duration-300">
            <div className="px-6 py-5 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
              <h3 className="text-xl font-bold text-slate-900">{editingSession.session ? 'Edit Session' : 'New Session'}</h3>
              <button onClick={() => setEditingSession(null)} className="p-2 bg-white rounded-full text-slate-400 shadow-sm hover:text-slate-600 border border-slate-200"><X className="w-4 h-4" /></button>
            </div>
            
            <div className="flex-1 overflow-y-auto p-6">
              <form 
                id="session-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  const fd = new FormData(e.currentTarget);
                  const description = (() => { const intro = descriptionIntro.trim(); const bullets = descriptionBullets.split("\n").map(b => b.trim()).filter(Boolean).map(b => `• ${b}`); return intro ? [intro, ...bullets].join(" | ") : bullets.join(" | "); })();
                  if (!editingSession.session) {
                    const data: CreateSessionInput = {
                      title: fd.get('title') as string,
                      time: fd.get('time') as string,
                      duration: fd.get('duration') as string,
                      type: fd.get('type') as SessionType,
                      room: fd.get('room') as string,
                      description,
                      tags: [],
                    };
                    createSession.mutate({ dayId: editingSession.dayId, data });
                  } else {
                    const patch: PatchSessionInput = {
                      title: fd.get('title') as string,
                      time: fd.get('time') as string,
                      duration: fd.get('duration') as string,
                      type: fd.get('type') as string,
                      room: fd.get('room') as string,
                      description,
                    };
                    patchSessionMutation.mutate({ sessionId: editingSession.session.id, data: patch }, {
                      onSuccess: () => {
                        queryClient.invalidateQueries({ queryKey: ['/api/days'] });
                        setEditingSession(null);
                      },
                    });
                  }
                }}
                className="space-y-5"
              >
                <div>
                  <label className="block text-sm font-semibold text-slate-700 mb-1.5">Session Title</label>
                  <input name="title" defaultValue={editingSession.session?.title} required className="w-full px-4 py-2.5 rounded-xl border border-slate-300 focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none transition-all" />
                </div>
                
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-semibold text-slate-700 mb-1.5">Time</label>
                    <input name="time" placeholder="e.g. 9:00 AM" defaultValue={editingSession.session?.time} required className="w-full px-4 py-2.5 rounded-xl border border-slate-300 focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none transition-all" />
                  </div>
                  <div>
                    <label className="block text-sm font-semibold text-slate-700 mb-1.5">Duration</label>
                    <input name="duration" placeholder="e.g. 45 min" defaultValue={editingSession.session?.duration} required className="w-full px-4 py-2.5 rounded-xl border border-slate-300 focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none transition-all" />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-semibold text-slate-700 mb-1.5">Type</label>
                    <select name="type" defaultValue={editingSession.session?.type || 'talk'} className="w-full px-4 py-2.5 rounded-xl border border-slate-300 focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none transition-all bg-white">
                      {sessionTypes.slice().sort((a, b) => a.sortOrder - b.sortOrder).map((t: SessionTypeConfig) => (
                        <option key={t.id} value={t.id}>{t.iconEmoji ? `${t.iconEmoji} ` : ""}{t.label}</option>
                      ))}
                      {sessionTypes.length === 0 && (
                        <>
                          <option value="keynote">Keynote</option>
                          <option value="talk">Talk</option>
                          <option value="workshop">Workshop</option>
                          <option value="panel">Panel</option>
                          <option value="break">Break</option>
                          <option value="networking">Networking</option>
                        </>
                      )}
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-semibold text-slate-700 mb-1.5">Room</label>
                    <input name="room" defaultValue={editingSession.session?.room} className="w-full px-4 py-2.5 rounded-xl border border-slate-300 focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none transition-all" />
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-semibold text-slate-700 mb-1.5">Description</label>
                  <textarea
                    rows={3}
                    placeholder="Intro text shown above bullet points (optional)"
                    value={descriptionIntro}
                    onChange={e => setDescriptionIntro(e.target.value)}
                    className="w-full px-4 py-3 rounded-xl border border-slate-300 focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none transition-all resize-none"
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-slate-700 mb-1.5">Bullet Points <span className="font-normal text-slate-400">(one per line)</span></label>
                  <textarea
                    rows={4}
                    placeholder={"First bullet point\nSecond bullet point\nThird bullet point"}
                    value={descriptionBullets}
                    onChange={e => setDescriptionBullets(e.target.value)}
                    className="w-full px-4 py-3 rounded-xl border border-slate-300 focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none transition-all resize-none"
                  />
                </div>

              </form>
            </div>
            
            <div className="p-5 border-t border-slate-200 bg-slate-50 flex gap-3 justify-end">
              <Button type="button" variant="outline" onClick={() => setEditingSession(null)}>Cancel</Button>
              <Button type="submit" form="session-form" disabled={createSession.isPending || patchSessionMutation.isPending} className="gap-2">
                <Save className="w-4 h-4" />
                {createSession.isPending || patchSessionMutation.isPending ? 'Saving...' : 'Save Session'}
              </Button>
            </div>
          </div>
        </>
      )}

      {/* Style Sheet (Slide-out) */}
      {stylingSession && (
        <>
          <div className="fixed inset-0 bg-slate-900/20 backdrop-blur-sm z-40 animate-in fade-in" onClick={() => setStylingSession(null)} />
          <div className="fixed inset-y-0 right-0 w-full max-w-md bg-white shadow-2xl z-50 flex flex-col border-l border-slate-200 animate-in slide-in-from-right duration-300">
            <div className="px-6 py-5 border-b border-slate-100 flex items-center justify-between bg-violet-50/60">
              <div>
                <h3 className="text-xl font-bold text-slate-900">Display &amp; Style</h3>
                <p className="text-sm text-slate-500 truncate max-w-[280px] mt-0.5">{stylingSession.title}</p>
              </div>
              <button onClick={() => setStylingSession(null)} className="p-2 bg-white rounded-full text-slate-400 shadow-sm hover:text-slate-600 border border-slate-200"><X className="w-4 h-4" /></button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-5">
              {/* Live Card Preview */}
              <div className="border border-slate-200 rounded-xl overflow-hidden bg-white">
                <div className="px-4 py-2.5 bg-slate-50/80 border-b border-slate-100 flex items-center justify-between">
                  <p className="text-xs font-bold text-slate-500 uppercase tracking-wider">Card Preview</p>
                  <span className="text-xs text-emerald-500 font-medium">Live</span>
                </div>
                <div className="p-4">
                  <div
                    className="rounded shadow-sm overflow-hidden"
                    style={{
                      backgroundColor: styleCardBg || "#ffffff",
                      outline: styleAccentStyle === "border"
                        ? `2px solid ${styleBoxColor || "#e7e5e4"}`
                        : "1px solid #e7e5e4",
                    }}
                  >
                    {styleAccentStyle === "strip" && (
                      <div style={{ height: "5px", backgroundColor: styleBoxColor || "#cbd5e1" }} />
                    )}
                    <div className="px-4 py-3 space-y-1">
                      <div className="flex items-baseline justify-between gap-2">
                        {styleShowTime && (
                          <span className="text-sm font-semibold" style={{ color: styleTextColor || "#292524" }}>
                            {stylingSession.time}
                          </span>
                        )}
                        {styleShowRoom && stylingSession.room && (
                          <span className="text-xs truncate" style={{ color: styleTextColor || "#78716c" }}>
                            {stylingSession.room}
                          </span>
                        )}
                      </div>
                      {styleShowTitle && (
                        <p className="text-sm font-semibold leading-snug" style={{ color: styleTitleColor || "#1c1917" }}>
                          {stylingSession.title}
                        </p>
                      )}
                      {styleShowDescription && stylingSession.description && (
                        <p className="text-xs leading-relaxed line-clamp-2" style={{ color: styleTextColor || "#78716c" }}>
                          {stylingSession.description}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Visibility toggles */}
              <div className="border border-slate-200 rounded-xl p-4 space-y-3 bg-slate-50/60">
                <p className="text-sm font-bold text-slate-700">Visibility</p>
                <div className="grid grid-cols-2 gap-x-6 gap-y-3">
                  {([
                    ["Show Time",        styleShowTime,        setStyleShowTime],
                    ["Show Duration",    styleShowDuration,    setStyleShowDuration],
                    ["Show Type",        styleShowType,        setStyleShowType],
                    ["Show Title",       styleShowTitle,       setStyleShowTitle],
                    ["Show Room",        styleShowRoom,        setStyleShowRoom],
                    ["Show Tags",        styleShowTags,        setStyleShowTags],
                    ["Show Speakers",    styleShowSpeakers,    setStyleShowSpeakers],
                    ["Show Description", styleShowDescription, setStyleShowDescription],
                    ["Show Bullets",     styleShowBullets,     setStyleShowBullets],
                    ["Show Header Title", styleShowHeaderTitle,  setStyleShowHeaderTitle],
                  ] as [string, boolean, React.Dispatch<React.SetStateAction<boolean>>][]).map(([label, val, setter]) => (
                    <label key={label} className="flex items-center gap-2 cursor-pointer select-none">
                      <button
                        type="button"
                        role="switch"
                        aria-checked={val}
                        onClick={() => setter(v => !v)}
                        className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors flex-shrink-0 ${val ? "bg-primary" : "bg-slate-300"}`}
                      >
                        <span className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${val ? "translate-x-4.5" : "translate-x-0.5"}`} />
                      </button>
                      <span className="text-sm text-slate-600">{label}</span>
                    </label>
                  ))}
                </div>
              </div>

              {/* Header */}
              <div className="border border-slate-200 rounded-xl p-4 space-y-4 bg-slate-50/60">
                <p className="text-sm font-bold text-slate-700">Header</p>
                {streams.length > 0 && (
                  <div>
                    <label className="block text-sm font-semibold text-slate-700 mb-1.5">Assign to Stream</label>
                    <select
                      value={styleSelectedStreamId ?? ""}
                      onChange={e => {
                        const id = e.target.value;
                        setStyleSelectedStreamId(id ? Number(id) : null);
                        if (id) {
                          const s = streams.find(s => String(s.id) === id);
                          if (s) { setStyleSubTrackLabel(s.label); setStyleBoxColor(s.color); }
                        } else {
                          // Restore the session's original custom values when deselecting a stream
                          setStyleSubTrackLabel(stylingSession?.subTrackLabel ?? "");
                          setStyleBoxColor(stylingSession?.boxColor ?? "");
                        }
                      }}
                      className="w-full px-4 py-2.5 rounded-xl border border-slate-300 focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none transition-all bg-white text-sm"
                    >
                      <option value="">— None (custom) —</option>
                      {streams.map(s => (
                        <option key={s.id} value={String(s.id)}>{s.label}</option>
                      ))}
                    </select>
                    <HintRow>Selecting a stream sets the sub-track label and accent colour automatically.</HintRow>
                  </div>
                )}
                <div>
                  <label className="block text-sm font-semibold text-slate-700 mb-1.5">Sub-track Label</label>
                  <input
                    type="text"
                    value={styleSubTrackLabel}
                    onChange={e => { setStyleSubTrackLabel(e.target.value); setStyleSelectedStreamId(null); }}
                    placeholder="e.g. Strategy, Decisions and Influence"
                    className="w-full px-4 py-2.5 rounded-xl border border-slate-300 focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none transition-all text-sm"
                  />
                  <HintRow>Shown in the card header instead of room name when set.</HintRow>
                </div>
                <div>
                  <label className="block text-sm font-semibold text-slate-700 mb-1.5">Header Title</label>
                  <textarea
                    rows={2}
                    value={styleHeaderTitle}
                    onChange={e => setStyleHeaderTitle(e.target.value)}
                    placeholder="e.g. AI & Data Track"
                    className="w-full px-4 py-2.5 rounded-xl border border-slate-300 focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none transition-all text-sm resize-none"
                  />
                  <HintRow>Displayed to the right of the time in the card header, replacing the room or stream label.</HintRow>
                </div>
              </div>

              {/* Colours */}
              <div className="border border-slate-200 rounded-xl p-4 space-y-4 bg-slate-50/60">
                <p className="text-sm font-bold text-slate-700">Colours</p>
                <div>
                  <label className="block text-sm font-semibold text-slate-700 mb-1.5">Accent Style</label>
                  <div className="flex rounded-xl border border-slate-200 overflow-hidden">
                    {(["border", "strip"] as const).map((opt) => (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => setStyleAccentStyle(opt)}
                        className={`flex-1 py-2 text-sm font-medium transition-colors ${styleAccentStyle === opt ? "bg-primary text-white" : "bg-white text-slate-600 hover:bg-slate-50"}`}
                      >
                        {opt === "border" ? "Card Border" : "Header Strip"}
                      </button>
                    ))}
                  </div>
                  <HintRow>How the accent colour is shown on the card.</HintRow>
                </div>
                <ColorPicker label="Card Background" value={styleCardBg} onChange={setStyleCardBg} />
                <ColorPicker label="Title Text Color" value={styleTitleColor} onChange={setStyleTitleColor} />
                <ColorPicker label="Secondary Text Color" value={styleTextColor} onChange={setStyleTextColor} />
                <ColorPicker label="Accent Color" value={styleBoxColor} onChange={setStyleBoxColor} />
                <ColorPicker label="Timeline Dot Color" value={styleDotColor} onChange={setStyleDotColor} />
                <ColorPicker label="Bullet Point Color" value={styleBulletColor} onChange={setStyleBulletColor} />
              </div>

              {/* Hint: use Image button for session image */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/60 px-4 py-3 flex items-center gap-3">
                <ImageIcon className="w-5 h-5 text-slate-400 flex-shrink-0" />
                <p className="text-sm text-slate-500">Session image settings are in the <strong className="text-slate-700">Image</strong> panel (button next to Style).</p>
              </div>
              {/* Hint: use Tags button for tag styles */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/60 px-4 py-3 flex items-center gap-3">
                <Tag className="w-5 h-5 text-slate-400 flex-shrink-0" />
                <p className="text-sm text-slate-500">Tag entry and tag styles are in the <strong className="text-slate-700">Tags</strong> panel (button next to Style).</p>
              </div>
            </div>

            <div className="p-5 border-t border-slate-200 bg-slate-50 flex gap-3 justify-end">
              <Button type="button" variant="outline" onClick={() => setStylingSession(null)}>Cancel</Button>
              <Button
                type="button"
                disabled={patchSessionMutation.isPending}
                className="gap-2"
                onClick={() => {
                  patchSessionMutation.mutate({
                    sessionId: stylingSession.id,
                    data: {
                      showTime: styleShowTime,
                      showDuration: styleShowDuration,
                      showType: styleShowType,
                      showTitle: styleShowTitle,
                      showRoom: styleShowRoom,
                      showTags: styleShowTags,
                      showSpeakers: styleShowSpeakers,
                      showDescription: styleShowDescription,
                      showBullets: styleShowBullets,
                      boxColor: styleBoxColor,
                      dotColor: styleDotColor,
                      subTrackLabel: styleSubTrackLabel,
                      cardBg: styleCardBg,
                      titleColor: styleTitleColor,
                      textColor: styleTextColor,
                      bulletColor: styleBulletColor,
                      headerTitle: styleHeaderTitle,
                      showHeaderTitle: styleShowHeaderTitle,
                      accentStyle: styleAccentStyle,
                    }
                  }, {
                    onSuccess: () => {
                      queryClient.invalidateQueries({ queryKey: ['/api/days'] });
                      setStylingSession(null);
                    }
                  });
                }}
              >
                <Save className="w-4 h-4" />
                {patchSessionMutation.isPending ? 'Saving...' : 'Save Style'}
              </Button>
            </div>
          </div>
        </>
      )}

      {/* Image Panel */}
      {imagingSession && (
        <>
          <div className="fixed inset-0 bg-slate-900/20 backdrop-blur-sm z-40 animate-in fade-in" onClick={() => setImagingSession(null)} />
          <div className="fixed inset-y-0 right-0 w-full max-w-md bg-white shadow-2xl z-50 flex flex-col border-l border-slate-200 animate-in slide-in-from-right duration-300">
            <div className="px-6 py-5 border-b border-slate-100 flex items-center justify-between bg-blue-50/60">
              <div>
                <h3 className="text-xl font-bold text-slate-900">Session Image</h3>
                <p className="text-sm text-slate-500 truncate max-w-[280px] mt-0.5">{imagingSession.title}</p>
              </div>
              <button onClick={() => setImagingSession(null)} className="p-2 bg-white rounded-full text-slate-400 shadow-sm hover:text-slate-600 border border-slate-200"><X className="w-4 h-4" /></button>
            </div>
            <div className="flex-1 overflow-y-auto p-6 space-y-5">
              <SessionImageUploader
                value={imgImage}
                onChange={setImgImage}
                focalX={imgFocalX}
                focalY={imgFocalY}
                onFocalChange={(x, y) => { setImgFocalX(x); setImgFocalY(y); }}
              />
              {imgImage && (
                <>
                  <div>
                    <label className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-2 block">Size</label>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(["small", "medium", "large", "extraLarge", "strip", "banner"] as const).map(opt => (
                        <button key={opt} type="button" onClick={() => {
                          setImgSize(opt);
                          const sizeBleedMap: Record<string, "narrow" | "medium" | "wide" | "full"> = {
                            small: "narrow",
                            medium: "medium",
                            large: "wide",
                            extraLarge: "full",
                          };
                          if (sizeBleedMap[opt]) setImgBleedWidth(sizeBleedMap[opt]);
                        }}
                          className={`py-1.5 px-2 rounded-lg text-xs font-medium border transition-colors ${imgSize === opt ? "bg-primary text-white border-primary" : "bg-white text-slate-600 border-slate-200 hover:border-slate-300"}`}>
                          {opt === "extraLarge" ? "XL" : opt.charAt(0).toUpperCase() + opt.slice(1)}
                        </button>
                      ))}
                    </div>
                    <HintRow>{imgSize === "banner" ? "Full-width banner (16:9 or square)" : imgSize === "strip" ? "Full-width strip at 120px height" : `Right-side bleed image — ${imgSize === "small" ? "25%" : imgSize === "medium" ? "35%" : imgSize === "large" ? "45%" : "55%"} of card width (fine-tune with Bleed Width below)`}</HintRow>
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-2 block">Shape</label>
                    <div className="flex gap-2">
                      <button type="button" onClick={() => setImgFormat("landscape")} className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-medium border transition-colors ${imgFormat === "landscape" ? "bg-primary text-white border-primary" : "bg-white text-slate-600 border-slate-200 hover:border-slate-300"}`}>Landscape (16:9)</button>
                      <button type="button" onClick={() => setImgFormat("square")} className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-medium border transition-colors ${imgFormat === "square" ? "bg-primary text-white border-primary" : "bg-white text-slate-600 border-slate-200 hover:border-slate-300"}`}>Square (1:1)</button>
                    </div>
                    <HintRow>{imgFormat === "landscape" ? "Rectangular frame — suits wide scene or landscape shots" : "Equal width and height — great for portraits or logos"}</HintRow>
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-2 block">Fit</label>
                    <div className="flex gap-2">
                      <button type="button" onClick={() => setImgFit("cover")} className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-medium border transition-colors ${imgFit === "cover" ? "bg-primary text-white border-primary" : "bg-white text-slate-600 border-slate-200 hover:border-slate-300"}`}>Cover (crop)</button>
                      <button type="button" onClick={() => setImgFit("contain")} className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-medium border transition-colors ${imgFit === "contain" ? "bg-primary text-white border-primary" : "bg-white text-slate-600 border-slate-200 hover:border-slate-300"}`}>Contain (full)</button>
                    </div>
                    <HintRow>{imgFit === "cover" ? "Image fills the frame — edges may be cropped based on focal point" : "Full image always visible — may show empty space around it"}</HintRow>
                  </div>
                  {imgSize !== "banner" && imgSize !== "strip" && (
                    <>
                      <div>
                        <label className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-2 block">Bleed Width</label>
                        <div className="flex gap-2">
                          {(["narrow", "medium", "wide", "full"] as const).map(opt => (
                            <button key={opt} type="button" onClick={() => setImgBleedWidth(opt)}
                              className={`flex-1 py-1.5 px-2 rounded-lg text-xs font-medium border transition-colors ${imgBleedWidth === opt ? "bg-primary text-white border-primary" : "bg-white text-slate-600 border-slate-200 hover:border-slate-300"}`}>
                              {opt.charAt(0).toUpperCase() + opt.slice(1)}
                            </button>
                          ))}
                        </div>
                        <HintRow>{imgBleedWidth === "narrow" ? "25% of card width" : imgBleedWidth === "medium" ? "35% of card width" : imgBleedWidth === "wide" ? "45% of card width" : "55% of card width"}</HintRow>
                      </div>
                      <div>
                        <label className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-2 block">Fade Intensity</label>
                        <div className="flex gap-2">
                          {(["soft", "medium", "sharp"] as const).map(opt => (
                            <button key={opt} type="button" onClick={() => setImgBleedGradient(opt)}
                              className={`flex-1 py-1.5 px-2 rounded-lg text-xs font-medium border transition-colors ${imgBleedGradient === opt ? "bg-primary text-white border-primary" : "bg-white text-slate-600 border-slate-200 hover:border-slate-300"}`}>
                              {opt.charAt(0).toUpperCase() + opt.slice(1)}
                            </button>
                          ))}
                        </div>
                        <HintRow>{imgBleedGradient === "soft" ? "Image fades in gradually — bleeds further across the card" : imgBleedGradient === "sharp" ? "Image appears quickly — stays close to the right edge" : "Balanced fade from transparent to opaque"}</HintRow>
                      </div>
                      <div>
                        <label className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-2 block">Preview</label>
                        <div className="relative rounded-xl overflow-hidden border border-slate-200 bg-slate-50" style={{ height: "80px" }}>
                          <div
                            style={{
                              position: "absolute",
                              right: 0,
                              top: 0,
                              bottom: 0,
                              width: imgBleedWidth === "narrow" ? "25%" : imgBleedWidth === "wide" ? "45%" : imgBleedWidth === "full" ? "55%" : "35%",
                              pointerEvents: "none",
                              ...(() => {
                                const w = imgBleedWidth;
                                const [s1, s2] =
                                  w === "narrow" ? [10, 45] :
                                  w === "wide"   ? [22, 68] :
                                  w === "full"   ? [25, 72] :
                                                   [18, 62];
                                const midAlpha =
                                  imgBleedGradient === "soft"  ? 0.53 :
                                  imgBleedGradient === "sharp" ? 0.06 :
                                                                  0.13;
                                const mask = `linear-gradient(to right, transparent 0%, rgba(0,0,0,${midAlpha}) ${s1}%, black ${s2}%)`;
                                return { maskImage: mask, WebkitMaskImage: mask };
                              })(),
                            }}
                          >
                            <img
                              src={imgImage}
                              alt=""
                              style={{
                                width: "100%",
                                height: "100%",
                                objectFit: imgFit === "contain" ? "contain" : "cover",
                                objectPosition: `${imgFocalX ?? 50}% ${imgFocalY ?? 50}%`,
                                display: "block",
                              }}
                            />
                          </div>
                          <div className="absolute inset-0 p-3 flex flex-col justify-center gap-1.5" style={{ zIndex: 1 }}>
                            <div className="h-2.5 rounded bg-slate-300/80" style={{ width: "58%" }} />
                            <div className="h-2 rounded bg-slate-200/80" style={{ width: "38%" }} />
                            <div className="h-2 rounded bg-slate-200/80" style={{ width: "46%" }} />
                          </div>
                        </div>
                      </div>
                    </>
                  )}
                </>
              )}
            </div>
            <div className="p-5 border-t border-slate-200 bg-slate-50 flex gap-3">
              {imgImage && (
                <Button
                  type="button"
                  variant="outline"
                  className="gap-2 text-red-600 border-red-200 hover:bg-red-50 hover:border-red-300 hover:text-red-700"
                  disabled={patchSessionMutation.isPending}
                  onClick={() => {
                    // Only clear the image URL; presentation fields (size, fit, focal, etc.)
                    // are intentionally left intact so they're available when a new image is uploaded.
                    patchSessionMutation.mutate({
                      sessionId: imagingSession.id,
                      data: { sessionImage: "" },
                    }, {
                      onSuccess: () => {
                        queryClient.invalidateQueries({ queryKey: ['/api/days'] });
                        setImgImage("");
                        setImagingSession(null);
                        toast({ title: "Image removed", description: "Session image has been removed." });
                      },
                      onError: () => {
                        toast({ title: "Remove failed", description: "Could not remove image. Please try again.", variant: "destructive" });
                      },
                    });
                  }}
                >
                  <Trash2 className="w-4 h-4" />
                  Remove image
                </Button>
              )}
              <div className="flex gap-3 ml-auto">
              <Button type="button" variant="outline" onClick={() => setImagingSession(null)}>Cancel</Button>
              <Button
                type="button"
                disabled={patchSessionMutation.isPending}
                className="gap-2"
                onClick={() => {
                  patchSessionMutation.mutate({
                    sessionId: imagingSession.id,
                    data: {
                      sessionImage: imgImage,
                      sessionImageFormat: imgFormat,
                      sessionImageSize: imgSize,
                      sessionImageFit: imgFit,
                      sessionImageBleedWidth: imgBleedWidth,
                      sessionImageBleedGradient: imgBleedGradient,
                      sessionImageFocalX: imgFocalX,
                      sessionImageFocalY: imgFocalY,
                    }
                  }, {
                    onSuccess: () => {
                      queryClient.invalidateQueries({ queryKey: ['/api/days'] });
                      setImagingSession(null);
                      toast({ title: "Image saved", description: "Session image updated successfully." });
                    },
                    onError: () => {
                      toast({ title: "Save failed", description: "Could not save image. Please try again.", variant: "destructive" });
                    },
                  });
                }}
              >
                <Save className="w-4 h-4" />
                {patchSessionMutation.isPending ? 'Saving...' : 'Save Image'}
              </Button>
              </div>
            </div>
          </div>
        </>
      )}

      {/* Tags Panel */}
      {taggingSession && (
        <>
          <div className="fixed inset-0 bg-slate-900/20 backdrop-blur-sm z-40 animate-in fade-in" onClick={() => setTaggingSession(null)} />
          <div className="fixed inset-y-0 right-0 w-full max-w-md bg-white shadow-2xl z-50 flex flex-col border-l border-slate-200 animate-in slide-in-from-right duration-300">
            <div className="px-6 py-5 border-b border-slate-100 flex items-center justify-between bg-amber-50/60">
              <div>
                <h3 className="text-xl font-bold text-slate-900">Tags</h3>
                <p className="text-sm text-slate-500 truncate max-w-[280px] mt-0.5">{taggingSession.title}</p>
              </div>
              <button onClick={() => setTaggingSession(null)} className="p-2 bg-white rounded-full text-slate-400 shadow-sm hover:text-slate-600 border border-slate-200"><X className="w-4 h-4" /></button>
            </div>
            <div className="flex-1 overflow-y-auto p-6 space-y-5">
              {/* Tag chips */}
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-2">Tags</label>
                <div className="flex flex-wrap gap-2 mb-3 min-h-[2rem]">
                  {tagsInput.map(tag => (
                    <span key={tag} className="inline-flex items-center gap-1 bg-slate-100 text-slate-700 text-sm px-3 py-1 rounded-full border border-slate-200">
                      {tag}
                      <button type="button" onClick={() => { setTagsInput(t => t.filter(x => x !== tag)); setTagsTagStyles(ts => ts.filter(s => s.tag !== tag)); }} className="ml-1 text-slate-400 hover:text-red-500 transition-colors"><X className="w-3 h-3" /></button>
                    </span>
                  ))}
                </div>
                <div className="flex gap-2">
                  <input
                    value={tagsNewTag}
                    onChange={e => setTagsNewTag(e.target.value)}
                    onKeyDown={e => {
                      if ((e.key === "Enter" || e.key === ",") && tagsNewTag.trim()) {
                        e.preventDefault();
                        const t = tagsNewTag.trim().replace(/,/g, "");
                        if (!tagsInput.includes(t)) {
                          setTagsInput(prev => [...prev, t]);
                          setTagsTagStyles(prev => [...prev, { tag: t, textColor: "", bgColor: "", borderColor: "", image: "" }]);
                        }
                        setTagsNewTag("");
                      }
                    }}
                    placeholder="Type a tag and press Enter"
                    className="flex-1 px-4 py-2 rounded-xl border border-slate-300 focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none text-sm"
                  />
                  <Button type="button" size="sm" variant="outline" onClick={() => {
                    const t = tagsNewTag.trim().replace(/,/g, "");
                    if (t && !tagsInput.includes(t)) {
                      setTagsInput(prev => [...prev, t]);
                      setTagsTagStyles(prev => [...prev, { tag: t, textColor: "", bgColor: "", borderColor: "", image: "" }]);
                    }
                    setTagsNewTag("");
                  }}>Add</Button>
                </div>
                <HintRow>Press Enter or comma to add a tag. Click × to remove.</HintRow>
              </div>
              {/* Tag styles */}
              {tagsInput.length > 0 && (
                <div className="space-y-4">
                  <p className="text-sm font-bold text-slate-700">Tag Styles</p>
                  {tagsTagStyles.filter(ts => tagsInput.includes(ts.tag)).map((ts) => (
                    <div key={ts.tag} className="space-y-2.5 border border-slate-100 rounded-xl p-3 bg-slate-50">
                      <p className="text-xs font-semibold text-slate-600 uppercase tracking-wide">{ts.tag}</p>
                      <div className="grid grid-cols-3 gap-3">
                        <ColorPicker label="Text" value={ts.textColor} onChange={val => setTagsTagStyles(prev => prev.map(s => s.tag === ts.tag ? { ...s, textColor: val } : s))} />
                        <ColorPicker label="Background" value={ts.bgColor} onChange={val => setTagsTagStyles(prev => prev.map(s => s.tag === ts.tag ? { ...s, bgColor: val } : s))} />
                        <ColorPicker label="Border" value={ts.borderColor} onChange={val => setTagsTagStyles(prev => prev.map(s => s.tag === ts.tag ? { ...s, borderColor: val } : s))} />
                      </div>
                      <div>
                        <p className="text-xs font-semibold text-slate-500 mb-1.5">Icon / Image</p>
                        <TagIconUploader value={ts.image} onChange={val => setTagsTagStyles(prev => prev.map(s => s.tag === ts.tag ? { ...s, image: val } : s))} />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div className="p-5 border-t border-slate-200 bg-slate-50 flex gap-3 justify-end">
              <Button type="button" variant="outline" onClick={() => setTaggingSession(null)}>Cancel</Button>
              <Button
                type="button"
                disabled={patchSessionMutation.isPending}
                className="gap-2"
                onClick={() => {
                  patchSessionMutation.mutate({
                    sessionId: taggingSession.id,
                    data: {
                      tags: tagsInput,
                      tagStyles: tagsTagStyles.filter(ts => ts.textColor || ts.bgColor || ts.borderColor || ts.image),
                    }
                  }, {
                    onSuccess: () => {
                      queryClient.invalidateQueries({ queryKey: ['/api/days'] });
                      setTaggingSession(null);
                      toast({ title: "Tags saved", description: "Session tags updated successfully." });
                    },
                    onError: () => {
                      toast({ title: "Save failed", description: "Could not save tags. Please try again.", variant: "destructive" });
                    },
                  });
                }}
              >
                <Save className="w-4 h-4" />
                {patchSessionMutation.isPending ? 'Saving...' : 'Save Tags'}
              </Button>
            </div>
          </div>
        </>
      )}

      {/* Speaker Form */}
      {editingSpeaker && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-[60] flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-xl overflow-hidden animate-in zoom-in-95 duration-200">
            <div className="px-6 py-5 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-xl font-bold text-slate-900">{editingSpeaker.speaker ? 'Edit Speaker' : 'Add Speaker'}</h3>
              <button onClick={() => setEditingSpeaker(null)} className="text-slate-400 hover:text-slate-600"><X className="w-5 h-5" /></button>
            </div>
            <form 
              onSubmit={(e) => {
                e.preventDefault();
                const fd = new FormData(e.currentTarget);
                const data: CreateSpeakerInput = { 
                  name: fd.get('name') as string,
                  jobTitle: fd.get('jobTitle') as string,
                  company: fd.get('company') as string,
                  photo: fd.get('photo') as string,
                  companyLogo: fd.get('companyLogo') as string,
                  bio: fd.get('bio') as string,
                };
                if (!editingSpeaker.speaker) createSpeaker.mutate({ sessionId: editingSpeaker.sessionId, data });
                else updateSpeaker.mutate({ speakerId: editingSpeaker.speaker.id, data });
              }}
              className="p-6 space-y-4"
            >
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1.5">Full Name</label>
                <input name="name" defaultValue={editingSpeaker.speaker?.name} required className="w-full px-4 py-2.5 rounded-xl border border-slate-300 focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none transition-all" />
              </div>
              <SpeakerPhotoUploader name="photo" defaultValue={editingSpeaker.speaker?.photo} />
              <CompanyLogoUploader name="companyLogo" defaultValue={editingSpeaker.speaker?.companyLogo} />
              <div className="grid grid-cols-2 gap-4">
                <div className="col-span-2 sm:col-span-1">
                  <label className="block text-sm font-semibold text-slate-700 mb-1.5">Job Title</label>
                  <input name="jobTitle" defaultValue={editingSpeaker.speaker?.jobTitle} className="w-full px-4 py-2.5 rounded-xl border border-slate-300 focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none transition-all" />
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <label className="block text-sm font-semibold text-slate-700 mb-1.5">Company</label>
                  <input name="company" defaultValue={editingSpeaker.speaker?.company} className="w-full px-4 py-2.5 rounded-xl border border-slate-300 focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none transition-all" />
                </div>
              </div>
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1.5">Bio</label>
                <textarea name="bio" rows={4} defaultValue={editingSpeaker.speaker?.bio} className="w-full px-4 py-3 rounded-xl border border-slate-300 focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none transition-all resize-none" />
              </div>
              
              <div className="pt-6 flex justify-end gap-3 border-t border-slate-100">
                <Button type="button" variant="outline" onClick={() => setEditingSpeaker(null)}>Cancel</Button>
                <Button type="submit" disabled={createSpeaker.isPending || updateSpeaker.isPending}>
                  {createSpeaker.isPending || updateSpeaker.isPending ? 'Saving...' : 'Save Speaker'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
}
