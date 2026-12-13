import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  Printer,
  Download,
  RefreshCw,
  DollarSign,
  CreditCard,
  Percent,
  CheckCircle2,
  Loader2,
  Store,
  ArrowRight,
  Receipt
} from 'lucide-react';
import { Business, Order } from '../../types';
import { supabaseService } from '../../services/supabaseService';
import { printMasterSettlementOnStone } from '../../lib/stoneSmartPos';

interface MasterSettlementModalProps {
  isOpen: boolean;
  onClose: () => void;
  businesses: Business[];
  onSelectBusiness?: (business: Business) => void;
}

type MasterPeriod = 'dia' | 'turno_manha' | 'turno_tarde' | 'turno_noite' | 'semana' | 'mes' | 'tudo';

const TAX_STORAGE_KEY = 'printfood_master_tax_percent';
const COMMISSION_STORAGE_KEY = 'printfood_master_commission_percent';
const LEGACY_FEE_STORAGE_KEY = 'printfood_master_fee_percent';
const FEE_BASE_STORAGE_KEY = 'printfood_master_fee_base';

export const MasterSettlementModal: React.FC<MasterSettlementModalProps> = ({
  isOpen,
  onClose,
  businesses,
  onSelectBusiness,
}) => {
  const [orders, setOrders] = useState<Order[]>([]);
  const [allBusinesses, setAllBusinesses] = useState<Business[]>(businesses);
  const [loading, setLoading] = useState(true);
  const [period, setPeriod] = useState<MasterPeriod>('dia');

  const [taxPercent, setTaxPercent] = useState<number>(() => {
    const saved = localStorage.getItem(TAX_STORAGE_KEY);
    return saved ? Math.max(0, Math.min(100, Number(saved) || 0)) : 0;
  });

  const [commissionPercent, setCommissionPercent] = useState<number>(() => {
    const saved = localStorage.getItem(COMMISSION_STORAGE_KEY) ?? localStorage.getItem(LEGACY_FEE_STORAGE_KEY);
    return saved ? Math.max(0, Math.min(100, Number(saved) || 0)) : 0;
  });

  const [feeBase, setFeeBase] = useState<'stone' | 'gross'>(() => {
    const saved = localStorage.getItem(FEE_BASE_STORAGE_KEY);
    return saved === 'gross' ? 'gross' : 'stone';
  });

  const [printNotice, setPrintNotice] = useState<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const [ordersData, bizRes] = await Promise.all([
        supabaseService.getAllOrdersForMaster(),
        supabaseService.listBusinesses(),
      ]);
      setOrders(ordersData);
      if (bizRes.data && bizRes.data.length > 0) {
        setAllBusinesses(bizRes.data);
      } else {
        setAllBusinesses(businesses);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      loadData();
    }
  }, [isOpen]);

  useEffect(() => {
    localStorage.setItem(TAX_STORAGE_KEY, String(taxPercent));
  }, [taxPercent]);

  useEffect(() => {
    localStorage.setItem(COMMISSION_STORAGE_KEY, String(commissionPercent));
  }, [commissionPercent]);

  useEffect(() => {
    localStorage.setItem(FEE_BASE_STORAGE_KEY, feeBase);
  }, [feeBase]);

  const filteredOrders = useMemo(() => {
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();

    return orders.filter(o => {
      if (o.order_status === 'cancelado' || o.payment_status !== 'approved') return false;
      const oDate = new Date(o.created_at || Date.now());
      const oTime = oDate.getTime();
      const oHour = oDate.getHours();

      switch (period) {
        case 'dia':
          return oTime >= todayStart;
        case 'turno_manha':
          return oTime >= todayStart && oHour >= 6 && oHour < 14;
        case 'turno_tarde':
          return oTime >= todayStart && oHour >= 14 && oHour < 22;
        case 'turno_noite':
          return oTime >= todayStart && (oHour >= 22 || oHour < 6);
        case 'semana':
          return oTime >= todayStart - 7 * 24 * 60 * 60 * 1000;
        case 'mes':
          return oTime >= new Date(now.getFullYear(), now.getMonth(), 1).getTime();
        default:
          return true;
      }
    });
  }, [orders, period]);

  const settlementRows = useMemo(() => {
    const map = new Map<
      string,
      {
        business: Business;
        ordersCount: number;
        gross: number;
        stone: number;
        cash: number;
        tax: number;
        commission: number;
        netPayout: number;
      }
    >();

    allBusinesses.forEach(b => {
      map.set(b.id, {
        business: b,
        ordersCount: 0,
        gross: 0,
        stone: 0,
        cash: 0,
        tax: 0,
        commission: 0,
        netPayout: 0,
      });
    });

    filteredOrders.forEach(o => {
      let entry = map.get(o.business_id);
      if (!entry) {
        entry = {
          business: {
            id: o.business_id,
            name: `Loja ${o.business_id.slice(0, 6)}`,
            document: null,
            phone: null,
            created_at: o.created_at,
          },
          ordersCount: 0,
          gross: 0,
          stone: 0,
          cash: 0,
          tax: 0,
          commission: 0,
          netPayout: 0,
        };
        map.set(o.business_id, entry);
      }

      entry.ordersCount += 1;
      entry.gross += o.total;
      if (o.payment_method === 'dinheiro') {
        entry.cash += o.total;
      } else {
        entry.stone += o.total;
      }
    });

    const rows = Array.from(map.values()).map(r => {
      const baseAmount = feeBase === 'gross' ? r.gross : r.stone;
      const tax = (baseAmount * taxPercent) / 100;
      const commission = (baseAmount * commissionPercent) / 100;
      const netPayout = r.stone - tax - commission;
      return { ...r, tax, commission, netPayout };
    });

    return rows.sort((a, b) => b.gross - a.gross);
  }, [allBusinesses, filteredOrders, taxPercent, commissionPercent, feeBase]);

  const totals = useMemo(() => {
    return settlementRows.reduce(
      (acc, r) => {
        acc.ordersCount += r.ordersCount;
        acc.gross += r.gross;
        acc.stone += r.stone;
        acc.cash += r.cash;
        acc.tax += r.tax;
        acc.commission += r.commission;
        acc.netPayout += r.netPayout;
        return acc;
      },
      { ordersCount: 0, gross: 0, stone: 0, cash: 0, tax: 0, commission: 0, netPayout: 0 }
    );
  }, [settlementRows]);

  if (!isOpen) return null;

  const formatMoney = (val: number) => `R$ ${val.toFixed(2).replace('.', ',')}`;

  const getPeriodLabel = () => {
    switch (period) {
      case 'dia': return 'Hoje';
      case 'turno_manha': return 'Turno Manhã (06h - 14h)';
      case 'turno_tarde': return 'Turno Tarde (14h - 22h)';
      case 'turno_noite': return 'Turno Noite (22h - 06h)';
      case 'semana': return 'Últimos 7 dias';
      case 'mes': return 'Mês Atual';
      case 'tudo': return 'Todo o Período';
    }
  };

  const handlePrint = () => {
    const cfg = supabaseService.getPrinterConfig();
    const activeRows = settlementRows
      .filter(r => r.ordersCount > 0)
      .map(r => ({
        businessName: r.business.name,
        ordersCount: r.ordersCount,
        gross: r.gross,
        stone: r.stone,
        cash: r.cash,
        tax: r.tax,
        commission: r.commission,
        netPayout: r.netPayout,
      }));

    if (cfg.targetMode === 'stone_smartpos' && cfg.stonePrintTarget !== 'pc_spooler') {
      printMasterSettlementOnStone(
        {
          periodLabel: getPeriodLabel(),
          taxPercent,
          commissionPercent,
          feeBaseLabel: feeBase === 'gross' ? 'Sobre Bruto' : 'Sobre Stone',
          totalGross: totals.gross,
          totalStone: totals.stone,
          totalCash: totals.cash,
          totalTax: totals.tax,
          totalCommission: totals.commission,
          totalNetPayout: totals.netPayout,
          rows: activeRows,
        },
        cfg
      );
      setPrintNotice('Relatório de repasses enviado para a bobina 58mm da Stone!');
      setTimeout(() => setPrintNotice(null), 3500);
      return;
    }

    window.print();
    setPrintNotice('Janela de impressão do relatório de repasses aberta.');
    setTimeout(() => setPrintNotice(null), 3500);
  };

  const handleExportCsv = () => {
    const header = [
      'Restaurante/Barraca',
      'Qtd Vendas',
      'Total Bruto (R$)',
      'Conta Stone - Cartao/PIX (R$)',
      'Dinheiro na Barraca (R$)',
      `Imposto ${taxPercent}% (R$)`,
      `Comissao ${commissionPercent}% (R$)`,
      'Liquido a Repassar (R$)',
    ].join(';');

    const lines = settlementRows.map(r =>
      [
        `"${r.business.name.replace(/"/g, '""')}"`,
        r.ordersCount,
        r.gross.toFixed(2).replace('.', ','),
        r.stone.toFixed(2).replace('.', ','),
        r.cash.toFixed(2).replace('.', ','),
        r.tax.toFixed(2).replace('.', ','),
        r.commission.toFixed(2).replace('.', ','),
        r.netPayout.toFixed(2).replace('.', ','),
      ].join(';')
    );

    const csv = '\uFEFF' + [header, ...lines].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `repasses_printfood_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-3 sm:p-4 backdrop-blur-sm">
      <div className="w-full max-w-6xl max-h-[92vh] bg-neutral-900 border border-neutral-800 rounded-3xl shadow-2xl flex flex-col overflow-hidden">
        {/* HEADER */}
        <div className="px-5 py-4 bg-neutral-950 border-b border-neutral-800 flex items-center justify-between gap-3 shrink-0">
          <div>
            <span className="text-[10px] font-black uppercase tracking-widest text-orange-400">
              Central do Organizador (Master)
            </span>
            <h2 className="text-lg sm:text-xl font-black text-white">
              Consolidado Geral e Repasses por Restaurante
            </h2>
            <p className="text-xs text-neutral-400 mt-0.5">
              Vendas na maquininha Stone caem na sua conta central; dinheiro em espécie fica na barraca. Desconte imposto e comissão antes do repasse.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-neutral-400 hover:text-white transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* CONTENT */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
          {/* CONTROLES: PERÍODO + IMPOSTO & COMISSÃO */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-1.5 bg-neutral-950 p-2 rounded-2xl border border-neutral-800">
              {(
                [
                  ['dia', 'Hoje'],
                  ['turno_manha', 'Manhã'],
                  ['turno_tarde', 'Tarde'],
                  ['turno_noite', 'Noite'],
                  ['semana', '7 dias'],
                  ['mes', 'Mês'],
                  ['tudo', 'Tudo'],
                ] as [MasterPeriod, string][]
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setPeriod(key)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-black transition ${
                    period === key ? 'bg-orange-600 text-white' : 'text-neutral-400 hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 bg-neutral-950 p-3 rounded-2xl border border-neutral-800">
              <div className="flex items-center gap-2 bg-neutral-900 px-3 py-2 rounded-xl border border-neutral-800">
                <Receipt className="w-4 h-4 text-rose-400 shrink-0" />
                <span className="text-xs font-bold text-neutral-300 whitespace-nowrap">Imposto (%):</span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  step={0.5}
                  value={taxPercent}
                  onChange={e => setTaxPercent(Math.max(0, Math.min(100, Number(e.target.value) || 0)))}
                  className="w-full bg-neutral-950 border border-neutral-800 rounded-lg px-2 py-1 text-xs font-black text-white text-center outline-none focus:border-rose-500"
                />
              </div>

              <div className="flex items-center gap-2 bg-neutral-900 px-3 py-2 rounded-xl border border-neutral-800">
                <Percent className="w-4 h-4 text-amber-400 shrink-0" />
                <span className="text-xs font-bold text-neutral-300 whitespace-nowrap">Comissão (%):</span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  step={0.5}
                  value={commissionPercent}
                  onChange={e => setCommissionPercent(Math.max(0, Math.min(100, Number(e.target.value) || 0)))}
                  className="w-full bg-neutral-950 border border-neutral-800 rounded-lg px-2 py-1 text-xs font-black text-white text-center outline-none focus:border-amber-500"
                />
              </div>

              <div className="flex items-center gap-2 bg-neutral-900 px-3 py-2 rounded-xl border border-neutral-800">
                <span className="text-xs font-bold text-neutral-400 whitespace-nowrap">Descontar sobre:</span>
                <select
                  value={feeBase}
                  onChange={e => setFeeBase(e.target.value as 'stone' | 'gross')}
                  className="w-full bg-neutral-950 border border-neutral-800 rounded-lg px-2 py-1 text-xs font-bold text-white outline-none"
                >
                  <option value="stone">Conta Stone</option>
                  <option value="gross">Total Bruto</option>
                </select>
              </div>
            </div>
          </div>

          {printNotice && (
            <div className="p-3 rounded-2xl bg-emerald-950/70 border border-emerald-800 text-emerald-200 text-xs font-bold flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>{printNotice}</span>
            </div>
          )}

          {/* KPI SUMMARY */}
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="p-4 rounded-2xl bg-neutral-950 border border-neutral-800">
              <div className="text-[11px] font-bold text-neutral-400 uppercase flex items-center gap-1.5">
                <DollarSign className="w-3.5 h-3.5 text-orange-400" />
                <span>Bruto ({totals.ordersCount})</span>
              </div>
              <div className="text-lg sm:text-xl font-black text-white mt-1">{formatMoney(totals.gross)}</div>
            </div>

            <div className="p-4 rounded-2xl bg-neutral-950 border border-neutral-800">
              <div className="text-[11px] font-bold text-neutral-400 uppercase flex items-center gap-1.5">
                <CreditCard className="w-3.5 h-3.5 text-sky-400" />
                <span>Conta Stone</span>
              </div>
              <div className="text-lg sm:text-xl font-black text-sky-400 mt-1">{formatMoney(totals.stone)}</div>
              <div className="text-[10px] text-neutral-500 mt-0.5">Dinheiro: {formatMoney(totals.cash)}</div>
            </div>

            <div className="p-4 rounded-2xl bg-neutral-950 border border-neutral-800">
              <div className="text-[11px] font-bold text-neutral-400 uppercase flex items-center gap-1.5">
                <Receipt className="w-3.5 h-3.5 text-rose-400" />
                <span>Imposto ({taxPercent}%)</span>
              </div>
              <div className="text-lg sm:text-xl font-black text-rose-400 mt-1">-{formatMoney(totals.tax)}</div>
            </div>

            <div className="p-4 rounded-2xl bg-neutral-950 border border-neutral-800">
              <div className="text-[11px] font-bold text-neutral-400 uppercase flex items-center gap-1.5">
                <Percent className="w-3.5 h-3.5 text-amber-400" />
                <span>Comissão ({commissionPercent}%)</span>
              </div>
              <div className="text-lg sm:text-xl font-black text-amber-400 mt-1">-{formatMoney(totals.commission)}</div>
            </div>

            <div className="col-span-2 lg:col-span-1 p-4 rounded-2xl bg-emerald-950/30 border border-emerald-700/50">
              <div className="text-[11px] font-bold text-emerald-300 uppercase">Líquido a Repassar</div>
              <div className="text-lg sm:text-xl font-black text-emerald-400 mt-1">{formatMoney(totals.netPayout)}</div>
              <div className="text-[10px] text-emerald-300/70 mt-0.5">Stone − Imposto − Comissão</div>
            </div>
          </div>

          {/* LISTA POR RESTAURANTE / BARRACA */}
          {loading ? (
            <div className="py-12 flex flex-col items-center justify-center text-neutral-400 gap-2">
              <Loader2 className="w-6 h-6 animate-spin text-orange-500" />
              <span className="text-xs font-bold">Consolidando vendas de todas as lojas...</span>
            </div>
          ) : (
            <div className="bg-neutral-950 border border-neutral-800 rounded-2xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs sm:text-sm">
                  <thead className="bg-neutral-900/90 text-neutral-400 uppercase font-bold text-[11px]">
                    <tr>
                      <th className="py-3 px-4">Restaurante / Barraca</th>
                      <th className="py-3 px-2 text-center">Qtd</th>
                      <th className="py-3 px-3 text-right">Bruto</th>
                      <th className="py-3 px-3 text-right">Stone</th>
                      <th className="py-3 px-3 text-right">Dinheiro</th>
                      <th className="py-3 px-3 text-right text-rose-400">Imposto ({taxPercent}%)</th>
                      <th className="py-3 px-3 text-right text-amber-400">Comissão ({commissionPercent}%)</th>
                      <th className="py-3 px-4 text-right text-emerald-400">A Repassar</th>
                      {onSelectBusiness && <th className="py-3 px-3 text-right">Ação</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-800/70 text-neutral-200">
                    {settlementRows.map(row => (
                      <tr key={row.business.id} className="hover:bg-neutral-900/50 transition">
                        <td className="py-3 px-4">
                          <div className="font-black text-white flex items-center gap-2">
                            <Store className="w-3.5 h-3.5 text-orange-500 shrink-0" />
                            <span>{row.business.name}</span>
                          </div>
                          {row.business.phone && (
                            <div className="text-[10px] text-neutral-500 ml-5">PIX/Tel: {row.business.phone}</div>
                          )}
                        </td>
                        <td className="py-3 px-2 text-center font-bold">{row.ordersCount}</td>
                        <td className="py-3 px-3 text-right font-bold">{formatMoney(row.gross)}</td>
                        <td className="py-3 px-3 text-right text-sky-400 font-bold">{formatMoney(row.stone)}</td>
                        <td className="py-3 px-3 text-right text-neutral-400">{formatMoney(row.cash)}</td>
                        <td className="py-3 px-3 text-right text-rose-400 font-bold">-{formatMoney(row.tax)}</td>
                        <td className="py-3 px-3 text-right text-amber-400 font-bold">-{formatMoney(row.commission)}</td>
                        <td className="py-3 px-4 text-right font-black text-emerald-400">{formatMoney(row.netPayout)}</td>
                        {onSelectBusiness && (
                          <td className="py-3 px-3 text-right">
                            <button
                              type="button"
                              onClick={() => {
                                onSelectBusiness(row.business);
                                onClose();
                              }}
                              className="px-2.5 py-1.5 bg-neutral-800 hover:bg-orange-600 text-neutral-200 hover:text-white rounded-lg text-[11px] font-bold inline-flex items-center gap-1 transition"
                            >
                              <span>Abrir</span>
                              <ArrowRight className="w-3 h-3" />
                            </button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* FOOTER ACTIONS */}
        <div className="px-5 py-3.5 bg-neutral-950 border-t border-neutral-800 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
          <button
            type="button"
            onClick={loadData}
            className="py-2.5 px-3.5 bg-neutral-800 hover:bg-neutral-700 text-neutral-200 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Atualizar</span>
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportCsv}
              className="py-2.5 px-4 bg-neutral-800 hover:bg-neutral-700 text-neutral-200 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition"
            >
              <Download className="w-3.5 h-3.5 text-emerald-400" />
              <span>Exportar Excel (CSV)</span>
            </button>

            <button
              type="button"
              onClick={handlePrint}
              className="py-2.5 px-4 bg-orange-600 hover:bg-orange-500 text-white rounded-xl text-xs font-black inline-flex items-center gap-1.5 transition shadow-md"
            >
              <Printer className="w-4 h-4" />
              <span>Imprimir Repasses</span>
            </button>
          </div>
        </div>
      </div>

      {/* PORTAL DE IMPRESSÃO PARA PC / BROWSER */}
      {createPortal(
        <div id="printfood-master-settlement-printable" className="print-ticket-container bg-white text-neutral-900 p-4 font-mono text-xs w-[80mm]">
          <div className="text-center border-b border-dashed border-neutral-400 pb-3 mb-3">
            <div className="text-xl font-black uppercase text-neutral-950">PRINTFOOD</div>
            <div className="text-xs font-bold uppercase mt-1">CONSOLIDADO DE REPASSES</div>
            <div className="text-[10px] uppercase mt-1">{getPeriodLabel()}</div>
            <div className="text-[10px]">
              Imposto: {taxPercent}% | Comissão: {commissionPercent}% ({feeBase === 'gross' ? 'Sobre Bruto' : 'Sobre Stone'})
            </div>
            <div className="text-[10px] mt-0.5">Emitido em: {new Date().toLocaleString('pt-BR')}</div>
          </div>

          <div className="space-y-1 border-b border-dashed border-neutral-400 pb-3 mb-3">
            <div className="flex justify-between font-bold">
              <span>BRUTO GERAL ({totals.ordersCount}x):</span>
              <span>{formatMoney(totals.gross)}</span>
            </div>
            <div className="flex justify-between">
              <span>CONTA STONE:</span>
              <span>{formatMoney(totals.stone)}</span>
            </div>
            <div className="flex justify-between">
              <span>DINHEIRO (BARRACAS):</span>
              <span>{formatMoney(totals.cash)}</span>
            </div>
            <div className="flex justify-between">
              <span>IMPOSTO ({taxPercent}%):</span>
              <span>-{formatMoney(totals.tax)}</span>
            </div>
            <div className="flex justify-between">
              <span>COMISSÃO ({commissionPercent}%):</span>
              <span>-{formatMoney(totals.commission)}</span>
            </div>
            <div className="flex justify-between font-black text-sm pt-1">
              <span>TOTAL A REPASSAR:</span>
              <span>{formatMoney(totals.netPayout)}</span>
            </div>
          </div>

          <div className="space-y-2 border-b border-dashed border-neutral-400 pb-3 mb-3">
            {settlementRows
              .filter(r => r.ordersCount > 0)
              .map(r => (
                <div key={r.business.id} className="border-b border-dotted border-neutral-300 pb-1.5">
                  <div className="font-black uppercase">
                    {r.business.name} ({r.ordersCount}x)
                  </div>
                  <div className="flex justify-between text-[10px]">
                    <span>Stone: {formatMoney(r.stone)}</span>
                    <span>Din: {formatMoney(r.cash)}</span>
                  </div>
                  <div className="flex justify-between text-[10px]">
                    <span>Imposto: -{formatMoney(r.tax)}</span>
                    <span>Comissão: -{formatMoney(r.commission)}</span>
                  </div>
                  <div className="flex justify-between text-[11px] font-bold">
                    <span>LÍQUIDO A REPASSAR:</span>
                    <span>{formatMoney(r.netPayout)}</span>
                  </div>
                </div>
              ))}
          </div>

          <div className="text-center text-[10px] font-bold">
            *** FIM DO RELATÓRIO DE REPASSES ***
          </div>
        </div>,
        document.getElementById('printfood-print-section') || document.body
      )}
    </div>
  );
};
