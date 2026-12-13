import React from 'react';
import { 
  Store, 
  ShoppingBag, 
  BarChart3, 
  Sliders, 
  UtensilsCrossed, 
  ShieldCheck, 
  Lock, 
  LogOut,
  Briefcase,
  User,
  ArrowLeftRight
} from 'lucide-react';
import { Business, AdminUser, SystemUser } from '../../types';
import { PrintFoodLogo } from '../common/PrintFoodLogo';

export type NavTab = 'pdv' | 'produtos' | 'admin' | 'configuracoes';

interface NavbarProps {
  currentTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  business: Business | null;
  adminUser?: AdminUser | null;
  currentUser?: SystemUser | null;
  onOpenAdminLogin: () => void;
  onAdminLogout: () => void;
  onSwitchBusiness?: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({ 
  currentTab, 
  onSelectTab, 
  business,
  adminUser,
  currentUser,
  onOpenAdminLogin,
  onAdminLogout,
  onSwitchBusiness
}) => {
  // Usuário é admin se for Admin Geral ou Caixa (pois caixas são administradores)
  const isAuthorizedAdmin = currentUser?.role === 'admin_geral' || currentUser?.role === 'caixa' || !!adminUser;

  return (
    <header className="bg-neutral-900 border-b border-neutral-800 select-none shadow-md">
      {/* STATUS BAR */}
      <div className="max-w-7xl mx-auto px-3 sm:px-4 py-1.5 flex items-center justify-between gap-2 text-xs border-b border-neutral-800/60 text-neutral-400">
        <div className="flex items-center gap-2 font-semibold text-neutral-200 min-w-0">
          <Store className="w-3.5 h-3.5 text-orange-500 shrink-0" />
          <span className="truncate max-w-[140px] sm:max-w-[220px]">{business?.name || 'PrintFood'}</span>
          {onSwitchBusiness && currentUser?.role === 'admin_geral' && (
            <button
              type="button"
              onClick={onSwitchBusiness}
              className="flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-neutral-800 hover:bg-neutral-700 text-[10px] font-bold text-orange-300 hover:text-orange-200 border border-orange-800/60 transition shrink-0 cursor-pointer"
              title="Voltar para o Painel do Administrador (Trocar ou Cadastrar Lojas)"
            >
              <ArrowLeftRight className="w-3 h-3" />
              <span className="hidden sm:inline">Lojas / Admin</span>
            </button>
          )}
        </div>

        {/* USUÁRIO ATUAL / STATUS / AÇÃO DE LOGIN */}
        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          {currentUser ? (
            <div className="flex items-center gap-2 bg-neutral-950/80 border border-neutral-800 px-2.5 py-0.5 rounded-full text-[11px]">
              {currentUser.role === 'admin_geral' && (
                <div className="flex items-center gap-1.5 text-orange-400 font-bold">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Admin:</span>
                  <span className="text-white font-mono truncate max-w-[110px] sm:max-w-none">{currentUser.email}</span>
                </div>
              )}

              {currentUser.role === 'caixa' && (
                <div className="flex items-center gap-1.5 text-amber-400 font-bold">
                  <Briefcase className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Caixa:</span>
                  <span className="text-white font-semibold truncate max-w-[100px] sm:max-w-none">{currentUser.name}</span>
                </div>
              )}

              {currentUser.role === 'atendente' && (
                <div className="flex items-center gap-1.5 text-blue-400 font-bold">
                  <User className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Atendente:</span>
                  <span className="text-white font-semibold truncate max-w-[100px] sm:max-w-none">{currentUser.name}</span>
                </div>
              )}

              <button
                type="button"
                onClick={onAdminLogout}
                className="text-neutral-300 hover:text-red-400 transition pl-1.5 border-l border-neutral-800 flex items-center gap-1 font-bold cursor-pointer"
                title="Sair da conta e voltar para a tela de login"
              >
                <LogOut className="w-3 h-3" />
                <span>Sair</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onOpenAdminLogin}
              className="flex items-center gap-1.5 text-neutral-300 hover:text-orange-400 font-semibold bg-neutral-800 hover:bg-neutral-750 px-2.5 py-0.5 rounded-full border border-neutral-700/60 transition text-[11px]"
              title="Acessar com e-mail e senha de Atendente, Caixa ou Administrador"
            >
              <Lock className="w-3 h-3 text-orange-500" />
              <span className="sm:hidden">Entrar</span>
              <span className="hidden sm:inline">Login Atendente / Caixa / Admin</span>
            </button>
          )}

          <div className="hidden md:flex items-center gap-1.5 text-emerald-400 font-semibold bg-emerald-950/30 px-2 py-0.5 rounded-full border border-emerald-900/50">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
            Online
          </div>
        </div>
      </div>

      {/* MAIN NAV */}
      <div className="max-w-7xl mx-auto px-4 py-2 flex items-center justify-between gap-3 overflow-x-auto no-scrollbar">
        {/* BRAND */}
        <div className="shrink-0">
          <PrintFoodLogo size="sm" />
        </div>

        {/* TABS */}
        <nav className="flex items-center gap-2 shrink-0">
          <button
            onClick={() => onSelectTab('pdv')}
            className={`flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-sm font-bold transition ${
              currentTab === 'pdv'
                ? 'bg-orange-600 text-white shadow-md'
                : 'bg-neutral-800/80 text-neutral-300 hover:bg-neutral-800 hover:text-white'
            }`}
          >
            <ShoppingBag className="w-4 h-4" />
            <span>Fazer Pedido (PDV)</span>
          </button>

          <button
            onClick={() => onSelectTab('produtos')}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm font-bold transition ${
              currentTab === 'produtos'
                ? 'bg-orange-600 text-white shadow-md'
                : 'bg-neutral-800/80 text-neutral-300 hover:bg-neutral-800 hover:text-white'
            }`}
          >
            <UtensilsCrossed className="w-4 h-4" />
            <span>Produtos</span>
            {!isAuthorizedAdmin && <Lock className="w-3 h-3 text-neutral-400 ml-0.5" />}
          </button>

          <button
            onClick={() => onSelectTab('admin')}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm font-bold transition ${
              currentTab === 'admin'
                ? 'bg-orange-600 text-white shadow-md'
                : 'bg-neutral-800/80 text-neutral-300 hover:bg-neutral-800 hover:text-white'
            }`}
          >
            <BarChart3 className="w-4 h-4" />
            <span>Relatórios</span>
            {!isAuthorizedAdmin && <Lock className="w-3 h-3 text-neutral-400 ml-0.5" />}
          </button>

          <button
            onClick={() => onSelectTab('configuracoes')}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm font-bold transition ${
              currentTab === 'configuracoes'
                ? 'bg-orange-600 text-white shadow-md'
                : 'bg-neutral-800/80 text-neutral-300 hover:bg-neutral-800 hover:text-white'
            }`}
          >
            <Sliders className="w-4 h-4" />
            <span>Configurações</span>
            {!isAuthorizedAdmin && <Lock className="w-3 h-3 text-neutral-400 ml-0.5" />}
          </button>
        </nav>
      </div>
    </header>
  );
};
