"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { ArrowUp, Bot, Check, ChevronDown, Image as ImageIcon, Loader2, Paperclip, Search, X } from "lucide-react";
import type { CreateSessionOverrides } from "../../client/orren-client";
import { useOrren } from "../../context/orren-provider";
import { DEFAULT_ORREN_EMBED_CONFIG, type OrrenAgentInfo } from "../../types";
import {
  isImageAttachment,
  OrrenImageAttachmentThumb,
  type OrrenGalleryImage,
} from "./orren-image-gallery";

export interface OrrenChatStartProps {
  /** Host-specific target picker, inline pills, and required inputs. Never serialized into templates. */
  target?: React.ReactNode;
  controls?: React.ReactNode;
  requirements?: React.ReactNode;
  blocked?: boolean;
  uploadsEnabled?: boolean;
  overrides?: CreateSessionOverrides;
  autoFocus?: boolean;
}

function Portrait({ src }: { src?: string }) {
  return <span className="orren-start-face" aria-hidden="true">
    {src ? <img src={src} alt="" /> : <Bot />}
  </span>;
}

interface DraftAttachmentsListProps {
  files: File[];
  draftGalleryImages: OrrenGalleryImage[];
  showThumbs: boolean;
  onOpenGallery: (images: OrrenGalleryImage[], index: number) => void;
  onRemoveFile: (index: number) => void;
}

function DraftAttachmentsList({
  files,
  draftGalleryImages,
  showThumbs,
  onOpenGallery,
  onRemoveFile,
}: DraftAttachmentsListProps) {
  return (
    <div className="orren-start-files">
      {files.map((f, i) => {
        const isImg = isImageAttachment({ filename: f.name, mimeType: f.type });
        const imgIdx = isImg
          ? files
              .slice(0, i + 1)
              .filter((x) =>
                isImageAttachment({ filename: x.name, mimeType: x.type })
              ).length - 1
          : -1;
        if (showThumbs && isImg && imgIdx >= 0) {
          const img = draftGalleryImages[imgIdx];
          if (img) {
            return (
              <OrrenImageAttachmentThumb
                key={i}
                image={img}
                size="sm"
                onOpen={() => onOpenGallery(draftGalleryImages, imgIdx)}
                onRemove={() => onRemoveFile(i)}
              />
            );
          }
        }
        if (isImg && imgIdx >= 0) {
          return (
            <span key={i} className="orren-attachment-chip">
              <button
                type="button"
                className="orren-attachment-chip-trigger"
                onClick={() => onOpenGallery(draftGalleryImages, imgIdx)}
                title={"View " + f.name}
              >
                <ImageIcon size={11} />
                <span className="orren-truncate">{f.name}</span>
              </button>
              <button
                type="button"
                className="orren-attachment-remove"
                onClick={() => onRemoveFile(i)}
                aria-label={"Remove " + f.name}
              >
                <X size={11} />
              </button>
            </span>
          );
        }
        return (
          <button
            type="button"
            key={i}
            onClick={() => onRemoveFile(i)}
            aria-label={"Remove " + f.name}
          >
            <span className="orren-truncate">{f.name}</span>
            <X size={13} />
          </button>
        );
      })}
    </div>
  );
}

interface AgentPickerDialogProps {
  dialogRef: React.RefObject<HTMLDialogElement | null>;
  searchRef: React.RefObject<HTMLInputElement | null>;
  query: string;
  matching: OrrenAgentInfo[];
  selectedAgentId?: string | null;
  showAvatars: boolean;
  onChangeQuery: (value: string) => void;
  onClose: () => void;
  onPick: (agent: OrrenAgentInfo) => void;
}

function AgentPickerDialog({
  dialogRef,
  searchRef,
  query,
  matching,
  selectedAgentId,
  showAvatars,
  onChangeQuery,
  onClose,
  onPick,
}: AgentPickerDialogProps) {
  return (
    <dialog className="orren-start-picker" ref={dialogRef} aria-label="Choose an agent">
      <div className="orren-start-actions">
        <strong>Choose an agent</strong>
        <button type="button" className="orren-icon-btn" aria-label="Close" onClick={onClose}>
          <X size={18} />
        </button>
      </div>
      <label>
        <Search size={16} />
        <input
          ref={searchRef}
          type="search"
          placeholder="Search agents"
          value={query}
          onChange={(e) => onChangeQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.nativeEvent.isComposing && matching[0]) {
              e.preventDefault();
              onPick(matching[0]);
            }
          }}
        />
      </label>
      {matching.map((a) => (
        <button type="button" key={a._id} className="orren-start-option" onClick={() => onPick(a)}>
          {showAvatars && <Portrait src={a.avatarUrl} />}
          <span>
            {a.name}
            <small>{a.description || a.model}</small>
          </span>
          {a._id === selectedAgentId && <Check size={16} />}
        </button>
      ))}
      {!matching.length && <p>No matching agents.</p>}
    </dialog>
  );
}

function useDraftGalleryImages(files: File[]): OrrenGalleryImage[] {
  const draftImageUrls = useMemo(() => {
    const map = new Map<File, string>();
    if (typeof URL === "undefined") return map;
    for (const f of files) {
      if (isImageAttachment({ filename: f.name, mimeType: f.type })) {
        try {
          map.set(f, URL.createObjectURL(f));
        } catch {
          // ignore
        }
      }
    }
    return map;
  }, [files]);

  useEffect(() => {
    return () => {
      for (const url of draftImageUrls.values()) {
        try {
          URL.revokeObjectURL(url);
        } catch {
          // ignore
        }
      }
    };
  }, [draftImageUrls]);

  return useMemo(
    () =>
      files
        .filter((f) => isImageAttachment({ filename: f.name, mimeType: f.type }))
        .map((f, idx) => ({
          fileId: `draft_${idx}_${f.name}`,
          filename: f.name,
          mimeType: f.type || "image/png",
          sizeBytes: f.size,
          previewUrl: draftImageUrls.get(f),
        })),
    [draftImageUrls, files]
  );
}

export function OrrenChatStart({ target, controls, requirements, blocked, uploadsEnabled = true, overrides, autoFocus }: OrrenChatStartProps) {
  const { authIdentityKey, config, resolvedAgent, agents, selectedAgentId, selectAgent, sendFirstMessage,
    sessions, selectSession, error, clearError, openImageGallery } = useOrren();
  const [draft, setDraft] = useState("");
  const [query, setQuery] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const mountedRef = useRef(true);
  const authIdentityKeyRef = useRef(authIdentityKey);
  authIdentityKeyRef.current = authIdentityKey;
  const prevAuthIdentityKeyRef = useRef(authIdentityKey);
  const input = useRef<HTMLTextAreaElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const picker = useRef<HTMLDialogElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const mention = useRef<number | null>(null);
  const { behavior, identity, layout } = config;
  const allowFiles = behavior.allowFileUploads && uploadsEnabled;
  const unsupportedFiles = !allowFiles && files.length > 0;
  const selectable = behavior.allowAgentSelection && agents.length > 1 && behavior.agentSelectionMode !== "panel";
  const matching = agents.filter(a => [a.name, a.description, a.model].some(
    value => value?.toLowerCase().includes(query.trim().toLowerCase())
  ));
  const ready = !busy && !blocked && !unsupportedFiles && !!(draft.trim() || files.length);
  const recent = sessions.filter(s => !s.archivedAt).slice(0, 3);
  const draftGalleryImages = useDraftGalleryImages(files);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (prevAuthIdentityKeyRef.current === authIdentityKey) return;
    prevAuthIdentityKeyRef.current = authIdentityKey;
    setDraft("");
    setFiles([]);
    setQuery("");
    setNotice("");
    setBusy(false);
    mention.current = null;
    picker.current?.close();
  }, [authIdentityKey]);

  useEffect(() => {
    if (!autoFocus) return;
    const frame = requestAnimationFrame(() => {
      input.current?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [autoFocus]);

  function choose(index: number | null) {
    mention.current = index;
    setQuery("");
    picker.current?.showModal();
    search.current?.focus();
  }

  async function pick(agent: OrrenAgentInfo) {
    picker.current?.close();
    const pos = mention.current;
    if (pos !== null) setDraft(old => old.slice(0, pos) + old.slice(pos + 1));
    await selectAgent(agent._id);
    input.current?.focus();
  }

  function attach(incoming: FileList) {
    if (!allowFiles || busy) return;
    const next = [...files, ...Array.from(incoming)];
    if (next.length > 25 || next.some(f => f.size > 50 * 1024 ** 2) ||
        next.reduce((total, f) => total + f.size, 0) > 150 * 1024 ** 2) {
      setNotice("Choose up to 25 files, 50 MB each and 150 MB total. Some file types have lower limits.");
      return;
    }
    setNotice("");
    setFiles(next);
  }

  async function submit() {
    if (!ready) return;
    const expectedIdentity = authIdentityKeyRef.current;
    setBusy(true);
    try {
      await sendFirstMessage(draft, allowFiles ? files : [], overrides);
    } finally {
      if (mountedRef.current && authIdentityKeyRef.current === expectedIdentity) {
        setBusy(false);
      }
    }
  }

  return (
    <section className="orren-start" aria-label="New chat">
      <div className="orren-start-center">
        {layout.showAvatars && <div className="orren-start-hero"><Portrait src={resolvedAgent.avatarUrl} /></div>}
        <h2>{identity.welcomeTitle && identity.welcomeTitle !== DEFAULT_ORREN_EMBED_CONFIG.identity.welcomeTitle
          ? identity.welcomeTitle : <>Ask{"\u2002"}<em>{resolvedAgent.name}.</em></>}</h2>
        {identity.welcomeSubtitle && identity.welcomeSubtitle !== DEFAULT_ORREN_EMBED_CONFIG.identity.welcomeSubtitle && (
          <p className="orren-start-hint">{identity.welcomeSubtitle}</p>
        )}
        <fieldset disabled={busy} className="orren-start-card"
          onDragOver={e => e.preventDefault()}
          onDrop={e => { e.preventDefault(); attach(e.dataTransfer.files); }}>
          <textarea ref={input} value={draft} rows={3} autoFocus={autoFocus} aria-label={"Message " + resolvedAgent.name}
            placeholder={(identity.inputPlaceholder || "Write a message…") + (selectable ? "  Type @ to pick an agent" : "")}
            onChange={e => {
              const next = e.target.value;
              const cursor = e.target.selectionStart;
              setDraft(next);
              if (selectable && next.length === draft.length + 1 && /(^|\s)@$/.test(next.slice(0, cursor))) choose(cursor - 1);
            }}
            onKeyDown={e => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault(); void submit();
              }
            }} />
          {files.length > 0 && (
            <DraftAttachmentsList
              files={files}
              draftGalleryImages={draftGalleryImages}
              showThumbs={(layout.imageAttachmentDisplay ?? "inline") === "thumbnails"}
              onOpenGallery={openImageGallery}
              onRemoveFile={(index) => setFiles((old) => old.filter((_, n) => n !== index))}
            />
          )}
          <div className="orren-start-actions">
            <div className="orren-start-controls">
              {selectable ? <button type="button" className="orren-start-agent" data-testid="chat-agent-select"
                aria-haspopup="dialog" onClick={() => choose(null)}>
                {layout.showAvatars && <Portrait src={resolvedAgent.avatarUrl} />}
                <span className="orren-truncate">{resolvedAgent.name}</span><ChevronDown size={14} />
              </button> : <b className="orren-truncate">{resolvedAgent.name}</b>}
              {target}
              {controls}
            </div>
            <div className="orren-start-tools">
              {allowFiles && <>
                <input hidden type="file" multiple ref={file} onChange={e => {
                  if (e.target.files) attach(e.target.files);
                  e.target.value = "";
                }} />
                <button type="button" aria-label="Attach files" title="Attach files" className="orren-icon-btn"
                  onClick={() => file.current?.click()}><Paperclip size={18} /></button>
              </>}
              <button type="button" className="orren-start-send" disabled={!ready} onClick={() => void submit()}
                aria-label="Send message">{busy ? <Loader2 className="orren-spin" size={17} /> : <ArrowUp size={18} />}<span>Send</span></button>
            </div>
          </div>
          {requirements}
        </fieldset>
        {(busy || files.length > 0) && (
          <p className="orren-start-hint" role="status">
            {busy ? "Starting chat…" : unsupportedFiles
              ? "This target cannot accept files. Remove them or choose another target."
              : "Files stay on this device until you send."}
          </p>
        )}
        {(error || notice) && <div role="alert" className="orren-start-alert">{notice || error}
          <button type="button" className="orren-icon-btn" aria-label="Dismiss" onClick={() => { setNotice(""); clearError(); }}><X size={14} /></button>
        </div>}
        {identity.starterPrompts.length > 0 && <div className="orren-start-files">
          {identity.starterPrompts.map((p,i) => <button type="button" key={i} disabled={busy} onClick={() => {
            setDraft(p); input.current?.focus();
          }}>{p}</button>)}
        </div>}
        {recent.length > 0 && <div className="orren-start-recent">
          <strong>Recent chats</strong>
          {recent.map(s => <button type="button" key={s._id} disabled={busy} onClick={() => void selectSession(s._id)}>
            <span className="orren-truncate">{s.title || s.agentName || "Untitled chat"}</span><span aria-hidden="true">→</span>
          </button>)}
        </div>}
      </div>
      <AgentPickerDialog
        dialogRef={picker}
        searchRef={search}
        query={query}
        matching={matching}
        selectedAgentId={selectedAgentId}
        showAvatars={layout.showAvatars}
        onChangeQuery={setQuery}
        onClose={() => picker.current?.close()}
        onPick={(agent) => void pick(agent)}
      />
    </section>
  );
}
