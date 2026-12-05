// Sugestão da cliente: pode mexer na legenda, no roteiro ou nos dois de uma vez.
// No banco (blocks.suggestion): { at, parts: [{ field, original, proposed }] }.
// O formato antigo ({ field, original, proposed, at }) ainda é lido.
import type { Suggestion, SuggestionField, SuggestionPart } from "./types";

const FIELDS: SuggestionField[] = ["script", "caption"];

export function readSuggestion(raw: unknown): Suggestion | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as Record<string, unknown>;
  const at = String(r.at ?? "");
  const list = Array.isArray(r.parts) ? r.parts : r.field ? [r] : [];
  const parts = list
    .map((p) => p as Record<string, unknown>)
    .filter((p) => FIELDS.includes(p.field as SuggestionField))
    .map((p): SuggestionPart => ({ field: p.field as SuggestionField, original: String(p.original ?? ""), proposed: String(p.proposed ?? "") }))
    .sort((a, b) => FIELDS.indexOf(a.field) - FIELDS.indexOf(b.field));
  return parts.length ? { at, parts } : undefined;
}

/** Monta a sugestão só com os campos que mudaram (undefined se nada mudou). */
export function buildSuggestion(
  current: Record<SuggestionField, string>, proposed: Partial<Record<SuggestionField, string>>,
): Suggestion | undefined {
  const parts = FIELDS
    .filter((f) => proposed[f] !== undefined && proposed[f]!.trim() !== String(current[f] ?? "").trim())
    .map((f) => ({ field: f, original: current[f] ?? "", proposed: proposed[f]! }));
  return parts.length ? { at: new Date().toISOString(), parts } : undefined;
}

/** Os campos do bloco com o texto da cliente aplicado. */
export function applySuggestion(s: Suggestion) {
  return Object.fromEntries(s.parts.map((p) => [p.field, p.proposed])) as Partial<Record<SuggestionField, string>>;
}

/** "na legenda", "no roteiro" ou "no roteiro e na legenda". */
export function suggestionWhere(s: Suggestion) {
  return s.parts.map((p) => (p.field === "caption" ? "na legenda" : "no roteiro")).join(" e ");
}
