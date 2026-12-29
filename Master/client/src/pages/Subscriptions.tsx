import { useMemo, useState } from "react";
import { PanelLayout } from "@/components/PanelLayout";
import { Button } from "@/components/ui/Button";
import { trpc } from "@/lib/trpc";

const money = (cents: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(cents / 100);
const monthNames = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
const statusLabels: Record<string, string> = {
  paid: "Pago", pending: "Pendente", overdue: "Vencido", failed: "Falhou",
  refunded: "Estornado", free: "Grátis", trial: "Teste grátis", canceled: "Cancelada",
};
const statusClasses: Record<string, string> = {
  paid: "bg-emerald-100 text-emerald-800", pending: "bg-amber-100 text-amber-800",
  overdue: "bg-red-100 text-red-800", failed: "bg-red-100 text-red-800",
  refunded: "bg-slate-100 text-slate-700", free: "bg-slate-100 text-slate-700",
  trial: "bg-blue-100 text-blue-800", canceled: "bg-slate-100 text-slate-700",
};

export default function Subscriptions() {
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [statusFilter, setStatusFilter] = useState("all");
  const [search, setSearch] = useState("");
  const query = trpc.masterPanel.billing.monthlyLedger.useQuery({ year, month });
  const rows = query.data ?? [];
  const filtered = useMemo(() => rows.filter(row => {
    const matchesStatus = statusFilter === "all" || row.status === statusFilter;
    const term = search.trim().toLocaleLowerCase("pt-BR");
    const matchesSearch = !term || row.restaurantName.toLocaleLowerCase("pt-BR").includes(term)
      || (row.contactName ?? "").toLocaleLowerCase("pt-BR").includes(term)
      || (row.contactEmail ?? "").toLocaleLowerCase("pt-BR").includes(term);
    return matchesStatus && matchesSearch;
  }), [rows, statusFilter, search]);
  const totals = useMemo(() => ({
    paid: filtered.filter(row => row.status === "paid").reduce((sum, row) => sum + row.amountCents, 0),
    pending: filtered.filter(row => row.status === "pending").reduce((sum, row) => sum + row.amountCents, 0),
    overdue: filtered.filter(row => row.status === "overdue" || row.status === "failed").reduce((sum, row) => sum + row.amountCents, 0),
  }), [filtered]);

  const exportCsv = () => {
    const header = ["Estabelecimento", "Responsável", "E-mail", "Mês", "Plano", "Valor", "Vencimento", "Pagamento", "Situação", "Gateway"];
    const lines = filtered.map(row => [
      row.restaurantName, row.contactName ?? "", row.contactEmail ?? "",
      `${String(month).padStart(2, "0")}/${year}`, row.planName,
      (row.amountCents / 100).toFixed(2).replace(".", ","),
      row.dueAt ? new Date(row.dueAt).toLocaleDateString("pt-BR") : "",
      row.paidAt ? new Date(row.paidAt).toLocaleDateString("pt-BR") : "",
      statusLabels[row.status] ?? row.status, row.gateway ?? "",
    ]);
    const csv = [header, ...lines].map(line => line.map(value => `"${String(value).replace(/"/g, '""')}"`).join(";")).join("\n");
    const blob = new Blob(["\\ufeff", csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `dishy-assinaturas-${year}-${String(month).padStart(2, "0")}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <PanelLayout>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-ink">Assinaturas</h1>
          <p className="mt-1 text-sm text-ink-soft">Acompanhamento mensal das cobranças de todos os estabelecimentos.</p>
        </div>
        <Button variant="outline" onClick={exportCsv} disabled={!filtered.length}>Exportar planilha CSV</Button>
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-2">
        <select value={month} onChange={event => setMonth(Number(event.target.value))} className="h-9 rounded-lg border border-border bg-paper-raised px-3 text-sm">
          {monthNames.map((name, index) => <option key={name} value={index + 1}>{name}</option>)}
        </select>
        <select value={year} onChange={event => setYear(Number(event.target.value))} className="h-9 rounded-lg border border-border bg-paper-raised px-3 text-sm">
          {[now.getFullYear() - 2, now.getFullYear() - 1, now.getFullYear(), now.getFullYear() + 1].map(value => <option key={value} value={value}>{value}</option>)}
        </select>
        <select value={statusFilter} onChange={event => setStatusFilter(event.target.value)} className="h-9 rounded-lg border border-border bg-paper-raised px-3 text-sm">
          <option value="all">Todas as situações</option>
          {Object.entries(statusLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
        <input value={search} onChange={event => setSearch(event.target.value)} placeholder="Buscar estabelecimento..." className="h-9 min-w-52 rounded-lg border border-border bg-paper-raised px-3 text-sm" />
        <Button variant="outline" onClick={() => void query.refetch()} disabled={query.isFetching}>{query.isFetching ? "Atualizando…" : "Atualizar"}</Button>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-border bg-paper-raised p-4"><p className="text-xs text-ink-soft">Recebido no mês</p><p className="mt-1 text-xl font-bold text-emerald-700">{money(totals.paid)}</p></div>
        <div className="rounded-xl border border-border bg-paper-raised p-4"><p className="text-xs text-ink-soft">A receber</p><p className="mt-1 text-xl font-bold text-amber-700">{money(totals.pending)}</p></div>
        <div className="rounded-xl border border-border bg-paper-raised p-4"><p className="text-xs text-ink-soft">Vencido / falhou</p><p className="mt-1 text-xl font-bold text-red-700">{money(totals.overdue)}</p></div>
      </div>

      <div className="mt-4 overflow-x-auto rounded-xl border border-border bg-paper-raised">
        <table className="w-full min-w-[1050px] text-sm">
          <thead><tr className="border-b border-border text-left text-xs font-semibold uppercase tracking-wide text-ink-soft">
            <th className="px-3 py-3">Estabelecimento</th><th className="px-3 py-3">Responsável</th><th className="px-3 py-3">Mês</th>
            <th className="px-3 py-3">Plano</th><th className="px-3 py-3 text-right">Valor</th><th className="px-3 py-3">Vencimento</th>
            <th className="px-3 py-3">Pagamento</th><th className="px-3 py-3">Situação</th>
          </tr></thead>
          <tbody>
            {filtered.map((row, index) => <tr key={row.paymentId ?? `subscription-${row.subscriptionId}-${index}`} className="border-b border-border last:border-0 hover:bg-paper">
              <td className="px-3 py-3"><a href={`/restaurantes/${row.restaurantId}`} className="font-medium text-accent hover:underline">{row.restaurantName}</a>{row.contactEmail ? <p className="text-xs text-ink-soft">{row.contactEmail}</p> : null}</td>
              <td className="px-3 py-3">{row.contactName || "—"}</td><td className="px-3 py-3">{String(month).padStart(2, "0")}/{year}</td>
              <td className="px-3 py-3">{row.planName}</td><td className="px-3 py-3 text-right font-medium tabular-nums">{money(row.amountCents)}</td>
              <td className="px-3 py-3">{row.dueAt ? new Date(row.dueAt).toLocaleDateString("pt-BR") : "—"}</td>
              <td className="px-3 py-3">{row.paidAt ? new Date(row.paidAt).toLocaleDateString("pt-BR") : "—"}</td>
              <td className="px-3 py-3"><span className={`inline-flex rounded-full px-2 py-1 text-xs font-semibold ${statusClasses[row.status] ?? "bg-slate-100 text-slate-700"}`}>{statusLabels[row.status] ?? row.status}</span></td>
            </tr>)}
          </tbody>
        </table>
        {query.isLoading ? <p className="p-4 text-sm text-ink-soft">Carregando assinaturas…</p> : null}
        {query.error ? <p className="p-4 text-sm text-red-700">{query.error.message}</p> : null}
        {!query.isLoading && !query.error && filtered.length === 0 ? <p className="p-4 text-sm text-ink-soft">Nenhuma assinatura encontrada neste mês com os filtros selecionados.</p> : null}
        <div className="border-t border-border px-4 py-3 text-xs text-ink-soft">{filtered.length} registro(s) · {monthNames[month - 1]} de {year}</div>
      </div>
    </PanelLayout>
  );
}
