"use client";

import { ArrowLeft, ArrowUpRight, Check, ChevronDown, Loader2, Sparkles } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { deleteTrendItem, publishTrendWeek, saveTrendItem, trendToScript } from "@/app/actions";
import { ClientAvatar } from "@/components/MetricsOverview";
import { Editor, StoriesModal, Week, weekLabel } from "@/components/TrendsView";
import { Logo } from "@/components/ui";
import { todayYmd } from "@/lib/dates";
import { useStore } from "@/lib/store";
import type { Client, TrendInput, TrendItem, TrendKind } from "@/lib/types";

const CLAY = "#b9583a";
const GREEN_TEXT = "#3f6b46";

type Group = { key: string; client: Client; week: string; items: TrendItem[]; published: boolean };

/**
 * Aprovação de tendências (painel principal): todas as semanas que os bots gravaram como rascunho,
 * de todas as clientes, para revisar, editar e liberar sem abrir a página de cada uma.
 */
export default function TrendsApproval({ initialItems }: { initialItems: TrendItem[] }) {
  const router = useRouter();
  const store = useStore();
  const [items, setItems] = useState(initialItems);
  const [saving, setSaving] = useState(0);
  const [editing, setEditing] = useState<{ item?: TrendItem; kind: TrendKind; clientId: string; week: string } | null>(null);
  const [stories, setStories] = useState<{ clientId: string; week: string } | null>(null);
  /** Semanas já liberadas que a Straut reabriu para olhar de novo. */
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  const groups = useMemo(() => {
    const map = new Map<string, Group>();
    items.forEach((i) => {
      const client = store.clientById(i.clientId);
      if (!client) return;
      const key = `${i.clientId}|${i.weekOf}`;
      const g = map.get(key) ?? { key, client, week: i.weekOf, items: [], published: true };
      g.items.push(i);
      g.published &&= i.published;
      map.set(key, g);
    });
    return [...map.values()].sort((a, b) => a.week.localeCompare(b.week) || a.client.name.localeCompare(b.client.name, "pt-BR"));
  }, [items, store]);
  const pending = groups.filter((g) => !g.published);

  const save = async <T,>(fn: () => Promise<{ ok: true; data: T } | { ok: false; error: string }>): Promise<T | null> => {
    setSaving((n) => n + 1);
    try {
      const r = await fn();
      if (!r.ok) { alert(r.error); router.refresh(); return null; }
      return r.data;
    } catch {
      alert("Sem conexão com o servidor. Verifique sua internet e tente novamente.");
      return null;
    } finally {
      setSaving((n) => n - 1);
    }
  };

  const submit = async (input: TrendInput) => {
    if (!editing) return;
    const saved = await save(() => saveTrendItem(editing.item?.id ?? null, editing.clientId, editing.week, input));
    if (!saved) return;
    setItems((list) => (editing.item ? list.map((i) => (i.id === saved.id ? saved : i)) : [...list, saved]));
    setEditing(null);
  };
  const remove = async (item: TrendItem) => {
    if (!confirm("Excluir este item? Ele fica 30 dias na Lixeira do painel.")) return;
    setItems((list) => list.filter((i) => i.id !== item.id));
    setEditing(null);
    await save(() => deleteTrendItem(item.id));
  };
  const publish = async (g: Group, on: boolean) => {
    setItems((list) => list.map((i) => (i.clientId === g.client.id && i.weekOf === g.week ? { ...i, published: on } : i)));
    setExpanded((s) => { const n = new Set(s); n.delete(g.key); return n; });
    await save(() => publishTrendWeek(g.client.id, g.week, on));
  };
  const toScript = async (item: TrendItem) => {
    const slug = store.clientById(item.clientId)?.slug;
    const id = await save(() => trendToScript(item.id, todayYmd()));
    if (id && slug) router.push(`/c/${slug}?bloco=${id}`);
  };
  const toggle = (key: string) => setExpanded((s) => { const n = new Set(s); if (n.has(key)) n.delete(key); else n.add(key); return n; });

  const storiesClient = stories && store.clientById(stories.clientId);

  return (
    <div className="min-h-dvh pb-24">
      <header className="border-b border-mist bg-paper">
        <div className="mx-auto flex max-w-[960px] items-center justify-between gap-3 px-4 py-3.5 md:px-8">
          <div className="flex items-center gap-3">
            <Link href="/" className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-graphite hover:bg-cream">
              <ArrowLeft size={14} /> Painel
            </Link>
            <Logo className="h-4" />
            {(saving > 0 || store.busy) && <Loader2 size={15} className="animate-spin text-muted" aria-label="Salvando" />}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[960px] px-4 pt-7 md:px-8 md:pt-10">
        <h1 className="flex items-center gap-2.5 font-display text-3xl font-semibold tracking-tight md:text-4xl">
          <Sparkles size={26} style={{ color: CLAY }} /> Aprovar tendências
        </h1>
        <p className="mt-1 text-sm text-muted">
          {pending.length
            ? `${pending.length} ${pending.length === 1 ? "semana espera" : "semanas esperam"} sua revisão. A cliente só vê depois que você libera.`
            : "Tudo revisado. As clientes já veem as semanas liberadas."}
        </p>

        {groups.length === 0 ? (
          <div className="mt-8 rounded-2xl border border-dashed border-sand bg-paper px-6 py-14 text-center">
            <Check size={22} className="mx-auto mb-3" style={{ color: GREEN_TEXT }} />
            <p className="font-display text-lg font-semibold">Nada para aprovar</p>
            <p className="mx-auto mt-1 max-w-sm text-sm text-muted">Quando a Social Media gravar as tendências da semana, elas aparecem aqui.</p>
          </div>
        ) : (
          <div className="mt-7 flex flex-col gap-5">
            {groups.map((g) => {
              const open = !g.published || expanded.has(g.key);
              return (
                <section key={g.key} className="rounded-2xl border border-mist bg-paper">
                  <div className="flex flex-wrap items-center gap-3 px-4 py-3.5 md:px-5">
                    <ClientAvatar client={g.client} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">{g.client.name}</p>
                      <p className="text-xs text-muted">Semana de {weekLabel(g.week)} · {g.items.length} {g.items.length === 1 ? "item" : "itens"}</p>
                    </div>
                    {g.published && (
                      <button
                        onClick={() => toggle(g.key)}
                        aria-expanded={open}
                        className="inline-flex items-center gap-1.5 rounded-full bg-[#e9f1e9] px-2.5 py-1 text-[11px] font-medium"
                        style={{ color: GREEN_TEXT }}
                      >
                        <Check size={12} /> Liberada
                        <ChevronDown size={13} className={`transition ${open ? "rotate-180" : ""}`} />
                      </button>
                    )}
                    <Link
                      href={`/c/${g.client.slug}/tendencias`}
                      className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-muted hover:bg-cream hover:text-ink"
                    >
                      Aba da cliente <ArrowUpRight size={13} />
                    </Link>
                  </div>
                  {open && (
                    <div className="border-t border-mist px-4 pb-5 pt-4 md:px-5">
                      <Week
                        items={g.items}
                        canEdit
                        onEdit={(item) => setEditing({ item, kind: item.kind, clientId: g.client.id, week: g.week })}
                        onAdd={(kind) => setEditing({ kind, clientId: g.client.id, week: g.week })}
                        onPublish={(on) => publish(g, on)}
                        onOpenStories={() => setStories({ clientId: g.client.id, week: g.week })}
                        onToScript={toScript}
                      />
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        )}
      </main>

      {editing && (
        <Editor
          kind={editing.kind}
          item={editing.item}
          onClose={() => setEditing(null)}
          onSave={submit}
          onDelete={editing.item ? () => remove(editing.item!) : undefined}
        />
      )}
      {stories && storiesClient && (
        <StoriesModal
          clientName={storiesClient.name}
          week={stories.week}
          items={items.filter((i) => i.clientId === stories.clientId && i.weekOf === stories.week && i.kind === "stories").sort((a, b) => a.position - b.position)}
          canEdit
          onClose={() => setStories(null)}
          onEdit={(item) => { setStories(null); setEditing({ item, kind: "stories", clientId: item.clientId, week: item.weekOf }); }}
          onAdd={() => { const s = stories; setStories(null); setEditing({ kind: "stories", clientId: s.clientId, week: s.week }); }}
        />
      )}
    </div>
  );
}
