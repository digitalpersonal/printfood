import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { Search, Plus, Minus, DollarSign, ShoppingBag, Users, Smartphone, Monitor, Printer, X, CreditCard, Loader2, CheckCircle2, AlertTriangle, ChevronUp } from 'lucide-react';
import { Product, Category, Business, PaymentMethod, Order, Attendant, PrinterConfig } from '../../types';
import { supabaseService } from '../../services/supabaseService';
import { PaymentModal } from './PaymentModal';
import { TicketPrintModal } from './TicketPrintModal';
import { playBeep } from '../../lib/sound';
import {
  PendingStoneOrder,
  StonePaymentCallbackResult,
  buildStonePaymentUri,
  clearPendingStoneCancel,
  clearPendingStoneOrder,
  getPendingStoneCancel,
  getPendingStoneOrder,
  launchStoneUri,
  parseStoneCancelResponse,
  parseStonePaymentResponse,
  savePendingStoneOrder,
  shouldInvokeStonePaymentApp,
} from '../../lib/stoneSmartPos';

interface POSViewProps {
  business: Business | null;
  categories: Category[];
  products: Product[];
  onOrderCompleted: () => void;
}

export const POSView: React.FC<POSViewProps> = ({ business, categories, products, onOrderCompleted }) => {
  const [selectedCatId, setSelectedCatId] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [isMobileCartOpen, setIsMobileCartOpen] = useState(false);

  // Cart State (Persisted in localStorage)
  const [cart, setCart] = useState<{ product: Product; quantity: number }[]>(() => {
    const saved = localStorage.getItem('printfood_local_cart');
    return saved ? JSON.parse(saved) : [];
  });

  useEffect(() => {
    localStorage.setItem('printfood_local_cart', JSON.stringify(cart));
  }, [cart]);
  const [isPaymentOpen, setIsPaymentOpen] = useState(false);
  const [cartBounce, setCartBounce] = useState(false);
  const [lastAddedId, setLastAddedId] = useState<string | null>(null);

  useEffect(() => {
    if (cartBounce) {
      const timer = setTimeout(() => {
        setCartBounce(false);
        setLastAddedId(null);
      }, 350);
      return () => clearTimeout(timer);
    }
  }, [cartBounce]);
  const [completedOrder, setCompletedOrder] = useState<Order | null>(null);
  const [completedItems, setCompletedItems] = useState<{ name: string; categoryName?: string; quantity: number; unitPrice: number; total: number }[]>([]);
  const [autoPrintCompleted, setAutoPrintCompleted] = useState(false);
  const [awaitingStoneOrder, setAwaitingStoneOrder] = useState<PendingStoneOrder | null>(() => getPendingStoneOrder());
  const [stoneNotice, setStoneNotice] = useState<{ type: 'error' | 'info'; text: string } | null>(null);
  
  interface RecentOrder {
    order: Order;
    items: { name: string; categoryName?: string; quantity: number; unitPrice: number; total: number }[];
  }

  const [recentOrders, setRecentOrders] = useState<RecentOrder[]>(() => {
    const saved = business ? localStorage.getItem(`printfood_recent_orders_${business.id}`) : null;
    return saved ? JSON.parse(saved) : [];
  });

  useEffect(() => {
    if (business?.id) {
      const saved = localStorage.getItem(`printfood_recent_orders_${business.id}`);
      setRecentOrders(saved ? JSON.parse(saved) : []);
    } else {
      setRecentOrders([]);
    }
  }, [business?.id]);

  useEffect(() => {
    if (business) {
      localStorage.setItem(`printfood_recent_orders_${business.id}`, JSON.stringify(recentOrders));
    }
  }, [recentOrders, business]);
  
  // Attendant and Printer config
  const [activeAttendant, setActiveAttendant] = useState<Attendant | null>(supabaseService.getActiveAttendant());
  const [allAttendants, setAllAttendants] = useState<Attendant[]>([]);
  const [printerConfig, setPrinterConfig] = useState<PrinterConfig>(supabaseService.getPrinterConfig());

  useEffect(() => {
    if (business) {
      supabaseService.getAttendants(business.id).then(setAllAttendants);
    }
    const handleAttendant = () => setActiveAttendant(supabaseService.getActiveAttendant());
    const handlePrinter = () => setPrinterConfig(supabaseService.getPrinterConfig());

    window.addEventListener('printfood:attendant-changed', handleAttendant);
    window.addEventListener('printfood:printer-config-changed', handlePrinter);

    return () => {
      window.removeEventListener('printfood:attendant-changed', handleAttendant);
      window.removeEventListener('printfood:printer-config-changed', handlePrinter);
    };
  }, [business]);

  const finalizePendingStoneOrder = useCallback(async (
    pending: PendingStoneOrder,
    stoneResult?: StonePaymentCallbackResult
  ) => {
    clearPendingStoneOrder();
    setAwaitingStoneOrder(null);

    const orderData = {
      business_id: pending.business_id,
      total: pending.total,
      payment_method: pending.payment_method,
      payment_status: 'approved',
      order_status: 'pago',
      customer_name: pending.customer_name || null,
      attendant_name: pending.attendant_name || null,
      stone_atk: stoneResult?.atk || null,
      stone_brand: stoneResult?.brand || null,
      stone_auth_code: stoneResult?.authorizationCode || null,
    };

    const order = await supabaseService.createOrder(orderData, pending.items);
    if (order) {
      const cfg = supabaseService.getPrinterConfig();
      const newItems = pending.items.map(item => ({
        name: item.product_name,
        categoryName: item.category_name,
        quantity: item.quantity,
        unitPrice: item.unit_price,
        total: item.total,
      }));
      setCompletedOrder(order);
      setCompletedItems(newItems);
      setAutoPrintCompleted(Boolean(cfg.autoPrintOnOrder && cfg.stonePrintTarget !== 'pc_spooler'));
      setRecentOrders(prev => [{ order, items: newItems }, ...prev].slice(0, 3));
      setCart([]);
      onOrderCompleted();
    }
  }, [onOrderCompleted]);

  useEffect(() => {
    const processStoneCallbackUrl = async (rawUrl: string) => {
      const pendingCancel = getPendingStoneCancel();
      const cancelResult = parseStoneCancelResponse(rawUrl);
      if (cancelResult.isStoneCancelResponse && pendingCancel) {
        clearPendingStoneCancel();
        try {
          window.history.replaceState({}, document.title, window.location.pathname);
        } catch {
          // ignore
        }
        if (cancelResult.approved) {
          await supabaseService.cancelOrderPayment(pendingCancel.orderId);
          setStoneNotice({
            type: 'info',
            text: `Estorno confirmado na Stone para a ficha #${pendingCancel.ticketNumber}.`,
          });
          onOrderCompleted();
        } else {
          setStoneNotice({
            type: 'error',
            text: cancelResult.message || 'Estorno cancelado ou não autorizado na maquininha Stone.',
          });
        }
        return;
      }

      const result = parseStonePaymentResponse(rawUrl);
      if (!result.isStoneResponse) return;

      const pending = getPendingStoneOrder();
      if (!pending) return;

      // Limpa os parâmetros da URL para evitar reprocessamento em refresh
      try {
        window.history.replaceState({}, document.title, window.location.pathname);
      } catch {
        // ignore
      }

      if (result.approved) {
        playBeep();
        await finalizePendingStoneOrder(pending, result);
      } else {
        clearPendingStoneOrder();
        setAwaitingStoneOrder(null);
        setStoneNotice({
          type: 'error',
          text: result.message || 'Pagamento cancelado ou não autorizado na maquininha Stone. Os itens foram mantidos no carrinho.',
        });
      }
    };

    processStoneCallbackUrl(window.location.href);

    const onCustomStoneReturn = (e: Event) => {
      const customEvt = e as CustomEvent<string>;
      if (customEvt.detail) {
        processStoneCallbackUrl(customEvt.detail);
      }
    };
    const onHashOrPop = () => processStoneCallbackUrl(window.location.href);

    window.addEventListener('printfood:stone-pay-response', onCustomStoneReturn);
    window.addEventListener('hashchange', onHashOrPop);
    window.addEventListener('popstate', onHashOrPop);

    const capApp = (window as any).Capacitor?.Plugins?.App;
    let capListenerHandle: { remove?: () => void } | null = null;
    if (capApp && typeof capApp.addListener === 'function') {
      try {
        capListenerHandle = capApp.addListener('appUrlOpen', (data: { url?: string }) => {
          if (data?.url) {
            processStoneCallbackUrl(data.url);
          }
        });
      } catch {
        // ignore if Capacitor plugin is unavailable
      }
    }

    return () => {
      window.removeEventListener('printfood:stone-pay-response', onCustomStoneReturn);
      window.removeEventListener('hashchange', onHashOrPop);
      window.removeEventListener('popstate', onHashOrPop);
      if (capListenerHandle && typeof capListenerHandle.remove === 'function') {
        capListenerHandle.remove();
      }
    };
  }, [finalizePendingStoneOrder]);

  const filteredProducts = useMemo(() => {
    return products.filter(p => {
      if (p.active === false) return false;
      const matchesCat = selectedCatId === 'all' || p.category_id === selectedCatId;
      const matchesSearch = searchQuery === '' || p.name.toLowerCase().includes(searchQuery.toLowerCase());
      return matchesCat && matchesSearch;
    });
  }, [products, selectedCatId, searchQuery]);

  const cartTotal = useMemo(() => cart.reduce((sum, item) => sum + (item.product.price * item.quantity), 0), [cart]);
  const totalItemsCount = useMemo(() => cart.reduce((sum, item) => sum + item.quantity, 0), [cart]);

  const handleAdd = (product: Product) => {
    playBeep();
    setCart(prev => {
      const existing = prev.find(i => i.product.id === product.id);
      if (existing) {
        return prev.map(i => i.product.id === product.id ? { ...i, quantity: i.quantity + 1 } : i);
      }
      return [...prev, { product, quantity: 1 }];
    });
    setLastAddedId(product.id);
    setCartBounce(true);
  };

  const handleUpdateQty = (productId: string, delta: number) => {
    setCart(prev => prev.map(i => {
      if (i.product.id === productId) {
        return { ...i, quantity: Math.max(0, i.quantity + delta) };
      }
      return i;
    }).filter(i => i.quantity > 0));
  };

  const handleConfirmPayment = async (method: PaymentMethod, customerName: string, installmentCount = 1) => {
    if (!business) return;
    setStoneNotice(null);
    
    const items = cart.map(i => {
      const category = categories.find((c: Category) => c.id === i.product.category_id);
      return {
        product_id: i.product.id,
        product_name: i.product.name,
        category_name: category?.name || 'Diversos',
        quantity: i.quantity,
        unit_price: i.product.price,
        total: i.product.price * i.quantity
      };
    });

    const operatorOrStation = activeAttendant?.name || printerConfig.stationName?.trim() || 'Caixa Central';

    if (shouldInvokeStonePaymentApp(method, printerConfig)) {
      const pending: PendingStoneOrder = {
        id: 'stone-' + Date.now(),
        business_id: business.id,
        total: cartTotal,
        payment_method: method,
        customer_name: customerName || null,
        attendant_name: operatorOrStation,
        installment_count: installmentCount,
        items,
        created_at: new Date().toISOString(),
      };
      savePendingStoneOrder(pending);
      setAwaitingStoneOrder(pending);

      const { deeplink, intentUri } = buildStonePaymentUri({
        amount: cartTotal,
        method,
        installmentCount,
        orderId: pending.id,
        returnScheme: printerConfig.stoneReturnScheme || 'printfood',
        includeOrderId: Boolean(printerConfig.stoneSendOrderId),
      });
      launchStoneUri(deeplink, intentUri);
      return;
    }

    const orderData = {
      business_id: business.id,
      total: cartTotal,
      payment_method: method,
      payment_status: 'approved',
      order_status: 'pago',
      customer_name: customerName || null,
      attendant_name: operatorOrStation
    };

    const order = await supabaseService.createOrder(orderData, items);
    if (order) {
      setCompletedOrder(order);
      const newItems = items.map(item => ({
        name: item.product_name,
        categoryName: item.category_name,
        quantity: item.quantity,
        unitPrice: item.unit_price,
        total: item.total
      }));
      setCompletedItems(newItems);
      setAutoPrintCompleted(
        Boolean(printerConfig.targetMode === 'stone_smartpos' && printerConfig.autoPrintOnOrder && printerConfig.stonePrintTarget !== 'pc_spooler')
      );
      setRecentOrders(prev => [{ order, items: newItems }, ...prev].slice(0, 3));
      setCart([]);
      onOrderCompleted();
    }
  };

  const formatMoney = (val: number) => `R$ ${val.toFixed(2).replace('.', ',')}`;

  // Color map for categories
  const categoryColors = useMemo(() => {
    const pallete = [
      { bg: 'bg-blue-950/45 hover:bg-blue-950/60', border: 'border-blue-700/50', text: 'text-blue-400' },
      { bg: 'bg-emerald-950/45 hover:bg-emerald-950/60', border: 'border-emerald-700/50', text: 'text-emerald-400' },
      { bg: 'bg-purple-950/45 hover:bg-purple-950/60', border: 'border-purple-700/50', text: 'text-purple-400' },
      { bg: 'bg-rose-950/45 hover:bg-rose-950/60', border: 'border-rose-700/50', text: 'text-rose-400' },
      { bg: 'bg-amber-950/45 hover:bg-amber-950/60', border: 'border-amber-700/50', text: 'text-amber-400' },
      { bg: 'bg-teal-950/45 hover:bg-teal-950/60', border: 'border-teal-700/50', text: 'text-teal-400' },
      { bg: 'bg-indigo-950/45 hover:bg-indigo-950/60', border: 'border-indigo-700/50', text: 'text-indigo-400' },
      { bg: 'bg-fuchsia-950/45 hover:bg-fuchsia-950/60', border: 'border-fuchsia-700/50', text: 'text-fuchsia-400' },
    ];
    const map: Record<string, typeof pallete[0]> = {};
    categories.forEach((cat, index) => {
      map[cat.id] = pallete[index % pallete.length];
    });
    return map;
  }, [categories]);

  return (
    <div className="flex-1 flex flex-col lg:flex-row bg-neutral-950">
      
      {/* CATEGORIES SIDEBAR (Touch Pills) */}
      <div className="w-full lg:w-56 bg-neutral-900 border-r border-neutral-800 p-3 overflow-x-auto lg:overflow-y-auto flex lg:flex-col gap-2 shrink-0 no-scrollbar lg:sticky lg:top-4 lg:h-[calc(100vh-2rem)]">
        <button
          onClick={() => setSelectedCatId('all')}
          className={`px-4 py-3 rounded-2xl font-extrabold text-sm text-left transition whitespace-nowrap shrink-0 ${
            selectedCatId === 'all' ? 'bg-orange-600 text-white shadow-md' : 'bg-neutral-950 text-neutral-400 border border-neutral-800 hover:text-white'
          }`}
        >
          TODOS
        </button>
        {categories.map(cat => (
          <button
            key={cat.id}
            onClick={() => setSelectedCatId(cat.id)}
            className={`px-4 py-3 rounded-2xl font-extrabold text-sm text-left transition whitespace-nowrap shrink-0 ${
              selectedCatId === cat.id ? 'bg-orange-600 text-white shadow-md' : 'bg-neutral-950 text-neutral-400 border border-neutral-800 hover:text-white'
            }`}
          >
            {cat.name.toUpperCase()}
          </button>
        ))}
      </div>

      {/* PRODUCTS AREA */}
      <div className="flex-1 flex flex-col min-w-0 bg-neutral-950 pb-24 lg:pb-0">
        <div className="p-3 sm:p-4 border-b border-neutral-900 flex flex-col md:flex-row items-stretch md:items-center gap-2.5 shrink-0">
          <div className="relative flex-1">
            <Search className="absolute left-3.5 top-3 w-4 h-4 text-neutral-500" />
            <input 
              type="text" 
              placeholder="Buscar produto..." 
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="w-full bg-neutral-900 border border-neutral-800 rounded-xl pl-10 pr-9 py-2.5 text-white focus:border-orange-500 focus:outline-none text-sm font-medium"
            />
            {searchQuery && (
              <button 
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-2.5 p-1 rounded-lg hover:bg-neutral-800 text-neutral-500 hover:text-white transition"
                title="Limpar busca"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* ATENDENTE & MODO DA ESTAÇÃO (Compactos lado a lado) */}
          <div className="grid grid-cols-2 md:flex items-center gap-2 shrink-0">
            <div className="flex items-center gap-1.5 bg-neutral-900 px-2.5 py-2 rounded-xl border border-neutral-800 text-xs min-w-0">
              <Users className="w-3.5 h-3.5 text-orange-400 shrink-0" />
              <select
                aria-label="Operador ativo"
                value={activeAttendant?.id || ''}
                onChange={e => {
                  const val = e.target.value;
                  if (!val) {
                    supabaseService.setActiveAttendant(null);
                    setActiveAttendant(null);
                  } else {
                    const chosen = allAttendants.find(a => a.id === val);
                    if (chosen) {
                      supabaseService.setActiveAttendant(chosen);
                      setActiveAttendant(chosen);
                    }
                  }
                }}
                className="bg-transparent text-white font-bold outline-none cursor-pointer text-xs w-full truncate"
              >
                <option value="" className="bg-neutral-900">Caixa Central</option>
                {allAttendants.map(a => (
                  <option key={a.id} value={a.id} className="bg-neutral-900">
                    {a.name} ({a.code})
                  </option>
                ))}
              </select>
            </div>

            <div 
              title="Modo deste aparelho"
              className={`flex items-center gap-1.5 px-2.5 py-2 rounded-xl border text-xs font-bold transition min-w-0 ${
                printerConfig.targetMode === 'stone_smartpos'
                  ? 'bg-emerald-950/60 text-emerald-300 border-emerald-800'
                  : printerConfig.targetMode === 'mobile_send_to_pc'
                  ? 'bg-blue-950/60 text-blue-300 border-blue-800'
                  : printerConfig.targetMode === 'pc_spooler_server'
                  ? 'bg-purple-950/60 text-purple-300 border-purple-800'
                  : 'bg-neutral-900 text-neutral-300 border-neutral-800 hover:border-neutral-700'
              }`}
            >
              {printerConfig.targetMode === 'stone_smartpos' && <CreditCard className="w-3.5 h-3.5 text-emerald-400 shrink-0" />}
              {printerConfig.targetMode === 'mobile_send_to_pc' && <Smartphone className="w-3.5 h-3.5 text-blue-400 shrink-0" />}
              {printerConfig.targetMode === 'pc_spooler_server' && <Monitor className="w-3.5 h-3.5 text-purple-400 shrink-0" />}
              {(!printerConfig.targetMode || printerConfig.targetMode === 'local') && <Printer className="w-3.5 h-3.5 text-neutral-400 shrink-0" />}
              
              <select
                aria-label="Modo de impressão do dispositivo"
                value={printerConfig.targetMode || 'local'}
                onChange={async (e) => {
                  const newMode = e.target.value as any;
                  const updated = {
                    ...printerConfig,
                    targetMode: newMode,
                    ...(newMode === 'stone_smartpos' ? { paperWidth: '58mm' as const } : {}),
                  };
                  await supabaseService.savePrinterConfig(updated);
                  setPrinterConfig(updated);
                }}
                className={`bg-transparent font-bold outline-none cursor-pointer text-xs w-full truncate ${
                  printerConfig.targetMode === 'stone_smartpos'
                    ? 'text-emerald-300'
                    : printerConfig.targetMode === 'mobile_send_to_pc'
                    ? 'text-blue-300'
                    : printerConfig.targetMode === 'pc_spooler_server'
                    ? 'text-purple-300'
                    : 'text-neutral-200'
                }`}
              >
                <option value="local" className="bg-neutral-950 text-white">PC Caixa</option>
                <option value="stone_smartpos" className="bg-neutral-950 text-white">Maquininha Stone</option>
                <option value="mobile_send_to_pc" className="bg-neutral-950 text-white">Celular → PC</option>
                <option value="pc_spooler_server" className="bg-neutral-950 text-white">PC Spooler</option>
              </select>
            </div>
          </div>
        </div>

        {stoneNotice && (
          <div className={`mx-3 mt-3 p-3 rounded-xl border text-xs font-bold flex items-center justify-between gap-3 ${
            stoneNotice.type === 'info'
              ? 'bg-emerald-950/70 border-emerald-800 text-emerald-200'
              : 'bg-red-950/70 border-red-800 text-red-200'
          }`}>
            <div className="flex items-center gap-2">
              {stoneNotice.type === 'info' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
              )}
              <span>{stoneNotice.text}</span>
            </div>
            <button
              onClick={() => setStoneNotice(null)}
              className={`p-1 rounded-lg shrink-0 ${
                stoneNotice.type === 'info' ? 'hover:bg-emerald-900/60 text-emerald-300' : 'hover:bg-red-900/60 text-red-300'
              }`}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
        
        <div className="p-3">
          {filteredProducts.length === 0 ? (
            <div className="py-16 text-center text-sm text-neutral-500 font-semibold">
              {products.length === 0
                ? 'Nenhum produto cadastrado neste restaurante. Acesse a aba Produtos para cadastrar.'
                : 'Nenhum produto encontrado para esta busca ou categoria.'}
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-3">
              {filteredProducts.map(p => {
                const inCart = cart.find(i => i.product.id === p.id);
                const catColor = p.category_id && categoryColors[p.category_id]
                  ? categoryColors[p.category_id]
                  : { bg: 'bg-neutral-900 hover:bg-neutral-850', border: 'border-neutral-800', text: 'text-orange-500' };
                const isJustAdded = p.id === lastAddedId;
                return (
                  <div
                    key={p.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => handleAdd(p)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        handleAdd(p);
                      }
                    }}
                    className={`relative p-3 sm:p-3.5 rounded-2xl border text-left flex flex-col justify-between transition-all duration-200 active:scale-95 cursor-pointer min-h-[82px] select-none ${
                      catColor.bg
                    } ${
                      inCart 
                        ? 'border-orange-500 shadow-md ring-2 ring-orange-500/40 bg-orange-950/20' 
                        : catColor.border
                    } ${isJustAdded ? 'scale-[1.03] border-emerald-500 ring-4 ring-emerald-500/30' : ''}`}
                  >
                    {inCart && (
                      <div className="flex items-center justify-between gap-1 mb-1.5">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleUpdateQty(p.id, -1);
                          }}
                          className="w-7 h-7 rounded-lg bg-neutral-900/90 hover:bg-red-900/80 border border-neutral-700 text-white flex items-center justify-center active:scale-90 transition"
                          title="Remover 1 unidade"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span className={`bg-orange-600 text-white text-xs font-black px-2 py-0.5 rounded-full transition-transform duration-200 ${
                          isJustAdded ? 'scale-125 bg-emerald-500' : 'scale-100'
                        }`}>
                          {inCart.quantity}x
                        </span>
                      </div>
                    )}
                    <div>
                      <h3 className="font-extrabold text-white text-sm line-clamp-2 leading-tight">{p.name}</h3>
                      <div className={`mt-1 text-base font-black leading-none ${catColor.text}`}>{formatMoney(p.price)}</div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* CART SUMMARY (DESKTOP SIDEBAR) */}
      <div className={`hidden lg:flex w-96 bg-neutral-900 border-l border-neutral-800 flex-col shrink-0 h-[calc(100vh-5.5rem)] sticky top-0 transition-all duration-300 ${
        cartBounce ? 'ring-2 ring-orange-500 shadow-xl shadow-orange-950/30' : ''
      }`}>
        <div className={`p-4 bg-neutral-950 border-b border-neutral-800 flex items-center justify-between transition-all duration-300 ${
          cartBounce ? 'bg-orange-950/20' : ''
        }`}>
          <h2 className="font-extrabold text-white flex items-center gap-2">
            <ShoppingBag className={`w-5 h-5 text-orange-500 transition-transform duration-300 ${cartBounce ? 'scale-125 rotate-6' : ''}`} /> Pedido Atual
          </h2>
          {cart.length > 0 && (
            <button onClick={() => setCart([])} className="text-red-400 text-xs font-bold hover:text-red-300">
              Limpar
            </button>
          )}
        </div>
        
        <div className="flex-1 overflow-y-auto p-2.5 space-y-1.5">
          {cart.length === 0 ? (
            <div className="h-full flex items-center justify-center text-neutral-500 text-sm font-bold text-center px-6">
              Toque nos produtos ao lado para montar o pedido
            </div>
          ) : (
            cart.map(item => (
              <div key={item.product.id} className="bg-neutral-950 border border-neutral-800 rounded-xl p-2.5 flex items-center justify-between">
                <div className="flex-1 min-w-0 pr-2">
                  <div className="font-bold text-xs text-white truncate">{item.product.name}</div>
                  <div className="text-orange-400 font-bold text-[11px] mt-0.5">{formatMoney(item.product.price * item.quantity)}</div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button onClick={() => handleUpdateQty(item.product.id, -1)} className="w-8 h-8 rounded-lg bg-neutral-800 hover:bg-neutral-700 flex items-center justify-center text-white active:scale-90">
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <span className="w-6 text-center font-black text-white text-xs">{item.quantity}</span>
                  <button onClick={() => handleUpdateQty(item.product.id, 1)} className="w-8 h-8 rounded-lg bg-orange-600 hover:bg-orange-500 flex items-center justify-center text-white active:scale-90">
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        <div className="p-4 bg-neutral-950 border-t border-neutral-800 space-y-3">
          <div className="flex justify-between items-baseline">
            <span className="text-neutral-400 font-bold text-xs uppercase">Total ({totalItemsCount} {totalItemsCount === 1 ? 'item' : 'itens'})</span>
            <span className="text-3xl font-black text-white">{formatMoney(cartTotal)}</span>
          </div>
          <button
            disabled={cart.length === 0}
            onClick={() => setIsPaymentOpen(true)}
            className={`w-full py-4 rounded-2xl font-black text-xl flex items-center justify-center gap-2 transition active:scale-98 ${
              cart.length > 0 ? 'bg-orange-600 text-white shadow-lg hover:bg-orange-500 cursor-pointer' : 'bg-neutral-800 text-neutral-500'
            }`}
          >
            <DollarSign className="w-6 h-6" /> PAGAR
          </button>

          {/* ÚLTIMOS PEDIDOS (REIMPRESSÃO RÁPIDA) */}
          {recentOrders.length > 0 && (
            <div className="pt-3 border-t border-neutral-800 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-neutral-400 uppercase tracking-wider">Últimos Tickets</span>
                <span className="text-[10px] text-neutral-500">Reimpressão</span>
              </div>
              <div className="space-y-1.5">
                {recentOrders.map((ro, idx) => (
                  <div key={ro.order.id || idx} className="bg-neutral-900 border border-neutral-800 rounded-xl p-2 flex items-center justify-between text-xs">
                    <div className="min-w-0 pr-2 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="font-black text-orange-400">#{ro.order.ticket_number}</span>
                        <span className="text-white font-bold truncate">
                          {ro.items.map(i => `${i.quantity}x ${i.name}`).join(', ')}
                        </span>
                      </div>
                      <div className="text-[10px] text-neutral-400 mt-0.5">
                        {formatMoney(ro.order.total)} • {new Date(ro.order.created_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        playBeep();
                        setAutoPrintCompleted(false);
                        setCompletedOrder(ro.order);
                        setCompletedItems(ro.items);
                      }}
                      className="p-2 bg-neutral-800 hover:bg-orange-600 text-neutral-200 hover:text-white rounded-xl transition shrink-0 flex items-center gap-1 text-[11px] font-bold"
                      title="Reimprimir ficha"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>Reimprimir</span>
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* MOBILE / STONE SMARTPOS STICKY BOTTOM CHECKOUT BAR */}
      <div className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-neutral-950/95 backdrop-blur-md border-t border-neutral-800 px-3 py-2.5 shadow-2xl">
        <div className="flex items-center gap-2.5 max-w-3xl mx-auto">
          <button
            type="button"
            onClick={() => setIsMobileCartOpen(true)}
            className="flex-1 bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 rounded-2xl px-3.5 py-2.5 flex items-center justify-between text-left transition"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="relative p-2 rounded-xl bg-orange-600/15 text-orange-400 shrink-0">
                <ShoppingBag className="w-5 h-5" />
                {totalItemsCount > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 bg-orange-600 text-white text-[10px] font-black w-5 h-5 rounded-full flex items-center justify-center">
                    {totalItemsCount}
                  </span>
                )}
              </div>
              <div className="min-w-0">
                <div className="text-[11px] text-neutral-400 font-semibold truncate">
                  {totalItemsCount > 0
                    ? `${totalItemsCount} ${totalItemsCount === 1 ? 'item' : 'itens'} no pedido`
                    : recentOrders.length > 0
                    ? `Ver últimos ${recentOrders.length} tickets`
                    : 'Pedido vazio'}
                </div>
                <div className="text-base font-black text-white leading-tight">{formatMoney(cartTotal)}</div>
              </div>
            </div>
            <ChevronUp className="w-4 h-4 text-neutral-400 shrink-0" />
          </button>

          <button
            type="button"
            disabled={cart.length === 0}
            onClick={() => setIsPaymentOpen(true)}
            className={`px-5 py-3.5 rounded-2xl font-black text-sm flex items-center justify-center gap-1.5 transition shrink-0 ${
              cart.length > 0
                ? 'bg-orange-600 hover:bg-orange-500 text-white shadow-lg shadow-orange-950/50 active:scale-95'
                : 'bg-neutral-800 text-neutral-500'
            }`}
          >
            <DollarSign className="w-4 h-4" />
            <span>PAGAR</span>
          </button>
        </div>
      </div>

      {/* MOBILE / STONE SMARTPOS CART DRAWER */}
      {isMobileCartOpen && (
        <div className="lg:hidden fixed inset-0 z-40 bg-black/80 backdrop-blur-sm flex flex-col justify-end">
          <div className="bg-neutral-900 border-t border-neutral-800 rounded-t-3xl max-h-[85vh] flex flex-col shadow-2xl">
            <div className="p-4 border-b border-neutral-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShoppingBag className="w-5 h-5 text-orange-500" />
                <h2 className="font-black text-white text-base">
                  Pedido Atual ({totalItemsCount})
                </h2>
              </div>
              <div className="flex items-center gap-3">
                {cart.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setCart([])}
                    className="text-red-400 text-xs font-bold hover:text-red-300"
                  >
                    Limpar
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setIsMobileCartOpen(false)}
                  className="p-1.5 rounded-xl bg-neutral-800 text-neutral-300"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-2">
              {cart.length === 0 ? (
                <div className="py-10 text-center text-sm text-neutral-500 font-semibold">
                  Nenhum item no pedido atual.
                </div>
              ) : (
                cart.map(item => (
                  <div key={item.product.id} className="bg-neutral-950 border border-neutral-800 rounded-xl p-3 flex items-center justify-between">
                    <div className="flex-1 min-w-0 pr-2">
                      <div className="font-bold text-sm text-white truncate">{item.product.name}</div>
                      <div className="text-orange-400 font-bold text-xs mt-0.5">{formatMoney(item.product.price * item.quantity)}</div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleUpdateQty(item.product.id, -1)}
                        className="w-9 h-9 rounded-xl bg-neutral-800 flex items-center justify-center text-white active:scale-90"
                      >
                        <Minus className="w-4 h-4" />
                      </button>
                      <span className="w-6 text-center font-black text-white text-sm">{item.quantity}</span>
                      <button
                        type="button"
                        onClick={() => handleUpdateQty(item.product.id, 1)}
                        className="w-9 h-9 rounded-xl bg-orange-600 flex items-center justify-center text-white active:scale-90"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))
              )}

              {recentOrders.length > 0 && (
                <div className="pt-3 mt-2 border-t border-neutral-800 space-y-2">
                  <div className="text-[11px] font-bold text-neutral-400 uppercase tracking-wider">
                    Últimos Tickets (Reimprimir)
                  </div>
                  {recentOrders.map((ro, idx) => (
                    <div key={ro.order.id || idx} className="bg-neutral-950 border border-neutral-800 rounded-xl p-2.5 flex items-center justify-between text-xs">
                      <div className="min-w-0 pr-2 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="font-black text-orange-400">#{ro.order.ticket_number}</span>
                          <span className="text-white font-bold truncate">
                            {ro.items.map(i => `${i.quantity}x ${i.name}`).join(', ')}
                          </span>
                        </div>
                        <div className="text-[10px] text-neutral-400 mt-0.5">
                          {formatMoney(ro.order.total)} • {new Date(ro.order.created_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          playBeep();
                          setIsMobileCartOpen(false);
                          setAutoPrintCompleted(false);
                          setCompletedOrder(ro.order);
                          setCompletedItems(ro.items);
                        }}
                        className="px-3 py-2 bg-neutral-800 hover:bg-orange-600 text-neutral-200 rounded-xl text-xs font-bold flex items-center gap-1 shrink-0"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>Reimprimir</span>
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="p-4 bg-neutral-950 border-t border-neutral-800 flex items-center gap-3">
              <div className="flex-1">
                <div className="text-[11px] font-bold text-neutral-400 uppercase">Total</div>
                <div className="text-2xl font-black text-white">{formatMoney(cartTotal)}</div>
              </div>
              <button
                type="button"
                disabled={cart.length === 0}
                onClick={() => {
                  setIsMobileCartOpen(false);
                  setIsPaymentOpen(true);
                }}
                className={`px-6 py-3.5 rounded-2xl font-black text-base flex items-center justify-center gap-2 ${
                  cart.length > 0 ? 'bg-orange-600 text-white' : 'bg-neutral-800 text-neutral-500'
                }`}
              >
                <DollarSign className="w-5 h-5" />
                <span>PAGAR</span>
              </button>
            </div>
          </div>
        </div>
      )}

      <PaymentModal 
        isOpen={isPaymentOpen} 
        onClose={() => setIsPaymentOpen(false)} 
        cartTotal={cartTotal} 
        business={business} 
        onConfirm={handleConfirmPayment}
      />

      <TicketPrintModal
        isOpen={!!completedOrder}
        onClose={() => {
          setCompletedOrder(null);
          setAutoPrintCompleted(false);
        }}
        order={completedOrder}
        items={completedItems}
        business={business}
        autoPrint={autoPrintCompleted}
      />

      {/* OVERLAY: AGUARDANDO RETORNO DA MAQUININHA STONE */}
      {awaitingStoneOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md bg-neutral-900 border border-emerald-700/60 rounded-3xl p-6 shadow-2xl text-center space-y-5">
            <div className="w-16 h-16 rounded-2xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-400 flex items-center justify-center mx-auto">
              <Loader2 className="w-8 h-8 animate-spin" />
            </div>

            <div>
              <span className="text-[11px] font-black uppercase tracking-widest text-emerald-400">
                Stone SmartPOS
              </span>
              <h3 className="text-xl font-black text-white mt-1">
                Aguardando Pagamento na Maquininha
              </h3>
              <p className="text-xs text-neutral-400 mt-1.5 leading-relaxed">
                Valor: <strong className="text-white">{formatMoney(awaitingStoneOrder.total)}</strong> •{' '}
                <span className="uppercase">{awaitingStoneOrder.payment_method}</span>
                {awaitingStoneOrder.installment_count > 1 ? ` (${awaitingStoneOrder.installment_count}x)` : ''}
              </p>
              <p className="text-[11px] text-neutral-500 mt-2">
                Conclua a transação na tela da Stone. Assim que aprovada, a ficha será gerada automaticamente.
              </p>
            </div>

            <div className="flex flex-col gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => finalizePendingStoneOrder(awaitingStoneOrder)}
                className="w-full py-3.5 px-4 bg-emerald-600 hover:bg-emerald-500 text-white rounded-2xl font-black text-sm flex items-center justify-center gap-2 transition shadow-lg shadow-emerald-950/50"
              >
                <CheckCircle2 className="w-5 h-5" />
                <span>Já Aprovado na Stone — Emitir Ficha</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const { deeplink, intentUri } = buildStonePaymentUri({
                    amount: awaitingStoneOrder.total,
                    method: awaitingStoneOrder.payment_method,
                    installmentCount: awaitingStoneOrder.installment_count,
                    orderId: awaitingStoneOrder.id,
                    returnScheme: printerConfig.stoneReturnScheme || 'printfood',
                    includeOrderId: Boolean(printerConfig.stoneSendOrderId),
                  });
                  launchStoneUri(deeplink, intentUri);
                }}
                className="w-full py-2.5 px-4 bg-neutral-800 hover:bg-neutral-700 text-neutral-200 rounded-xl font-bold text-xs transition"
              >
                Reabrir Tela de Pagamento Stone
              </button>

              <button
                type="button"
                onClick={() => {
                  clearPendingStoneOrder();
                  setAwaitingStoneOrder(null);
                }}
                className="w-full py-2 text-neutral-500 hover:text-red-400 font-bold text-xs transition"
              >
                Cancelar / Voltar ao Carrinho
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
