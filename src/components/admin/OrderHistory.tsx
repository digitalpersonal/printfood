import React, { useState } from 'react';
import { Order } from '../../types';
import { Filter, RotateCcw } from 'lucide-react';

interface OrderHistoryProps {
  orders: Order[];
  formatMoney: (val: number) => string;
  onCancelStoneOrder?: (order: Order) => void;
  isStoneMode?: boolean;
}

const STONE_ELIGIBLE_METHODS = new Set(['debito', 'credito', 'voucher', 'pix']);

export const OrderHistory: React.FC<OrderHistoryProps> = ({
  orders,
  formatMoney,
  onCancelStoneOrder,
  isStoneMode = false,
}) => {
  const [paymentStatusFilter, setPaymentStatusFilter] = useState<'todos' | 'approved' | 'pending' | 'cancelled'>('todos');

  const filteredOrders = orders
    .filter(o => {
      if (paymentStatusFilter === 'todos') return true;
      if (paymentStatusFilter === 'cancelled') {
        return o.order_status === 'cancelado' || o.payment_status === 'cancelled';
      }
      return o.payment_status === paymentStatusFilter && o.order_status !== 'cancelado';
    })
    .slice(0, 50);

  return (
    <div className="bg-neutral-900 border border-neutral-800 rounded-3xl p-4 sm:p-6 shadow-sm">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4">
        <h3 className="text-lg font-black text-white">Histórico de Pedidos (Últimas 50)</h3>
        <div className="flex items-center gap-2 bg-neutral-950 p-1 rounded-xl border border-neutral-800">
          <Filter className="w-4 h-4 text-orange-500 ml-2" />
          <select
            value={paymentStatusFilter}
            onChange={(e) => setPaymentStatusFilter(e.target.value as any)}
            className="bg-transparent text-xs font-bold text-neutral-300 p-1 outline-none"
          >
            <option value="todos" className="bg-neutral-900">Todos os Status</option>
            <option value="approved" className="bg-neutral-900">Aprovados</option>
            <option value="pending" className="bg-neutral-900">Pendentes</option>
            <option value="cancelled" className="bg-neutral-900">Estornados / Cancelados</option>
          </select>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="text-neutral-500 uppercase font-bold text-xs">
            <tr>
              <th className="pb-3 border-b border-neutral-800">Ficha</th>
              <th className="pb-3 border-b border-neutral-800">Data/Hora</th>
              <th className="pb-3 border-b border-neutral-800">Operador / Máquina</th>
              <th className="pb-3 border-b border-neutral-800">Pagamento</th>
              <th className="pb-3 border-b border-neutral-800">Status</th>
              <th className="pb-3 border-b border-neutral-800 text-right">Valor</th>
              {onCancelStoneOrder && (
                <th className="pb-3 border-b border-neutral-800 text-right">Ações</th>
              )}
            </tr>
          </thead>
          <tbody className="text-neutral-300">
            {filteredOrders.length === 0 ? (
              <tr>
                <td colSpan={onCancelStoneOrder ? 7 : 6} className="py-8 text-center text-neutral-500 text-xs">
                  Nenhum pedido encontrado.
                </td>
              </tr>
            ) : (
              filteredOrders.map(o => {
                const isCancelled = o.order_status === 'cancelado' || o.payment_status === 'cancelled';
                const canRefundStone =
                  !isCancelled &&
                  o.payment_status === 'approved' &&
                  Boolean(onCancelStoneOrder) &&
                  (Boolean(o.stone_atk) || (isStoneMode && STONE_ELIGIBLE_METHODS.has(o.payment_method)));

                return (
                  <tr key={o.id} className={`border-b border-neutral-800/50 ${isCancelled ? 'opacity-60' : ''}`}>
                    <td className="py-3 font-bold text-white">#{o.ticket_number}</td>
                    <td className="py-3 text-xs text-neutral-400">
                      {new Date(o.created_at || Date.now()).toLocaleDateString('pt-BR')}{' '}
                      {new Date(o.created_at || Date.now()).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                    </td>
                    <td className="py-3 text-xs font-semibold text-neutral-300">
                      {o.attendant_name || 'Caixa Central'}
                    </td>
                    <td className="py-3">
                      <div className="font-bold uppercase text-xs">{o.payment_method}</div>
                      {(o.stone_atk || o.stone_brand) && (
                        <div className="text-[10px] font-mono text-emerald-400 mt-0.5">
                          {o.stone_brand ? `${o.stone_brand} • ` : ''}
                          {o.stone_atk ? `ATK ${o.stone_atk}` : ''}
                        </div>
                      )}
                    </td>
                    <td className="py-3">
                      <span className={`px-2 py-1 rounded-full text-xs font-bold ${
                        isCancelled
                          ? 'bg-red-950 text-red-400'
                          : o.payment_status === 'approved'
                          ? 'bg-emerald-950 text-emerald-500'
                          : 'bg-amber-950 text-amber-500'
                      }`}>
                        {isCancelled ? 'CANCELADO' : o.payment_status.toUpperCase()}
                      </span>
                    </td>
                    <td className={`py-3 text-right font-black ${isCancelled ? 'line-through text-neutral-500' : ''}`}>
                      {formatMoney(o.total)}
                    </td>
                    {onCancelStoneOrder && (
                      <td className="py-3 text-right">
                        {canRefundStone ? (
                          <button
                            type="button"
                            onClick={() => onCancelStoneOrder(o)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-red-950/70 hover:bg-red-900 border border-red-800/70 text-red-300 text-[11px] font-bold transition"
                            title="Estornar transação na maquininha Stone"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Estornar</span>
                          </button>
                        ) : (
                          <span className="text-[11px] text-neutral-600">—</span>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};

