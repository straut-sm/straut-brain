"use client";

import {
  ArrowUpRight, Bell, Check, ImageOff, Link2, Loader2, LogOut, MessageCircle, Pencil, Plus, Settings2, Sparkles, Trash2,
} from "lucide-react";
import TrashDrawer from "@/components/TrashDrawer";
import { signOut } from "@/app/actions";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { useStore } from "@/lib/store";
import type { Block, Client } from "@/lib/types";
import { FORMATS } from "@/lib/meta";
import { suggestionWhere } from "@/lib/suggestion";
import { MONTHS, formatShort, inMonth, todayYmd } from "@/lib/dates";
import Calendar, { StatusLegend } from "@/components/Calendar";
import BlockModal from "@/components/BlockModal";
import { CardMetrics, CardMetricsWaiting, ClientAvatar, syncShort } from "@/components/MetricsOverview";
import { type Summary, summarize } from "@/lib/metrics";
import ClientForm from "@/components/ClientForm";
import { ProgressBar, ProgressLegend } from "@/components/Progress";
import { Logo, SectionTitle } from "@/components/ui";

type Kind = "todos" | "posts" | "roteiros";

/** trendWeeks: semanas de tendências (cliente + semana) esperando aprovação. */
export default function ControlPage({ trendWeeks = 0 }: { trendWeeks?: number }) {
  const store = useStore();
  const now = new Date();
  const [ym, setYm] = useState({ y: now.getFullYear(), m: now.getMonth() });
  const [kind, setKind] = useState<Kind>("todos");
  /** Clientes selecionadas no filtro. Vazio = todas visíveis. */
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [form, setForm] = useState<null | "new" | string>(null);
  const [trashOpen, setTrashOpen] = useState(false);

  const active = store.clients.filter((c) => c.active);
  const inactive = store.clients.filter((c) => !c.active);
  const activeIds = useMemo(() => new Set(active.map((c) => c.id)), [active]);
  const activeBlocks = useMemo(() => store.blocks.filter((b) => activeIds.has(b.clientId)), [store.blocks, activeIds]);

  const router = useRouter();
  const shownEvents = useMemo(
    () => store.events.filter((e) => active.some((c) => c.id === e.clientId) && (selected.size === 0 || selected.has(e.clientId))),
    [store.events, active, selected],
  );
  const openEvent = (id: string) => {
    const ev = store.events.find((e) => e.id === id);
    const c = ev && store.clientById(ev.clientId);
    if (c) router.push(`/c/${c.slug}/producao/${id}`);
  };
  const filtered = useMemo(
    () => activeBlocks.filter((b) =>
      (selected.size === 0 || selected.has(b.clientId)) &&
      (kind === "todos" || (kind === "roteiros" ? b.format === "roteiro" : b.format !== "roteiro"))),
    [activeBlocks, selected, kind],
  );

  const attention = useMemo(() => {
    const items: { blockId: string; clientId: string; title: string; text: string; icon: "sug" | "com" | "file" }[] = [];
    activeBlocks.forEach((b) => {
      if (b.suggestion) items.push({ blockId: b.id, clientId: b.clientId, title: b.title, text: `Sugeriu alteração ${suggestionWhere(b.suggestion)}`, icon: "sug" });
      const unseen = b.comments.filter((c) => !c.seen && c.by === "Cliente");
      if (unseen.length) items.push({ blockId: b.id, clientId: b.clientId, title: b.title, text: `“${unseen[unseen.length - 1].text}”`, icon: "com" });
    });
    // Posts sem o arquivo final (mais próximos da data primeiro). Publicados ficam de fora.
    [...activeBlocks].sort((a, b) => a.date.localeCompare(b.date)).forEach((b) => {
      const missing = missingMedia(b);
      if (missing) items.push({ blockId: b.id, clientId: b.clientId, title: b.title, text: missing, icon: "file" });
    });
    return items;
  }, [activeBlocks]);

  const monthPosts = activeBlocks.filter((b) => inMonth(b.date, ym.y, ym.m) && b.format !== "roteiro");
  const pendingClient = activeBlocks.filter((b) => b.status === "aguardando_aprovacao").length;
  const toPublish = monthPosts.filter((b) => b.status === "aprovado").length;

  // Desempenho no Instagram de cada cliente (mês atual contra o anterior), mostrado no cartão dela
  const today = todayYmd();
  const summaries = useMemo(() => {
    const map = new Map<string, Summary>();
    store.metrics.forEach((m) => { if (m.syncedAt) map.set(m.clientId, summarize(m, today)); });
    return map;
  }, [store.metrics, today]);
  const lastSync = store.metrics.filter((m) => activeIds.has(m.clientId)).map((m) => m.syncedAt).filter(Boolean).sort().pop() ?? null;

  const copyLink = async (slug: string) => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/p/${slug}`);
      setCopied(slug);
      setTimeout(() => setCopied(null), 1600);
    } catch { /* ignora */ }
  };

  // 1º clique: mostra só aquela cliente. Cliques seguintes somam ou retiram clientes.
  // Quando todas (ou nenhuma) ficam selecionadas, volta a mostrar todas.
  const toggleClient = (id: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id); else n.add(id);
      return n.size === active.length ? new Set() : n;
    });

  const editing = form && form !== "new" ? store.clientById(form) : undefined;

  return (
    <div className="min-h-dvh pb-24">
      {/* Topo */}
      <header className="border-b border-mist bg-paper">
        <div className="mx-auto flex max-w-[1400px] items-center justify-between gap-4 px-4 py-4 md:px-8">
          <div className="flex items-center gap-3">
            <Logo className="h-[18px]" />
            {store.busy && <Loader2 size={15} className="animate-spin text-muted" aria-label="Salvando" />}
          </div>
          <div className="flex items-center gap-1">
            <Link
              href="/tendencias"
              className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs text-muted hover:bg-cream hover:text-ink"
            >
              <Sparkles size={13} /> Tendências
              {trendWeeks > 0 && (
                <span className="min-w-[18px] rounded-full bg-[#b9583a] px-1.5 py-px text-center text-[10px] font-semibold leading-4 text-paper">{trendWeeks}</span>
              )}
            </Link>
            <button
              onClick={() => setTrashOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs text-muted hover:bg-cream hover:text-ink"
            >
              <Trash2 size={13} /> <span className="hidden sm:inline">Lixeira</span>
            </button>
            <form action={signOut}>
              <button className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs text-muted hover:bg-cream hover:text-ink">
                <LogOut size={13} /> <span className="hidden sm:inline">Sair</span>
              </button>
            </form>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1400px] px-4 pt-6 md:px-8 md:pt-8">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="mb-1 text-sm text-muted">Painel de controle</p>
            <h1 className="font-display text-3xl font-semibold tracking-tight md:text-4xl">Olá, Straut</h1>
          </div>
          <div className="flex w-full gap-2 text-sm sm:w-auto">
            <Stat n={pendingClient} label="aguardando cliente" />
            <Stat
              n={attention.length}
              label="pedem sua atenção"
              accent={attention.length > 0}
              onClick={attention.length > 0 ? () => document.getElementById("atencao")?.scrollIntoView({ behavior: "smooth", block: "start" }) : undefined}
            />
            <Stat n={toPublish} label="prontos para postar" />
          </div>
        </div>

        {trendWeeks > 0 && (
          <Link
            href="/tendencias"
            className="mb-6 flex items-center gap-3 rounded-2xl border px-4 py-3 transition hover:-translate-y-px"
            style={{ borderColor: "#e9cfc2", background: "#fbf3ee" }}
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-paper" style={{ background: "#b9583a" }}>
              <Sparkles size={17} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold">Tendências para aprovar</span>
              <span className="block text-xs text-muted">
                {trendWeeks} {trendWeeks === 1 ? "semana espera" : "semanas esperam"} sua revisão antes de ir para as clientes
              </span>
            </span>
            <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-medium" style={{ background: "#f4ece6", color: "#9a4429" }}>
              Revisar <ArrowUpRight size={12} />
            </span>
          </Link>
        )}

        {/* Clientes */}
        <section className="mb-8">
          <SectionTitle
            right={
              <div className="flex items-center gap-3">
                {lastSync && <span className="hidden text-[11px] text-muted sm:inline">mLabs {syncShort(lastSync)}</span>}
                <button
                  onClick={() => setForm("new")}
                  className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl bg-ink px-3 py-1.5 text-xs font-medium text-paper hover:bg-graphite"
                >
                  <Plus size={14} /> Nova cliente
                </button>
              </div>
            }
          >
            Clientes ativas <span className="ml-1 font-normal normal-case tracking-normal text-muted">({active.length})<span className="hidden sm:inline"> · Instagram de 1 a {Number(today.slice(8))} de {MONTHS[Number(today.slice(5, 7)) - 1].toLowerCase()}</span></span>
          </SectionTitle>
          <div className="thin-scroll -mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-1 md:mx-0 md:grid md:grid-cols-3 md:overflow-visible md:px-0 xl:grid-cols-5">
            {active.map((c) => (
              <ClientCard
                key={c.id}
                client={c}
                summary={summaries.get(c.id) ?? null}
                pending={store.blocks.filter((b) => b.clientId === c.id && b.status === "aguardando_aprovacao").length}
                copied={copied === c.slug}
                onCopy={() => copyLink(c.slug)}
                onManage={() => setForm(c.id)}
              />
            ))}
            {active.length === 0 && (
              <button onClick={() => setForm("new")} className="flex w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-sand p-6 text-sm text-graphite hover:bg-paper md:col-span-3">
                <Plus size={16} /> Cadastrar a primeira cliente
              </button>
            )}
          </div>

        </section>

        <div className="grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-[minmax(0,1fr)_320px]">
          {/* Calendário geral */}
          <section className="min-w-0">
            <SectionTitle>Calendário geral</SectionTitle>
            <Calendar
              blocks={filtered}
              year={ym.y}
              month={ym.m}
              onMonthChange={(y, m) => setYm({ y, m })}
              onOpen={setOpen}
              onMove={(id, date) => store.updateBlock(id, { date })}
              events={shownEvents}
              onOpenEvent={openEvent}
              onMoveEvent={(id, date) => store.updateEvent(id, { date })}
              clientsById={store.clientById}
              showNews
              headerExtra={
                <div className="inline-flex rounded-xl border border-mist bg-cream/60 p-1">
                  {(["todos", "posts", "roteiros"] as Kind[]).map((k) => (
                    <button
                      key={k}
                      onClick={() => setKind(k)}
                      className={`rounded-lg px-3 py-1 text-xs font-medium capitalize transition ${kind === k ? "bg-ink text-paper" : "text-graphite hover:bg-paper"}`}
                    >
                      {k}
                    </button>
                  ))}
                </div>
              }
              toolbar={
                <div className="flex flex-col gap-2 md:flex-row md:items-center">
                <div className="thin-scroll -mx-4 flex items-center gap-1.5 overflow-x-auto px-4 pb-0.5 md:mx-0 md:flex-1 md:flex-wrap md:overflow-visible md:px-0 md:pb-0">
                  {active.map((c) => {
                    const on = selected.size === 0 || selected.has(c.id);
                    return (
                      <button
                        key={c.id}
                        onClick={() => toggleClient(c.id)}
                        aria-pressed={on}
                        className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-xs transition ${on ? "border-sand bg-paper text-ink" : "border-transparent bg-mist/60 text-muted line-through"}`}
                      >
                        <span className="h-2 w-2 rounded-full" style={{ background: on ? c.color : "#bdb8b2" }} />
                        {c.name.replace(/^Dra?\. /, "")}
                      </button>
                    );
                  })}
                  {selected.size > 0 && (
                    <button onClick={() => setSelected(new Set())} className="shrink-0 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium text-graphite underline-offset-2 hover:underline">
                      Mostrar todas
                    </button>
                  )}
                </div>
                  <span className="text-xs text-muted md:ml-auto md:shrink-0">
                    {filtered.filter((b) => inMonth(b.date, ym.y, ym.m)).length} itens em {MONTHS[ym.m].toLowerCase()}
                  </span>
                </div>
              }
            />
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <StatusLegend />
              <span className="hidden text-[11px] text-muted md:inline">Arraste um bloco para mudar a data</span>
            </div>
          </section>

          {/* Lateral */}
          <aside className="flex flex-col gap-8">
            <section>
              <SectionTitle>Posts do mês x contrato</SectionTitle>
              <div className="flex flex-col gap-4 rounded-2xl border border-mist bg-paper p-4">
                <p className="-mb-1 text-xs text-muted">{MONTHS[ym.m]} de {ym.y}</p>
                {active.map((c) => (
                  <ProgressBar key={c.id} client={c} blocks={store.blocks} year={ym.y} month={ym.m} />
                ))}
                <div className="border-t border-mist pt-3"><ProgressLegend /></div>
              </div>
            </section>

            <section id="atencao" className="scroll-mt-4">
              <SectionTitle right={attention.length > 0 && <span className="rounded-full bg-[#b9583a] px-2 text-[11px] font-semibold leading-[18px] text-paper">{attention.length}</span>}>
                Precisa da sua atenção
              </SectionTitle>
              <div className="rounded-2xl border border-mist bg-paper">
                {attention.length === 0 ? (
                  <p className="flex items-center gap-2 p-4 text-sm text-muted"><Bell size={15} /> Nenhuma sugestão, comentário ou arquivo pendente.</p>
                ) : (
                  <ul className="divide-y divide-mist">
                    {attention.map((a) => {
                      const c = store.clientById(a.clientId)!;
                      const b = store.blocks.find((x) => x.id === a.blockId)!;
                      return (
                        <li key={a.blockId + a.icon}>
                          <Link href={`/c/${c.slug}?bloco=${a.blockId}`} className="flex gap-3 p-4 hover:bg-cream/60">
                            <span className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${a.icon === "file" ? "bg-[#f8eedd] text-[#a87021]" : "bg-[#f6e3dc] text-[#b9583a]"}`}>
                              {a.icon === "sug" ? <Pencil size={13} /> : a.icon === "com" ? <MessageCircle size={13} /> : <ImageOff size={13} />}
                            </span>
                            <span className="min-w-0">
                              <span className="block text-[11px] font-semibold uppercase tracking-wide" style={{ color: c.color }}>{c.name}</span>
                              <span className="block truncate text-sm text-ink">{a.title}</span>
                              <span className="line-clamp-2 text-xs text-muted">{a.text} · {FORMATS[b.format].label} de {formatShort(b.date)}</span>
                            </span>
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </section>
          </aside>
        </div>
      </main>

      {open && <BlockModal key={open} blockId={open} mode="straut" showClient onClose={() => setOpen(null)} />}
      {trashOpen && (
        <TrashDrawer
          onClose={() => setTrashOpen(false)}
          inactive={inactive}
          onManageClient={(id) => { setTrashOpen(false); setForm(id); }}
        />
      )}
      {form === "new" && <ClientForm onClose={() => setForm(null)} />}
      {editing && <ClientForm key={editing.id} client={editing} onClose={() => setForm(null)} />}
    </div>
  );
}

/** Cartão da cliente: identificação, desempenho no Instagram do mês, aprovações e atalhos. */
function ClientCard({ client: c, summary, pending, copied, onCopy, onManage }: {
  client: Client; summary: Summary | null; pending: number; copied: boolean; onCopy: () => void; onManage: () => void;
}) {
  return (
    <div className="group relative flex w-[264px] shrink-0 snap-start flex-col rounded-2xl border border-mist bg-paper p-4 transition hover:border-sand md:w-auto">
      <span className="absolute left-4 right-4 top-0 h-[3px] rounded-b" style={{ background: c.color }} />
      <div className="mb-3 flex items-center gap-2.5">
        <ClientAvatar client={c} />
        <div className="min-w-0 flex-1">
          <p className="truncate font-display text-[15px] font-semibold leading-tight">{c.name}</p>
          <p className="truncate text-xs text-muted">{c.specialty}</p>
          <p className="mt-0.5 truncate text-xs text-graphite">
            {pending > 0 ? <><span className="font-semibold">{pending}</span> aguardando aprovação</> : "Tudo aprovado"}
          </p>
        </div>
        <button
          onClick={onManage}
          aria-label={`Gestão de ${c.name}`}
          title="Gestão da cliente"
          className="-mr-1.5 shrink-0 self-start rounded-lg p-1.5 text-muted hover:bg-cream hover:text-ink"
        >
          <Settings2 size={15} />
        </button>
      </div>
      <Link href={`/c/${c.slug}`} className="-mx-1 flex flex-1 flex-col rounded-xl px-1 py-0.5 hover:bg-cream/50" aria-label={`Desempenho de ${c.name}`}>
        {summary ? <CardMetrics s={summary} /> : <CardMetricsWaiting />}
      </Link>
      <div className="mt-3 flex gap-1.5">
        <Link href={`/c/${c.slug}`} className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-ink px-2.5 py-1.5 text-xs font-medium text-paper hover:bg-graphite">
          Abrir página <ArrowUpRight size={13} />
        </Link>
        <button
          onClick={onCopy}
          aria-label="Copiar link da cliente"
          title="Copiar link para a cliente"
          className="inline-flex items-center justify-center rounded-lg border border-sand px-2 text-graphite hover:bg-cream"
        >
          {copied ? <Check size={14} /> : <Link2 size={14} />}
        </button>
      </div>
    </div>
  );
}

function Stat({ n, label, accent = false, onClick }: { n: number; label: string; accent?: boolean; onClick?: () => void }) {
  const cls = `flex-1 rounded-xl border px-3 py-2 text-left sm:flex-none ${accent ? "border-[#ecd3c8] bg-[#fdf8f6]" : "border-mist bg-paper"}`;
  const body = (
    <>
      <p className={`font-display text-xl font-semibold leading-none ${accent ? "text-[#b9583a]" : ""}`}>{n}</p>
      <p className="mt-1 text-[11px] leading-tight text-muted">{label}</p>
    </>
  );
  // No celular a lista de atenção fica no fim da página: o número leva até ela.
  return onClick
    ? <button onClick={onClick} className={`${cls} transition hover:border-[#d9b3a3] lg:pointer-events-none`}>{body}</button>
    : <div className={cls}>{body}</div>;
}

/** O que falta enviar num post (vazio = está completo). Roteiros e posts publicados não entram. */
function missingMedia(b: Block): string {
  if (b.format === "roteiro" || b.status === "publicado") return "";
  const has = (k: Block["media"][number]["kind"]) => b.media.some((m) => m.kind === k);
  if (b.format === "reels") {
    const video = has("video"), cover = has("cover");
    if (!video && !cover) return "Falta enviar o vídeo e a capa";
    if (!video) return "Falta enviar o vídeo";
    if (!cover) return "Falta enviar a capa";
    return "";
  }
  if (!has("image")) return b.format === "carrossel" ? "Falta enviar as imagens do carrossel" : "Falta enviar a foto";
  return "";
}
