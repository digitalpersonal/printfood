# Guia de Homologação PrintFood na Stone (SmartPOS)

Este guia reúne tudo o que você precisa para compilar o APK do PrintFood, executar o roteiro de testes em qualquer maquininha **Stone Android SmartPOS** (`Sunmi P2`, `Positivo L3`, `Ingenico DX8000`, `Pax A920`, `Gertec`) e enviar o vídeo de homologação para a Stone.

---

## 1. Pré-requisitos no Portal Stone
1. Cadastre-se como parceiro/integrador no Portal da Stone (ou com seu executivo Stone) solicitando **homologação Deeplink Android** e um **StoneCode de Testes**.
2. Baixe e atualize o banco de dados no Supabase executando o arquivo `supabase_schema.sql` (inclui `stone_code`, `stone_atk`, `stone_brand` e `stone_auth_code`).
3. No PrintFood, acesse **Configurações > Restaurante** e informe o **StoneCode** da loja.
4. Em **Configurações > Aparelho e Impressão**, selecione **Maquininha Stone**.

---

## 2. Como Gerar o APK Android (Capacitor) abrindo direto da Vercel
O arquivo `capacitor.config.json` já está apontando para **`https://printfood.vercel.app`** — assim todas as atualizações futuras publicadas na Vercel entram automaticamente na maquininha sem precisar reinstalar o APK (exigindo apenas conexão com a internet na maquininha).

1. No diretório do projeto, instale o Capacitor Android (caso ainda não tenha gerado a pasta `android/`):

```bash
npm install @capacitor/core @capacitor/android @capacitor/app
npm run build
npx cap add android
npx cap sync android
```

Depois disso:
1. Substitua/mescle o `<activity>` de `android/app/src/main/AndroidManifest.xml` com o modelo em `/stone/AndroidManifest.xml` (`android:launchMode="singleTask"` e `<data android:scheme="printfood" />`).
2. Em `android/app/src/main/java/com/printfood/pdv/MainActivity.kt`, mantenha o `onNewIntent`:

```kotlin
package com.printfood.pdv

import android.content.Intent
import com.getcapacitor.BridgeActivity

class MainActivity : BridgeActivity() {
    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
    }
}
```

3. Gere o APK de debug ou release no Android Studio (`Build > Build Bundle(s) / APK(s) > Build APK(s)`) e instale na maquininha Stone (via USB/ADB ou link direto).

---

## 3. Roteiro de Testes para o Vídeo de Homologação Stone
Abra **Configurações > Aparelho e Impressão > Homologação Oficial Stone SmartPOS** na própria maquininha e grave um vídeo contínuo executando:

1. **Débito (`R$ 1,00`)**: toque em **Débito**, insira/aproxime o cartão de testes, aguarde retornar ao PrintFood e confira o `ATK` no quadro **Último Retorno Recebido da Stone**.
2. **Crédito à Vista (`R$ 1,00`)**: toque em **Crédito 1x** (envia `CREDIT` + `NONE` sem `installment_count`, conforme documentação Stone).
3. **Crédito Parcelado 2x (`R$ 10,00`)**: toque em **Crédito 2x** (envia `CREDIT` + `MERCHANT` + `installment_count=2`).
4. **PIX (`R$ 1,00`)**: toque em **PIX Stone** e conclua ou cancele para validar o retorno.
5. **Impressão Térmica 58mm**: toque em **Bobina 58mm** e confirme a impressão via `printer-app://print`.
6. **Estorno / Cancelamento**: use o `ATK` capturado no passo 1 e toque em **Testar Estorno** (ou estorne uma venda real em **Fechamento e Relatórios > Histórico de Pedidos > Estornar**) para acionar `cancel-app://cancel` e marcar a ficha como `CANCELADO`.

---

## 4. Fluxo Completo de Venda no Balcão (PDV)
- No PDV, ao clicar em **PAGAR** e escolher **Débito, Crédito, Voucher ou PIX**, o PrintFood abre o aplicativo de pagamento da Stone automaticamente.
- Quando aprovado, o PrintFood salva `stone_atk`, `stone_brand` e `stone_auth_code` no pedido e imprime a ficha na bobina de 58mm.
- Caso o pagamento seja cancelado ou recusado na maquininha, os itens permanecem no carrinho para nova tentativa.
