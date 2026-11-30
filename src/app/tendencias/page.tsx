import { redirect } from "next/navigation";
import { getAdmin } from "@/lib/auth";
import { loadAll, loadPendingTrends } from "@/lib/data";
import { StoreProvider } from "@/lib/store";
import TrendsApproval from "@/components/TrendsApproval";

export const dynamic = "force-dynamic";

/** Aprovação de tendências: tudo o que falta liberar, de todas as clientes, numa página só. */
export default async function Page() {
  if (!(await getAdmin())) redirect("/login");
  const [data, items] = await Promise.all([loadAll(), loadPendingTrends()]);
  return (
    <StoreProvider initial={data} role="straut">
      <TrendsApproval initialItems={items} />
    </StoreProvider>
  );
}
