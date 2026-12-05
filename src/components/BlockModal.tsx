"use client";

import {
  ArrowRight, Check, ChevronDown, Clapperboard, ChevronLeft, ChevronRight, Copy, ExternalLink, History, MessageCircle, Pencil,
  RotateCcw, Send, Trash2, Undo2, X,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useStore } from "@/lib/store";
import type { Block, Format, HistoryEntry, PostFormat, Status } from "@/lib/types";
import { FORMATS, FORMAT_ORDER, PLANNED, PLANNED_ORDER, statusLabel } from "@/lib/meta";
import { formatDateTime, formatLong } from "@/lib/dates";
import { wordDiff } from "@/lib/diff";
import { Button, FormatBadge, StatusDot, StatusPill } from "./ui";
import Media from "./Media";
import { fmtInt, matchPosts } from "@/lib/metrics";
import { Instagram } from "lucide-react";

export type ModalMode = "straut" | "cliente" | "visualizacao";

type Draft = { title: string; caption: string; script: string; direction: string; date: string };

export default function BlockModal({
  blockId, mode, onClose, showClient = false, fresh = false, onPrev, onNext, position,
}: {
  blockId: string; mode: ModalMode; onClose: () => void; showClient?: boolean;
  /** Bloco acabou de ser criado: abre em edição e é apagado se fechar sem nenhuma alteração. */
  fresh?: boolean;
  /** Navegação entre os conteúdos do calendário sem fechar o pop-up. */
  onPrev?: () => void;
  onNext?: () => void;
  /** Ex.: "2 de 5" */
  position?: string;
}) {
  const store = useStore();
  const block = store.blocks.find((b) => b.id === blockId);
  const client = block ? store.clientById(block.clientId) : undefined;
  const [editing, setEditing] = useState<null | "straut" | "suggest">(fresh && mode === "straut" ? "straut" : null);
  const [draft, setDraft] = useState<Draft>(() => ({
    title: block?.title ?? "", caption: block?.caption ?? "", script: block?.script ?? "", direction: block?.direction ?? "", date: block?.date ?? "",
  }));
  const createdDate = useRef(block?.date);

  const dirty = !!editing && !!block && (Object.keys(draft) as (keyof Draft)[]).some((k) => draft[k] !== block[k]);
  // Bloco novo que continua exatamente como foi criado
  const untouched = fresh && !!block && block.title === "Novo conteúdo" && !block.caption && !block.script && !block.direction
    && block.media.length === 0 && block.format === "roteiro" && block.status === "em_producao"
    && block.comments.length === 0 && block.date === createdDate.current;

  const pristine = untouched && !dirty;

  /** Sai deste bloco (fechar ou ir para outro), conferindo alterações não salvas. */
  const leave = (then: () => void) => {
    if (dirty && !confirm("Sair sem salvar as alterações?")) return;
    // Bloco novo descartado sem nada salvo: apaga em vez de deixar "Novo conteúdo" no calendário
    if (untouched && block) store.deleteBlock(block.id);
    then();
  };
  const close = () => leave(onClose);
  const goPrev = onPrev && (() => leave(onPrev));
  const goNext = onNext && (() => leave(onNext));

  // A cliente acabou de responder este conteúdo: a seta de "próximo" pulsa para chamar a atenção
  const openedStatus = useRef(block?.status);
  const answered = mode === "cliente" && openedStatus.current === "aguardando_aprovacao"
    && (block?.status === "aprovado" || block?.status === "ajuste_sugerido");

  // Último ponto do histórico que pode ser desfeito (Ctrl+Z)
  const lastVersion = block ? [...block.history].reverse().find((h) => h.before) : undefined;
  const undo = mode === "straut" && lastVersion && block ? () => store.restoreVersion(block.id, lastVersion.id) : undefined;

  const keys = useRef({ close, goPrev, goNext, undo, editing });
  keys.current = { close, goPrev, goNext, undo, editing };

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const { close, goPrev, goNext, undo, editing } = keys.current;
      if (e.key === "Escape") return close();
      const t = e.target as HTMLElement | null;
      if (editing || (t && (t.closest("input, textarea, select, [contenteditable]")))) return;
      if (e.key === "ArrowLeft" && goPrev) goPrev();
      else if (e.key === "ArrowRight" && goNext) goNext();
      else if (undo && (e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === "z") {
        e.preventDefault();
        undo();
      }
    };
    window.addEventListener("keydown", k);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", k);
      document.body.style.overflow = prev;
    };
  }, []);

  // A Straut, ao abrir, marca comentários da cliente como lidos (uma vez por abertura)
  const marked = useRef(false);
  const hasUnseen = !!block?.comments.some((c) => !c.seen);
  const { markCommentsSeen } = store;
  useEffect(() => {
    if (mode === "straut" && hasUnseen && !marked.current) {
      marked.current = true;
      markCommentsSeen(blockId);
    }
  }, [mode, hasUnseen, blockId, markCommentsSeen]);

  if (!block) return null;
  const primary: "caption" | "script" = block.format === "roteiro" ? "script" : "caption";
  // Na sugestão, a cliente mexe no texto principal e também na legenda (quando o roteiro já tem uma)
  const suggestable: ("caption" | "script")[] = block.format === "roteiro" ? ["script", ...(block.caption ? ["caption" as const] : [])] : ["caption"];

  const startEdit = (kind: "straut" | "suggest") => {
    setDraft({ title: block.title, caption: block.caption, script: block.script, direction: block.direction, date: block.date });
    setEditing(kind);
  };
  const save = () => {
    if (editing === "straut") store.updateBlock(block.id, draft);
    if (editing === "suggest") store.suggest(block.id, Object.fromEntries(suggestable.map((f) => [f, draft[f]])));
    setEditing(null);
  };

  const field = (name: "caption" | "script", label: string) => (
    <TextSection
      label={label}
      block={block}
      name={name}
      mode={mode}
      editable={editing === "straut" || (editing === "suggest" && suggestable.includes(name))}
      suggesting={editing === "suggest" && suggestable.includes(name)}
      autoFocus={editing === "suggest" && name === primary}
      value={editing ? draft[name] : block[name]}
      onChange={(v) => setDraft((d) => ({ ...d, [name]: v }))}
      onResolve={(accept) => store.resolveSuggestion(block.id, accept)}
    />
  );

  const info = (
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-3">
        <div className="min-w-0">
          <p className="mb-1 text-[11px] font-medium uppercase tracking-wider text-muted">
            {block.format === "roteiro" ? "Data prevista" : "Dia de postagem"}
          </p>
          {editing === "straut" ? (
            <input
              type="date"
              value={draft.date}
              onChange={(e) => setDraft((d) => ({ ...d, date: e.target.value }))}
              // No Safari do iPhone o campo de data ignora a largura e invade a coluna ao lado
              className="block h-[34px] w-full min-w-0 max-w-full appearance-none rounded-lg border border-sand bg-paper px-2 py-1.5 text-left text-sm [&::-webkit-date-and-time-value]:text-left"
            />
          ) : (
            <p className="text-sm text-ink first-letter:uppercase">{formatLong(block.date)}</p>
          )}
        </div>
        <div className="min-w-0">
          <p className="mb-1 text-[11px] font-medium uppercase tracking-wider text-muted">Status</p>
          {editing === "straut" ? (
            <StatusSelect block={block} onChange={(s) => store.setStatus(block.id, s)} />
          ) : (
            <StatusPill status={block.status} format={block.format} />
          )}
        </div>
        {block.format === "roteiro" && (mode === "straut" || block.plannedFormat) && (
          <div className="col-span-2">
            <p className="mb-1 text-[11px] font-medium uppercase tracking-wider text-muted">Roteiro de</p>
            {mode === "straut" && editing !== "suggest" ? (
              <PlannedPicker value={block.plannedFormat} onChange={(f) => store.setPlannedFormat(block.id, f)} />
            ) : (
              <PlannedBadge format={block.plannedFormat!} />
            )}
          </div>
        )}
      </div>

      {!editing && <Actions block={block} mode={mode} onSuggest={() => startEdit("suggest")} />}

      {block.format === "roteiro" && (block.direction || editing === "straut") && (
        <Direction
          value={editing === "straut" ? draft.direction : block.direction}
          editable={editing === "straut"}
          onChange={(v) => setDraft((d) => ({ ...d, direction: v }))}
        />
      )}

      {block.format === "roteiro" ? (block.caption || editing === "straut") && field("caption", "Legenda") : field("caption", "Legenda")}

      {block.format !== "roteiro" && !editing && <PostLink block={block} canEdit={mode === "straut"} />}

      {mode !== "visualizacao" && !editing && <Comments block={block} mode={mode} />}

      {(mode === "visualizacao" || (mode === "straut" && showClient)) && client && !editing && (
        <Link
          href={`/c/${client.slug}?bloco=${block.id}`}
          className="inline-flex items-center gap-1.5 self-start text-sm font-medium text-graphite underline-offset-4 hover:text-ink hover:underline"
        >
          {mode === "straut" ? "Abrir na página da cliente" : "Editar na página da cliente"} <ExternalLink size={14} />
        </Link>
      )}
    </div>
  );

  const nav = (onPrev || onNext) && (
    <>
      <NavArrow side="left" onClick={goPrev} />
      <NavArrow side="right" onClick={goNext} pulse={answered} />
    </>
  );

  return (
    <div
      className="animate-fade fixed inset-0 z-50 flex items-end justify-center bg-ink/35 backdrop-blur-[2px] md:items-center md:px-20 md:py-6"
      onMouseDown={(e) => e.target === e.currentTarget && close()}
    >
      {/* As setas ficam presas às laterais do pop-up (não às bordas da tela) */}
      <div className="relative w-full max-w-5xl">
      {nav}
      <div
        role="dialog"
        aria-modal="true"
        aria-label={block.title}
        className="animate-pop flex h-[94dvh] w-full max-w-5xl flex-col overflow-hidden rounded-t-2xl bg-paper shadow-2xl md:h-auto md:max-h-[90vh] md:rounded-2xl"
      >
        {/* Cabeçalho */}
        <div className="flex items-start gap-3 border-b border-mist px-4 py-3.5 md:px-6">
          <div className="min-w-0 flex-1">
            <div className="mb-1.5 flex flex-wrap items-center gap-2">
              {mode === "straut" && editing !== "suggest" ? (
                <FormatSelect value={block.format} onChange={(f) => store.changeFormat(block.id, f)} />
              ) : (
                <FormatBadge format={block.format} />
              )}
              {showClient && client && (
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold" style={{ color: client.color }}>
                  <span className="h-2 w-2 rounded-full" style={{ background: client.color }} /> {client.name}
                </span>
              )}
            </div>
            {editing === "straut" ? (
              <input
                value={draft.title}
                onChange={(e) => setDraft((d) => ({ ...d, title: e.target.value }))}
                autoFocus={fresh}
                onFocus={(e) => fresh && e.target.select()}
                className="w-full rounded-lg border border-sand px-2 py-1 font-display text-xl font-semibold"
                aria-label="Título"
              />
            ) : (
              <h2 className="font-display text-xl font-semibold leading-tight md:text-2xl">{block.title}</h2>
            )}
          </div>
          {mode === "straut" && !editing && (
            <Button variant="outline" onClick={() => startEdit("straut")} className="hidden sm:inline-flex">
              <Pencil size={14} /> Editar
            </Button>
          )}
          {(onPrev || onNext) && !editing && (
            <div className="flex items-center md:hidden">
              <button aria-label="Conteúdo anterior" onClick={goPrev} disabled={!goPrev} className="rounded-lg p-2 text-graphite hover:bg-cream disabled:opacity-30">
                <ChevronLeft size={20} />
              </button>
              <button
                aria-label="Próximo conteúdo"
                onClick={goNext}
                disabled={!goNext}
                className={`rounded-full p-2 text-graphite hover:bg-cream disabled:opacity-30 ${answered && goNext ? "animate-nudge bg-ink text-paper hover:bg-graphite" : ""}`}
              >
                <ChevronRight size={20} />
              </button>
            </div>
          )}
          {position && <span className="hidden self-center text-xs text-muted md:inline">{position}</span>}
          <button aria-label="Fechar" onClick={close} className="rounded-lg p-2 text-graphite hover:bg-cream">
            <X size={20} />
          </button>
        </div>

        {/* Corpo */}
        <div className="thin-scroll flex-1 overflow-y-auto">
          <div className={`grid gap-6 px-4 py-5 md:gap-8 md:px-6 md:py-6 ${block.format === "roteiro" ? "md:grid-cols-[1fr_1.15fr]" : "md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]"}`}>
            {block.format === "roteiro" ? (
              <>
                {info}
                <div>{field("script", "Roteiro")}</div>
              </>
            ) : (
              <>
                <div><Media block={block} canUpload={mode === "straut" && editing === "straut"} /></div>
                {info}
              </>
            )}
          </div>
          {mode === "straut" && !editing && (
            <div className="flex gap-2 px-4 pb-4 sm:hidden">
              <Button variant="outline" onClick={() => startEdit("straut")} className="flex-1"><Pencil size={14} /> Editar</Button>
            </div>
          )}
        </div>

        {/* Barra de edição */}
        {editing && (
          <div className="flex flex-col gap-2 border-t border-mist bg-cream px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-3 md:px-6">
            <p className="text-xs text-graphite">
              {editing === "suggest"
                ? suggestable.length > 1
                  ? "Edite o roteiro e a legenda diretamente. A Straut revisa sua sugestão antes de aplicar."
                  : "Edite o texto diretamente. A Straut revisa sua sugestão antes de aplicar."
                : "As alterações ficam salvas no histórico do bloco."}
            </p>
            <div className="flex gap-2 [&>*]:flex-1 sm:[&>*]:flex-none">
              <Button variant="ghost" onClick={() => (pristine ? close() : setEditing(null))}>Cancelar</Button>
              <Button variant="primary" onClick={save}>
                {editing === "suggest" ? <><Send size={14} /> Enviar sugestão</> : <><Check size={14} /> Salvar</>}
              </Button>
            </div>
          </div>
        )}

        {/* Histórico */}
        {!editing && (
          <HistoryFooter
            history={block.history}
            onRestore={mode === "straut" ? (hid) => store.restoreVersion(block.id, hid) : undefined}
            onUndo={undo}
            onDelete={mode === "straut" ? () => { if (confirm("Excluir este bloco? Ele fica 30 dias na Lixeira do painel e pode ser restaurado.")) { store.deleteBlock(block.id); onClose(); } } : undefined}
          />
        )}
      </div>
      </div>
    </div>
  );
}

/** Link do post no Instagram + números do post (quando já está ligado às métricas). */
function PostLink({ block, canEdit }: { block: Block; canEdit: boolean }) {
  const store = useStore();
  const [draft, setDraft] = useState(block.instagramUrl);
  const metrics = store.metricsOf(block.clientId);
  const post = useMemo(() => {
    if (!metrics) return undefined;
    const blocks = store.blocks.filter((b) => b.clientId === block.clientId);
    const match = matchPosts(metrics.posts, blocks);
    const id = [...match.entries()].find(([, b]) => b === block.id)?.[0];
    return metrics.posts.find((p) => p.id === id);
  }, [metrics, store.blocks, block.clientId, block.id]);
  const url = block.instagramUrl || post?.permalink || "";
  if (!canEdit && !url && !post) return null;

  return (
    <div className="rounded-xl border border-mist bg-cream/50 p-3">
      <p className="mb-1.5 flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-muted">
        <Instagram size={12} /> Post no Instagram
      </p>
      {post && (
        <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm tabular-nums">
          <span><b className="font-semibold">{fmtInt(post.reach)}</b> <span className="text-xs text-muted">alcance</span></span>
          {post.views > 0 && <span><b className="font-semibold">{fmtInt(post.views)}</b> <span className="text-xs text-muted">visualizações</span></span>}
          <span><b className="font-semibold">{fmtInt(post.saves)}</b> <span className="text-xs text-muted">salvamentos</span></span>
          <span><b className="font-semibold">{fmtInt(post.shares)}</b> <span className="text-xs text-muted">compartilhamentos</span></span>
          <span><b className="font-semibold">{fmtInt(post.likes)}</b> <span className="text-xs text-muted">curtidas</span></span>
        </div>
      )}
      {canEdit ? (
        <>
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={() => draft.trim() !== block.instagramUrl && store.setInstagramUrl(block.id, draft)}
            placeholder="Cole o link do post (instagram.com/p/...)"
            className="w-full rounded-lg border border-mist bg-paper px-2.5 py-1.5 text-xs focus:border-sand focus:outline-none"
          />
          <p className="mt-1 text-[11px] text-muted">
            {block.instagramUrl
              ? "Ligado pelo link."
              : post ? "Ligado automaticamente pela data e pelo formato. Cole o link se estiver errado." : "Sem link, o post é ligado pela data e pelo formato."}
          </p>
        </>
      ) : (
        url && (
          <a href={url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-medium text-graphite hover:text-ink">
            Ver no Instagram <ExternalLink size={12} />
          </a>
        )
      )}
    </div>
  );
}

function FormatSelect({ value, onChange }: { value: Format; onChange: (f: Format) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const h = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, []);
  const Icon = FORMATS[value].icon;
  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen(!open)}
        className="inline-flex items-center gap-1.5 rounded-full border border-sand bg-cream px-2.5 py-1 text-xs font-medium text-graphite hover:border-graphite/30"
        aria-haspopup="listbox"
        aria-expanded={open}
      >
        <Icon size={13} strokeWidth={1.8} /> {FORMATS[value].label} <ChevronDown size={12} />
      </button>
      {open && (
        <div role="listbox" className="animate-fade absolute left-0 top-full z-10 mt-1 w-52 rounded-xl border border-mist bg-paper p-1 shadow-xl">
          <p className="px-2.5 pb-1 pt-1.5 text-[10px] uppercase tracking-wider text-muted">Alterar formato</p>
          {FORMAT_ORDER.map((f) => {
            const I = FORMATS[f].icon;
            return (
              <button
                key={f}
                role="option"
                aria-selected={f === value}
                onClick={() => { onChange(f); setOpen(false); }}
                className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm hover:bg-cream ${f === value ? "font-medium" : ""}`}
              >
                <I size={15} strokeWidth={1.7} /> {FORMATS[f].label}
                {f === value && <Check size={14} className="ml-auto" />}
              </button>
            );
          })}
          <p className="px-2.5 pb-1.5 pt-1 text-[10.5px] leading-snug text-muted">O conteúdo e o histórico do bloco são mantidos.</p>
        </div>
      )}
    </div>
  );
}

function NavArrow({ side, onClick, pulse = false }: { side: "left" | "right"; onClick?: () => void; pulse?: boolean }) {
  const Icon = side === "left" ? ChevronLeft : ChevronRight;
  return (
    <button
      onMouseDown={(e) => e.stopPropagation()}
      onClick={onClick}
      disabled={!onClick}
      aria-label={side === "left" ? "Conteúdo anterior" : "Próximo conteúdo"}
      title={side === "left" ? "Anterior (←)" : "Próximo (→)"}
      className={`absolute top-1/2 z-10 hidden h-12 w-12 -translate-y-1/2 items-center justify-center rounded-full shadow-lg transition disabled:pointer-events-none disabled:opacity-0 md:flex ${side === "left" ? "-left-16" : "-right-16"} ${pulse && onClick ? "animate-nudge bg-ink text-paper hover:bg-graphite" : "bg-paper text-graphite hover:bg-cream hover:text-ink"}`}
    >
      <Icon size={24} />
    </button>
  );
}

function PlannedBadge({ format }: { format: PostFormat }) {
  const Icon = FORMATS[format].icon;
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-sand bg-cream px-2.5 py-1 text-xs font-medium text-graphite">
      <Icon size={13} strokeWidth={1.8} /> {PLANNED[format]}
    </span>
  );
}

/** Escolha do formato que o roteiro vai virar. */
function PlannedPicker({ value, onChange }: { value?: PostFormat; onChange: (f: PostFormat | null) => void }) {
  return (
    <div className="inline-flex flex-wrap gap-1 rounded-xl border border-mist bg-cream/60 p-1" role="radiogroup" aria-label="Roteiro de">
      {PLANNED_ORDER.map((f) => {
        const Icon = FORMATS[f].icon;
        const on = value === f;
        return (
          <button
            key={f}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(on ? null : f)}
            className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition ${on ? "bg-ink text-paper" : "text-graphite hover:bg-paper"}`}
          >
            <Icon size={13} strokeWidth={1.8} /> {PLANNED[f]}
          </button>
        );
      })}
    </div>
  );
}

const SETTABLE: Status[] =["em_producao", "aguardando_aprovacao", "aprovado", "publicado"];

/** Escolha manual do status (ex.: subir um conteúdo que já foi aprovado ou postado). */
function StatusSelect({ block, onChange }: { block: Block; onChange: (s: Status) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const h = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, []);
  const options = SETTABLE.filter((s) => !(s === "publicado" && block.format === "roteiro"));
  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label="Alterar status"
        className="inline-flex max-w-full items-center gap-1 rounded-full ring-1 ring-sand transition hover:ring-graphite/30"
      >
        <StatusPill status={block.status} format={block.format} />
        <ChevronDown size={12} className="mr-2 text-graphite" />
      </button>
      {open && (
        <div role="listbox" className="animate-fade absolute right-0 top-full z-10 mt-1 w-56 max-w-[calc(100vw-2rem)] rounded-xl sm:left-0 sm:right-auto border border-mist bg-paper p-1 shadow-xl">
          <p className="px-2.5 pb-1 pt-1.5 text-[10px] uppercase tracking-wider text-muted">Alterar status</p>
          {options.map((s) => (
            <button
              key={s}
              type="button"
              role="option"
              aria-selected={s === block.status}
              onClick={() => { if (s !== block.status) onChange(s); setOpen(false); }}
              className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm hover:bg-cream ${s === block.status ? "font-medium" : ""}`}
            >
              <StatusDot status={s} size={8} /> {statusLabel(s, block.format)}
              {s === block.status && <Check size={14} className="ml-auto" />}
            </button>
          ))}
          {block.status === "ajuste_sugerido" && (
            <p className="px-2.5 pb-1.5 pt-1 text-[10.5px] leading-snug text-muted">Mudar o status descarta a sugestão pendente da cliente.</p>
          )}
        </div>
      )}
    </div>
  );
}

function Actions({ block, mode, onSuggest }: { block: Block; mode: ModalMode; onSuggest: () => void }) {
  const store = useStore();
  const kind = block.format === "roteiro" ? "roteiro" : "post";

  if (mode === "cliente") {
    if (block.status === "aguardando_aprovacao") {
      return (
        <div className="rounded-xl border border-[#ecdcbf] bg-[#fbf5ea] p-4">
          <p className="mb-3 text-sm text-graphite">Este {kind} está aguardando a sua aprovação.</p>
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" onClick={() => store.approve(block.id)}><Check size={15} /> Aprovar {kind}</Button>
            <Button variant="outline" onClick={onSuggest}><Pencil size={14} /> Sugerir alteração</Button>
          </div>
        </div>
      );
    }
    if (block.status === "ajuste_sugerido")
      return <Note>Sua sugestão foi enviada. A Straut vai revisar e te avisar.</Note>;
    if (block.status === "aprovado")
      return <Note tone="ok">Você aprovou este {kind}. Obrigado!</Note>;
    if (block.status === "publicado")
      return <Note tone="ok">Este post já foi publicado.</Note>;
    return <Note>A Straut está produzindo este conteúdo. Ele aparecerá para aprovação em breve.</Note>;
  }

  if (mode === "straut") {
    return (
      <div className="flex flex-wrap gap-2">
        {block.status === "em_producao" && (
          <Button variant="primary" onClick={() => store.setStatus(block.id, "aguardando_aprovacao")}>
            <Send size={14} /> Enviar para aprovação
          </Button>
        )}
        {block.status === "aprovado" && block.format === "roteiro" && (
          block.plannedFormat ? (
            <Button variant="primary" onClick={() => store.advanceScript(block.id)}>
              Avançar para {PLANNED[block.plannedFormat]} <ArrowRight size={14} />
            </Button>
          ) : (
            <Note>Roteiro aprovado. Escolha acima se ele é de vídeo, carrossel ou foto para avançar.</Note>
          )
        )}
        {block.status === "aprovado" && block.format !== "roteiro" && (
          <Button variant="primary" onClick={() => store.setStatus(block.id, "publicado")}>
            <Check size={15} /> Marcar como publicado
          </Button>
        )}
        {block.status === "publicado" && (
          <Button variant="ghost" onClick={() => store.setStatus(block.id, "aprovado")}>
            Desfazer publicação
          </Button>
        )}
        {block.status === "aguardando_aprovacao" && <Note>Aguardando aprovação da cliente.</Note>}
        {block.status === "ajuste_sugerido" && <Note tone="warn">A cliente sugeriu uma alteração. Revise abaixo.</Note>}
      </div>
    );
  }
  return null;
}

function Note({ children, tone = "neutral" }: { children: React.ReactNode; tone?: "neutral" | "ok" | "warn" }) {
  const s = {
    neutral: "bg-cream text-graphite",
    ok: "bg-[#e9f1e9] text-[#3f6b45]",
    warn: "bg-[#f6e3dc] text-[#9b4429]",
  }[tone];
  return <p className={`rounded-xl px-3.5 py-2.5 text-sm ${s}`}>{children}</p>;
}

/** Direcionamento do roteiro: como gravar. Separado do roteiro, que fica só com a fala da cliente. */
function Direction({ value, editable, onChange }: { value: string; editable: boolean; onChange: (v: string) => void }) {
  return (
    <div className="rounded-xl border border-mist bg-paper p-3.5">
      <p className="mb-1.5 flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-muted">
        <Clapperboard size={12} /> Direcionamento
      </p>
      {editable ? (
        <>
          <textarea
            value={value}
            onChange={(e) => onChange(e.target.value)}
            rows={4}
            placeholder="Como gravar: enquadramento, cenário, roupa, tom, o que mostrar…"
            className="w-full resize-y [field-sizing:content] min-h-[88px] rounded-lg border border-sand bg-paper p-2.5 text-sm leading-relaxed outline-none focus:ring-2 focus:ring-mist"
          />
          <p className="mt-1 text-[11px] text-muted">A cliente vê, mas não sugere mudanças aqui. O roteiro fica só com a fala.</p>
        </>
      ) : (
        <p className="whitespace-pre-wrap text-sm leading-relaxed text-graphite">{value}</p>
      )}
    </div>
  );
}

function TextSection({
  label, block, name, mode, editable, suggesting, autoFocus = false, value, onChange, onResolve,
}: {
  label: string; block: Block; name: "caption" | "script"; mode: ModalMode;
  editable: boolean; suggesting: boolean; autoFocus?: boolean; value: string;
  onChange: (v: string) => void; onResolve: (accept: boolean) => void;
}) {
  const [copied, setCopied] = useState(false);
  const sug = block.suggestion?.parts.find((p) => p.field === name);
  const both = (block.suggestion?.parts.length ?? 0) > 1;
  const parts = useMemo(() => (sug ? wordDiff(sug.original, sug.proposed) : []), [sug]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(block[name]);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      /* sem permissão de área de transferência */
    }
  };

  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <p className="text-[11px] font-medium uppercase tracking-wider text-muted">{label}</p>
        {!editable && block[name] && (
          <button onClick={copy} className="inline-flex items-center gap-1.5 rounded-lg border border-sand px-2.5 py-1 text-xs font-medium text-graphite hover:bg-cream">
            {copied ? <><Check size={13} /> Copiado</> : <><Copy size={13} /> {name === "script" ? "Copiar roteiro" : "Copiar legenda"}</>}
          </button>
        )}
      </div>

      {editable ? (
        <textarea
          value={value}
          onChange={(e) => onChange(e.target.value)}
          rows={name === "script" ? 16 : 8}
          autoFocus={autoFocus}
          className={`w-full resize-y rounded-xl border bg-paper p-3.5 text-sm leading-relaxed outline-none focus:ring-2 ${suggesting ? "border-[#e2c9a0] focus:ring-[#ecdcbf]" : "border-sand focus:ring-mist"}`}
        />
      ) : sug ? (
        <div className="rounded-xl border border-[#ecd3c8] bg-[#fdf8f6] p-3.5">
          <p className="mb-2 flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-[#b9583a]">
            <Pencil size={12} /> Sugestão da cliente · {formatDateTime(block.suggestion!.at)}
          </p>
          <p className="whitespace-pre-wrap text-sm leading-relaxed text-ink">
            {parts.map((p, i) =>
              p.type === "same" ? <span key={i}>{p.text}</span>
              : p.type === "del" ? <del key={i} className="mx-px rounded-sm bg-[#f6dcd3] px-0.5 text-[#9b4429] decoration-[#b9583a]">{p.text}</del>
              : <ins key={i} className="mx-px rounded-sm bg-[#dcebdc] px-0.5 text-[#2f5d36] no-underline">{p.text}</ins>,
            )}
          </p>
          {mode === "straut" && (
            <div className="mt-3 flex flex-wrap gap-2 border-t border-[#ecd3c8] pt-3">
              <Button variant="primary" onClick={() => onResolve(true)}><Check size={14} /> Aceitar sugestão</Button>
              <Button variant="danger" onClick={() => onResolve(false)}><X size={14} /> Recusar</Button>
              {both && <p className="w-full text-[11px] text-muted">Vale para a sugestão inteira (roteiro e legenda).</p>}
            </div>
          )}
          {mode !== "straut" && <p className="mt-3 text-xs text-muted">Aguardando revisão da Straut.</p>}
        </div>
      ) : value ? (
        <p className={`whitespace-pre-wrap text-sm leading-relaxed text-ink ${name === "script" ? "rounded-xl bg-cream p-4" : ""}`}>{value}</p>
      ) : (
        <p className="text-sm italic text-muted">Ainda sem {label.toLowerCase()}.</p>
      )}
    </div>
  );
}

function Comments({ block }: { block: Block; mode: ModalMode }) {
  const store = useStore();
  const [text, setText] = useState("");
  const send = () => {
    if (!text.trim()) return;
    store.addComment(block.id, text.trim());
    setText("");
  };
  return (
    <div>
      <p className="mb-2 flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-muted">
        <MessageCircle size={12} /> Comentários {block.comments.length > 0 && `(${block.comments.length})`}
      </p>
      <div className="flex flex-col gap-2">
        {block.comments.map((c) => (
          <div key={c.id} className={`rounded-xl px-3 py-2 text-sm ${c.by === "Cliente" ? "bg-cream" : c.internal ? "border border-dashed border-sand bg-mist/30" : "border border-mist"}`}>
            <p className="mb-0.5 text-[11px] text-muted">
              <span className="font-semibold text-graphite">{c.by}{c.bot && ` · bot ${c.bot}`}</span> · {formatDateTime(c.at)}
              {c.internal && <span className="ml-1.5 rounded-full bg-mist px-1.5 py-px text-[10px] font-medium text-graphite">interno, a cliente não vê</span>}
            </p>
            <p className="text-ink">{c.text}</p>
          </div>
        ))}
        <div className="flex items-end gap-2">
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }}
            rows={1}
            placeholder="Escrever um comentário…"
            className="min-h-[40px] flex-1 resize-none rounded-xl border border-sand bg-paper px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-mist"
          />
          <Button variant="outline" onClick={send} disabled={!text.trim()} aria-label="Enviar comentário" className="h-10 px-3">
            <Send size={15} />
          </Button>
        </div>
      </div>
    </div>
  );
}

function HistoryFooter({ history, onDelete, onRestore, onUndo }: {
  history: HistoryEntry[]; onDelete?: () => void;
  /** Volta o bloco para a versão anterior a esta entrada. */
  onRestore?: (historyId: string) => void;
  /** Desfaz a última alteração (Ctrl+Z). */
  onUndo?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [peek, setPeek] = useState<string | null>(null);
  const versions = history.filter((h) => h.before).length + 1;
  const list = [...history].reverse();
  return (
    <div className="border-t border-mist bg-cream/60">
      <div className="flex items-center justify-between gap-2 px-4 md:px-6">
        <button onClick={() => setOpen(!open)} className="flex items-center gap-2 py-2.5 text-xs font-medium text-graphite hover:text-ink" aria-expanded={open}>
          <History size={14} /> Histórico · {versions} {versions === 1 ? "versão" : "versões"}
          <ChevronDown size={13} className={`transition ${open ? "rotate-180" : ""}`} />
        </button>
        <div className="flex items-center gap-1">
          {onUndo && (
            <button onClick={onUndo} title="Desfazer a última alteração (Ctrl+Z)" className="flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-graphite hover:bg-paper hover:text-ink">
              <Undo2 size={13} /> Desfazer
            </button>
          )}
          {onDelete && (
            <button onClick={onDelete} className="flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-muted hover:bg-[#f6e3dc] hover:text-[#b9583a]">
              <Trash2 size={13} /> Excluir
            </button>
          )}
        </div>
      </div>
      {open && (
        <ol className="thin-scroll max-h-56 overflow-y-auto px-4 pb-4 md:px-6">
          {list.map((h) => (
            <li key={h.id} className="relative border-l border-sand py-1.5 pl-4">
              <span className={`absolute -left-[4.5px] top-3 h-2 w-2 rounded-full ${h.by === "Cliente" ? "bg-[#c4882c]" : "bg-ink"}`} />
              <p className="text-xs text-ink">
                <span className="text-muted">{formatDateTime(h.at)}</span> · <span className="font-semibold">{h.by}{h.bot && ` · bot ${h.bot}`}</span> · {h.action}
                {h.before && (
                  <button onClick={() => setPeek(peek === h.id ? null : h.id)} className="ml-2 text-[11px] font-medium text-graphite underline underline-offset-2">
                    {peek === h.id ? "ocultar" : "ver versão anterior"}
                  </button>
                )}
              </p>
              {peek === h.id && h.before && (
                <div className="mt-1.5 rounded-lg border border-mist bg-paper p-3 text-xs leading-relaxed text-graphite">
                  <p className="mb-1"><span className="font-semibold">Formato:</span> {FORMATS[h.before.format].label} · <span className="font-semibold">Título:</span> {h.before.title}</p>
                  {h.before.script && <p className="line-clamp-4 whitespace-pre-wrap"><span className="font-semibold">Roteiro:</span> {h.before.script}</p>}
                  {h.before.direction && <p className="mt-1 line-clamp-3 whitespace-pre-wrap"><span className="font-semibold">Direcionamento:</span> {h.before.direction}</p>}
                  {h.before.caption && <p className="mt-1 line-clamp-3 whitespace-pre-wrap"><span className="font-semibold">Legenda:</span> {h.before.caption}</p>}
                  {onRestore && (
                    <button
                      onClick={() => { if (confirm("Voltar o bloco para esta versão? A versão atual continua guardada no histórico.")) { onRestore(h.id); setPeek(null); } }}
                      className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-sand px-2.5 py-1 text-[11px] font-medium text-graphite hover:bg-cream"
                    >
                      <RotateCcw size={12} /> Restaurar esta versão
                    </button>
                  )}
                </div>
              )}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
