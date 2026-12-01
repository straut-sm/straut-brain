import type { Metadata } from "next";
import { loadSharedProduction } from "@/lib/data";
import { StoreProvider } from "@/lib/store";
import ProductionView from "@/components/ProductionView";
import { Logo } from "@/components/ui";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Gravação · Straut", robots: { index: false, follow: false } };

/** Link de gravação: o dia de produção sem login, para quem grava (marca, reordena e edita roteiros). */
export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const shared = await loadSharedProduction(token);
  if (!shared) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-ink px-6 text-center text-paper">
        <Logo className="h-5" invert />
        <p className="max-w-sm text-sm text-paper/70">Este link de gravação não está mais disponível. Peça um novo à equipe Straut.</p>
      </div>
    );
  }
  return (
    <StoreProvider initial={shared.data} role="cliente">
      <ProductionView
        slug={shared.slug}
        mode="gravacao"
        shareToken={token}
        eventId={shared.eventId}
        initialItems={shared.items}
        doneElsewhere={shared.doneElsewhere}
      />
    </StoreProvider>
  );
}
