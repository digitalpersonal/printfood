import React, { useState } from 'react';
import {
  Store,
  Plus,
  Search,
  ArrowRight,
  Lock,
  CheckCircle2,
  Loader2,
  CreditCard,
  Mail,
  Phone,
  FileText,
  ArrowLeft,
  Eye,
  EyeOff,
  ShieldCheck
} from 'lucide-react';
import { Business } from '../../types';
import { supabaseService } from '../../services/supabaseService';
import { MASTER_ADMIN_CREDENTIALS } from '../../data/initialData';
import { PrintFoodLogo } from '../common/PrintFoodLogo';
import { AdminLoginModal } from './AdminLoginModal';
import { MasterSettlementModal } from '../admin/MasterSettlementModal';

interface BusinessSelectViewProps {
  businesses: Business[];
  onSelectBusiness: (business: Business) => void;
  onCreatedBusiness: (business: Business) => void;
}

export const BusinessSelectView: React.FC<BusinessSelectViewProps> = ({
  businesses,
  onSelectBusiness,
  onCreatedBusiness,
}) => {
  const [mode, setMode] = useState<'list' | 'create'>(businesses.length === 0 ? 'create' : 'list');
  const [search, setSearch] = useState('');

  // Password prompt when selecting a password-protected restaurant
  const [unlockTarget, setUnlockTarget] = useState<Business | null>(null);
  const [unlockPassword, setUnlockPassword] = useState('');
  const [unlockError, setUnlockError] = useState<string | null>(null);
  const [showUnlockPass, setShowUnlockPass] = useState(false);

  // Create form state
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [document, setDocument] = useState('');
  const [stoneCode, setStoneCode] = useState('');
  const [ownerEmail, setOwnerEmail] = useState('');
  const [accessPassword, setAccessPassword] = useState('');
  const [showCreatePass, setShowCreatePass] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [isMasterLoginOpen, setIsMasterLoginOpen] = useState(false);
  const [isMasterSettlementOpen, setIsMasterSettlementOpen] = useState(false);
  const [masterAuthError, setMasterAuthError] = useState<string | null>(null);

  const filteredBusinesses = businesses.filter((b) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      b.name.toLowerCase().includes(q) ||
      (b.stone_code && b.stone_code.toLowerCase().includes(q)) ||
      (b.document && b.document.toLowerCase().includes(q)) ||
      (b.owner_email && b.owner_email.toLowerCase().includes(q))
    );
  });

  const handleClickBusiness = (b: Business) => {
    if (b.access_password && b.access_password.trim() !== '') {
      setUnlockTarget(b);
      setUnlockPassword('');
      setUnlockError(null);
      return;
    }
    supabaseService.setActiveBusinessId(b.id);
    onSelectBusiness(b);
  };

  const handleUnlockSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!unlockTarget) return;
    const clean = unlockPassword.trim();
    if (
      clean === (unlockTarget.access_password || '').trim() ||
      clean === MASTER_ADMIN_CREDENTIALS.password
    ) {
      supabaseService.setActiveBusinessId(unlockTarget.id);
      onSelectBusiness(unlockTarget);
      setUnlockTarget(null);
      return;
    }
    setUnlockError('Senha incorreta. Tente novamente.');
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setCreateError('Informe o nome do restaurante ou evento.');
      return;
    }
    setIsSubmitting(true);
    setCreateError(null);
    try {
      const { data, error } = await supabaseService.createBusiness({
        name,
        phone,
        document,
        stone_code: stoneCode,
        owner_email: ownerEmail,
        access_password: accessPassword,
      });
      if (error || !data) {
        setCreateError(error?.message || 'Não foi possível criar o estabelecimento.');
        setIsSubmitting(false);
        return;
      }
      onCreatedBusiness(data);
    } catch (err: any) {
      setCreateError(err?.message || 'Erro inesperado ao criar estabelecimento.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-neutral-950 text-neutral-100 flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-2xl bg-neutral-900 border border-neutral-800 rounded-3xl p-5 sm:p-8 shadow-2xl space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-neutral-800 pb-5">
          <PrintFoodLogo size="md" />
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setMasterAuthError(null);
                const current = supabaseService.getCurrentSessionUser();
                if (current?.role === 'admin_geral') {
                  setIsMasterSettlementOpen(true);
                } else {
                  setIsMasterLoginOpen(true);
                }
              }}
              className="text-[11px] font-black uppercase tracking-wider text-emerald-300 bg-emerald-950/60 hover:bg-emerald-900/70 border border-emerald-700/60 px-3 py-1.5 rounded-full flex items-center gap-1.5 transition cursor-pointer"
              title="Visualizar faturamento consolidado e valores de repasse por barraca/restaurante"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
              <span>Repasses (Master)</span>
            </button>
            <span className="text-[10px] font-black uppercase tracking-widest text-orange-400 bg-orange-950/60 border border-orange-800/50 px-2.5 py-1 rounded-full">
              Modo Multiempresa
            </span>
          </div>
        </div>

        {masterAuthError && (
          <div className="p-3 rounded-xl bg-red-950/60 border border-red-800 text-red-200 text-xs font-bold">
            {masterAuthError}
          </div>
        )}

        {mode === 'list' ? (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h1 className="text-xl font-black text-white">Escolha seu Restaurante</h1>
                <p className="text-xs text-neutral-400 mt-0.5">
                  Cada loja possui cardápio, equipe e vendas 100% isolados.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMode('create')}
                className="py-2.5 px-4 bg-orange-600 hover:bg-orange-500 text-white rounded-xl font-black text-xs flex items-center justify-center gap-1.5 transition shadow-md shrink-0 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Novo Restaurante</span>
              </button>
            </div>

            {businesses.length > 3 && (
              <div className="relative">
                <Search className="w-4 h-4 text-neutral-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar por nome, CNPJ ou StoneCode..."
                  className="w-full bg-neutral-950 border border-neutral-800 rounded-xl pl-10 pr-4 py-2.5 text-sm text-white focus:border-orange-500 outline-none"
                />
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[52vh] overflow-y-auto pr-1">
              {filteredBusinesses.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => handleClickBusiness(b)}
                  className="p-4 rounded-2xl bg-neutral-950 border border-neutral-800 hover:border-orange-500/80 hover:bg-neutral-900/80 text-left transition flex items-center justify-between gap-3 group cursor-pointer"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-2">
                      <Store className="w-4 h-4 text-orange-500 shrink-0" />
                      <span className="font-black text-sm text-white truncate">{b.name}</span>
                      {b.access_password && (
                        <Lock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      )}
                    </div>
                    <div className="text-[11px] text-neutral-400 truncate">
                      {b.stone_code ? `StoneCode: ${b.stone_code}` : b.phone || b.document || 'Toque para acessar o PDV'}
                    </div>
                  </div>
                  <ArrowRight className="w-4 h-4 text-neutral-500 group-hover:text-orange-400 group-hover:translate-x-0.5 transition shrink-0" />
                </button>
              ))}

              {filteredBusinesses.length === 0 && (
                <div className="col-span-full py-8 text-center text-xs text-neutral-500">
                  Nenhum restaurante encontrado para "{search}".
                </div>
              )}
            </div>
          </div>
        ) : (
          <form onSubmit={handleCreateSubmit} className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h1 className="text-xl font-black text-white">Cadastrar Restaurante / Evento</h1>
                <p className="text-xs text-neutral-400 mt-0.5">
                  Configure os dados básicos para começar a vender na hora.
                </p>
              </div>
              {businesses.length > 0 && (
                <button
                  type="button"
                  onClick={() => setMode('list')}
                  className="py-2 px-3 bg-neutral-800 hover:bg-neutral-700 text-neutral-300 rounded-xl text-xs font-bold flex items-center gap-1.5 transition"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Voltar</span>
                </button>
              )}
            </div>

            {createError && (
              <div className="p-3 rounded-xl bg-red-950/60 border border-red-800 text-red-200 text-xs font-bold">
                {createError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="sm:col-span-2">
                <label className="text-xs font-bold text-neutral-300 flex items-center gap-1.5 mb-1">
                  <Store className="w-3.5 h-3.5 text-orange-400" />
                  <span>Nome do Restaurante ou Evento *</span>
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ex: Burger House, Festa Junina Paróquia"
                  className="w-full bg-neutral-950 border border-neutral-800 focus:border-orange-500 rounded-xl px-3.5 py-2.5 text-sm text-white outline-none"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-neutral-300 flex items-center gap-1.5 mb-1">
                  <Phone className="w-3.5 h-3.5 text-orange-400" />
                  <span>Telefone / Chave PIX (Opcional)</span>
                </label>
                <input
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="(11) 99999-9999"
                  className="w-full bg-neutral-950 border border-neutral-800 focus:border-orange-500 rounded-xl px-3.5 py-2.5 text-sm text-white outline-none"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-neutral-300 flex items-center gap-1.5 mb-1">
                  <CreditCard className="w-3.5 h-3.5 text-emerald-400" />
                  <span>StoneCode (Opcional)</span>
                </label>
                <input
                  type="text"
                  value={stoneCode}
                  onChange={(e) => setStoneCode(e.target.value)}
                  placeholder="Ex: 123456789"
                  className="w-full bg-neutral-950 border border-neutral-800 focus:border-emerald-500 rounded-xl px-3.5 py-2.5 text-sm text-white outline-none font-mono"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-neutral-300 flex items-center gap-1.5 mb-1">
                  <Mail className="w-3.5 h-3.5 text-orange-400" />
                  <span>E-mail do Gestor (Opcional)</span>
                </label>
                <input
                  type="email"
                  value={ownerEmail}
                  onChange={(e) => setOwnerEmail(e.target.value)}
                  placeholder="gestor@restaurante.com"
                  className="w-full bg-neutral-950 border border-neutral-800 focus:border-orange-500 rounded-xl px-3.5 py-2.5 text-sm text-white outline-none"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-neutral-300 flex items-center gap-1.5 mb-1">
                  <Lock className="w-3.5 h-3.5 text-amber-400" />
                  <span>Senha da Loja (Opcional)</span>
                </label>
                <div className="relative">
                  <input
                    type={showCreatePass ? 'text' : 'password'}
                    value={accessPassword}
                    onChange={(e) => setAccessPassword(e.target.value)}
                    placeholder="Protege a troca de loja"
                    className="w-full bg-neutral-950 border border-neutral-800 focus:border-orange-500 rounded-xl pl-3.5 pr-10 py-2.5 text-sm text-white outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowCreatePass(!showCreatePass)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-white p-1"
                    tabIndex={-1}
                  >
                    {showCreatePass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="sm:col-span-2">
                <label className="text-xs font-bold text-neutral-300 flex items-center gap-1.5 mb-1">
                  <FileText className="w-3.5 h-3.5 text-neutral-400" />
                  <span>CNPJ / CPF (Opcional)</span>
                </label>
                <input
                  type="text"
                  value={document}
                  onChange={(e) => setDocument(e.target.value)}
                  placeholder="00.000.000/0001-00"
                  className="w-full bg-neutral-950 border border-neutral-800 focus:border-orange-500 rounded-xl px-3.5 py-2.5 text-sm text-white outline-none"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full py-3.5 px-4 bg-orange-600 hover:bg-orange-500 disabled:bg-neutral-800 text-white rounded-2xl font-black text-sm flex items-center justify-center gap-2 transition shadow-lg shadow-orange-950/50 cursor-pointer"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Criando restaurante...</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-5 h-5" />
                  <span>Criar Restaurante e Abrir PDV</span>
                </>
              )}
            </button>
          </form>
        )}

        {/* MODAL DE SENHA DA EMPRESA */}
        {unlockTarget && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
            <form
              onSubmit={handleUnlockSubmit}
              className="w-full max-w-sm bg-neutral-900 border border-neutral-800 rounded-3xl p-6 shadow-2xl space-y-4"
            >
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-400">
                  <Lock className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-base font-black text-white truncate">{unlockTarget.name}</h3>
                  <p className="text-xs text-neutral-400">Digite a senha desta loja para entrar.</p>
                </div>
              </div>

              {unlockError && (
                <div className="p-2.5 rounded-xl bg-red-950/60 border border-red-800 text-red-200 text-xs font-bold">
                  {unlockError}
                </div>
              )}

              <div className="relative">
                <input
                  type={showUnlockPass ? 'text' : 'password'}
                  autoFocus
                  required
                  value={unlockPassword}
                  onChange={(e) => setUnlockPassword(e.target.value)}
                  placeholder="Senha de acesso da loja"
                  className="w-full bg-neutral-950 border border-neutral-800 focus:border-orange-500 rounded-xl pl-3.5 pr-10 py-2.5 text-sm text-white outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowUnlockPass(!showUnlockPass)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-white p-1"
                  tabIndex={-1}
                >
                  {showUnlockPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setUnlockTarget(null)}
                  className="flex-1 py-2.5 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-300 font-bold text-xs"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-500 text-white font-black text-xs"
                >
                  Entrar
                </button>
              </div>
            </form>
          </div>
        )}

        <AdminLoginModal
          isOpen={isMasterLoginOpen}
          onClose={() => setIsMasterLoginOpen(false)}
          targetTabName="Central de Repasses (Todas as Lojas)"
          onSuccess={(user) => {
            if (user?.role === 'admin_geral') {
              setIsMasterSettlementOpen(true);
            } else {
              setMasterAuthError('Somente o Administrador Geral pode acessar os repasses consolidados de todas as lojas.');
            }
          }}
        />

        <MasterSettlementModal
          isOpen={isMasterSettlementOpen}
          onClose={() => setIsMasterSettlementOpen(false)}
          businesses={businesses}
          onSelectBusiness={(b) => {
            supabaseService.setActiveBusinessId(b.id);
            onSelectBusiness(b);
          }}
        />
      </div>
    </div>
  );
};
