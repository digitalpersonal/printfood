import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { supabaseService } from '../../services/supabaseService';
import { Business, Order, PrintJob } from '../../types';
import { DollarSign, ShoppingBag, TrendingUp, UtensilsCrossed, ArrowRight, Printer, Filter, RefreshCw, Trash2, Users, ShieldCheck, Loader2, CheckCircle2, AlertTriangle, RotateCcw, X } from 'lucide-react';
import { OrderHistory } from './OrderHistory';
import {
  PendingStoneCancel,
  buildStoneCancelUri,
  clearPendingStoneCancel,
  getPendingStoneCancel,
  launchStoneUri,
  parseStoneCancelResponse,
  printClosureOnStone,
  savePendingStoneCancel,
} from '../../lib/stoneSmartPos';
import { MasterSettlementModal } from './MasterSettlementModal';

interface AdminViewProps {
  business: Business | null;
  onNavigateToProducts?: () => void;
}

type PeriodType = 'dia' | 'semana' | 'mes' | 'turno_manha' | 'turno_tarde' | 'turno_noite' | 'print_queue';

export const AdminView: React.FC<AdminViewProps> = ({ business, onNavigateToProducts }) => {
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [period, setPeriod] = useState<PeriodType>('dia');
  const [selectedOperator, setSelectedOperator] = useState<string>('all');
  const [printSuccessMsg, setPrintSuccessMsg] = useState<string | null>(null);
  const [printJobs, setPrintJobs] = useState<PrintJob[]>([]);
  const [isMasterSettlementOpen, setIsMasterSettlementOpen] = useState(false);
  const [allBusinesses, setAllBusinesses] = useState<Business[]>(business ? [business] : []);
  const isMasterAdmin = supabaseService.getCurrentSessionUser()?.role === 'admin_geral';
  const [pendingStoneCancel, setPendingStoneCancel] = useState<PendingStoneCancel | null>(() => getPendingStoneCancel());
  const [manualAtkOrder, setManualAtkOrder] = useState<Order | null>(null);
  const [manualAtkValue, setManualAtkValue] = useState('');
  const [cancelNotice, setCancelNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const fetchOrders = () => {
    if (!business) return;
    Promise.all([
      supabaseService.getAllOrders(business.id),
      supabaseService.getPrintJobs(business.id)
    ]).then(([ordersData, jobsData]) => {
      setOrders(ordersData);
      setPrintJobs(jobsData);
      setLoading(false);
    });
  };

  useEffect(() => {
    fetchOrders();

    const handleUpdate = () => fetchOrders();
    window.addEventListener('printfood:order-created', handleUpdate);
    window.addEventListener('printfood:order-updated', handleUpdate);

    return () => {
      window.removeEventListener('printfood:order-created', handleUpdate);
      window.removeEventListener('printfood:order-updated', handleUpdate);
    };
  }, [business]);

  const confirmOrderCancellation = async (orderId: string, ticketNumber: string) => {
    clearPendingStoneCancel();
    setPendingStoneCancel(null);
    await supabaseService.cancelOrderPayment(orderId);
    fetchOrders();
    setCancelNotice({
      type: 'success',
      text: `Ficha #${ticketNumber} marcada como estornada/cancelada no caixa.`,
    });
  };

  useEffect(() => {
    const processCancelUrl = async (rawUrl: string) => {
      const pending = getPendingStoneCancel();
      const result = parseStoneCancelResponse(rawUrl);
      if (!result.isStoneCancelResponse || !pending) return;

      try {
        window.history.replaceState({}, document.title, window.location.pathname);
      } catch {
        // ignore
      }

      if (result.approved) {
        await confirmOrderCancellation(pending.orderId, pending.ticketNumber);
      } else {
        clearPendingStoneCancel();
        setPendingStoneCancel(null);
        setCancelNotice({
          type: 'error',
          text: result.message || 'Estorno cancelado ou não autorizado na maquininha Stone.',
        });
      }
    };

    processCancelUrl(window.location.href);

    const onCustomCancel = (e: Event) => {
      const evt = e as CustomEvent<string>;
      if (evt.detail) processCancelUrl(evt.detail);
    };
    const onUrlChange = () => processCancelUrl(window.location.href);

    window.addEventListener('printfood:stone-cancel-response', onCustomCancel);
    window.addEventListener('hashchange', onUrlChange);
    window.addEventListener('popstate', onUrlChange);

    const capApp = (window as any).Capacitor?.Plugins?.App;
    let capHandle: { remove?: () => void } | null = null;
    if (capApp && typeof capApp.addListener === 'function') {
      try {
        capHandle = capApp.addListener('appUrlOpen', (data: { url?: string }) => {
          if (data?.url) processCancelUrl(data.url);
        });
      } catch {
        // ignore
      }
    }

    return () => {
      window.removeEventListener('printfood:stone-cancel-response', onCustomCancel);
      window.removeEventListener('hashchange', onUrlChange);
      window.removeEventListener('popstate', onUrlChange);
      if (capHandle && typeof capHandle.remove === 'function') {
        capHandle.remove();
      }
    };
  }, [business]);

  const startStoneCancelFlow = (order: Order, atkToUse: string) => {
    const cleanAtk = atkToUse.trim();
    if (!cleanAtk) return;
    setCancelNotice(null);
    const pending: PendingStoneCancel = {
      orderId: order.id,
      ticketNumber: order.ticket_number,
      amount: order.total,
      atk: cleanAtk,
      created_at: new Date().toISOString(),
    };
    savePendingStoneCancel(pending);
    setPendingStoneCancel(pending);
    const cfg = supabaseService.getPrinterConfig();
    const { deeplink, intentUri } = buildStoneCancelUri({
      atk: cleanAtk,
      amount: order.total,
      returnScheme: cfg.stoneReturnScheme || 'printfood',
      editableAmount: false,
    });
    launchStoneUri(deeplink, intentUri);
  };

  const handleInitiateStoneCancel = (order: Order) => {
    if (order.stone_atk && order.stone_atk.trim()) {
      startStoneCancelFlow(order, order.stone_atk);
      return;
    }
    setManualAtkOrder(order);
    setManualAtkValue('');
  };

  const matchPeriod = (o: Order) => {
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const oDate = new Date(o.created_at || Date.now());
    const oTime = oDate.getTime();
    const oHour = oDate.getHours();

    if (period === 'dia') return oTime >= todayStart;
    if (period === 'semana') return oTime >= todayStart - 7 * 24 * 60 * 60 * 1000;
    if (period === 'mes') return oTime >= new Date(now.getFullYear(), now.getMonth(), 1).getTime();
    if (period === 'turno_manha') return oTime >= todayStart && oHour >= 6 && oHour < 14;
    if (period === 'turno_tarde') return oTime >= todayStart && oHour >= 14 && oHour < 22;
    if (period === 'turno_noite') return oTime >= todayStart && (oHour >= 22 || oHour < 6);
    return true;
  };

  const periodOrders = useMemo(
    () => orders.filter(o => o.order_status !== 'cancelado' && o.payment_status === 'approved' && matchPeriod(o)),
    [orders, period]
  );

  const historyOrdersForPeriod = useMemo(
    () =>
      orders.filter(o => {
        if (!matchPeriod(o)) return false;
        if (selectedOperator === 'all') return true;
        return (o.attendant_name?.trim() || 'Caixa Central') === selectedOperator;
      }),
    [orders, period, selectedOperator]
  );

  const availableOperators = useMemo(() => {
    const set = new Set<string>();
    periodOrders.forEach(o => {
      set.add(o.attendant_name?.trim() || 'Caixa Central');
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [periodOrders]);

  const filteredOrders = useMemo(() => {
    if (selectedOperator === 'all') return periodOrders;
    return periodOrders.filter(o => (o.attendant_name?.trim() || 'Caixa Central') === selectedOperator);
  }, [periodOrders, selectedOperator]);

  const totalSales = filteredOrders.reduce((sum, o) => sum + o.total, 0);
  const ticketMedio = filteredOrders.length > 0 ? totalSales / filteredOrders.length : 0;

  // Resumo por forma de pagamento (respeita período + operador/máquina)
  const paymentBreakdown = filteredOrders.reduce((acc: Record<string, { count: number; total: number }>, o) => {
    const method = o.payment_method || 'outros';
    if (!acc[method]) acc[method] = { count: 0, total: 0 };
    acc[method].count += 1;
    acc[method].total += o.total;
    return acc;
  }, {});

  // Resumo por operador / máquina no período
  const operatorBreakdown = periodOrders.reduce((acc: Record<string, { count: number; total: number }>, o) => {
    const label = o.attendant_name?.trim() || 'Caixa Central';
    if (!acc[label]) acc[label] = { count: 0, total: 0 };
    acc[label].count += 1;
    acc[label].total += o.total;
    return acc;
  }, {});

  const printableOperatorBreakdown =
    selectedOperator === 'all'
      ? operatorBreakdown
      : filteredOrders.length > 0
      ? { [selectedOperator]: { count: filteredOrders.length, total: totalSales } }
      : {};

  const formatMoney = (val: number) => `R$ ${val.toFixed(2).replace('.', ',')}`;

  const getPeriodLabel = () => {
    switch (period) {
      case 'dia': return 'Fechamento do Dia (Hoje)';
      case 'semana': return 'Fechamento da Semana (Últimos 7 Dias)';
      case 'mes': return 'Fechamento do Mês Atual';
      case 'turno_manha': return 'Turno Manhã (06h - 14h)';
      case 'turno_tarde': return 'Turno Tarde (14h - 22h)';
      case 'turno_noite': return 'Turno Noite (22h - 06h)';
      case 'print_queue': return 'Fila de Impressão Remota';
    }
  };

  const operatorFilterLabel = selectedOperator === 'all' ? 'Todas as Máquinas / Operadores' : selectedOperator;

  const handlePrintClosure = () => {
    const printerConfig = supabaseService.getPrinterConfig();
    if (printerConfig.targetMode === 'stone_smartpos' && printerConfig.stonePrintTarget !== 'pc_spooler') {
      printClosureOnStone(
        {
          business,
          periodLabel: getPeriodLabel(),
          operatorFilterLabel,
          totalOrders: filteredOrders.length,
          totalSales,
          averageTicket: ticketMedio,
          paymentBreakdown,
          operatorBreakdown: printableOperatorBreakdown,
        },
        printerConfig
      );
      setPrintSuccessMsg('Fechamento enviado para a bobina 58mm da maquininha Stone!');
      setTimeout(() => setPrintSuccessMsg(null), 4000);
      return;
    }

    window.print();
    setPrintSuccessMsg('Janela de impressão de fechamento aberta com sucesso!');
    setTimeout(() => setPrintSuccessMsg(null), 4000);
  };

  if (loading) {
    return <div className="p-8 text-neutral-400 font-bold">Carregando painel administrativo...</div>;
  }

  return (
    <div className="flex-1 p-4 sm:p-6 overflow-y-auto bg-neutral-950">
      <div className="max-w-7xl mx-auto space-y-5">

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-2xl font-black text-white">Fechamento e Relatórios</h2>
            <p className="text-xs text-neutral-400 mt-0.5">
              Confira vendas por turno, dia, forma de pagamento e por máquina ou operador.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {isMasterAdmin && (
              <button
                type="button"
                onClick={async () => {
                  const res = await supabaseService.listBusinesses();
                  if (res.data.length > 0) setAllBusinesses(res.data);
                  setIsMasterSettlementOpen(true);
                }}
                className="inline-flex items-center gap-2 px-4 py-2.5 bg-emerald-700 hover:bg-emerald-600 text-white rounded-2xl text-xs font-black transition shadow-lg shadow-emerald-950/40"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>Repasses (Todas as Lojas)</span>
              </button>
            )}

            <button
              type="button"
              onClick={handlePrintClosure}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-orange-600 hover:bg-orange-500 text-white rounded-2xl text-xs font-black transition shadow-lg shadow-orange-950/50"
            >
              <Printer className="w-4 h-4" />
              <span>Imprimir Fechamento</span>
            </button>

            {onNavigateToProducts && (
              <button
                type="button"
                onClick={onNavigateToProducts}
                className="inline-flex items-center gap-2 px-4 py-2.5 bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 text-orange-400 rounded-2xl text-xs font-black transition"
              >
                <UtensilsCrossed className="w-4 h-4" />
                <span>Cardápio</span>
                <ArrowRight className="w-3.5 h-3.5 text-neutral-500" />
              </button>
            )}
          </div>
        </div>

        {printSuccessMsg && (
          <div className="p-3 bg-emerald-950/80 border border-emerald-800 text-emerald-300 rounded-2xl text-xs font-bold flex items-center gap-2">
            <span>{printSuccessMsg}</span>
          </div>
        )}

        {cancelNotice && (
          <div className={`p-3 rounded-2xl border text-xs font-bold flex items-center justify-between gap-2 ${
            cancelNotice.type === 'success'
              ? 'bg-emerald-950/80 border-emerald-800 text-emerald-300'
              : 'bg-red-950/80 border-red-800 text-red-200'
          }`}>
            <div className="flex items-center gap-2">
              {cancelNotice.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
              )}
              <span>{cancelNotice.text}</span>
            </div>
            <button type="button" onClick={() => setCancelNotice(null)} className="p-1 rounded-lg hover:bg-white/10">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* FILTROS: PERÍODO + MÁQUINA / OPERADOR */}
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center gap-2 bg-neutral-900 p-2 rounded-2xl border border-neutral-800">
            <div className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-neutral-400 border-r border-neutral-800">
              <Filter className="w-3.5 h-3.5 text-orange-500" />
              <span>Período:</span>
            </div>
            <button
              onClick={() => setPeriod('dia')}
              className={`px-3 py-1.5 rounded-xl text-xs font-black transition ${period === 'dia' ? 'bg-orange-600 text-white shadow' : 'text-neutral-400 hover:text-white'}`}
            >
              Dia (Hoje)
            </button>
            <button
              onClick={() => setPeriod('turno_manha')}
              className={`px-3 py-1.5 rounded-xl text-xs font-black transition ${period === 'turno_manha' ? 'bg-orange-600 text-white shadow' : 'text-neutral-400 hover:text-white'}`}
            >
              Turno Manhã
            </button>
            <button
              onClick={() => setPeriod('turno_tarde')}
              className={`px-3 py-1.5 rounded-xl text-xs font-black transition ${period === 'turno_tarde' ? 'bg-orange-600 text-white shadow' : 'text-neutral-400 hover:text-white'}`}
            >
              Turno Tarde
            </button>
            <button
              onClick={() => setPeriod('turno_noite')}
              className={`px-3 py-1.5 rounded-xl text-xs font-black transition ${period === 'turno_noite' ? 'bg-orange-600 text-white shadow' : 'text-neutral-400 hover:text-white'}`}
            >
              Turno Noite
            </button>
            <button
              onClick={() => setPeriod('semana')}
              className={`px-3 py-1.5 rounded-xl text-xs font-black transition ${period === 'semana' ? 'bg-orange-600 text-white shadow' : 'text-neutral-400 hover:text-white'}`}
            >
              Semana
            </button>
            <button
              onClick={() => setPeriod('mes')}
              className={`px-3 py-1.5 rounded-xl text-xs font-black transition ${period === 'mes' ? 'bg-orange-600 text-white shadow' : 'text-neutral-400 hover:text-white'}`}
            >
              Mês
            </button>
            <button
              onClick={() => setPeriod('print_queue')}
              className={`px-3 py-1.5 rounded-xl text-xs font-black transition ${period === 'print_queue' ? 'bg-red-600 text-white shadow' : 'text-neutral-400 hover:text-white'}`}
            >
              Fila de Impressão
            </button>
          </div>

          {period !== 'print_queue' && (
            <div className="flex flex-wrap items-center gap-2 bg-neutral-900 p-2 rounded-2xl border border-neutral-800">
              <div className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-neutral-400 border-r border-neutral-800">
                <Users className="w-3.5 h-3.5 text-emerald-400" />
                <span>Máquina / Operador:</span>
              </div>
              <button
                type="button"
                onClick={() => setSelectedOperator('all')}
                className={`px-3 py-1.5 rounded-xl text-xs font-black transition ${
                  selectedOperator === 'all' ? 'bg-emerald-600 text-white shadow' : 'text-neutral-400 hover:text-white'
                }`}
              >
                Todos ({periodOrders.length})
              </button>
              {availableOperators.map(op => (
                <button
                  key={op}
                  type="button"
                  onClick={() => setSelectedOperator(op)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-black transition ${
                    selectedOperator === op ? 'bg-emerald-600 text-white shadow' : 'text-neutral-400 hover:text-white'
                  }`}
                >
                  {op} ({operatorBreakdown[op]?.count || 0})
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-orange-400 uppercase tracking-wider">
          <span>{getPeriodLabel()}</span>
          {period !== 'print_queue' && (
            <span className="text-emerald-400">{operatorFilterLabel}</span>
          )}
        </div>

        {/* METRICS CARDS */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="bg-neutral-900 border border-neutral-800 rounded-3xl p-6 shadow-sm">
            <div className="flex items-center gap-3 text-orange-500 mb-2">
              <DollarSign className="w-6 h-6" />
              <h3 className="font-bold text-sm uppercase tracking-wider">Faturamento do Período</h3>
            </div>
            <div className="text-4xl font-black text-white">{formatMoney(totalSales)}</div>
          </div>

          <div className="bg-neutral-900 border border-neutral-800 rounded-3xl p-6 shadow-sm">
            <div className="flex items-center gap-3 text-emerald-500 mb-2">
              <ShoppingBag className="w-6 h-6" />
              <h3 className="font-bold text-sm uppercase tracking-wider">Total de Vendas</h3>
            </div>
            <div className="text-4xl font-black text-white">{filteredOrders.length}</div>
          </div>

          <div className="bg-neutral-900 border border-neutral-800 rounded-3xl p-6 shadow-sm">
            <div className="flex items-center gap-3 text-sky-500 mb-2">
              <TrendingUp className="w-6 h-6" />
              <h3 className="font-bold text-sm uppercase tracking-wider">Ticket Médio</h3>
            </div>
            <div className="text-4xl font-black text-white">{formatMoney(ticketMedio)}</div>
          </div>
        </div>

        {/* BREAKDOWNS: PAGAMENTO & POR MÁQUINA / OPERADOR */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-neutral-900 border border-neutral-800 rounded-3xl p-6 shadow-sm">
            <h3 className="text-base font-black text-white mb-4">Formas de Pagamento</h3>
            <div className="grid grid-cols-2 gap-3">
              {Object.keys(paymentBreakdown).length === 0 ? (
                <div className="text-xs text-neutral-500 col-span-full py-4 text-center">Nenhuma venda registrada neste filtro.</div>
              ) : (
                Object.entries(paymentBreakdown).map(([method, data]) => (
                  <div key={method} className="bg-neutral-950 border border-neutral-800 p-4 rounded-2xl">
                    <div className="text-xs font-bold uppercase text-neutral-400">{method}</div>
                    <div className="text-lg font-black text-white mt-1">{formatMoney(data.total)}</div>
                    <div className="text-[11px] text-neutral-500 mt-0.5">{data.count} {data.count === 1 ? 'venda' : 'vendas'}</div>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="bg-neutral-900 border border-neutral-800 rounded-3xl p-6 shadow-sm">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-black text-white">Vendas por Máquina / Operador</h3>
              {selectedOperator !== 'all' && (
                <button
                  type="button"
                  onClick={() => setSelectedOperator('all')}
                  className="text-xs font-bold text-orange-400 hover:text-orange-300"
                >
                  Mostrar todos
                </button>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {Object.keys(operatorBreakdown).length === 0 ? (
                <div className="text-xs text-neutral-500 col-span-full py-4 text-center">Sem vendas no período selecionado.</div>
              ) : (
                Object.entries(operatorBreakdown).map(([op, data]) => {
                  const isActive = selectedOperator === op;
                  return (
                    <button
                      key={op}
                      type="button"
                      onClick={() => setSelectedOperator(isActive ? 'all' : op)}
                      className={`p-4 rounded-2xl border text-left transition cursor-pointer ${
                        isActive
                          ? 'bg-emerald-950/30 border-emerald-500 ring-1 ring-emerald-500/50'
                          : 'bg-neutral-950 border-neutral-800 hover:border-neutral-700'
                      }`}
                    >
                      <div className="text-xs font-bold text-emerald-400 truncate">{op}</div>
                      <div className="text-lg font-black text-white mt-1">{formatMoney(data.total)}</div>
                      <div className="text-[11px] text-neutral-500 mt-0.5">{data.count} {data.count === 1 ? 'venda' : 'vendas'}</div>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>

        {/* ORDERS LIST OR PRINT QUEUE */}
        <div className="bg-neutral-900 border border-neutral-800 rounded-3xl p-6 shadow-sm">
          {period === 'print_queue' ? (
            <>
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-lg font-black text-white">Fila de Impressão Remota ({printJobs.length})</h3>
                <button 
                  onClick={() => supabaseService.clearPrintJobs(business!.id).then(fetchOrders)}
                  className="px-3 py-1.5 bg-red-950/50 hover:bg-red-900 text-red-400 rounded-xl text-[11px] font-black flex items-center gap-1.5 transition"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Limpar Tudo
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="text-neutral-500 uppercase font-bold text-xs">
                    <tr>
                      <th className="pb-3 border-b border-neutral-800">Ficha</th>
                      <th className="pb-3 border-b border-neutral-800">Origem</th>
                      <th className="pb-3 border-b border-neutral-800">Status</th>
                      <th className="pb-3 border-b border-neutral-800">Data</th>
                      <th className="pb-3 border-b border-neutral-800 text-right">Ação</th>
                    </tr>
                  </thead>
                  <tbody className="text-neutral-300">
                    {printJobs.map(job => (
                      <tr key={job.id} className="border-b border-neutral-800/50">
                        <td className="py-3 font-bold text-white">#{job.ticket_number}</td>
                        <td className="py-3 text-xs">{job.source_device}</td>
                        <td className="py-3">
                          <span className={`px-2 py-1 rounded-full text-xs font-bold ${
                            job.status === 'pending' ? 'bg-amber-950 text-amber-500' :
                            job.status === 'printed' ? 'bg-emerald-950 text-emerald-500' :
                            'bg-red-950 text-red-500'
                          }`}>
                            {job.status.toUpperCase()}
                          </span>
                        </td>
                        <td className="py-3 text-xs">{new Date(job.created_at).toLocaleTimeString('pt-BR')}</td>
                        <td className="py-3 text-right">
                          <button 
                            onClick={() => supabaseService.updatePrintJobStatus(job.id, 'pending').then(fetchOrders)}
                            className="p-2 hover:bg-neutral-800 rounded-lg text-blue-400 transition"
                            title="Reenviar"
                          >
                            <RefreshCw className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <OrderHistory
              orders={historyOrdersForPeriod}
              formatMoney={formatMoney}
              onCancelStoneOrder={handleInitiateStoneCancel}
              isStoneMode={supabaseService.getPrinterConfig().targetMode === 'stone_smartpos'}
            />
          )}
        </div>

      </div>

      <MasterSettlementModal
        isOpen={isMasterSettlementOpen}
        onClose={() => setIsMasterSettlementOpen(false)}
        businesses={allBusinesses}
      />

      {/* MODAL INLINE: INFORMAR ATK QUANDO NÃO SALVO AUTOMATICAMENTE */}
      {manualAtkOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
          <form
            onSubmit={e => {
              e.preventDefault();
              if (!manualAtkValue.trim()) return;
              const target = manualAtkOrder;
              setManualAtkOrder(null);
              startStoneCancelFlow(target, manualAtkValue.trim());
            }}
            className="w-full max-w-md bg-neutral-900 border border-neutral-800 rounded-3xl p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <div>
                <span className="text-[11px] font-black uppercase tracking-wider text-orange-400">Estorno Stone SmartPOS</span>
                <h3 className="text-lg font-black text-white">Ficha #{manualAtkOrder.ticket_number}</h3>
              </div>
              <button
                type="button"
                onClick={() => setManualAtkOrder(null)}
                className="p-1.5 rounded-xl bg-neutral-800 text-neutral-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-neutral-400 leading-relaxed">
              Esta venda ({formatMoney(manualAtkOrder.total)}) não tem o código <strong className="text-white">ATK</strong> salvo. Informe o ATK impresso no comprovante Stone ou marque apenas como cancelado no caixa.
            </p>

            <div>
              <label className="text-xs font-bold text-neutral-300 block mb-1">Código ATK da Transação Stone:</label>
              <input
                type="text"
                value={manualAtkValue}
                onChange={e => setManualAtkValue(e.target.value)}
                placeholder="Ex: 39031080354321"
                className="w-full bg-neutral-950 border border-neutral-800 rounded-xl px-3.5 py-2.5 text-sm text-white font-mono focus:border-orange-500 outline-none"
                autoFocus
              />
            </div>

            <div className="flex flex-col gap-2 pt-1">
              <button
                type="submit"
                disabled={!manualAtkValue.trim()}
                className="w-full py-3 px-4 bg-orange-600 hover:bg-orange-500 disabled:bg-neutral-800 disabled:text-neutral-500 text-white rounded-2xl font-black text-xs flex items-center justify-center gap-2 transition"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Abrir Cancelamento na Stone com ATK</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const target = manualAtkOrder;
                  setManualAtkOrder(null);
                  confirmOrderCancellation(target.id, target.ticket_number);
                }}
                className="w-full py-2.5 px-4 bg-neutral-800 hover:bg-red-950/70 text-neutral-200 hover:text-red-300 rounded-xl font-bold text-xs transition"
              >
                Apenas Cancelar Ficha no Caixa (sem abrir Stone)
              </button>
            </div>
          </form>
        </div>
      )}

      {/* OVERLAY: AGUARDANDO ESTORNO NA MAQUININHA STONE */}
      {pendingStoneCancel && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md bg-neutral-900 border border-red-700/60 rounded-3xl p-6 shadow-2xl text-center space-y-5">
            <div className="w-16 h-16 rounded-2xl bg-red-500/15 border border-red-500/40 text-red-400 flex items-center justify-center mx-auto">
              <Loader2 className="w-8 h-8 animate-spin" />
            </div>

            <div>
              <span className="text-[11px] font-black uppercase tracking-widest text-red-400">
                Estorno Stone SmartPOS
              </span>
              <h3 className="text-xl font-black text-white mt-1">
                Aguardando Cancelamento na Stone
              </h3>
              <p className="text-xs text-neutral-400 mt-1.5">
                Ficha #{pendingStoneCancel.ticketNumber} • <strong className="text-white">{formatMoney(pendingStoneCancel.amount)}</strong>
              </p>
              <p className="text-[11px] font-mono text-emerald-400 mt-1">
                ATK: {pendingStoneCancel.atk}
              </p>
            </div>

            <div className="flex flex-col gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => confirmOrderCancellation(pendingStoneCancel.orderId, pendingStoneCancel.ticketNumber)}
                className="w-full py-3.5 px-4 bg-emerald-600 hover:bg-emerald-500 text-white rounded-2xl font-black text-sm flex items-center justify-center gap-2 transition"
              >
                <CheckCircle2 className="w-5 h-5" />
                <span>Já Estornado na Stone — Confirmar</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const cfg = supabaseService.getPrinterConfig();
                  const { deeplink, intentUri } = buildStoneCancelUri({
                    atk: pendingStoneCancel.atk,
                    amount: pendingStoneCancel.amount,
                    returnScheme: cfg.stoneReturnScheme || 'printfood',
                    editableAmount: false,
                  });
                  launchStoneUri(deeplink, intentUri);
                }}
                className="w-full py-2.5 px-4 bg-neutral-800 hover:bg-neutral-700 text-neutral-200 rounded-xl font-bold text-xs transition"
              >
                Reabrir Tela de Cancelamento Stone
              </button>

              <button
                type="button"
                onClick={() => {
                  clearPendingStoneCancel();
                  setPendingStoneCancel(null);
                }}
                className="w-full py-2 text-neutral-500 hover:text-neutral-300 font-bold text-xs transition"
              >
                Voltar sem Cancelar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* HIDDEN THERMAL PRINTABLE CLOSURE REPORT VIA REACT PORTAL (PC / BROWSER) */}
      {!isMasterSettlementOpen &&
        createPortal(
          <div id="printfood-closure-printable" className="print-ticket-container bg-white text-neutral-900 p-4 font-mono text-xs w-[80mm]">
            <div className="text-center border-b border-dashed border-neutral-400 pb-3 mb-3">
              <div className="text-xl font-black uppercase text-neutral-950 font-['Plus_Jakarta_Sans',sans-serif]">
                PRINT<span className="text-orange-600">FOOD</span>
              </div>
              <div className="text-xs font-bold uppercase text-neutral-800 mt-1">FECHAMENTO DE CAIXA</div>
              <div className="text-[11px] font-bold text-neutral-700">{business?.name || 'Caixa Central'}</div>
              <div className="text-[10px] text-neutral-600 uppercase mt-1 font-black">{getPeriodLabel()}</div>
              <div className="text-[10px] text-neutral-600 uppercase">{operatorFilterLabel}</div>
              <div className="text-[10px] text-neutral-500 mt-0.5">Emitido em: {new Date().toLocaleString('pt-BR')}</div>
            </div>

            <div className="space-y-1.5 border-b border-dashed border-neutral-400 pb-3 mb-3">
              <div className="flex justify-between font-bold">
                <span>TOTAL DE VENDAS:</span>
                <span>{filteredOrders.length}</span>
              </div>
              <div className="flex justify-between font-black text-sm">
                <span>FATURAMENTO:</span>
                <span>{formatMoney(totalSales)}</span>
              </div>
              <div className="flex justify-between text-[11px]">
                <span>TICKET MÉDIO:</span>
                <span>{formatMoney(ticketMedio)}</span>
              </div>
            </div>

            <div className="border-b border-dashed border-neutral-400 pb-3 mb-3 space-y-1">
              <div className="text-[10px] font-black uppercase text-neutral-700 mb-1">POR FORMA DE PAGAMENTO:</div>
              {Object.entries(paymentBreakdown).map(([method, data]) => (
                <div key={method} className="flex justify-between text-[11px]">
                  <span className="uppercase">{method} ({data.count}x):</span>
                  <span className="font-bold">{formatMoney(data.total)}</span>
                </div>
              ))}
            </div>

            {Object.keys(printableOperatorBreakdown).length > 0 && (
              <div className="border-b border-dashed border-neutral-400 pb-3 mb-3 space-y-1">
                <div className="text-[10px] font-black uppercase text-neutral-700 mb-1">POR MÁQUINA / OPERADOR:</div>
                {Object.entries(printableOperatorBreakdown).map(([op, data]) => (
                  <div key={op} className="flex justify-between text-[11px]">
                    <span>{op} ({data.count}x):</span>
                    <span className="font-bold">{formatMoney(data.total)}</span>
                  </div>
                ))}
              </div>
            )}

            <div className="text-center pt-2 text-[10px] font-bold text-neutral-700">
              *** FIM DO RELATÓRIO DE FECHAMENTO ***
            </div>
            <div className="mt-8 pt-4 border-t border-neutral-400 text-center text-[9px] text-neutral-500">
              Assinatura do Operador / Gerente
            </div>
          </div>,
          document.getElementById('printfood-print-section') || document.body
        )}

    </div>
  );
};
