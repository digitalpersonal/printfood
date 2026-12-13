import React, { useState, useEffect } from 'react';
import {
  Printer,
  Users,
  Store,
  Plus,
  Edit,
  Trash2,
  Check,
  X,
  Sliders,
  Copy,
  Play,
  FileText,
  ShieldCheck,
  Lock,
  LogOut,
  Eye,
  EyeOff,
  CheckCheck,
  Mail,
  Briefcase,
  User,
  Database,
  Smartphone,
  Monitor,
  CreditCard,
  ChevronDown,
  ChevronUp,
  ArrowLeftRight,
  AlertTriangle,
  Phone
} from 'lucide-react';
import { Business, Attendant, PrinterConfig, AdminUser } from '../../types';
import { supabaseService } from '../../services/supabaseService';
import { SQL_SCHEMA_SCRIPT, MASTER_ADMIN_CREDENTIALS } from '../../data/initialData';
import { playBeep } from '../../lib/sound';
import { TicketPrintModal } from '../pos/TicketPrintModal';
import { getDB } from '../../lib/offlineDb';
import { StoneHomologationCard } from './StoneHomologationCard';

interface SettingsViewProps {
  business: Business | null;
  onBusinessUpdate?: (business: Business) => void;
  onSwitchBusiness?: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  business,
  onBusinessUpdate,
  onSwitchBusiness
}) => {
  const [activeTab, setActiveTab] = useState<'printer' | 'attendants' | 'business' | 'system'>('printer');

  // Inline feedback banner (substitui window.alert)
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const showFeedback = (text: string, type: 'success' | 'error' = 'success') => {
    setFeedback({ type, text });
    setTimeout(() => {
      setFeedback(prev => (prev?.text === text ? null : prev));
    }, 3500);
  };

  // Collapsible sections
  const [showAdvancedPrinter, setShowAdvancedPrinter] = useState(false);
  const [showSqlScript, setShowSqlScript] = useState(false);
  const [confirmClearData, setConfirmClearData] = useState(false);

  // Admin state
  const [adminUser, setAdminUser] = useState<AdminUser | null>(supabaseService.getCurrentAdmin());
  const [showAdminPassword, setShowAdminPassword] = useState(false);
  const [copiedPassword, setCopiedPassword] = useState(false);
  const [copiedEmail, setCopiedEmail] = useState(false);

  // Printer config state
  const [printerConfig, setPrinterConfig] = useState<PrinterConfig>(supabaseService.getPrinterConfig());
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [testOrderModalOpen, setTestOrderModalOpen] = useState(false);

  const updatePrinterConfig = (partial: Partial<PrinterConfig>) => {
    setPrinterConfig(prev => {
      const next = { ...prev, ...partial };
      supabaseService.savePrinterConfig(next);
      return next;
    });
  };

  // Attendants state
  const [attendants, setAttendants] = useState<Attendant[]>([]);
  const [activeAttendant, setActiveAttendant] = useState<Attendant | null>(supabaseService.getActiveAttendant());
  const [isAttendantModalOpen, setIsAttendantModalOpen] = useState(false);
  const [editingAttendant, setEditingAttendant] = useState<Attendant | null>(null);
  const [showAttendantPassword, setShowAttendantPassword] = useState(false);
  const [attendantForm, setAttendantForm] = useState<{
    name: string;
    email: string;
    password: string;
    code: string;
    role: 'caixa' | 'atendente';
    active: boolean;
  }>({
    name: '',
    email: '',
    password: '',
    code: '',
    role: 'atendente',
    active: true
  });

  // Business editing (inclui campos multiempresa)
  const [businessName, setBusinessName] = useState(business?.name || '');
  const [businessDoc, setBusinessDoc] = useState(business?.document || '');
  const [businessPhone, setBusinessPhone] = useState(business?.phone || '');
  const [businessStoneCode, setBusinessStoneCode] = useState(business?.stone_code || '');
  const [businessOwnerEmail, setBusinessOwnerEmail] = useState(business?.owner_email || '');
  const [businessAccessPassword, setBusinessAccessPassword] = useState(business?.access_password || '');
  const [showBusinessPassword, setShowBusinessPassword] = useState(false);
  const [savingBusiness, setSavingBusiness] = useState(false);
  const [copiedSql, setCopiedSql] = useState(false);

  useEffect(() => {
    if (business) {
      setBusinessName(business.name || '');
      setBusinessDoc(business.document || '');
      setBusinessPhone(business.phone || '');
      setBusinessStoneCode(business.stone_code || '');
      setBusinessOwnerEmail(business.owner_email || '');
      setBusinessAccessPassword(business.access_password || '');
    }
  }, [business]);

  const loadAttendants = async () => {
    if (!business) return;
    const data = await supabaseService.getAttendants(business.id);
    setAttendants(data);
  };

  useEffect(() => {
    loadAttendants();

    const handleAttendantEvent = () => {
      loadAttendants();
      setActiveAttendant(supabaseService.getActiveAttendant());
    };
    const handleAdminAuthEvent = () => {
      setAdminUser(supabaseService.getCurrentAdmin());
    };

    window.addEventListener('printfood:attendant-changed', handleAttendantEvent);
    window.addEventListener('printfood:admin-auth-changed', handleAdminAuthEvent);

    return () => {
      window.removeEventListener('printfood:attendant-changed', handleAttendantEvent);
      window.removeEventListener('printfood:admin-auth-changed', handleAdminAuthEvent);
    };
  }, [business]);

  const handleSavePrinterConfig = () => {
    supabaseService.savePrinterConfig(printerConfig);
    setSaveSuccess(true);
    setTimeout(() => setSaveSuccess(false), 2500);
    showFeedback('Configurações do aparelho e impressora salvas!');
  };

  const handleTestPrint = () => {
    playBeep();
    setTestOrderModalOpen(true);
  };

  const openNewAttendantModal = () => {
    setEditingAttendant(null);
    setShowAttendantPassword(false);
    setAttendantForm({
      name: '',
      email: '',
      password: '',
      code: String(Math.floor(10 + Math.random() * 90)),
      role: 'atendente',
      active: true
    });
    setIsAttendantModalOpen(true);
  };

  const openEditAttendantModal = (att: Attendant) => {
    setEditingAttendant(att);
    setShowAttendantPassword(false);
    setAttendantForm({
      name: att.name,
      email: att.email || '',
      password: att.password || '',
      code: att.code || '01',
      role: att.role === 'caixa' ? 'caixa' : 'atendente',
      active: att.active
    });
    setIsAttendantModalOpen(true);
  };

  const handleSaveAttendant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!business || !attendantForm.name.trim() || !attendantForm.email.trim()) return;

    await supabaseService.saveAttendant({
      id: editingAttendant?.id,
      business_id: business.id,
      name: attendantForm.name.trim(),
      email: attendantForm.email.trim().toLowerCase(),
      password: attendantForm.password.trim(),
      code: attendantForm.code.trim() || '01',
      role: attendantForm.role,
      active: attendantForm.active
    });

    setIsAttendantModalOpen(false);
    loadAttendants();
    showFeedback(editingAttendant ? 'Operador atualizado!' : 'Novo operador cadastrado!');
  };

  const handleDeleteAttendant = async (id: string) => {
    await supabaseService.deleteAttendant(id);
    if (activeAttendant?.id === id) {
      supabaseService.setActiveAttendant(null);
      setActiveAttendant(null);
    }
    loadAttendants();
    showFeedback('Operador removido.');
  };

  const handleSelectActiveAttendant = (att: Attendant) => {
    supabaseService.setActiveAttendant(att);
    setActiveAttendant(att);
    showFeedback(`Operador "${att.name}" ativado neste aparelho.`);
  };

  const handleSaveBusiness = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!business || !businessName.trim()) {
      showFeedback('Informe o nome do restaurante.', 'error');
      return;
    }
    setSavingBusiness(true);
    try {
      const updated: Business = {
        ...business,
        name: businessName.trim(),
        document: businessDoc.trim() || null,
        phone: businessPhone.trim() || null,
        stone_code: businessStoneCode.trim() || null,
        owner_email: businessOwnerEmail.trim().toLowerCase() || null,
        access_password: businessAccessPassword.trim() || null,
      };
      const saved = await supabaseService.updateBusiness(updated);
      if (onBusinessUpdate) {
        onBusinessUpdate(saved);
      }
      showFeedback('Dados do restaurante atualizados com sucesso!');
    } finally {
      setSavingBusiness(false);
    }
  };

  const handleCopySql = () => {
    navigator.clipboard.writeText(SQL_SCHEMA_SCRIPT);
    setCopiedSql(true);
    setTimeout(() => setCopiedSql(false), 2000);
  };

  const handleExportData = async () => {
    const localStorageKeys = [
      'printfood_local_orders', 'printfood_local_business', 'printfood_local_attendants',
      'printfood_active_attendant', 'printfood_printer_config', 'printfood_local_print_jobs',
      'printfood_local_products', 'printfood_local_categories', 'printfood_admin_auth',
      'printfood_local_cart', 'printfood_active_business_id', 'printfood_business_meta'
    ];
    const exportData: any = {};
    localStorageKeys.forEach(key => {
      const val = localStorage.getItem(key);
      if (val) {
        try {
          exportData[key] = JSON.parse(val);
        } catch {
          exportData[key] = val;
        }
      } else {
        exportData[key] = null;
      }
    });
    const db = await getDB();
    exportData['indexedDB_orders'] = await db.getAll('orders');
    exportData['indexedDB_printJobs'] = await db.getAll('printJobs');

    const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `printfood_backup_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    showFeedback('Backup JSON exportado!');
  };

  const handleClearDataConfirmed = async () => {
    const localStorageKeys = [
      'printfood_local_orders', 'printfood_local_business', 'printfood_local_attendants',
      'printfood_active_attendant', 'printfood_printer_config', 'printfood_local_print_jobs',
      'printfood_local_products', 'printfood_local_categories', 'printfood_admin_auth',
      'printfood_local_cart', 'printfood_active_business_id', 'printfood_business_meta'
    ];
    localStorageKeys.forEach(key => localStorage.removeItem(key));
    const db = await getDB();
    await db.clear('orders');
    await db.clear('printJobs');
    window.location.reload();
  };

  return (
    <div className="flex-1 p-4 sm:p-6 overflow-y-auto bg-neutral-950">
      <div className="max-w-5xl mx-auto space-y-5">

        {/* TOP BAR / 4 CLEAN TABS */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-neutral-800 pb-4">
          <div>
            <h1 className="text-xl sm:text-2xl font-black text-white flex items-center gap-2">
              <Sliders className="w-6 h-6 text-orange-500" />
              <span>Configurações</span>
            </h1>
            <p className="text-xs text-neutral-400 mt-0.5">
              Ajuste rápido de aparelho, impressão, equipe e dados do restaurante.
            </p>
          </div>

          <div className="flex items-center gap-1.5 bg-neutral-900 p-1.5 rounded-2xl border border-neutral-800 overflow-x-auto no-scrollbar">
            <button
              type="button"
              onClick={() => setActiveTab('printer')}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold transition whitespace-nowrap ${
                activeTab === 'printer'
                  ? 'bg-orange-600 text-white shadow-md'
                  : 'text-neutral-400 hover:text-white hover:bg-neutral-800'
              }`}
            >
              <Printer className="w-4 h-4" />
              <span>Aparelho e Impressão</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('attendants')}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold transition whitespace-nowrap ${
                activeTab === 'attendants'
                  ? 'bg-orange-600 text-white shadow-md'
                  : 'text-neutral-400 hover:text-white hover:bg-neutral-800'
              }`}
            >
              <Users className="w-4 h-4" />
              <span>Equipe</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('business')}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold transition whitespace-nowrap ${
                activeTab === 'business'
                  ? 'bg-orange-600 text-white shadow-md'
                  : 'text-neutral-400 hover:text-white hover:bg-neutral-800'
              }`}
            >
              <Store className="w-4 h-4" />
              <span>Restaurante</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('system')}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold transition whitespace-nowrap ${
                activeTab === 'system'
                  ? 'bg-orange-600 text-white shadow-md'
                  : 'text-neutral-400 hover:text-white hover:bg-neutral-800'
              }`}
            >
              <Database className="w-4 h-4" />
              <span>Sistema e Backup</span>
            </button>
          </div>
        </div>

        {/* INLINE FEEDBACK BANNER */}
        {feedback && (
          <div className={`p-3.5 rounded-2xl border text-xs font-bold flex items-center justify-between gap-3 ${
            feedback.type === 'error'
              ? 'bg-red-950/60 border-red-800 text-red-200'
              : 'bg-emerald-950/60 border-emerald-800 text-emerald-200'
          }`}>
            <div className="flex items-center gap-2">
              {feedback.type === 'error' ? <AlertTriangle className="w-4 h-4 text-red-400" /> : <Check className="w-4 h-4 text-emerald-400" />}
              <span>{feedback.text}</span>
            </div>
            <button type="button" onClick={() => setFeedback(null)} className="p-1 rounded-lg hover:bg-white/10">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* ==================================================== */}
        {/* TAB 1: APARELHO E IMPRESSÃO */}
        {/* ==================================================== */}
        {activeTab === 'printer' && (
          <div className="space-y-5">
            {/* PERFIL DESTE APARELHO */}
            <div className="bg-neutral-900 border border-neutral-800 rounded-3xl p-5 sm:p-6 space-y-4">
              <div>
                <h2 className="text-base sm:text-lg font-black text-white">
                  1. Como este aparelho está operando?
                </h2>
                <p className="text-xs text-neutral-400 mt-0.5">
                  Escolha o tipo deste terminal com 1 toque.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <button
                  type="button"
                  onClick={() => updatePrinterConfig({ targetMode: 'local' })}
                  className={`p-4 rounded-2xl border text-left flex flex-col justify-between transition cursor-pointer ${
                    printerConfig.targetMode === 'local'
                      ? 'bg-orange-950/30 border-orange-500 ring-2 ring-orange-500/30'
                      : 'bg-neutral-950/60 border-neutral-800 hover:border-neutral-700'
                  }`}
                >
                  <div className="flex items-center justify-between mb-2.5">
                    <div className={`p-2 rounded-xl ${printerConfig.targetMode === 'local' ? 'bg-orange-500 text-neutral-950' : 'bg-neutral-800 text-neutral-400'}`}>
                      <Printer className="w-5 h-5" />
                    </div>
                    {printerConfig.targetMode === 'local' && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-orange-500 text-neutral-950 uppercase">Ativo</span>
                    )}
                  </div>
                  <div>
                    <h3 className="text-sm font-black text-white">PC Caixa</h3>
                    <p className="text-[11px] text-neutral-400 mt-1">Computador com impressora térmica USB ou rede.</p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => updatePrinterConfig({ targetMode: 'stone_smartpos', paperWidth: '58mm' })}
                  className={`p-4 rounded-2xl border text-left flex flex-col justify-between transition cursor-pointer ${
                    printerConfig.targetMode === 'stone_smartpos'
                      ? 'bg-emerald-950/30 border-emerald-500 ring-2 ring-emerald-500/30'
                      : 'bg-neutral-950/60 border-neutral-800 hover:border-neutral-700'
                  }`}
                >
                  <div className="flex items-center justify-between mb-2.5">
                    <div className={`p-2 rounded-xl ${printerConfig.targetMode === 'stone_smartpos' ? 'bg-emerald-500 text-neutral-950' : 'bg-neutral-800 text-neutral-400'}`}>
                      <CreditCard className="w-5 h-5" />
                    </div>
                    {printerConfig.targetMode === 'stone_smartpos' && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-500 text-neutral-950 uppercase">Ativo</span>
                    )}
                  </div>
                  <div>
                    <h3 className="text-sm font-black text-white">Maquininha Stone</h3>
                    <p className="text-[11px] text-neutral-400 mt-1">Qualquer Stone SmartPOS (P2, L3, DX8000, A920).</p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => updatePrinterConfig({ targetMode: 'mobile_send_to_pc' })}
                  className={`p-4 rounded-2xl border text-left flex flex-col justify-between transition cursor-pointer ${
                    printerConfig.targetMode === 'mobile_send_to_pc'
                      ? 'bg-blue-950/30 border-blue-500 ring-2 ring-blue-500/30'
                      : 'bg-neutral-950/60 border-neutral-800 hover:border-neutral-700'
                  }`}
                >
                  <div className="flex items-center justify-between mb-2.5">
                    <div className={`p-2 rounded-xl ${printerConfig.targetMode === 'mobile_send_to_pc' ? 'bg-blue-500 text-white' : 'bg-neutral-800 text-neutral-400'}`}>
                      <Smartphone className="w-5 h-5" />
                    </div>
                    {printerConfig.targetMode === 'mobile_send_to_pc' && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-blue-500 text-white uppercase">Ativo</span>
                    )}
                  </div>
                  <div>
                    <h3 className="text-sm font-black text-white">Celular → PC</h3>
                    <p className="text-[11px] text-neutral-400 mt-1">Vende no celular e imprime automaticamente no PC.</p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => updatePrinterConfig({ targetMode: 'pc_spooler_server' })}
                  className={`p-4 rounded-2xl border text-left flex flex-col justify-between transition cursor-pointer ${
                    printerConfig.targetMode === 'pc_spooler_server'
                      ? 'bg-purple-950/30 border-purple-500 ring-2 ring-purple-500/30'
                      : 'bg-neutral-950/60 border-neutral-800 hover:border-neutral-700'
                  }`}
                >
                  <div className="flex items-center justify-between mb-2.5">
                    <div className={`p-2 rounded-xl ${printerConfig.targetMode === 'pc_spooler_server' ? 'bg-purple-500 text-white' : 'bg-neutral-800 text-neutral-400'}`}>
                      <Monitor className="w-5 h-5" />
                    </div>
                    {printerConfig.targetMode === 'pc_spooler_server' && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-purple-500 text-white uppercase">Ativo</span>
                    )}
                  </div>
                  <div>
                    <h3 className="text-sm font-black text-white">PC Servidor</h3>
                    <p className="text-[11px] text-neutral-400 mt-1">PC dedicado a receber e imprimir pedidos dos celulares.</p>
                  </div>
                </button>
              </div>
            </div>

            {/* CONFIGURAÇÕES RÁPIDAS DA MAQUININHA STONE */}
            {printerConfig.targetMode === 'stone_smartpos' && (
              <>
                <div className="bg-emerald-950/20 border border-emerald-700/50 rounded-3xl p-5 sm:p-6 space-y-4">
                  <div>
                    <span className="text-[11px] font-black text-emerald-400 uppercase tracking-wider">Stone SmartPOS</span>
                    <h2 className="text-base font-black text-white mt-0.5">Pagamentos e Bobina da Maquininha</h2>
                  </div>

                  <div className="space-y-3">
                    <label className="flex items-center gap-3 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={printerConfig.stoneAutoPayOnCard !== false}
                        onChange={e => updatePrinterConfig({ stoneAutoPayOnCard: e.target.checked })}
                        className="w-4 h-4 accent-emerald-500 rounded"
                      />
                      <div className="text-xs">
                        <span className="font-bold text-white block">Abrir tela de cobrança Stone no Débito, Crédito, PIX e Voucher</span>
                        <span className="text-neutral-400">Envia o valor direto para o aplicativo de pagamento da maquininha.</span>
                      </div>
                    </label>

                    <label className="flex items-center gap-3 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={Boolean(printerConfig.stoneShowPrintFeedback)}
                        onChange={e => updatePrinterConfig({ stoneShowPrintFeedback: e.target.checked })}
                        className="w-4 h-4 accent-emerald-500 rounded"
                      />
                      <div className="text-xs">
                        <span className="font-bold text-white block">Mostrar confirmação na tela ao imprimir</span>
                        <span className="text-neutral-400">Deixe desmarcado para imprimir mais rápido sem precisar tocar em "OK".</span>
                      </div>
                    </label>

                    <div>
                      <label className="text-xs font-bold text-neutral-300 block mb-1">
                        Onde imprimir as fichas da Stone:
                      </label>
                      <select
                        value={printerConfig.stonePrintTarget || 'internal_printer'}
                        onChange={e => updatePrinterConfig({ stonePrintTarget: e.target.value as 'internal_printer' | 'pc_spooler' })}
                        className="w-full sm:w-96 bg-neutral-950 border border-neutral-800 rounded-xl px-3.5 py-2.5 text-sm text-white focus:border-emerald-500 outline-none font-medium"
                      >
                        <option value="internal_printer">Bobina interna da Stone (58mm)</option>
                        <option value="pc_spooler">Enviar para o PC da cozinha imprimir</option>
                      </select>
                    </div>
                  </div>
                </div>

                <StoneHomologationCard business={business} printerConfig={printerConfig} />
              </>
            )}

            {/* CONFIGURAÇÕES ESSENCIAIS DE IMPRESSÃO */}
            <div className="bg-neutral-900 border border-neutral-800 rounded-3xl p-5 sm:p-6 space-y-5">
              <div>
                <h2 className="text-base sm:text-lg font-black text-white">2. Preferências de Impressão</h2>
                <p className="text-xs text-neutral-400 mt-0.5">
                  Configure apenas o essencial para suas fichas saírem do jeito certo.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="text-xs font-bold text-neutral-300 block mb-1">Nome deste aparelho:</label>
                  <input
                    type="text"
                    value={printerConfig.stationName || ''}
                    onChange={e => updatePrinterConfig({ stationName: e.target.value })}
                    placeholder="Ex: Caixa 01, Stone Balcão"
                    className="w-full bg-neutral-950 border border-neutral-800 rounded-xl px-3.5 py-2.5 text-sm text-white focus:border-orange-500 outline-none"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-neutral-300 block mb-1">Largura da bobina:</label>
                  <select
                    value={printerConfig.paperWidth}
                    onChange={e => updatePrinterConfig({ paperWidth: e.target.value as any })}
                    className="w-full bg-neutral-950 border border-neutral-800 rounded-xl px-3.5 py-2.5 text-sm text-white focus:border-orange-500 outline-none font-medium"
                  >
                    <option value="80mm">80mm (Padrão PC)</option>
                    <option value="58mm">58mm (Maquininha / Estreita)</option>
                  </select>
                </div>

                <div>
                  <label className="text-xs font-bold text-neutral-300 block mb-1">Quantidade de vias:</label>
                  <select
                    value={printerConfig.printCopies}
                    onChange={e => updatePrinterConfig({ printCopies: Number(e.target.value) })}
                    className="w-full bg-neutral-950 border border-neutral-800 rounded-xl px-3.5 py-2.5 text-sm text-white focus:border-orange-500 outline-none font-medium"
                  >
                    <option value={1}>1 Via (Ficha única)</option>
                    <option value={2}>2 Vias (Cliente + Cozinha)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <label className="flex items-center gap-3 p-3 rounded-2xl bg-neutral-950 border border-neutral-800 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={printerConfig.autoPrintOnOrder}
                    onChange={e => updatePrinterConfig({ autoPrintOnOrder: e.target.checked })}
                    className="w-4 h-4 accent-orange-500 rounded"
                  />
                  <div className="text-xs">
                    <span className="font-bold text-white block">Imprimir automaticamente</span>
                    <span className="text-neutral-400">Emite a ficha assim que o pedido for pago.</span>
                  </div>
                </label>

                <label className="flex items-center gap-3 p-3 rounded-2xl bg-neutral-950 border border-neutral-800 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={printerConfig.separateVouchersByItem}
                    onChange={e => updatePrinterConfig({ separateVouchersByItem: e.target.checked })}
                    className="w-4 h-4 accent-orange-500 rounded"
                  />
                  <div className="text-xs">
                    <span className="font-bold text-white block">1 ficha por item (fichas separadas)</span>
                    <span className="text-neutral-400">Ideal para eventos, festas ou barracas distintas.</span>
                  </div>
                </label>
              </div>

              {/* OPÇÕES AVANÇADAS RECOLHÍVEIS */}
              <div className="border-t border-neutral-800 pt-3">
                <button
                  type="button"
                  onClick={() => setShowAdvancedPrinter(!showAdvancedPrinter)}
                  className="flex items-center justify-between w-full py-2 text-xs font-bold text-neutral-400 hover:text-white transition"
                >
                  <span>Opções Avançadas (Cabeçalho, Rodapé, Kiosk, Limpeza de Fila e APK)</span>
                  {showAdvancedPrinter ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                </button>

                {showAdvancedPrinter && (
                  <div className="mt-3 p-4 bg-neutral-950 border border-neutral-800 rounded-2xl space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <label className="flex items-center gap-3 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={printerConfig.directPrinting}
                          onChange={e => updatePrinterConfig({ directPrinting: e.target.checked })}
                          className="w-4 h-4 accent-orange-500 rounded"
                        />
                        <div className="text-xs">
                          <span className="font-bold text-white block">Modo Kiosk (Chrome --kiosk-printing)</span>
                          <span className="text-neutral-400">Pula a janela de impressão do navegador no PC.</span>
                        </div>
                      </label>

                      <label className="flex items-center gap-3 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={printerConfig.useCompactTemplate}
                          onChange={e => updatePrinterConfig({ useCompactTemplate: e.target.checked })}
                          className="w-4 h-4 accent-orange-500 rounded"
                        />
                        <div className="text-xs">
                          <span className="font-bold text-white block">Template de Ficha Compacta</span>
                          <span className="text-neutral-400">Economiza papel removendo margens extras.</span>
                        </div>
                      </label>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="text-[11px] font-bold text-neutral-400 block mb-1">Cabeçalho Personalizado da Ficha:</label>
                        <input
                          type="text"
                          value={printerConfig.headerCustomText || ''}
                          onChange={e => updatePrinterConfig({ headerCustomText: e.target.value })}
                          placeholder="Ex: FESTA BENEFICENTE - CAIXA 01"
                          className="w-full bg-neutral-900 border border-neutral-800 rounded-xl px-3.5 py-2 text-xs text-white outline-none"
                        />
                      </div>

                      <div>
                        <label className="text-[11px] font-bold text-neutral-400 block mb-1">Rodapé da Ficha:</label>
                        <input
                          type="text"
                          value={printerConfig.footerCustomText || ''}
                          onChange={e => updatePrinterConfig({ footerCustomText: e.target.value })}
                          placeholder="Ex: OBRIGADO PELA PREFERÊNCIA!"
                          className="w-full bg-neutral-900 border border-neutral-800 rounded-xl px-3.5 py-2 text-xs text-white outline-none"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="text-[11px] font-bold text-neutral-400 block mb-1">Limpar fila remota após (horas):</label>
                        <select
                          value={printerConfig.autoCleanupHours || 0}
                          onChange={e => updatePrinterConfig({ autoCleanupHours: Number(e.target.value) })}
                          className="w-full bg-neutral-900 border border-neutral-800 rounded-xl px-3 py-2 text-xs text-white outline-none"
                        >
                          <option value={0}>Desativado</option>
                          <option value={1}>1 hora</option>
                          <option value={6}>6 horas</option>
                          <option value={24}>24 horas</option>
                          <option value={48}>48 horas</option>
                        </select>
                      </div>

                      <div>
                        <label className="text-[11px] font-bold text-neutral-400 block mb-1">Scheme de Retorno APK Stone:</label>
                        <input
                          type="text"
                          value={printerConfig.stoneReturnScheme || 'printfood'}
                          onChange={e => updatePrinterConfig({ stoneReturnScheme: e.target.value })}
                          placeholder="printfood"
                          className="w-full bg-neutral-900 border border-neutral-800 rounded-xl px-3.5 py-2 text-xs text-white outline-none font-mono"
                        />
                      </div>
                    </div>

                    <label className="flex items-center gap-3 cursor-pointer select-none pt-1">
                      <input
                        type="checkbox"
                        checked={Boolean(printerConfig.stoneSendOrderId)}
                        onChange={e => updatePrinterConfig({ stoneSendOrderId: e.target.checked })}
                        className="w-4 h-4 accent-emerald-500 rounded"
                      />
                      <div className="text-xs">
                        <span className="font-bold text-white block">Enviar Order ID no Deeplink Stone</span>
                        <span className="text-neutral-400">Ative apenas se a opção Order ID estiver habilitada manualmente no app da maquininha Stone.</span>
                      </div>
                    </label>
                  </div>
                )}
              </div>

              <div className="pt-2 flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={handleSavePrinterConfig}
                  className="flex-1 py-3 px-4 bg-orange-600 hover:bg-orange-500 text-white rounded-xl font-black text-sm flex items-center justify-center gap-2 transition shadow-md"
                >
                  {saveSuccess ? <Check className="w-4 h-4" /> : <Printer className="w-4 h-4" />}
                  <span>{saveSuccess ? 'Salvo!' : 'Salvar Configurações'}</span>
                </button>

                <button
                  type="button"
                  onClick={handleTestPrint}
                  className="py-3 px-4 bg-neutral-800 hover:bg-neutral-700 text-neutral-200 rounded-xl font-bold text-xs flex items-center justify-center gap-2 transition"
                >
                  <Play className="w-3.5 h-3.5 text-orange-400" />
                  <span>Testar Impressão</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ==================================================== */}
        {/* TAB 2: EQUIPE (ATENDENTES & CAIXAS) */}
        {/* ==================================================== */}
        {activeTab === 'attendants' && (
          <div className="space-y-5">
            <div className="bg-neutral-900 border border-neutral-800 rounded-3xl p-5 sm:p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div>
                <span className="text-xs font-bold text-orange-400 uppercase tracking-wider">Operador Ativo Neste Aparelho</span>
                <div className="flex items-center gap-3 mt-1.5">
                  <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-orange-500 to-amber-500 text-neutral-950 font-black text-base flex items-center justify-center">
                    {activeAttendant?.name.substring(0, 2).toUpperCase() || 'CX'}
                  </div>
                  <div>
                    <h2 className="text-base font-black text-white">{activeAttendant?.name || 'Caixa Central (PC)'}</h2>
                    <p className="text-xs text-neutral-400">
                      Código #{activeAttendant?.code || '01'} • <span className="uppercase">{activeAttendant?.role || 'Caixa'}</span>
                    </p>
                  </div>
                </div>
              </div>

              <select
                value={activeAttendant?.id || ''}
                onChange={e => {
                  const chosen = attendants.find(a => a.id === e.target.value);
                  if (chosen) handleSelectActiveAttendant(chosen);
                  else {
                    supabaseService.setActiveAttendant(null);
                    setActiveAttendant(null);
                  }
                }}
                className="w-full sm:w-auto bg-neutral-950 border border-neutral-800 rounded-xl px-3.5 py-2.5 text-xs font-bold text-white focus:border-orange-500 outline-none"
              >
                <option value="">Caixa Central (PC)</option>
                {attendants.map(a => (
                  <option key={a.id} value={a.id}>#{a.code} - {a.name} ({a.role})</option>
                ))}
              </select>
            </div>

            <div className="bg-neutral-900 border border-neutral-800 rounded-3xl p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-neutral-800">
                <div>
                  <h3 className="text-base font-black text-white flex items-center gap-2">
                    <Users className="w-5 h-5 text-orange-500" />
                    <span>Equipe de {business?.name || 'Loja'}</span>
                  </h3>
                  <p className="text-xs text-neutral-400">Login liberado imediatamente após salvar (sem confirmação de e-mail).</p>
                </div>

                <button
                  type="button"
                  onClick={openNewAttendantModal}
                  className="py-2.5 px-4 bg-orange-600 hover:bg-orange-500 text-white rounded-xl font-bold text-xs flex items-center gap-1.5 transition shadow"
                >
                  <Plus className="w-4 h-4" />
                  <span>Novo Operador</span>
                </button>
              </div>

              {attendants.length === 0 ? (
                <div className="py-10 text-center text-xs text-neutral-500">
                  Nenhum atendente ou caixa cadastrado ainda para este restaurante.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
                  {attendants.map(att => {
                    const isCurrent = activeAttendant?.id === att.id;
                    const isCaixa = att.role === 'caixa';
                    return (
                      <div
                        key={att.id}
                        className={`p-4 rounded-2xl border transition flex flex-col justify-between ${
                          isCurrent
                            ? 'bg-orange-950/20 border-orange-500/80 ring-1 ring-orange-500/50'
                            : 'bg-neutral-950 border-neutral-800 hover:border-neutral-700'
                        }`}
                      >
                        <div className="space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="font-mono text-xs font-black px-2 py-0.5 rounded-lg bg-neutral-800 text-orange-400">Cód #{att.code}</span>
                            <span className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-full ${
                              att.active ? 'bg-emerald-950 text-emerald-400' : 'bg-red-950 text-red-400'
                            }`}>
                              {att.active ? 'Ativo' : 'Inativo'}
                            </span>
                          </div>

                          <div>
                            <div className="font-black text-sm text-white">{att.name}</div>
                            <div className="text-xs text-neutral-400 flex items-center gap-1 mt-0.5 font-mono">
                              <Mail className="w-3 h-3 text-orange-400 shrink-0" />
                              <span className="truncate">{att.email || 'Sem e-mail'}</span>
                            </div>
                          </div>

                          <div className={`p-2 rounded-xl border text-[11px] flex items-center gap-2 ${
                            isCaixa
                              ? 'bg-amber-950/30 border-amber-800/40 text-amber-300'
                              : 'bg-blue-950/30 border-blue-800/40 text-blue-300'
                          }`}>
                            {isCaixa ? <Briefcase className="w-3.5 h-3.5 shrink-0" /> : <Smartphone className="w-3.5 h-3.5 shrink-0" />}
                            <span className="font-bold">{isCaixa ? 'Caixa (Admin da Loja)' : 'Atendente (Apenas PDV)'}</span>
                          </div>
                        </div>

                        <div className="mt-4 pt-3 border-t border-neutral-800/80 flex items-center justify-between">
                          {isCurrent ? (
                            <span className="text-[11px] font-bold text-orange-400 flex items-center gap-1">
                              <Check className="w-3.5 h-3.5" /> Operando Agora
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleSelectActiveAttendant(att)}
                              className="text-[11px] font-bold text-neutral-300 hover:text-orange-400 transition"
                            >
                              Ativar neste aparelho
                            </button>
                          )}

                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEditAttendantModal(att)}
                              className="p-1.5 rounded-lg hover:bg-neutral-800 text-neutral-400 hover:text-white"
                              title="Editar"
                            >
                              <Edit className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteAttendant(att.id)}
                              className="p-1.5 rounded-lg hover:bg-neutral-800 text-neutral-400 hover:text-red-400"
                              title="Remover"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ==================================================== */}
        {/* TAB 3: RESTAURANTE (DADOS + MULTIEMPRESA) */}
        {/* ==================================================== */}
        {activeTab === 'business' && (
          <div className="space-y-5">
            {/* MULTIEMPRESA: TROCAR / CADASTRAR OUTRO RESTAURANTE */}
            <div className="bg-gradient-to-r from-orange-950/35 via-neutral-900 to-neutral-900 border border-orange-800/40 rounded-3xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <span className="text-[10px] font-black uppercase tracking-widest text-orange-400">Modo Multiempresa</span>
                <h2 className="text-lg font-black text-white mt-0.5">{business?.name || 'Restaurante Ativo'}</h2>
                <p className="text-xs text-neutral-400 mt-0.5">
                  Cada restaurante possui cardápio, equipe, caixa e relatórios totalmente separados.
                </p>
              </div>
              {onSwitchBusiness && (
                <button
                  type="button"
                  onClick={onSwitchBusiness}
                  className="py-2.5 px-4 bg-orange-600 hover:bg-orange-500 text-white rounded-xl font-black text-xs flex items-center justify-center gap-2 transition shadow-md shrink-0"
                >
                  <ArrowLeftRight className="w-4 h-4" />
                  <span>Trocar / Novo Restaurante</span>
                </button>
              )}
            </div>

            {/* FORMULÁRIO DO RESTAURANTE */}
            <form onSubmit={handleSaveBusiness} className="bg-neutral-900 border border-neutral-800 rounded-3xl p-5 sm:p-6 space-y-5">
              <div>
                <h3 className="text-base font-black text-white flex items-center gap-2">
                  <Store className="w-5 h-5 text-orange-500" />
                  <span>Dados do Restaurante & Maquininha Stone</span>
                </h3>
                <p className="text-xs text-neutral-400 mt-0.5">
                  Estes dados aparecem nas fichas impressas e identificam o restaurante na equipe.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="text-xs font-bold text-neutral-300 block mb-1">Nome do Restaurante / Evento *</label>
                  <input
                    type="text"
                    required
                    value={businessName}
                    onChange={e => setBusinessName(e.target.value)}
                    className="w-full bg-neutral-950 border border-neutral-800 rounded-xl px-3.5 py-2.5 text-sm text-white focus:border-orange-500 outline-none"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-neutral-300 flex items-center gap-1.5 mb-1">
                    <Phone className="w-3.5 h-3.5 text-orange-400" />
                    <span>Telefone / Chave PIX:</span>
                  </label>
                  <input
                    type="text"
                    value={businessPhone}
                    onChange={e => setBusinessPhone(e.target.value)}
                    placeholder="(11) 99999-9999"
                    className="w-full bg-neutral-950 border border-neutral-800 rounded-xl px-3.5 py-2.5 text-sm text-white focus:border-orange-500 outline-none"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-neutral-300 block mb-1">CNPJ ou CPF (Opcional):</label>
                  <input
                    type="text"
                    value={businessDoc}
                    onChange={e => setBusinessDoc(e.target.value)}
                    className="w-full bg-neutral-950 border border-neutral-800 rounded-xl px-3.5 py-2.5 text-sm text-white focus:border-orange-500 outline-none"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-neutral-300 flex items-center gap-1.5 mb-1">
                    <CreditCard className="w-3.5 h-3.5 text-emerald-400" />
                    <span>StoneCode da Loja (Opcional):</span>
                  </label>
                  <input
                    type="text"
                    value={businessStoneCode}
                    onChange={e => setBusinessStoneCode(e.target.value)}
                    placeholder="Ex: 123456789"
                    className="w-full bg-neutral-950 border border-neutral-800 rounded-xl px-3.5 py-2.5 text-sm text-white focus:border-emerald-500 outline-none font-mono"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-neutral-300 flex items-center gap-1.5 mb-1">
                    <Mail className="w-3.5 h-3.5 text-orange-400" />
                    <span>E-mail do Gestor da Loja:</span>
                  </label>
                  <input
                    type="email"
                    value={businessOwnerEmail}
                    onChange={e => setBusinessOwnerEmail(e.target.value)}
                    placeholder="gestor@restaurante.com"
                    className="w-full bg-neutral-950 border border-neutral-800 rounded-xl px-3.5 py-2.5 text-sm text-white focus:border-orange-500 outline-none"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="text-xs font-bold text-neutral-300 flex items-center gap-1.5 mb-1">
                    <Lock className="w-3.5 h-3.5 text-amber-400" />
                    <span>Senha de Acesso da Loja (Protege troca de loja e acesso de gestor):</span>
                  </label>
                  <div className="relative">
                    <input
                      type={showBusinessPassword ? 'text' : 'password'}
                      value={businessAccessPassword}
                      onChange={e => setBusinessAccessPassword(e.target.value)}
                      placeholder="Deixe vazio para acesso livre na troca de loja"
                      className="w-full bg-neutral-950 border border-neutral-800 rounded-xl pl-3.5 pr-10 py-2.5 text-sm text-white focus:border-orange-500 outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowBusinessPassword(!showBusinessPassword)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-white p-1"
                      tabIndex={-1}
                    >
                      {showBusinessPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              </div>

              <div className="flex justify-end pt-1">
                <button
                  type="submit"
                  disabled={savingBusiness}
                  className="py-2.5 px-6 bg-orange-600 hover:bg-orange-500 disabled:bg-neutral-800 text-white rounded-xl font-black text-xs flex items-center gap-2 shadow"
                >
                  <Check className="w-4 h-4" />
                  <span>{savingBusiness ? 'Salvando...' : 'Salvar Dados do Restaurante'}</span>
                </button>
              </div>
            </form>
          </div>
        )}

        {/* ==================================================== */}
        {/* TAB 4: SISTEMA E BACKUP */}
        {/* ==================================================== */}
        {activeTab === 'system' && (
          <div className="space-y-5">
            {/* SESSÃO E ADMINISTRADOR GERAL */}
            <div className="bg-neutral-900 border border-neutral-800 rounded-3xl p-5 sm:p-6 space-y-5">
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-4 border-b border-neutral-800">
                <div className="flex items-center gap-3.5">
                  <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-orange-500 to-amber-600 flex items-center justify-center shrink-0">
                    <ShieldCheck className="w-6 h-6 text-neutral-950" />
                  </div>
                  <div>
                    <h2 className="text-base font-black text-white">Administrador Geral do Sistema</h2>
                    <p className="text-xs text-neutral-400">
                      {adminUser ? `Conectado como ${adminUser.name} (${adminUser.email})` : 'Sessão administrativa desconectada'}
                    </p>
                  </div>
                </div>

                {adminUser ? (
                  <button
                    type="button"
                    onClick={() => {
                      supabaseService.logoutAdmin();
                      setAdminUser(null);
                      showFeedback('Sessão encerrada.');
                    }}
                    className="py-2 px-4 bg-red-950/40 hover:bg-red-900/60 border border-red-800/60 text-red-300 rounded-xl font-bold text-xs flex items-center gap-2 transition"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Desconectar</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await supabaseService.loginAdmin(
                        MASTER_ADMIN_CREDENTIALS.email,
                        MASTER_ADMIN_CREDENTIALS.password
                      );
                      if (res.success) {
                        setAdminUser(supabaseService.getCurrentAdmin());
                        showFeedback('Conectado como Administrador Geral.');
                      }
                    }}
                    className="py-2 px-4 bg-orange-600 hover:bg-orange-500 text-white rounded-xl font-bold text-xs flex items-center gap-2 transition"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    <span>Conectar Master</span>
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                <div className="p-3.5 bg-neutral-950 border border-neutral-800 rounded-2xl flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[11px] font-semibold text-neutral-400">E-mail Master</div>
                    <div className="font-mono text-sm font-bold text-white truncate">{MASTER_ADMIN_CREDENTIALS.email}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(MASTER_ADMIN_CREDENTIALS.email);
                      setCopiedEmail(true);
                      setTimeout(() => setCopiedEmail(false), 2000);
                    }}
                    className="p-2 bg-neutral-800 hover:bg-neutral-700 text-neutral-300 rounded-lg shrink-0"
                    title="Copiar e-mail"
                  >
                    {copiedEmail ? <CheckCheck className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                  </button>
                </div>

                <div className="p-3.5 bg-neutral-950 border border-neutral-800 rounded-2xl flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[11px] font-semibold text-neutral-400">Senha Master</div>
                    <div className="font-mono text-sm font-bold text-orange-400">
                      {showAdminPassword ? MASTER_ADMIN_CREDENTIALS.password : '••••••••••••'}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => setShowAdminPassword(!showAdminPassword)}
                      className="p-2 bg-neutral-800 hover:bg-neutral-700 text-neutral-300 rounded-lg"
                    >
                      {showAdminPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(MASTER_ADMIN_CREDENTIALS.password);
                        setCopiedPassword(true);
                        setTimeout(() => setCopiedPassword(false), 2000);
                      }}
                      className="p-2 bg-neutral-800 hover:bg-neutral-700 text-neutral-300 rounded-lg"
                    >
                      {copiedPassword ? <CheckCheck className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* BACKUP & CACHE LOCAL */}
            <div className="bg-neutral-900 border border-neutral-800 rounded-3xl p-5 sm:p-6 space-y-4">
              <h3 className="text-base font-black text-white flex items-center gap-2">
                <Database className="w-5 h-5 text-orange-500" />
                <span>Backup e Manutenção do Aparelho</span>
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <button
                  type="button"
                  onClick={handleExportData}
                  className="p-4 bg-neutral-950 border border-neutral-800 hover:border-orange-500 rounded-2xl text-left transition"
                >
                  <div className="font-bold text-white mb-1 text-sm">Exportar Backup (JSON)</div>
                  <div className="text-xs text-neutral-400">Baixa uma cópia local dos pedidos e configurações deste aparelho.</div>
                </button>

                {!confirmClearData ? (
                  <button
                    type="button"
                    onClick={() => setConfirmClearData(true)}
                    className="p-4 bg-neutral-950 border border-neutral-800 hover:border-red-500 rounded-2xl text-left transition"
                  >
                    <div className="font-bold text-red-400 mb-1 text-sm">Limpar Cache Local do Aparelho</div>
                    <div className="text-xs text-neutral-400">Remove dados temporários locais (não apaga nada do banco na nuvem).</div>
                  </button>
                ) : (
                  <div className="p-4 bg-red-950/30 border border-red-800 rounded-2xl space-y-3">
                    <div className="text-xs font-bold text-red-200">
                      Confirmar limpeza do cache local e recarregar o aplicativo?
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setConfirmClearData(false)}
                        className="flex-1 py-2 rounded-xl bg-neutral-800 text-neutral-200 font-bold text-xs"
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        onClick={handleClearDataConfirmed}
                        className="flex-1 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white font-black text-xs"
                      >
                        Sim, Limpar
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* SCRIPT SQL RECOLHÍVEL */}
              <div className="pt-2 border-t border-neutral-800">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setShowSqlScript(!showSqlScript)}
                    className="flex items-center gap-2 text-xs font-bold text-neutral-400 hover:text-white py-2 transition"
                  >
                    <FileText className="w-4 h-4 text-orange-500" />
                    <span>Estrutura SQL do Banco Supabase (Atualização Multiempresa)</span>
                    {showSqlScript ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                  </button>

                  <button
                    type="button"
                    onClick={handleCopySql}
                    className="py-1.5 px-3 bg-neutral-800 hover:bg-neutral-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 transition"
                  >
                    {copiedSql ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedSql ? 'Copiado!' : 'Copiar SQL'}</span>
                  </button>
                </div>

                {showSqlScript && (
                  <pre className="mt-3 p-4 bg-neutral-950 rounded-2xl text-[11px] font-mono text-neutral-300 overflow-x-auto max-h-56 border border-neutral-800 select-all">
                    {SQL_SCHEMA_SCRIPT}
                  </pre>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* MODAL: ADICIONAR / EDITAR OPERADOR */}
      {isAttendantModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md bg-neutral-900 border border-neutral-800 rounded-3xl overflow-hidden shadow-2xl">
            <div className="px-6 py-4 bg-neutral-950 border-b border-neutral-800 flex items-center justify-between">
              <h2 className="text-base font-black text-white">
                {editingAttendant ? 'Editar Operador' : 'Novo Operador'}
              </h2>
              <button
                type="button"
                onClick={() => setIsAttendantModalOpen(false)}
                className="p-1.5 rounded-xl hover:bg-neutral-800 text-neutral-400"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveAttendant} className="p-6 space-y-4">
              <div>
                <label className="text-xs font-bold text-neutral-300 block mb-1">Nome Completo:</label>
                <input
                  type="text"
                  required
                  value={attendantForm.name || ''}
                  onChange={e => setAttendantForm({ ...attendantForm, name: e.target.value })}
                  placeholder="Ex: Carlos Oliveira"
                  className="w-full bg-neutral-950 border border-neutral-800 rounded-xl px-3.5 py-2.5 text-sm text-white focus:border-orange-500 outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-neutral-300 block mb-1">E-mail de Acesso:</label>
                  <input
                    type="email"
                    required
                    value={attendantForm.email || ''}
                    onChange={e => setAttendantForm({ ...attendantForm, email: e.target.value })}
                    placeholder="operador@loja.com"
                    className="w-full bg-neutral-950 border border-neutral-800 rounded-xl px-3.5 py-2.5 text-sm text-white focus:border-orange-500 outline-none"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-neutral-300 block mb-1">Senha de Acesso:</label>
                  <div className="relative">
                    <input
                      type={showAttendantPassword ? 'text' : 'password'}
                      required
                      value={attendantForm.password || ''}
                      onChange={e => setAttendantForm({ ...attendantForm, password: e.target.value })}
                      placeholder="Senha"
                      className="w-full bg-neutral-950 border border-neutral-800 rounded-xl pl-3.5 pr-10 py-2.5 text-sm text-white focus:border-orange-500 outline-none font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => setShowAttendantPassword(!showAttendantPassword)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-white p-1"
                      tabIndex={-1}
                    >
                      {showAttendantPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-neutral-300 block mb-1">Código Rápido:</label>
                  <input
                    type="text"
                    required
                    value={attendantForm.code}
                    onChange={e => setAttendantForm({ ...attendantForm, code: e.target.value })}
                    placeholder="Ex: 01"
                    className="w-full bg-neutral-950 border border-neutral-800 rounded-xl px-3.5 py-2.5 text-sm text-white focus:border-orange-500 outline-none font-mono"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-neutral-300 block mb-1">Nível de Acesso:</label>
                  <select
                    value={attendantForm.role}
                    onChange={e => setAttendantForm({ ...attendantForm, role: e.target.value as any })}
                    className="w-full bg-neutral-950 border border-neutral-800 rounded-xl px-3 py-2.5 text-sm text-white focus:border-orange-500 outline-none font-medium"
                  >
                    <option value="caixa">Caixa (Administrador)</option>
                    <option value="atendente">Atendente (Apenas PDV)</option>
                  </select>
                </div>
              </div>

              <div className="p-3 bg-neutral-950 rounded-2xl border border-neutral-800 text-[11px] text-neutral-300">
                {attendantForm.role === 'caixa' ? (
                  <div className="flex items-start gap-2">
                    <Briefcase className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                    <span>Caixa: pode vender, editar produtos, ver relatórios e ajustar configurações desta loja.</span>
                  </div>
                ) : (
                  <div className="flex items-start gap-2">
                    <User className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
                    <span>Atendente: acesso focado em vender e emitir fichas no PDV.</span>
                  </div>
                )}
              </div>

              <label className="flex items-center gap-2.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={attendantForm.active}
                  onChange={e => setAttendantForm({ ...attendantForm, active: e.target.checked })}
                  className="w-4 h-4 accent-orange-500 rounded"
                />
                <span className="text-xs font-bold text-neutral-300">Usuário ativo</span>
              </label>

              <div className="pt-2 flex gap-2">
                <button
                  type="button"
                  onClick={() => setIsAttendantModalOpen(false)}
                  className="flex-1 py-3 bg-neutral-800 hover:bg-neutral-700 text-neutral-300 rounded-xl font-bold text-xs transition"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="flex-1 py-3 bg-orange-600 hover:bg-orange-500 text-white rounded-xl font-bold text-xs transition shadow-md"
                >
                  Salvar Operador
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* TEST PRINT TICKET MODAL */}
      <TicketPrintModal
        isOpen={testOrderModalOpen}
        onClose={() => setTestOrderModalOpen(false)}
        order={{
          id: 'test-ticket-id',
          business_id: business?.id || '',
          ticket_number: '999',
          customer_name: 'Cliente de Teste (Impressão)',
          total: 82.00,
          payment_method: 'credito',
          payment_status: 'approved',
          order_status: 'pronto',
          created_at: new Date().toISOString()
        }}
        items={[
          { name: 'X-Burger Artesanal Duplo', quantity: 2, unitPrice: 25.00, total: 50.00 },
          { name: 'Batata Frita Rústica G', quantity: 1, unitPrice: 20.00, total: 20.00 },
          { name: 'Refrigerante Lata 350ml', quantity: 2, unitPrice: 6.00, total: 12.00 }
        ]}
        business={business}
      />
    </div>
  );
};
