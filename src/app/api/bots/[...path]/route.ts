import { NextResponse, type NextRequest } from "next/server";
import {
  ApiError, UUID, acceptSuggestionApi, advanceApi, attachMediaApi, checkBot, checkKey, checkRate, clientBlocks,
  clientSummary, commentApi, createBlockApi, deleteBlockApi, deleteMediaApi, getBlockApi, listClients, logRequest,
  pendencies, publishApi, reorderApi, searchBlocks, sendForApprovalApi, updateBlockApi, uploadUrls,
  clientMetrics, clientProductionDays, createProductionDayApi, getProductionDay, updateProductionDayApi, deleteProductionDayApi,
  setProductionOrderApi, setProductionStateApi, setProductionListApi, clientTrends, createTrendApi, getTrendApi, updateTrendApi, deleteTrendApi,
  trendToScriptApi, saveMetricsApi, newsApi, clientDocs, getDocApi, docUploadUrl, registerDocApi,
} from "@/lib/bots";

/*
 * API dos bots: /api/bots/...
 * Documentação: straut-team/integracoes/api-dos-bots.md
 */

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ path: string[] }> };
type Handler = (a: { seg: string[]; q: URLSearchParams; bot: string; body: () => Promise<Record<string, unknown>> }) => Promise<unknown>;

const routes: { method: string; pattern: string[]; run: Handler; status?: number }[] = [
  // Leitura
  { method: "GET", pattern: ["clientes"], run: () => listClients() },
  { method: "GET", pattern: ["clientes", ":slug", "resumo"], run: ({ seg, q }) => clientSummary(seg[1], q.get("mes")) },
  { method: "GET", pattern: ["clientes", ":slug", "blocos"], run: ({ seg, q }) => clientBlocks(seg[1], q) },
  { method: "GET", pattern: ["pendencias"], run: () => pendencies() },
  { method: "GET", pattern: ["novidades"], run: ({ q, bot }) => newsApi(bot, q) },
  { method: "GET", pattern: ["blocos"], run: ({ q }) => searchBlocks(q) },
  { method: "GET", pattern: ["blocos", ":id"], run: ({ seg }) => getBlockApi(seg[1]) },
  // Escrita (nada destrutivo)
  { method: "POST", pattern: ["clientes", ":slug", "blocos"], status: 201, run: async ({ seg, bot, body }) => createBlockApi(seg[1], bot, await body()) },
  { method: "PATCH", pattern: ["blocos", ":id"], run: async ({ seg, bot, body }) => updateBlockApi(seg[1], bot, await body()) },
  { method: "POST", pattern: ["blocos", ":id", "upload-url"], run: async ({ seg, body }) => uploadUrls(seg[1], await body()) },
  { method: "POST", pattern: ["blocos", ":id", "midias"], run: async ({ seg, bot, body }) => attachMediaApi(seg[1], bot, await body()) },
  { method: "PUT", pattern: ["blocos", ":id", "ordem-midias"], run: async ({ seg, bot, body }) => reorderApi(seg[1], bot, await body()) },
  { method: "POST", pattern: ["blocos", ":id", "avancar"], run: ({ seg, bot }) => advanceApi(seg[1], bot) },
  { method: "POST", pattern: ["blocos", ":id", "enviar-para-aprovacao"], run: ({ seg, bot }) => sendForApprovalApi(seg[1], bot) },
  { method: "POST", pattern: ["blocos", ":id", "comentarios"], run: async ({ seg, bot, body }) => commentApi(seg[1], bot, await body()) },
  { method: "POST", pattern: ["blocos", ":id", "publicar"], run: ({ seg, bot }) => publishApi(seg[1], bot) },
  { method: "POST", pattern: ["blocos", ":id", "aceitar-sugestao"], run: ({ seg, bot }) => acceptSuggestionApi(seg[1], bot) },
  // Apagar = lixeira (30 dias, restaurável pelo painel)
  { method: "DELETE", pattern: ["blocos", ":id"], run: ({ seg, bot }) => deleteBlockApi(seg[1], bot) },
  { method: "DELETE", pattern: ["blocos", ":id", "midias", ":midia"], run: ({ seg, bot }) => deleteMediaApi(seg[1], seg[3], bot) },

  // Documentos da cliente (PDF). Apagar só pelo painel.
  { method: "GET", pattern: ["clientes", ":slug", "documentos"], run: ({ seg, q }) => clientDocs(seg[1], q) },
  { method: "POST", pattern: ["clientes", ":slug", "documentos", "upload-url"], run: async ({ seg, body }) => docUploadUrl(seg[1], await body()) },
  { method: "POST", pattern: ["clientes", ":slug", "documentos"], status: 201, run: async ({ seg, bot, body }) => registerDocApi(seg[1], bot, await body()) },
  { method: "GET", pattern: ["documentos", ":id"], run: ({ seg }) => getDocApi(seg[1]) },

  // Métricas do Instagram (só leitura)
  { method: "GET", pattern: ["clientes", ":slug", "metricas"], run: ({ seg, q }) => clientMetrics(seg[1], q) },
  // Gravação dos números do mLabs: só a Analista
  { method: "PUT", pattern: ["clientes", ":slug", "metricas"], run: async ({ seg, bot, body }) => saveMetricsApi(seg[1], bot, await body()) },

  // Dias de produção
  { method: "GET", pattern: ["clientes", ":slug", "producao"], run: ({ seg, q }) => clientProductionDays(seg[1], q) },
  { method: "POST", pattern: ["clientes", ":slug", "producao"], status: 201, run: async ({ seg, body }) => createProductionDayApi(seg[1], await body()) },
  { method: "GET", pattern: ["producao", ":id"], run: ({ seg }) => getProductionDay(seg[1]) },
  { method: "PATCH", pattern: ["producao", ":id"], run: async ({ seg, body }) => updateProductionDayApi(seg[1], await body()) },
  { method: "DELETE", pattern: ["producao", ":id"], run: ({ seg, bot }) => deleteProductionDayApi(seg[1], bot) },
  { method: "PUT", pattern: ["producao", ":id", "ordem"], run: async ({ seg, body }) => setProductionOrderApi(seg[1], await body()) },
  { method: "PUT", pattern: ["producao", ":id", "lista"], run: async ({ seg, body }) => setProductionListApi(seg[1], await body()) },
  { method: "PUT", pattern: ["producao", ":id", "roteiros", ":bloco"], run: async ({ seg, body }) => setProductionStateApi(seg[1], seg[3], await body()) },

  // Aba Tendências (rascunhos; liberar para a cliente só pelo painel)
  { method: "GET", pattern: ["clientes", ":slug", "tendencias"], run: ({ seg, q }) => clientTrends(seg[1], q) },
  { method: "POST", pattern: ["clientes", ":slug", "tendencias"], status: 201, run: async ({ seg, bot, body }) => createTrendApi(seg[1], bot, await body()) },
  { method: "GET", pattern: ["tendencias", ":id"], run: ({ seg }) => getTrendApi(seg[1]) },
  { method: "PATCH", pattern: ["tendencias", ":id"], run: async ({ seg, body }) => updateTrendApi(seg[1], await body()) },
  { method: "DELETE", pattern: ["tendencias", ":id"], run: ({ seg, bot }) => deleteTrendApi(seg[1], bot) },
  { method: "POST", pattern: ["tendencias", ":id", "virar-roteiro"], status: 201, run: async ({ seg, bot, body }) => trendToScriptApi(seg[1], bot, await body()) },
];

const matches = (pattern: string[], seg: string[]) =>
  pattern.length === seg.length && pattern.every((p, i) => p.startsWith(":") || p === seg[i]);

async function handle(req: NextRequest, ctx: Ctx) {
  const seg = (await ctx.params).path ?? [];
  const route = `/${seg.join("/")}`;
  const blockId = seg[0] === "blocos" && UUID.test(seg[1] ?? "") ? seg[1] : null;
  let bot = "desconhecido";
  let status = 200;
  let payload: unknown;
  let authed = false;

  try {
    checkKey(req.headers.get("authorization"));
    authed = true;
    bot = checkBot(req.headers.get("x-bot"));
    await checkRate(bot);

    const candidates = routes.filter((r) => matches(r.pattern, seg));
    const r = candidates.find((x) => x.method === req.method);
    if (!r) {
      throw candidates.length
        ? new ApiError(405, `Método não aceito aqui. Use: ${candidates.map((x) => x.method).join(", ")}.`)
        : new ApiError(404, "Rota não encontrada. Veja a documentação em straut-team/integracoes/api-dos-bots.md.");
    }
    const body = async () => {
      try {
        const j = await req.json();
        if (!j || typeof j !== "object" || Array.isArray(j)) throw new Error();
        return j as Record<string, unknown>;
      } catch {
        throw new ApiError(400, "Corpo da requisição precisa ser um JSON (objeto).");
      }
    };
    payload = { ok: true, dados: await r.run({ seg, q: req.nextUrl.searchParams, bot, body }) };
    status = r.status ?? 200;
  } catch (e) {
    if (e instanceof ApiError) {
      status = e.status;
      payload = { ok: false, erro: e.message };
    } else {
      console.error("[api/bots]", req.method, route, e);
      status = 500;
      payload = { ok: false, erro: "Erro interno. Tente de novo; se continuar, avise o Guilherme." };
    }
  }

  // Registro (só de quem tem a chave, para ninguém encher a tabela de fora)
  if (authed) await logRequest({ bot, method: req.method, route, blockId, status }).catch((e) => console.error("[api/bots] log", e));

  return NextResponse.json(payload, { status, headers: { "Cache-Control": "no-store" } });
}

export const GET = handle;
export const POST = handle;
export const PATCH = handle;
export const PUT = handle;
export const DELETE = handle;
