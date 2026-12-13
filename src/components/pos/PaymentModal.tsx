import React, { useState, useEffect } from 'react';
import { Banknote, QrCode, CreditCard, Ticket, CheckCircle, X, Loader2, Sparkles, Smartphone } from 'lucide-react';
import { PaymentMethod, Business, PrinterConfig } from '../../types';
import { supabaseService } from '../../services/supabaseService';
import { shouldInvokeStonePaymentApp } from '../../lib/stoneSmartPos';

interface PaymentModalProps {
  isOpen: boolean;
  onClose: () => void;
  cartTotal: number;
  business: Business | null;
  onConfirm: (method: PaymentMethod, customerName: string, installmentCount?: number) => Promise<void>;
}

const PAYMENT_OPTIONS: {
  id: PaymentMethod;
  label: string;
  icon: React.FC<{ className?: string }>;
  activeClass: string;
  iconClass: string;
}[] = [
  {
    id: 'pix',
    label: 'PIX',
    icon: QrCode,
    activeClass: 'border-orange-500 bg-orange-950/30 text-white shadow-lg',
    iconClass: 'text-orange-400',
  },
  {
    id: 'dinheiro',
    label: 'Dinheiro',
    icon: Banknote,
    activeClass: 'border-emerald-500 bg-emerald-950/30 text-white shadow-lg',
    iconClass: 'text-emerald-400',
  },
  {
    id: 'debito',
    label: 'Débito',
    icon: CreditCard,
    activeClass: 'border-sky-500 bg-sky-950/30 text-white shadow-lg',
    iconClass: 'text-sky-400',
  },
  {
    id: 'credito',
    label: 'Crédito',
    icon: CreditCard,
    activeClass: 'border-violet-500 bg-violet-950/30 text-white shadow-lg',
    iconClass: 'text-violet-400',
  },
  {
    id: 'voucher',
    label: 'Voucher',
    icon: Ticket,
    activeClass: 'border-yellow-500 bg-yellow-950/30 text-white shadow-lg',
    iconClass: 'text-yellow-400',
  },
  {
    id: 'outro',
    label: 'Outros',
    icon: Sparkles,
    activeClass: 'border-neutral-400 bg-neutral-800/60 text-white shadow-lg',
    iconClass: 'text-neutral-300',
  },
];

export const PaymentModal: React.FC<PaymentModalProps> = ({ isOpen, onClose, cartTotal, business, onConfirm }) => {
  const [selectedMethod, setSelectedMethod] = useState<PaymentMethod>('pix');
  const [installmentCount, setInstallmentCount] = useState<number>(1);
  const [customerName, setCustomerName] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [success, setSuccess] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [printerConfig, setPrinterConfig] = useState<PrinterConfig>(supabaseService.getPrinterConfig());

  useEffect(() => {
    const syncConfig = () => setPrinterConfig(supabaseService.getPrinterConfig());
    window.addEventListener('printfood:printer-config-changed', syncConfig);
    return () => window.removeEventListener('printfood:printer-config-changed', syncConfig);
  }, []);

  useEffect(() => {
    if (isOpen) {
      setPrinterConfig(supabaseService.getPrinterConfig());
      setInstallmentCount(1);
      setErrorMsg(null);
      setSuccess(false);
      setIsProcessing(false);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const formatMoney = (val: number) => `R$ ${val.toFixed(2).replace('.', ',')}`;
  const isStoneDirectPay = shouldInvokeStonePaymentApp(selectedMethod, printerConfig);

  const handleConfirm = async () => {
    setIsProcessing(true);
    setErrorMsg(null);
    try {
      await onConfirm(selectedMethod, customerName, selectedMethod === 'credito' ? installmentCount : 1);
      if (isStoneDirectPay) {
        setIsProcessing(false);
        setCustomerName('');
        onClose();
        return;
      }
      setSuccess(true);
      setTimeout(() => {
        setSuccess(false);
        setIsProcessing(false);
        setCustomerName('');
        onClose();
      }, 900);
    } catch {
      setIsProcessing(false);
      setErrorMsg('Erro ao processar pagamento. Tente novamente.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
      <div className="w-full max-w-xl bg-neutral-900 border border-neutral-800 rounded-3xl overflow-hidden shadow-2xl flex flex-col max-h-[92vh]">
        {/* HEADER */}
        <div className="px-5 py-4 bg-neutral-950 border-b border-neutral-800 flex items-center justify-between">
          <h2 className="text-lg font-black text-white flex items-center gap-2">
            <Banknote className="w-6 h-6 text-orange-500" />
            Pagamento
          </h2>
          <button onClick={onClose} disabled={isProcessing} className="p-2 rounded-xl hover:bg-neutral-800 text-neutral-400">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* BODY */}
        <div className="p-5 sm:p-6 space-y-5 overflow-y-auto">
          <div className="bg-neutral-950 border border-neutral-800 rounded-2xl p-4 sm:p-5 flex items-center justify-between shadow-inner">
            <span className="text-sm font-bold uppercase tracking-wider text-neutral-400">Total a Pagar</span>
            <span className="text-3xl sm:text-4xl font-black text-white">{formatMoney(cartTotal)}</span>
          </div>

          {printerConfig.targetMode === 'stone_smartpos' && (
            <div className="bg-emerald-950/50 border border-emerald-700/60 rounded-2xl p-3.5 flex items-center gap-3">
              <div className="p-2 rounded-xl bg-emerald-500 text-neutral-950 shrink-0">
                <Smartphone className="w-5 h-5" />
              </div>
              <div className="text-xs">
                <span className="font-black text-emerald-300 block">Maquininha Stone SmartPOS Ativa</span>
                <span className="text-neutral-300">
                  {isStoneDirectPay
                    ? 'Ao confirmar, a tela de pagamento nativa da Stone abrirá automaticamente.'
                    : 'Pagamentos em Dinheiro/Outros registram direto e imprimem na bobina da Stone.'}
                </span>
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-neutral-400 mb-3">Forma de Pagamento</label>
            <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
              {PAYMENT_OPTIONS.map((m) => {
                const Icon = m.icon;
                const isSelected = selectedMethod === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setSelectedMethod(m.id)}
                    className={`flex flex-col items-center justify-center p-3 rounded-2xl border-2 transition cursor-pointer ${
                      isSelected
                        ? m.activeClass
                        : 'border-neutral-800 bg-neutral-950/60 text-neutral-400 hover:border-neutral-700'
                    }`}
                  >
                    <Icon className={`w-6 h-6 mb-2 ${isSelected ? m.iconClass : ''}`} />
                    <span className="font-extrabold text-xs">{m.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {printerConfig.targetMode === 'stone_smartpos' && selectedMethod === 'credito' && (
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-neutral-400 mb-2">
                Parcelamento (Crédito Stone)
              </label>
              <select
                value={installmentCount}
                onChange={(e) => setInstallmentCount(Number(e.target.value))}
                className="w-full bg-neutral-950 border border-neutral-800 rounded-xl px-4 py-3 text-sm font-bold text-white focus:outline-none focus:border-emerald-500"
              >
                <option value={1}>1x — À Vista ({formatMoney(cartTotal)})</option>
                {[2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(n => (
                  <option key={n} value={n}>
                    {n}x Sem Juros ({formatMoney(cartTotal / n)}/mês)
                  </option>
                ))}
              </select>
            </div>
          )}

          {selectedMethod === 'pix' && !isStoneDirectPay && (
            <div className="bg-neutral-950 border border-neutral-800 rounded-xl p-4 flex items-center gap-4">
              <div className="w-16 h-16 bg-white p-1 rounded-lg flex items-center justify-center shrink-0">
                <QrCode className="w-14 h-14 text-neutral-900" />
              </div>
              <div>
                <div className="font-bold text-sm text-white">Chave Pix: {business?.phone || 'Configurar Telefone'}</div>
                <p className="text-xs text-neutral-400 mt-1">Apresente a chave para o cliente.</p>
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-neutral-400 mb-2">Nome na Ficha (Opcional):</label>
            <input
              type="text"
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder="Ex: João, Mesa 4"
              className="w-full bg-neutral-950 border border-neutral-800 rounded-xl px-4 py-3 text-sm text-white focus:outline-none focus:border-orange-500"
            />
          </div>

          {errorMsg && (
            <div className="p-3 rounded-xl bg-red-950 border border-red-800 text-red-300 text-xs font-bold text-center">
              {errorMsg}
            </div>
          )}

          {success && (
            <div className="p-4 rounded-xl bg-emerald-950 border border-emerald-800 text-emerald-400 flex items-center justify-center gap-2 font-bold animate-fade-in">
              <CheckCircle className="w-5 h-5" /> Venda Concluída! Ficha Gerada.
            </div>
          )}
        </div>

        {/* FOOTER */}
        <div className="p-4 bg-neutral-950 border-t border-neutral-800 flex gap-3">
          <button onClick={onClose} disabled={isProcessing} className="px-6 py-4 rounded-2xl bg-neutral-800 text-neutral-300 font-bold">
            Voltar
          </button>
          <button
            onClick={handleConfirm}
            disabled={isProcessing || success}
            className={`flex-1 py-4 rounded-2xl font-black text-base sm:text-lg uppercase flex items-center justify-center gap-2 transition ${
              isProcessing || success
                ? 'bg-neutral-800 text-neutral-500'
                : isStoneDirectPay
                ? 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-lg shadow-emerald-950/50'
                : 'bg-orange-600 hover:bg-orange-500 text-white shadow-lg shadow-orange-950/50'
            }`}
          >
            {isProcessing ? (
              <Loader2 className="w-6 h-6 animate-spin" />
            ) : isStoneDirectPay ? (
              <span>Cobrar na Maquininha Stone</span>
            ) : (
              <span>Confirmar Pagamento</span>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
