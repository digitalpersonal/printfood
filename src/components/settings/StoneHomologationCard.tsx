import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  CreditCard,
  Printer,
  RotateCcw,
  Copy,
  Check,
  Terminal,
  ChevronDown,
  ChevronUp,
  Smartphone,
  ShieldCheck,
  AlertTriangle,
  Trash2,
} from 'lucide-react';
import { Business, PrinterConfig } from '../../types';
import {
  StoneCallbackLog,
  buildStoneCancelUri,
  buildStonePaymentUri,
  buildStonePrintUri,
  generateAndroidManifestSnippet,
  generateKotlinMainActivitySnippet,
  getLastStoneCallback,
  isAndroidDevice,
  isCapacitorNative,
  launchStoneUri,
  parseStoneCancelResponse,
  parseStonePaymentResponse,
  LAST_STONE_CALLBACK_KEY,
} from '../../lib/stoneSmartPos';

interface StoneHomologationCardProps {
  business: Business | null;
  printerConfig: PrinterConfig;
}

export const StoneHomologationCard: React.FC<StoneHomologationCardProps> = ({
  business,
  printerConfig,
}) => {
  const [isOpen, setIsOpen] = useState(true);
  const [showTechKit, setShowTechKit] = useState(false);
  const [lastCallback, setLastCallback] = useState<StoneCallbackLog | null>(() => getLastStoneCallback());
  const [testAtk, setTestAtk] = useState<string>(() => getLastStoneCallback()?.atk || '');
  const [testMessage, setTestMessage] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<'manifest' | 'kotlin' | 'cmds' | null>(null);

  const returnScheme = (printerConfig.stoneReturnScheme || 'printfood').trim() || 'printfood';
  const isNative = isCapacitorNative();
  const isAndroid = isAndroidDevice();

  useEffect(() => {
    const syncCallback = () => {
      const log = getLastStoneCallback();
      setLastCallback(log);
      if (log?.atk) {
        setTestAtk(prev => prev || log.atk || '');
      }
    };

    const handleUrlInHomologation = (rawUrl: string) => {
      if (!rawUrl) return;
      const cancelRes = parseStoneCancelResponse(rawUrl);
      if (cancelRes.isStoneCancelResponse) {
        syncCallback();
        return;
      }
      const payRes = parseStonePaymentResponse(rawUrl);
      if (payRes.isStoneResponse) {
        if (payRes.atk) setTestAtk(payRes.atk);
        syncCallback();
      }
    };

    handleUrlInHomologation(window.location.href);

    const onLogged = (e: Event) => {
      const evt = e as CustomEvent<StoneCallbackLog>;
      if (evt.detail) {
        setLastCallback(evt.detail);
        if (evt.detail.atk) setTestAtk(evt.detail.atk);
      } else {
        syncCallback();
      }
    };
    const onUrlChange = () => handleUrlInHomologation(window.location.href);

    window.addEventListener('printfood:stone-callback-logged', onLogged);
    window.addEventListener('hashchange', onUrlChange);
    window.addEventListener('popstate', onUrlChange);

    const capApp = (window as any).Capacitor?.Plugins?.App;
    let capHandle: { remove?: () => void } | null = null;
    if (capApp && typeof capApp.addListener === 'function') {
      try {
        capHandle = capApp.addListener('appUrlOpen', (data: { url?: string }) => {
          if (data?.url) handleUrlInHomologation(data.url);
        });
      } catch {
        // ignore
      }
    }

    return () => {
      window.removeEventListener('printfood:stone-callback-logged', onLogged);
      window.removeEventListener('hashchange', onUrlChange);
      window.removeEventListener('popstate', onUrlChange);
      if (capHandle && typeof capHandle.remove === 'function') {
        capHandle.remove();
      }
    };
  }, []);

  const notifyLaunched = (label: string) => {
    setTestMessage(`Comando "${label}" enviado ao aplicativo da maquininha Stone.`);
    setTimeout(() => {
      setTestMessage(prev => (prev?.includes(label) ? null : prev));
    }, 4500);
  };

  const runPaymentTest = (
    label: string,
    method: 'debito' | 'credito' | 'pix',
    amount: number,
    installmentCount = 1
  ) => {
    const { deeplink, intentUri } = buildStonePaymentUri({
      amount,
      method,
      installmentCount,
      orderId: `homolog-${Date.now()}`,
      returnScheme,
      includeOrderId: Boolean(printerConfig.stoneSendOrderId),
    });
    launchStoneUri(deeplink, intentUri);
    notifyLaunched(label);
  };

  const runPrintTest = () => {
    const blocks = [
      { type: 'text' as const, content: 'PRINTFOOD', align: 'center' as const, size: 'big' as const },
      { type: 'text' as const, content: 'TESTE DE HOMOLOGACAO STONE', align: 'center' as const, size: 'medium' as const },
      { type: 'text' as const, content: (business?.name || 'ESTABELECIMENTO TESTE').toUpperCase(), align: 'center' as const, size: 'small' as const },
      { type: 'line' as const, content: '--------------------------------' },
      { type: 'text' as const, content: '1x Lanche Teste Homolog - R$ 1,00', align: 'left' as const, size: 'medium' as const },
      { type: 'line' as const, content: '--------------------------------' },
      { type: 'text' as const, content: 'IMPRESSORA 58MM OK!', align: 'center' as const, size: 'big' as const },
      { type: 'line' as const, content: '' },
      { type: 'line' as const, content: '' },
    ];
    const { deeplink, intentUri } = buildStonePrintUri(blocks, printerConfig);
    launchStoneUri(deeplink, intentUri);
    notifyLaunched('Impressão 58mm Stone');
  };

  const runCancelTest = () => {
    const atk = testAtk.trim();
    if (!atk) return;
    const { deeplink, intentUri } = buildStoneCancelUri({
      atk,
      returnScheme,
      editableAmount: false,
    });
    launchStoneUri(deeplink, intentUri);
    notifyLaunched(`Estorno ATK ${atk}`);
  };

  const copySnippet = (key: 'manifest' | 'kotlin' | 'cmds', text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const manifestSnippet = generateAndroidManifestSnippet(returnScheme);
  const kotlinSnippet = generateKotlinMainActivitySnippet();
  const buildCommands = `npm run build
npx cap add android
npx cap sync android
npx cap open android`;

  return (
    <div className="bg-neutral-900 border border-emerald-700/40 rounded-3xl p-5 sm:p-6 space-y-4">
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className="w-full flex items-center justify-between text-left gap-3"
      >
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-black text-white">Homologação Oficial Stone SmartPOS</h2>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase bg-emerald-950 text-emerald-400 border border-emerald-800/60">
                Deeplink v2
              </span>
            </div>
            <p className="text-xs text-neutral-400 mt-0.5">
              Roteiro de testes (Débito, Crédito, 2x, PIX, Impressão e Estorno), retorno ao vivo e kit APK Android.
            </p>
          </div>
        </div>
        {isOpen ? <ChevronUp className="w-5 h-5 text-neutral-400 shrink-0" /> : <ChevronDown className="w-5 h-5 text-neutral-400 shrink-0" />}
      </button>

      {isOpen && (
        <div className="space-y-5 pt-2 border-t border-neutral-800">
          {/* STATUS DO AMBIENTE E CHECKLIST */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div className="p-3 rounded-2xl bg-neutral-950 border border-neutral-800 text-xs">
              <div className="text-neutral-500 font-bold uppercase text-[10px]">Ambiente Atual</div>
              <div className="mt-1 font-black text-white flex items-center gap-1.5">
                <Smartphone className="w-3.5 h-3.5 text-emerald-400" />
                <span>{isNative ? 'APK Android / Stone Nativo' : isAndroid ? 'Navegador Android' : 'Navegador Desktop'}</span>
              </div>
            </div>

            <div className="p-3 rounded-2xl bg-neutral-950 border border-neutral-800 text-xs">
              <div className="text-neutral-500 font-bold uppercase text-[10px]">Scheme de Retorno</div>
              <div className="mt-1 font-mono font-black text-emerald-400">{returnScheme}://</div>
            </div>

            <div className="p-3 rounded-2xl bg-neutral-950 border border-neutral-800 text-xs">
              <div className="text-neutral-500 font-bold uppercase text-[10px]">StoneCode da Loja</div>
              <div className="mt-1 font-mono font-black text-white">
                {business?.stone_code ? (
                  business.stone_code
                ) : (
                  <span className="text-amber-400">Não informado (aba Restaurante)</span>
                )}
              </div>
            </div>
          </div>

          {/* BATERIA DE TESTES 1-CLIQUE */}
          <div className="space-y-3">
            <div>
              <h3 className="text-xs font-black uppercase tracking-wider text-emerald-400">
                Bateria de Testes na Maquininha Stone
              </h3>
              <p className="text-[11px] text-neutral-400 mt-0.5">
                Execute cada teste direto na SmartPOS durante a gravação do vídeo de homologação da Stone.
              </p>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
              <button
                type="button"
                onClick={() => runPaymentTest('Débito R$ 1,00', 'debito', 1)}
                className="p-3 rounded-2xl bg-neutral-950 hover:bg-emerald-950/40 border border-neutral-800 hover:border-emerald-600/60 text-left transition cursor-pointer"
              >
                <div className="flex items-center gap-1.5 text-emerald-400 font-black text-xs">
                  <CreditCard className="w-3.5 h-3.5" />
                  <span>Débito</span>
                </div>
                <div className="text-[11px] text-neutral-300 font-bold mt-1">R$ 1,00</div>
              </button>

              <button
                type="button"
                onClick={() => runPaymentTest('Crédito À Vista R$ 1,00', 'credito', 1, 1)}
                className="p-3 rounded-2xl bg-neutral-950 hover:bg-emerald-950/40 border border-neutral-800 hover:border-emerald-600/60 text-left transition cursor-pointer"
              >
                <div className="flex items-center gap-1.5 text-sky-400 font-black text-xs">
                  <CreditCard className="w-3.5 h-3.5" />
                  <span>Crédito 1x</span>
                </div>
                <div className="text-[11px] text-neutral-300 font-bold mt-1">R$ 1,00 (À vista)</div>
              </button>

              <button
                type="button"
                onClick={() => runPaymentTest('Crédito 2x R$ 10,00', 'credito', 10, 2)}
                className="p-3 rounded-2xl bg-neutral-950 hover:bg-emerald-950/40 border border-neutral-800 hover:border-emerald-600/60 text-left transition cursor-pointer"
              >
                <div className="flex items-center gap-1.5 text-purple-400 font-black text-xs">
                  <CreditCard className="w-3.5 h-3.5" />
                  <span>Crédito 2x</span>
                </div>
                <div className="text-[11px] text-neutral-300 font-bold mt-1">R$ 10,00 (Loja)</div>
              </button>

              <button
                type="button"
                onClick={() => runPaymentTest('PIX R$ 1,00', 'pix', 1)}
                className="p-3 rounded-2xl bg-neutral-950 hover:bg-emerald-950/40 border border-neutral-800 hover:border-emerald-600/60 text-left transition cursor-pointer"
              >
                <div className="flex items-center gap-1.5 text-teal-400 font-black text-xs">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>PIX Stone</span>
                </div>
                <div className="text-[11px] text-neutral-300 font-bold mt-1">R$ 1,00</div>
              </button>

              <button
                type="button"
                onClick={runPrintTest}
                className="p-3 rounded-2xl bg-neutral-950 hover:bg-orange-950/40 border border-neutral-800 hover:border-orange-600/60 text-left transition cursor-pointer col-span-2 sm:col-span-1"
              >
                <div className="flex items-center gap-1.5 text-orange-400 font-black text-xs">
                  <Printer className="w-3.5 h-3.5" />
                  <span>Bobina 58mm</span>
                </div>
                <div className="text-[11px] text-neutral-300 font-bold mt-1">Imprimir Teste</div>
              </button>
            </div>

            {/* TESTE DE ESTORNO */}
            <div className="p-3.5 rounded-2xl bg-neutral-950 border border-neutral-800 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
              <div className="flex-1">
                <label className="text-[11px] font-bold text-neutral-400 block mb-1">
                  Testar Estorno / Cancelamento (<code className="text-emerald-400">cancel-app://cancel</code>):
                </label>
                <input
                  type="text"
                  value={testAtk}
                  onChange={e => setTestAtk(e.target.value)}
                  placeholder="Cole ou aprove um pagamento acima para preencher o ATK automaticamente"
                  className="w-full bg-neutral-900 border border-neutral-800 rounded-xl px-3 py-2 text-xs text-white font-mono outline-none focus:border-red-500"
                />
              </div>
              <button
                type="button"
                disabled={!testAtk.trim()}
                onClick={runCancelTest}
                className="sm:self-end px-4 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 disabled:bg-neutral-800 disabled:text-neutral-500 text-white text-xs font-black flex items-center justify-center gap-1.5 transition shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Testar Estorno</span>
              </button>
            </div>

            {testMessage && (
              <div className="p-2.5 rounded-xl bg-emerald-950/60 border border-emerald-800/60 text-emerald-300 text-xs font-bold">
                {testMessage}
              </div>
            )}
          </div>

          {/* EVIDÊNCIA DO ÚLTIMO RETORNO RECEBIDO */}
          <div className="p-4 rounded-2xl bg-neutral-950 border border-neutral-800 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-black uppercase tracking-wider text-neutral-300">
                Último Retorno Recebido da Stone
              </h3>
              {lastCallback && (
                <button
                  type="button"
                  onClick={() => {
                    localStorage.removeItem(LAST_STONE_CALLBACK_KEY);
                    setLastCallback(null);
                  }}
                  className="text-[11px] font-bold text-neutral-500 hover:text-red-400 flex items-center gap-1"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Limpar</span>
                </button>
              )}
            </div>

            {!lastCallback ? (
              <p className="text-xs text-neutral-500">
                Nenhum retorno Deeplink capturado neste aparelho ainda. Ao concluir um pagamento ou estorno na maquininha, os dados (ATK, Autorização, Bandeira) aparecerão aqui.
              </p>
            ) : (
              <div className="space-y-2 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${
                    lastCallback.approved ? 'bg-emerald-950 text-emerald-400' : 'bg-red-950 text-red-400'
                  }`}>
                    {lastCallback.approved ? 'APROVADO' : 'CANCELADO / RECUSADO'}
                  </span>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase bg-neutral-800 text-neutral-300">
                    {lastCallback.flow === 'cancel' ? 'Estorno' : 'Pagamento'}
                  </span>
                  <span className="text-[11px] text-neutral-500">
                    {new Date(lastCallback.timestamp).toLocaleString('pt-BR')}
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                  <div>
                    <span className="text-[10px] text-neutral-500 block">ATK</span>
                    <span className="font-mono font-bold text-emerald-400 break-all">{lastCallback.atk || '—'}</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-neutral-500 block">Autorização</span>
                    <span className="font-mono font-bold text-white">{lastCallback.authorizationCode || '—'}</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-neutral-500 block">Código / Motivo</span>
                    <span className="font-mono font-bold text-white">
                      {lastCallback.responseCode || '—'} {lastCallback.message ? `(${lastCallback.message})` : ''}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] text-neutral-500 block">Bandeira</span>
                    <span className="font-bold text-white">{lastCallback.brand || '—'}</span>
                  </div>
                </div>

                <div className="text-[10px] font-mono text-neutral-500 break-all bg-neutral-900 p-2 rounded-xl border border-neutral-800">
                  {lastCallback.rawUrl}
                </div>
              </div>
            )}
          </div>

          {/* CHECKLIST + KIT TÉCNICO APK (CAPACITOR / ANDROIDMANIFEST) */}
          <div className="border-t border-neutral-800 pt-3">
            <button
              type="button"
              onClick={() => setShowTechKit(!showTechKit)}
              className="flex items-center justify-between w-full py-1.5 text-xs font-bold text-neutral-300 hover:text-white transition"
            >
              <span className="flex items-center gap-2">
                <Terminal className="w-4 h-4 text-emerald-400" />
                <span>Kit APK Android / Capacitor (AndroidManifest.xml e MainActivity.kt para Stone)</span>
              </span>
              {showTechKit ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>

            {showTechKit && (
              <div className="mt-3 space-y-4 p-4 rounded-2xl bg-neutral-950 border border-neutral-800">
                {!isNative && (
                  <div className="p-3 rounded-xl bg-amber-950/40 border border-amber-800/50 text-amber-200 text-xs flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                    <span>
                      Para que a Stone devolva o resultado automaticamente ao PrintFood na maquininha e aprove sua homologação, gere o APK Android com Capacitor usando os trechos abaixo em <code className="font-mono">android/app/src/main/</code> (também salvos na pasta <code className="font-mono">/stone/</code> do projeto).
                    </span>
                  </div>
                )}

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-xs font-black text-white">1. Comandos para gerar o projeto Android (Capacitor)</span>
                    <button
                      type="button"
                      onClick={() => copySnippet('cmds', buildCommands)}
                      className="text-[11px] font-bold text-emerald-400 hover:text-emerald-300 flex items-center gap-1"
                    >
                      {copiedKey === 'cmds' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedKey === 'cmds' ? 'Copiado!' : 'Copiar'}</span>
                    </button>
                  </div>
                  <pre className="text-[11px] font-mono text-neutral-300 bg-neutral-900 p-3 rounded-xl border border-neutral-800 overflow-x-auto">
                    {buildCommands}
                  </pre>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-xs font-black text-white">2. AndroidManifest.xml (&lt;intent-filter&gt; de retorno Stone)</span>
                    <button
                      type="button"
                      onClick={() => copySnippet('manifest', manifestSnippet)}
                      className="text-[11px] font-bold text-emerald-400 hover:text-emerald-300 flex items-center gap-1"
                    >
                      {copiedKey === 'manifest' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedKey === 'manifest' ? 'Copiado!' : 'Copiar'}</span>
                    </button>
                  </div>
                  <pre className="text-[11px] font-mono text-emerald-300 bg-neutral-900 p-3 rounded-xl border border-neutral-800 overflow-x-auto">
                    {manifestSnippet}
                  </pre>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-xs font-black text-white">3. MainActivity.kt (garante retorno sem duplicar tela)</span>
                    <button
                      type="button"
                      onClick={() => copySnippet('kotlin', kotlinSnippet)}
                      className="text-[11px] font-bold text-emerald-400 hover:text-emerald-300 flex items-center gap-1"
                    >
                      {copiedKey === 'kotlin' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedKey === 'kotlin' ? 'Copiado!' : 'Copiar'}</span>
                    </button>
                  </div>
                  <pre className="text-[11px] font-mono text-sky-300 bg-neutral-900 p-3 rounded-xl border border-neutral-800 overflow-x-auto">
                    {kotlinSnippet}
                  </pre>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
