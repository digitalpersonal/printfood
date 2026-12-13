import { useState, useEffect } from 'react';
import { supabase } from './lib/supabase';
import { supabaseService } from './services/supabaseService';
import { AlertCircle, Loader2, Copy, Check, RefreshCw } from 'lucide-react';
import { Business, Category, Product, PrintJob, Order, AdminUser } from './types';
import { Navbar, NavTab } from './components/layout/Navbar';
import { POSView } from './components/pos/POSView';
import { AdminView } from './components/admin/AdminView';
import { ProductsView } from './components/products/ProductsView';
import { SettingsView } from './components/settings/SettingsView';
import { RemoteJobAlert } from './components/pos/RemoteJobAlert';
import { TicketPrintModal } from './components/pos/TicketPrintModal';
import { AdminLoginModal } from './components/auth/AdminLoginModal';
import { MasterAdminPanel } from './components/admin/MasterAdminPanel';
import { LoginView } from './components/auth/LoginView';
import { PrintFoodLogo } from './components/common/PrintFoodLogo';
import { SQL_SCHEMA_SCRIPT } from './data/initialData';
import { playBeep } from './lib/sound';

export default function App() {
  const [isConnected, setIsConnected] = useState<boolean | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [copiedSql, setCopiedSql] = useState(false);
  const [business, setBusiness] = useState<Business | null>(null);
  const [availableBusinesses, setAvailableBusinesses] = useState<Business[]>([]);
  const [showBusinessSelector, setShowBusinessSelector] = useState(false);
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [currentTab, setCurrentTab] = useState<NavTab>('pdv');
  const [isLoading, setIsLoading] = useState(true);

  // Authentication & session state
  const [currentUser, setCurrentUser] = useState(() => supabaseService.getCurrentSessionUser());
  const [adminUser, setAdminUser] = useState<AdminUser | null>(supabaseService.getCurrentAdmin());
  const [isAdminLoginModalOpen, setIsAdminLoginModalOpen] = useState(false);
  const [pendingTabAfterAuth, setPendingTabAfterAuth] = useState<NavTab | null>(null);

  // Spooler remote print state
  const [incomingRemoteJob, setIncomingRemoteJob] = useState<PrintJob | null>(null);
  const [activePrintJobModal, setActivePrintJobModal] = useState<{
    order: Order;
    items: { name: string; quantity: number; unitPrice: number; total: number; categoryName?: string }[];
    autoPrint?: boolean;
  } | null>(null);

  const loadBusinessCatalog = async (selected: Business) => {
    setBusiness(selected);
    const [cats, prods] = await Promise.all([
      supabaseService.getCategories(selected.id),
      supabaseService.getProducts(selected.id)
    ]);
    setCategories(cats);
    setProducts(prods);
    setShowBusinessSelector(false);
    setIsConnected(true);
  };

  const initData = async () => {
    setIsLoading(true);
    setErrorMessage(null);

    // Detectar e limpar quaisquer dados de exemplo/demo antigos salvos no localStorage do navegador do usuário
    const hasOldDemoData = 
      localStorage.getItem('printfood_local_business')?.includes('PrintFood') ||
      localStorage.getItem('printfood_local_categories')?.includes('cat-bebidas') ||
      localStorage.getItem('printfood_local_products')?.includes('prod-1') ||
      localStorage.getItem('printfood_local_products')?.includes('X-Burger') ||
      localStorage.getItem('printfood_local_attendants')?.includes('att-caixa-1');

    if (hasOldDemoData) {
      localStorage.removeItem('printfood_local_business');
      localStorage.removeItem('printfood_local_categories');
      localStorage.removeItem('printfood_local_products');
      localStorage.removeItem('printfood_local_attendants');
      localStorage.removeItem('printfood_local_cart');
      localStorage.removeItem('printfood_active_attendant');
    }

    // Forçar conexão real ao Supabase agora que as credenciais de produção foram cadastradas.
    localStorage.removeItem('printfood_is_demo_mode');
    supabaseService.setDemoMode(false);

    try {
      const sessionUser = supabaseService.getCurrentSessionUser();
      setCurrentUser(sessionUser);

      if (!sessionUser) {
        // Verifica apenas se o schema existe no Supabase antes de exibir a tela de login
        const { error: schemaCheckError } = await supabase.from('business').select('id').limit(1);
        if (schemaCheckError) {
          if (
            schemaCheckError.code === 'PGRST205' ||
            schemaCheckError.code === '42P01' ||
            (schemaCheckError.message && schemaCheckError.message.includes('schema cache'))
          ) {
            setErrorMessage('As tabelas ainda não foram criadas no seu banco de dados Supabase (Código PGRST205).');
          } else {
            setErrorMessage(schemaCheckError.message || 'Erro ao conectar com o Supabase.');
          }
          setIsConnected(false);
          setIsLoading(false);
          return;
        }

        localStorage.removeItem('printfood_active_business_id');
        setBusiness(null);
        setShowBusinessSelector(false);
        setIsConnected(true);
        setIsLoading(false);
        return;
      }

      // Garante que usuários comuns só acessem sua própria empresa vinculada
      if (sessionUser.role !== 'admin_geral') {
        if (!sessionUser.business_id) {
          supabaseService.logout();
          setCurrentUser(null);
          setBusiness(null);
          setShowBusinessSelector(false);
          setIsConnected(true);
          setIsLoading(false);
          return;
        }
        supabaseService.setActiveBusinessId(sessionUser.business_id);
      }

      const { data: bData, error: bError } = await supabaseService.getBusiness();

      if (bError) {
        console.warn('Erro ao consultar Supabase:', bError);
        if (bError.code === 'PGRST205' || bError.code === '42P01' || (bError.message && bError.message.includes('schema cache'))) {
          setErrorMessage("As tabelas ainda não foram criadas no seu banco de dados Supabase (Código PGRST205).");
        } else {
          setErrorMessage(bError.message || "Erro ao conectar com o Supabase.");
        }
        setIsConnected(false);
        setIsLoading(false);
        return;
      }

      if (bData) {
        await loadBusinessCatalog(bData);
      } else if (sessionUser.role === 'admin_geral') {
        // Somente o Administrador Geral vê a lista multiempresa e cadastra novas lojas
        const { data: list, error: listError } = await supabaseService.listBusinesses();
        if (listError) {
          setErrorMessage(listError.message || "Não foi possível carregar os restaurantes.");
          setIsConnected(false);
          setIsLoading(false);
          return;
        }
        setAvailableBusinesses(list);
        setBusiness(null);
        setShowBusinessSelector(true);
        setIsConnected(true);
      } else {
        // Se a loja vinculada não existir mais, encerra sessão e volta para o login
        supabaseService.logout();
        setCurrentUser(null);
        setBusiness(null);
        setShowBusinessSelector(false);
        setIsConnected(true);
      }
    } catch (err: any) {
      console.error('Falha geral na inicialização:', err);
      setErrorMessage(err?.message || "Falha na conexão com o banco de dados.");
      setIsConnected(false);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    initData();
  }, []);

  const handleSelectBusiness = async (selected: Business) => {
    setIsLoading(true);
    try {
      supabaseService.setActiveBusinessId(selected.id);
      setCurrentUser(supabaseService.getCurrentSessionUser());
      setAdminUser(supabaseService.getCurrentAdmin());
      setCurrentTab('pdv');
      await loadBusinessCatalog(selected);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSwitchBusiness = async () => {
    const sessionUser = supabaseService.getCurrentSessionUser();
    if (!sessionUser || sessionUser.role !== 'admin_geral') return;
    supabaseService.setActiveBusinessId(null);
    setBusiness(null);
    setCategories([]);
    setProducts([]);
    setCurrentTab('pdv');
    const { data: list } = await supabaseService.listBusinesses();
    setAvailableBusinesses(list);
    setShowBusinessSelector(true);
  };

  const handleLoginSuccess = async ({ user, business: loggedBiz }: { user: any; business?: Business | null }) => {
    setIsLoading(true);
    try {
      setCurrentUser(user);
      setAdminUser(supabaseService.getCurrentAdmin());
      setCurrentTab('pdv');

      if (user.role === 'admin_geral') {
        supabaseService.setActiveBusinessId(null);
        const { data: list } = await supabaseService.listBusinesses();
        setAvailableBusinesses(list);
        setBusiness(null);
        setShowBusinessSelector(true);
        setIsConnected(true);
        return;
      }

      if (loggedBiz) {
        await loadBusinessCatalog(loggedBiz);
      } else {
        const { data: bData } = await supabaseService.getBusiness();
        if (bData) {
          await loadBusinessCatalog(bData);
        }
      }
    } finally {
      setIsLoading(false);
    }
  };



  const handleCopySql = () => {
    navigator.clipboard.writeText(SQL_SCHEMA_SCRIPT);
    setCopiedSql(true);
    setTimeout(() => setCopiedSql(false), 2500);
  };

  const refreshProductsAndCategories = async () => {
    if (!business) return;
    const [cats, prods] = await Promise.all([
      supabaseService.getCategories(business.id),
      supabaseService.getProducts(business.id)
    ]);
    setCategories(cats);
    setProducts(prods);
  };

  useEffect(() => {
    if (!business) return;
    const handleProductsUpdated = () => refreshProductsAndCategories();
    const handleCategoriesUpdated = () => refreshProductsAndCategories();

    window.addEventListener('printfood:products-updated', handleProductsUpdated);
    window.addEventListener('printfood:categories-updated', handleCategoriesUpdated);

    return () => {
      window.removeEventListener('printfood:products-updated', handleProductsUpdated);
      window.removeEventListener('printfood:categories-updated', handleCategoriesUpdated);
    };
  }, [business]);

  // Spooler de Impressão (Estação PC recebendo dos celulares)
  useEffect(() => {
    if (!business) return;

    const checkPendingJobs = async () => {
      const config = supabaseService.getPrinterConfig();
      // Não processar jobs remotos se este aparelho for um terminal móvel ou maquininha Stone
      if (config.targetMode === 'mobile_send_to_pc' || config.targetMode === 'stone_smartpos') return;

      const jobs = await supabaseService.getPrintJobs(business.id);
      const pending = jobs.find(j => j.status === 'pending');
      if (pending) {
        playBeep();
        setIncomingRemoteJob(pending);
        await supabaseService.updatePrintJobStatus(pending.id, 'printed');

        if (config.autoPrintOnOrder) {
          handlePrintRemoteJob(pending);
        }
      }
    };

    const handleJobEvent = (e: any) => {
      const job = e.detail as PrintJob;
      const config = supabaseService.getPrinterConfig();
      if (config.targetMode === 'mobile_send_to_pc' || config.targetMode === 'stone_smartpos') return;

      if (job) {
        playBeep();
        setIncomingRemoteJob(job);
        if (config.autoPrintOnOrder) {
          handlePrintRemoteJob(job);
        }
      }
    };

    window.addEventListener('printfood:remote-print-job', handleJobEvent);
    
    // Inscrição Realtime no Supabase para ser "Instantâneo" igual ao Guarafood
    const channel = supabase.channel('public:print_jobs')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'print_jobs', filter: `business_id=eq.${business.id}` },
        () => {
          checkPendingJobs();
        }
      )
      .subscribe();

    const interval = setInterval(checkPendingJobs, 3500);

    return () => {
      window.removeEventListener('printfood:remote-print-job', handleJobEvent);
      clearInterval(interval);
      supabase.removeChannel(channel);
    };
  }, [business]);

  // Serviço de Backup Automático (IndexedDB)
  useEffect(() => {
    if (!business) return;

    const runBackup = async () => {
      console.log('[Backup] Iniciando backup automático para IndexedDB...');
      const count = await supabaseService.backupRecentOrdersToOffline(business.id);
      if (count > 0) {
        console.log(`[Backup] Sucesso: ${count} pedidos sincronizados offline.`);
      }
    };

    // Executa uma vez no início (com um pequeno delay para não pesar no boot)
    const initialTimeout = setTimeout(runBackup, 10000);
    
    // Agenda a cada 30 minutos
    const interval = setInterval(runBackup, 30 * 60 * 1000);

    return () => {
      clearTimeout(initialTimeout);
      clearInterval(interval);
    };
  }, [business]);

  const handlePrintRemoteJob = (job: PrintJob) => {
    const mockOrder: Order = {
      id: job.order_id || 'rem-' + Date.now(),
      business_id: job.business_id,
      ticket_number: job.ticket_number,
      total: job.total,
      payment_method: job.payment_method,
      payment_status: 'approved',
      order_status: 'pago',
      customer_name: job.customer_name || null,
      attendant_name: job.attendant_name || null,
      created_at: job.created_at
    };

    setActivePrintJobModal({
      order: mockOrder,
      items: job.items,
      autoPrint: true
    });
    setIncomingRemoteJob(null);
  };

  const handleOrderCompleted = () => {
    console.log("Pedido salvo com sucesso!");
  };

  useEffect(() => {
    const handleAdminAuthChanged = () => {
      setAdminUser(supabaseService.getCurrentAdmin());
      setCurrentUser(supabaseService.getCurrentSessionUser());
    };
    window.addEventListener('printfood:admin-auth-changed', handleAdminAuthChanged);
    return () => {
      window.removeEventListener('printfood:admin-auth-changed', handleAdminAuthChanged);
    };
  }, []);

  const handleSelectTab = (tab: NavTab) => {
    // Tabs restritas que exigem login de Caixa, Gestor ou Administrador Geral
    const isRestricted = tab === 'produtos' || tab === 'admin' || tab === 'configuracoes';
    if (isRestricted && !supabaseService.isAdminAuthenticated()) {
      setPendingTabAfterAuth(tab);
      setIsAdminLoginModalOpen(true);
      return;
    }
    setCurrentTab(tab);
  };

  const handleAdminLogout = () => {
    supabaseService.logoutAdmin();
    setAdminUser(null);
    setCurrentUser(null);
    setBusiness(null);
    setCategories([]);
    setProducts([]);
    setShowBusinessSelector(false);
    setCurrentTab('pdv');
  };

  const handleAdminLoginSuccess = () => {
    const admin = supabaseService.getCurrentAdmin();
    setAdminUser(admin);
    if (pendingTabAfterAuth) {
      setCurrentTab(pendingTabAfterAuth);
      setPendingTabAfterAuth(null);
    }
    setIsAdminLoginModalOpen(false);
  };

  const getTabDisplayName = (tab?: NavTab | null) => {
    switch (tab) {
      case 'produtos': return 'Gestão de Produtos e Cardápio';
      case 'admin': return 'Relatórios Financeiros e Vendas';
      case 'configuracoes': return 'Configurações do Sistema';
      default: return 'Painel Administrativo';
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-neutral-950 flex flex-col items-center justify-center p-4">
        <PrintFoodLogo size="lg" showSubtitle={false} className="mb-3" />
        <Loader2 className="w-7 h-7 text-orange-500 animate-spin mb-3 mt-1" />
        <span className="text-xs font-semibold text-neutral-400">Carregando sistema e sincronizando...</span>
      </div>
    );
  }

  if (!isConnected) {
    return (
      <div className="min-h-screen bg-neutral-950 text-neutral-100 flex flex-col items-center justify-center p-4">
        <div className="w-full max-w-lg bg-neutral-900 border border-neutral-800 rounded-3xl p-6 sm:p-8 shadow-2xl">
          <PrintFoodLogo size="xl" className="mb-6" />

          <div className="bg-neutral-950 border border-neutral-800 rounded-2xl p-5 mb-4">
            <div className="flex items-start gap-3 mb-3">
              <AlertCircle className="w-6 h-6 text-amber-500 shrink-0 mt-0.5" />
              <div>
                <h2 className="text-sm font-bold text-white">Falha na Comunicação com o Supabase</h2>
                <p className="text-xs text-neutral-400 mt-1">
                  {errorMessage || "As tabelas do sistema ainda não foram criadas ou a conexão falhou."}
                </p>
              </div>
            </div>

            <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-3 mb-3 text-xs text-neutral-300">
              <span className="font-semibold text-neutral-200">Como resolver em 1 minuto:</span>
              <ol className="list-decimal list-inside space-y-1 mt-1.5 text-neutral-400">
                <li>Clique no botão abaixo para copiar o script SQL;</li>
                <li>Abra o <strong>SQL Editor</strong> no painel do seu projeto Supabase;</li>
                <li>Cole e clique em <strong>Run</strong>;</li>
                <li>Volte aqui e clique em <strong>Tentar Conectar Novamente</strong>.</li>
              </ol>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <button
                onClick={handleCopySql}
                className={`flex-1 py-2.5 px-4 rounded-xl font-bold text-xs flex items-center justify-center gap-2 transition ${
                  copiedSql 
                    ? 'bg-emerald-600 text-white' 
                    : 'bg-neutral-800 hover:bg-neutral-700 text-neutral-200 border border-neutral-700'
                }`}
              >
                {copiedSql ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                {copiedSql ? 'Script Copiado!' : 'Copiar Script SQL'}
              </button>

              <button
                onClick={initData}
                className="py-2.5 px-4 bg-orange-600 hover:bg-orange-500 text-white rounded-xl font-bold text-xs flex items-center justify-center gap-2 transition shadow-md"
              >
                <RefreshCw className="w-4 h-4" />
                Tentar Conectar
              </button>
            </div>
          </div>

        </div>
      </div>
    );
  }

  if (!currentUser) {
    return <LoginView onLoginSuccess={handleLoginSuccess} />;
  }

  if (currentUser.role === 'admin_geral' && (showBusinessSelector || !business)) {
    return (
      <MasterAdminPanel
        businesses={availableBusinesses}
        currentUser={currentUser}
        onBusinessesChange={setAvailableBusinesses}
        onSelectBusiness={handleSelectBusiness}
        onLogout={handleAdminLogout}
      />
    );
  }

  if (!business) {
    return <LoginView onLoginSuccess={handleLoginSuccess} />;
  }

  return (
    <div className="min-h-screen bg-neutral-950 text-neutral-100 flex flex-col font-['Plus_Jakarta_Sans',sans-serif]">
      <Navbar 
        currentTab={currentTab} 
        onSelectTab={handleSelectTab} 
        business={business} 
        adminUser={adminUser}
        currentUser={currentUser}
        onOpenAdminLogin={() => setIsAdminLoginModalOpen(true)}
        onAdminLogout={handleAdminLogout}
        onSwitchBusiness={currentUser.role === 'admin_geral' ? handleSwitchBusiness : undefined}
      />

      <main className="flex-1 flex flex-col">
        {currentTab === 'pdv' && (
          <POSView 
            key={business.id}
            business={business} 
            categories={categories} 
            products={products} 
            onOrderCompleted={handleOrderCompleted}
          />
        )}
        


        {currentTab === 'produtos' && (
          <ProductsView
            key={business.id}
            business={business}
            categories={categories}
            products={products}
            onRefreshData={refreshProductsAndCategories}
          />
        )}

        {currentTab === 'admin' && (
          <AdminView 
            key={business.id}
            business={business} 
            onNavigateToProducts={() => setCurrentTab('produtos')}
          />
        )}

        {currentTab === 'configuracoes' && (
          <SettingsView
            key={business.id}
            business={business}
            onBusinessUpdate={setBusiness}
            onSwitchBusiness={currentUser.role === 'admin_geral' ? handleSwitchBusiness : undefined}
            onLogout={handleAdminLogout}
          />
        )}
      </main>

      {/* ALERTA FLUTUANTE DE FICHA REMOTA RECEBIDA (SPOOLER PC) */}
      <RemoteJobAlert
        job={incomingRemoteJob}
        onClose={() => setIncomingRemoteJob(null)}
        onPrint={handlePrintRemoteJob}
      />

      {/* MODAL DE IMPRESSÃO DA FICHA REMOTA RECEBIDA */}
      {activePrintJobModal && (
        <TicketPrintModal
          isOpen={true}
          onClose={() => setActivePrintJobModal(null)}
          order={activePrintJobModal.order}
          items={activePrintJobModal.items}
          business={business}
          autoPrint={activePrintJobModal.autoPrint}
        />
      )}

      {/* MODAL DE AUTENTICAÇÃO PARA ÁREAS RESTRITAS */}
      <AdminLoginModal
        isOpen={isAdminLoginModalOpen}
        onClose={() => {
          setIsAdminLoginModalOpen(false);
          setPendingTabAfterAuth(null);
        }}
        onSuccess={handleAdminLoginSuccess}
        targetTabName={getTabDisplayName(pendingTabAfterAuth)}
        businessId={business.id}
      />
    </div>
  );
}
