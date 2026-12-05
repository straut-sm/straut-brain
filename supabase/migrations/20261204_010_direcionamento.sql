-- Direcionamento do roteiro: orientações de gravação (enquadramento, cenário, tom, o que mostrar).
-- O campo "roteiro" (script) fica só com o que a cliente vai falar. A cliente vê, mas não sugere mudanças.
alter table blocks add column if not exists direction text not null default '';

-- Sugestão da cliente: desde 04/12/2026 pode trazer legenda e roteiro juntos.
-- Formato novo: { "at": "...", "parts": [{ "field": "caption" | "script", "original": "...", "proposed": "..." }] }.
-- O formato antigo ({ field, original, proposed, at }) continua sendo lido.
