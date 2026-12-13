import { Business, Order, PaymentMethod, PrinterConfig } from '../types';

export type StoneTransactionType = 'DEBIT' | 'CREDIT' | 'VOUCHER' | 'PIX';

export interface StonePrintableBlock {
  type: 'text' | 'line';
  content: string;
  align?: 'left' | 'center' | 'right';
  size?: 'small' | 'medium' | 'big';
}

export interface PendingStoneOrder {
  id: string;
  business_id: string;
  total: number;
  payment_method: PaymentMethod;
  customer_name: string | null;
  attendant_name: string | null;
  installment_count: number;
  items: {
    product_id: string;
    product_name: string;
    category_name: string;
    quantity: number;
    unit_price: number;
    total: number;
  }[];
  created_at: string;
}

export interface PendingStoneCancel {
  orderId: string;
  ticketNumber: string;
  amount: number;
  atk: string;
  created_at: string;
}

export interface StonePaymentCallbackResult {
  isStoneResponse: boolean;
  approved: boolean;
  cancelledOrFailed: boolean;
  code?: string;
  responseCode?: string;
  atk?: string;
  brand?: string;
  authorizationCode?: string;
  canceledAmount?: string;
  message?: string;
  rawUrl?: string;
}

export interface StoneCancelCallbackResult {
  isStoneCancelResponse: boolean;
  approved: boolean;
  atk?: string;
  authorizationCode?: string;
  responseCode?: string;
  canceledAmount?: string;
  message?: string;
  rawUrl?: string;
}

export interface StoneCallbackLog {
  timestamp: string;
  flow: 'payment' | 'cancel' | 'print' | 'unknown';
  approved: boolean;
  atk?: string;
  brand?: string;
  authorizationCode?: string;
  responseCode?: string;
  canceledAmount?: string;
  message?: string;
  rawUrl: string;
}

const PENDING_STONE_ORDER_KEY = 'printfood_pending_stone_order';
const PENDING_STONE_CANCEL_KEY = 'printfood_pending_stone_cancel';
export const LAST_STONE_CALLBACK_KEY = 'printfood_last_stone_callback';

export function saveLastStoneCallback(log: StoneCallbackLog): void {
  try {
    localStorage.setItem(LAST_STONE_CALLBACK_KEY, JSON.stringify(log));
    window.dispatchEvent(new CustomEvent('printfood:stone-callback-logged', { detail: log }));
  } catch {
    // ignore
  }
}

export function getLastStoneCallback(): StoneCallbackLog | null {
  try {
    const raw = localStorage.getItem(LAST_STONE_CALLBACK_KEY);
    return raw ? (JSON.parse(raw) as StoneCallbackLog) : null;
  } catch {
    return null;
  }
}

export function isAndroidDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /android/i.test(navigator.userAgent);
}

export function isCapacitorNative(): boolean {
  if (typeof window === 'undefined') return false;
  const cap = (window as any).Capacitor;
  return Boolean(cap && typeof cap.isNativePlatform === 'function' && cap.isNativePlatform());
}

export function mapPaymentMethodToStoneType(method: PaymentMethod): StoneTransactionType | null {
  switch (method) {
    case 'debito':
      return 'DEBIT';
    case 'credito':
      return 'CREDIT';
    case 'voucher':
      return 'VOUCHER';
    case 'pix':
      return 'PIX';
    default:
      return null;
  }
}

export function shouldInvokeStonePaymentApp(method: PaymentMethod, config: PrinterConfig): boolean {
  if (config.targetMode !== 'stone_smartpos') return false;
  if (config.stoneAutoPayOnCard === false) return false;
  return mapPaymentMethodToStoneType(method) !== null;
}

export function savePendingStoneOrder(order: PendingStoneOrder): void {
  localStorage.setItem(PENDING_STONE_ORDER_KEY, JSON.stringify(order));
}

export function getPendingStoneOrder(): PendingStoneOrder | null {
  try {
    const raw = localStorage.getItem(PENDING_STONE_ORDER_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PendingStoneOrder;
    // Expire pending checkout after 30 minutes to avoid stale states
    const ageMs = Date.now() - new Date(parsed.created_at).getTime();
    if (ageMs > 30 * 60 * 1000) {
      localStorage.removeItem(PENDING_STONE_ORDER_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function clearPendingStoneOrder(): void {
  localStorage.removeItem(PENDING_STONE_ORDER_KEY);
}

export function savePendingStoneCancel(cancel: PendingStoneCancel): void {
  localStorage.setItem(PENDING_STONE_CANCEL_KEY, JSON.stringify(cancel));
}

export function getPendingStoneCancel(): PendingStoneCancel | null {
  try {
    const raw = localStorage.getItem(PENDING_STONE_CANCEL_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PendingStoneCancel;
    const ageMs = Date.now() - new Date(parsed.created_at).getTime();
    if (ageMs > 30 * 60 * 1000) {
      localStorage.removeItem(PENDING_STONE_CANCEL_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function clearPendingStoneCancel(): void {
  localStorage.removeItem(PENDING_STONE_CANCEL_KEY);
}

export function buildStonePaymentUri(params: {
  amount: number;
  method: PaymentMethod;
  installmentCount?: number;
  orderId?: string;
  returnScheme?: string;
  includeOrderId?: boolean;
}): { deeplink: string; intentUri: string } {
  const transactionType = mapPaymentMethodToStoneType(params.method) || 'CREDIT';
  const installments = transactionType === 'CREDIT' && (params.installmentCount || 1) > 1
    ? Math.min(99, Math.max(2, params.installmentCount || 1))
    : 1;
  const installmentType = installments > 1 ? 'MERCHANT' : 'NONE';
  const amountInCents = String(Math.max(1, Math.round(params.amount * 100)));
  const returnScheme = (params.returnScheme || 'printfood').trim() || 'printfood';

  const query = new URLSearchParams({
    return_scheme: returnScheme,
    amount: amountInCents,
    editable_amount: '0',
    transaction_type: transactionType,
    installment_type: installmentType,
  });

  // Regra oficial Stone: installment_count só deve ser enviado quando parcelado (2..99)
  if (installmentType !== 'NONE' && installments >= 2) {
    query.set('installment_count', String(installments));
  }

  // Regra oficial Stone: order_id só funciona se habilitado manualmente nas configurações da POS
  if (params.includeOrderId && params.orderId) {
    query.set('order_id', params.orderId);
  }

  const queryString = query.toString();
  const deeplink = `payment-app://pay?${queryString}`;
  const intentUri = `intent://pay?${queryString}#Intent;scheme=payment-app;end;`;

  return { deeplink, intentUri };
}

export function buildStoneCancelUri(params: {
  atk: string;
  amount?: number;
  returnScheme?: string;
  editableAmount?: boolean;
}): { deeplink: string; intentUri: string } {
  const returnScheme = (params.returnScheme || 'printfood').trim() || 'printfood';
  const query = new URLSearchParams({
    return_scheme: returnScheme,
    atk: params.atk.trim(),
    editable_amount: params.editableAmount ? 'true' : 'false',
  });

  if (params.amount && params.amount > 0) {
    query.set('amount', String(Math.max(1, Math.round(params.amount * 100))));
  }

  const queryString = query.toString();
  const deeplink = `cancel-app://cancel?${queryString}`;
  const intentUri = `intent://cancel?${queryString}#Intent;scheme=cancel-app;end;`;

  return { deeplink, intentUri };
}

export function launchStoneUri(deeplink: string, intentUri?: string): void {
  if (typeof window === 'undefined') return;
  const target = !isCapacitorNative() && isAndroidDevice() && intentUri ? intentUri : deeplink;

  try {
    const link = document.createElement('a');
    link.href = target;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  } catch {
    window.location.href = target;
  }
}

function extractStoneSearchParams(rawUrl: string): URLSearchParams | null {
  if (!rawUrl) return null;
  try {
    let searchStr = '';
    if (rawUrl.includes('?')) {
      searchStr = rawUrl.slice(rawUrl.indexOf('?') + 1);
      if (searchStr.includes('#')) {
        searchStr = searchStr.split('#')[0];
      }
    } else if (
      rawUrl.startsWith('code=') ||
      rawUrl.startsWith('success=') ||
      rawUrl.startsWith('responsecode=') ||
      rawUrl.startsWith('atk=')
    ) {
      searchStr = rawUrl;
    }
    if (!searchStr) return null;
    return new URLSearchParams(searchStr);
  } catch {
    return null;
  }
}

export function parseStonePaymentResponse(rawUrl: string): StonePaymentCallbackResult {
  const params = extractStoneSearchParams(rawUrl);
  if (!params) {
    return { isStoneResponse: false, approved: false, cancelledOrFailed: false };
  }

  const lowerUrl = rawUrl.toLowerCase();
  const code = params.get('code') ?? undefined;
  const responseCode = params.get('responsecode') ?? params.get('response_code') ?? undefined;
  const success = params.get('success') ?? undefined;
  const atk = params.get('atk') ?? undefined;
  const brand = params.get('brand') ?? params.get('card_brand') ?? undefined;
  const authorizationCode =
    params.get('authorizationcode') || params.get('authorization_code') || undefined;
  const canceledAmount = params.get('canceledamount') ?? params.get('canceled_amount') ?? undefined;
  const message = params.get('reason') || params.get('message') || undefined;

  const isCancelUrl =
    lowerUrl.includes('://cancel') ||
    lowerUrl.includes('cancel-response') ||
    (canceledAmount !== undefined && Number(canceledAmount) > 0);

  if (isCancelUrl) {
    return { isStoneResponse: false, approved: false, cancelledOrFailed: false };
  }

  const isStoneUrl =
    lowerUrl.includes('pay-response') ||
    lowerUrl.includes('://pay?') ||
    code !== undefined ||
    responseCode !== undefined ||
    success !== undefined ||
    atk !== undefined;

  if (!isStoneUrl) {
    return { isStoneResponse: false, approved: false, cancelledOrFailed: false };
  }

  const approved =
    success === 'true' ||
    code === '0' ||
    responseCode === '0000' ||
    responseCode === '0' ||
    (Boolean(atk) &&
      success !== 'false' &&
      (!code || code === '0') &&
      (!responseCode || responseCode === '0000' || responseCode === '0'));

  const cancelledOrFailed = !approved;

  saveLastStoneCallback({
    timestamp: new Date().toISOString(),
    flow: 'payment',
    approved,
    atk,
    brand,
    authorizationCode,
    responseCode: responseCode || code,
    canceledAmount,
    message,
    rawUrl,
  });

  return {
    isStoneResponse: true,
    approved,
    cancelledOrFailed,
    code: code || responseCode,
    responseCode,
    atk,
    brand,
    authorizationCode,
    canceledAmount,
    message,
    rawUrl,
  };
}

export function parseStoneCancelResponse(rawUrl: string): StoneCancelCallbackResult {
  const params = extractStoneSearchParams(rawUrl);
  if (!params) {
    return { isStoneCancelResponse: false, approved: false };
  }

  const lowerUrl = rawUrl.toLowerCase();
  const code = params.get('code') ?? undefined;
  const responseCode = params.get('responsecode') ?? params.get('response_code') ?? undefined;
  const success = params.get('success') ?? undefined;
  const atk = params.get('atk') ?? undefined;
  const authorizationCode =
    params.get('authorizationcode') || params.get('authorization_code') || undefined;
  const canceledAmount = params.get('canceledamount') ?? params.get('canceled_amount') ?? undefined;
  const message = params.get('reason') || params.get('message') || undefined;

  const hasPendingCancel = Boolean(getPendingStoneCancel());
  const isCancelUrl =
    lowerUrl.includes('://cancel') ||
    lowerUrl.includes('cancel-response') ||
    (canceledAmount !== undefined && Number(canceledAmount) > 0) ||
    (hasPendingCancel && (responseCode !== undefined || code !== undefined || success !== undefined || atk !== undefined));

  if (!isCancelUrl) {
    return { isStoneCancelResponse: false, approved: false };
  }

  const approved =
    success === 'true' ||
    code === '0' ||
    responseCode === '0000' ||
    responseCode === '0' ||
    (canceledAmount !== undefined && Number(canceledAmount) > 0 && success !== 'false');

  saveLastStoneCallback({
    timestamp: new Date().toISOString(),
    flow: 'cancel',
    approved,
    atk,
    authorizationCode,
    responseCode: responseCode || code,
    canceledAmount,
    message,
    rawUrl,
  });

  return {
    isStoneCancelResponse: true,
    approved,
    atk,
    authorizationCode,
    responseCode: responseCode || code,
    canceledAmount,
    message,
    rawUrl,
  };
}

export function generateAndroidManifestSnippet(returnScheme = 'printfood'): string {
  const cleanScheme = (returnScheme || 'printfood').trim() || 'printfood';
  return `<activity
    android:name=".MainActivity"
    android:exported="true"
    android:launchMode="singleTask">

    <intent-filter>
        <action android:name="android.intent.action.MAIN" />
        <category android:name="android.intent.category.LAUNCHER" />
    </intent-filter>

    <!-- Retorno oficial dos Deeplinks Stone (Pagamento, Impressão e Cancelamento) -->
    <intent-filter>
        <action android:name="android.intent.action.VIEW" />
        <category android:name="android.intent.category.DEFAULT" />
        <category android:name="android.intent.category.BROWSABLE" />
        <data android:scheme="${cleanScheme}" />
    </intent-filter>
</activity>`;
}

export function generateKotlinMainActivitySnippet(): string {
  return `package com.printfood.pdv

import android.content.Intent
import android.os.Bundle
import com.getcapacitor.BridgeActivity

class MainActivity : BridgeActivity() {
    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
    }
}`;
}

function formatMoneyBr(val: number): string {
  return `R$ ${val.toFixed(2).replace('.', ',')}`;
}

function formatPaymentLabel(method: string): string {
  switch (method) {
    case 'pix': return 'PIX';
    case 'dinheiro': return 'DINHEIRO';
    case 'debito': return 'CARTAO DEBITO';
    case 'credito': return 'CARTAO CREDITO';
    case 'voucher': return 'VOUCHER';
    default: return method.toUpperCase();
  }
}

export function buildStonePrintableContent(
  order: Order,
  items: { name: string; categoryName?: string; quantity: number; unitPrice: number; total: number }[],
  business: Business | null,
  config: PrinterConfig
): StonePrintableBlock[] {
  const blocks: StonePrintableBlock[] = [];
  const copies = Math.max(1, config.printCopies || 1);
  const orderDate = new Date(order.created_at || Date.now()).toLocaleDateString('pt-BR');
  const orderTime = new Date(order.created_at || Date.now()).toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
  });

  const appendVoucherBlocks = (
    copyLabel?: string,
    specificItem?: { name: string; categoryName?: string; quantity: number; total: number }
  ) => {
    blocks.push({ type: 'text', content: 'PRINTFOOD', align: 'center', size: 'big' });
    if (config.headerCustomText) {
      blocks.push({ type: 'text', content: config.headerCustomText.toUpperCase(), align: 'center', size: 'small' });
    }
    blocks.push({ type: 'text', content: (business?.name || 'ESTABELECIMENTO').toUpperCase(), align: 'center', size: 'medium' });
    blocks.push({ type: 'text', content: `${orderDate} ${orderTime}`, align: 'center', size: 'small' });

    if (order.attendant_name) {
      blocks.push({ type: 'text', content: `Atendente: ${order.attendant_name}`, align: 'center', size: 'small' });
    }
    if (order.customer_name) {
      blocks.push({ type: 'text', content: `Cliente: ${order.customer_name}`, align: 'center', size: 'small' });
    }
    if (copyLabel) {
      blocks.push({ type: 'text', content: `[${copyLabel}]`, align: 'center', size: 'small' });
    }

    blocks.push({ type: 'line', content: '--------------------------------' });
    blocks.push({
      type: 'text',
      content: specificItem ? 'VALE RETIRADA - ITEM' : 'FICHA DE CLIENTE',
      align: 'center',
      size: 'small',
    });
    blocks.push({ type: 'text', content: `#${order.ticket_number}`, align: 'center', size: 'big' });
    blocks.push({ type: 'line', content: '--------------------------------' });

    if (specificItem) {
      if (specificItem.categoryName) {
        blocks.push({ type: 'text', content: specificItem.categoryName.toUpperCase(), align: 'center', size: 'small' });
      }
      blocks.push({
        type: 'text',
        content: `${specificItem.quantity}x ${specificItem.name}`,
        align: 'center',
        size: 'big',
      });
      blocks.push({
        type: 'text',
        content: `Valor: ${formatMoneyBr(specificItem.total)}`,
        align: 'center',
        size: 'medium',
      });
    } else {
      const grouped: Record<string, typeof items> = {};
      items.forEach(item => {
        const cat = item.categoryName || 'Diversos';
        if (!grouped[cat]) grouped[cat] = [];
        grouped[cat].push(item);
      });

      Object.entries(grouped).forEach(([cat, catItems]) => {
        blocks.push({ type: 'text', content: `[${cat.toUpperCase()}]`, align: 'left', size: 'small' });
        catItems.forEach(item => {
          blocks.push({
            type: 'text',
            content: `${item.quantity}x ${item.name} - ${formatMoneyBr(item.total)}`,
            align: 'left',
            size: 'medium',
          });
        });
      });
    }

    blocks.push({ type: 'line', content: '--------------------------------' });
    blocks.push({
      type: 'text',
      content: `TOTAL: ${formatMoneyBr(specificItem ? specificItem.total : order.total)}`,
      align: 'right',
      size: 'big',
    });
    blocks.push({
      type: 'text',
      content: `PGTO: ${formatPaymentLabel(order.payment_method)}`,
      align: 'left',
      size: 'small',
    });
    blocks.push({ type: 'line', content: '--------------------------------' });
    blocks.push({
      type: 'text',
      content: config.footerCustomText || 'APRESENTE ESTA FICHA NO BALCAO',
      align: 'center',
      size: 'small',
    });
    blocks.push({ type: 'line', content: '' });
    blocks.push({ type: 'line', content: '' });
    blocks.push({ type: 'line', content: '' });
  };

  if (config.separateVouchersByItem) {
    items.forEach(item => {
      for (let c = 0; c < copies; c++) {
        appendVoucherBlocks(copies > 1 ? `${c + 1}a VIA` : undefined, item);
      }
    });
  } else {
    for (let c = 0; c < copies; c++) {
      appendVoucherBlocks(copies > 1 ? (c === 0 ? '1a VIA - CLIENTE' : '2a VIA - PRODUCAO') : undefined);
    }
  }

  return blocks;
}

export function buildStonePrintUri(
  printableContent: StonePrintableBlock[],
  config: PrinterConfig
): { deeplink: string; intentUri: string } {
  const schemeReturn = (config.stoneReturnScheme || 'printfood').trim() || 'printfood';
  const showFeedback = config.stoneShowPrintFeedback ? 'true' : 'false';

  const query = new URLSearchParams({
    SHOW_FEEDBACK_SCREEN: showFeedback,
    SCHEME_RETURN: schemeReturn,
    PRINTABLE_CONTENT: JSON.stringify(printableContent),
  });

  const queryString = query.toString();
  const deeplink = `printer-app://print?${queryString}`;
  const intentUri = `intent://print?${queryString}#Intent;scheme=printer-app;end;`;

  return { deeplink, intentUri };
}

export function printTicketOnStone(
  order: Order,
  items: { name: string; categoryName?: string; quantity: number; unitPrice: number; total: number }[],
  business: Business | null,
  config: PrinterConfig
): void {
  const blocks = buildStonePrintableContent(order, items, business, config);
  const { deeplink, intentUri } = buildStonePrintUri(blocks, config);
  launchStoneUri(deeplink, intentUri);
}

export function buildStoneClosurePrintableContent(params: {
  business: Business | null;
  periodLabel: string;
  operatorFilterLabel: string;
  totalOrders: number;
  totalSales: number;
  averageTicket: number;
  paymentBreakdown: Record<string, { count: number; total: number }>;
  operatorBreakdown: Record<string, { count: number; total: number }>;
}): StonePrintableBlock[] {
  const blocks: StonePrintableBlock[] = [];
  const emittedAt = new Date().toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  blocks.push({ type: 'text', content: 'PRINTFOOD', align: 'center', size: 'big' });
  blocks.push({ type: 'text', content: 'FECHAMENTO DE CAIXA', align: 'center', size: 'medium' });
  blocks.push({
    type: 'text',
    content: (params.business?.name || 'ESTABELECIMENTO').toUpperCase(),
    align: 'center',
    size: 'small',
  });
  blocks.push({ type: 'text', content: params.periodLabel.toUpperCase(), align: 'center', size: 'small' });
  blocks.push({ type: 'text', content: `Filtro: ${params.operatorFilterLabel}`, align: 'center', size: 'small' });
  blocks.push({ type: 'text', content: `Emitido: ${emittedAt}`, align: 'center', size: 'small' });
  blocks.push({ type: 'line', content: '--------------------------------' });

  blocks.push({ type: 'text', content: `VENDAS: ${params.totalOrders}`, align: 'left', size: 'medium' });
  blocks.push({
    type: 'text',
    content: `FATURAMENTO: ${formatMoneyBr(params.totalSales)}`,
    align: 'left',
    size: 'big',
  });
  blocks.push({
    type: 'text',
    content: `TICKET MEDIO: ${formatMoneyBr(params.averageTicket)}`,
    align: 'left',
    size: 'small',
  });
  blocks.push({ type: 'line', content: '--------------------------------' });

  blocks.push({ type: 'text', content: 'POR FORMA DE PAGAMENTO:', align: 'left', size: 'small' });
  const paymentEntries = Object.entries(params.paymentBreakdown);
  if (paymentEntries.length === 0) {
    blocks.push({ type: 'text', content: 'Sem vendas no periodo', align: 'left', size: 'small' });
  } else {
    paymentEntries.forEach(([method, data]) => {
      blocks.push({
        type: 'text',
        content: `${formatPaymentLabel(method)} (${data.count}x): ${formatMoneyBr(data.total)}`,
        align: 'left',
        size: 'small',
      });
    });
  }

  const operatorEntries = Object.entries(params.operatorBreakdown);
  if (operatorEntries.length > 0) {
    blocks.push({ type: 'line', content: '--------------------------------' });
    blocks.push({ type: 'text', content: 'POR MAQUINA / OPERADOR:', align: 'left', size: 'small' });
    operatorEntries.forEach(([op, data]) => {
      blocks.push({
        type: 'text',
        content: `${op} (${data.count}x): ${formatMoneyBr(data.total)}`,
        align: 'left',
        size: 'small',
      });
    });
  }

  blocks.push({ type: 'line', content: '--------------------------------' });
  blocks.push({ type: 'text', content: 'Assinatura Operador / Gerente:', align: 'center', size: 'small' });
  blocks.push({ type: 'line', content: '' });
  blocks.push({ type: 'line', content: '________________________________' });
  blocks.push({ type: 'line', content: '' });
  blocks.push({ type: 'line', content: '' });
  blocks.push({ type: 'line', content: '' });

  return blocks;
}

export function printClosureOnStone(
  params: Parameters<typeof buildStoneClosurePrintableContent>[0],
  config: PrinterConfig
): void {
  const blocks = buildStoneClosurePrintableContent(params);
  const { deeplink, intentUri } = buildStonePrintUri(blocks, config);
  launchStoneUri(deeplink, intentUri);
}

export function printMasterSettlementOnStone(
  params: {
    periodLabel: string;
    taxPercent: number;
    commissionPercent: number;
    feeBaseLabel: string;
    totalGross: number;
    totalStone: number;
    totalCash: number;
    totalTax: number;
    totalCommission: number;
    totalNetPayout: number;
    rows: {
      businessName: string;
      ordersCount: number;
      gross: number;
      stone: number;
      cash: number;
      tax: number;
      commission: number;
      netPayout: number;
    }[];
  },
  config: PrinterConfig
): void {
  const blocks: StonePrintableBlock[] = [];
  const emittedAt = new Date().toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  blocks.push({ type: 'text', content: 'PRINTFOOD', align: 'center', size: 'big' });
  blocks.push({ type: 'text', content: 'CONSOLIDADO E REPASSES', align: 'center', size: 'medium' });
  blocks.push({ type: 'text', content: params.periodLabel.toUpperCase(), align: 'center', size: 'small' });
  blocks.push({
    type: 'text',
    content: `Imposto: ${params.taxPercent}% | Comissao: ${params.commissionPercent}% (${params.feeBaseLabel})`,
    align: 'center',
    size: 'small',
  });
  blocks.push({ type: 'text', content: `Emitido: ${emittedAt}`, align: 'center', size: 'small' });
  blocks.push({ type: 'line', content: '--------------------------------' });

  blocks.push({ type: 'text', content: `BRUTO GERAL: ${formatMoneyBr(params.totalGross)}`, align: 'left', size: 'medium' });
  blocks.push({ type: 'text', content: `CONTA STONE: ${formatMoneyBr(params.totalStone)}`, align: 'left', size: 'small' });
  blocks.push({ type: 'text', content: `DINHEIRO: ${formatMoneyBr(params.totalCash)}`, align: 'left', size: 'small' });
  blocks.push({ type: 'text', content: `IMPOSTO (${params.taxPercent}%): -${formatMoneyBr(params.totalTax)}`, align: 'left', size: 'small' });
  blocks.push({ type: 'text', content: `COMISSAO (${params.commissionPercent}%): -${formatMoneyBr(params.totalCommission)}`, align: 'left', size: 'small' });
  blocks.push({ type: 'text', content: `A REPASSAR: ${formatMoneyBr(params.totalNetPayout)}`, align: 'left', size: 'big' });
  blocks.push({ type: 'line', content: '--------------------------------' });

  params.rows.forEach(r => {
    blocks.push({ type: 'text', content: `${r.businessName.toUpperCase()} (${r.ordersCount}x)`, align: 'left', size: 'medium' });
    blocks.push({
      type: 'text',
      content: `Stone: ${formatMoneyBr(r.stone)} | Din: ${formatMoneyBr(r.cash)}`,
      align: 'left',
      size: 'small',
    });
    blocks.push({
      type: 'text',
      content: `Imp: -${formatMoneyBr(r.tax)} | Com: -${formatMoneyBr(r.commission)}`,
      align: 'left',
      size: 'small',
    });
    blocks.push({
      type: 'text',
      content: `REPASSE: ${formatMoneyBr(r.netPayout)}`,
      align: 'left',
      size: 'medium',
    });
    blocks.push({ type: 'line', content: '--------------------------------' });
  });

  blocks.push({ type: 'line', content: '' });
  blocks.push({ type: 'line', content: '' });
  blocks.push({ type: 'line', content: '' });

  const { deeplink, intentUri } = buildStonePrintUri(blocks, config);
  launchStoneUri(deeplink, intentUri);
}


