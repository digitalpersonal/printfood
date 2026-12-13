import React, { useState } from 'react';
import { Lock, Mail, Eye, EyeOff, ArrowRight, ShieldCheck, Store, Users, AlertCircle, Loader2 } from 'lucide-react';
import { PrintFoodLogo } from '../common/PrintFoodLogo';
import { supabaseService } from '../../services/supabaseService';
import { Business, SystemUser } from '../../types';

interface LoginViewProps {
  onLoginSuccess: (payload: { user: SystemUser; business?: Business | null }) => void;
}

export const LoginView: React.FC<LoginViewProps> = ({ onLoginSuccess }) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const result = await supabaseService.login(email, password);
      if (result.success && result.user) {
        onLoginSuccess({
          user: result.user,
          business: result.business || null,
        });
      } else {
        setError(result.error || 'E-mail ou senha inválidos.');
      }
    } catch {
      setError('Não foi possível validar seu acesso. Tente novamente.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-neutral-950 text-neutral-100 flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-md bg-neutral-900 border border-neutral-800 rounded-3xl p-6 sm:p-8 shadow-2xl space-y-6">
        <div className="flex flex-col items-center text-center space-y-2 border-b border-neutral-800 pb-5">
          <PrintFoodLogo size="lg" />
          <span className="text-[10px] font-black uppercase tracking-widest text-orange-400 bg-orange-950/60 border border-orange-800/50 px-3 py-1 rounded-full">
            Acesso Multiempresa • PDV &amp; Stone
          </span>
        </div>

        {error && (
          <div className="p-3.5 bg-red-950/60 border border-red-800/70 rounded-2xl flex items-start gap-2.5 text-xs text-red-200 font-semibold">
            <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-neutral-300 flex items-center gap-1.5">
              <Mail className="w-3.5 h-3.5 text-orange-400" />
              <span>E-mail de Acesso</span>
            </label>
            <input
              type="email"
              required
              autoComplete="email"
              autoFocus
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="seu@email.com"
              className="w-full bg-neutral-950 border border-neutral-800 focus:border-orange-500 rounded-xl px-4 py-3 text-sm text-white placeholder:text-neutral-600 outline-none transition"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-bold text-neutral-300 flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 text-orange-400" />
              <span>Senha</span>
            </label>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Digite sua senha"
                className="w-full bg-neutral-950 border border-neutral-800 focus:border-orange-500 rounded-xl pl-4 pr-11 py-3 text-sm text-white placeholder:text-neutral-600 outline-none transition font-mono"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-neutral-400 hover:text-white"
                tabIndex={-1}
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3.5 px-4 bg-orange-600 hover:bg-orange-500 disabled:bg-neutral-800 text-white rounded-2xl font-black text-sm flex items-center justify-center gap-2 transition shadow-lg shadow-orange-950/50 cursor-pointer"
          >
            {loading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Validando acesso...</span>
              </>
            ) : (
              <>
                <span>Entrar no Sistema</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </form>

        <div className="pt-3 border-t border-neutral-800/80 space-y-2 text-[11px] text-neutral-400">
          <div className="flex items-start gap-2">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
            <span>
              <strong className="text-neutral-200">Administrador Geral:</strong> cadastra e gerencia todos os restaurantes e repasses.
            </span>
          </div>
          <div className="flex items-start gap-2">
            <Store className="w-3.5 h-3.5 text-orange-400 shrink-0 mt-0.5" />
            <span>
              <strong className="text-neutral-200">Gestor / Caixa da Loja:</strong> acessa diretamente o PDV, cardápio e caixa do seu restaurante.
            </span>
          </div>
          <div className="flex items-start gap-2">
            <Users className="w-3.5 h-3.5 text-sky-400 shrink-0 mt-0.5" />
            <span>
              <strong className="text-neutral-200">Atendente:</strong> acessa direto a tela de pedidos na maquininha Stone.
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
