# Teste de concorrência de estoque

[English](RACE-README.md) | **Português**

Disputa N VUs pela mesma reserva de um produto com estoque pequeno e conhecido, para
observar como o ServRest se comporta quando a baixa de estoque (read-then-write em
`produtos-service.js`) ocorre sob requisições simultâneas. Fundamenta o requisito R1 de
[`docs/avaliacao-upstream.md`](../../docs/avaliacao-upstream.md).

O que o script faz:

1. **Setup:** cria administrador, produto com `estoqueInicial = VUs * quantidade` e um
   comprador autenticado por VU;
2. **Teste:** os VUs aguardam um horário comum e tentam criar carrinhos para o mesmo produto;
3. **Teardown:** cancela os carrinhos, consulta o estoque e remove produto e usuários.

O teste verifica se cada VU estava pronto antes do horário comum e iniciou em até um segundo.
`race_start_delay` registra o atraso em milissegundos; esse alinhamento não garante que as
requisições cheguem simultaneamente à API. O **estoque final** deveria voltar ao valor inicial
após os cancelamentos; desvios indicam baixas/estornos inconsistentes sob concorrência.

A discrepância é medida pela métrica `stock_discrepancy` (contador) e reportada no console
(`race-estoque: ...`). Nas execuções contra `https://serverest.dev` já foram observados
desvios de estoque mesmo com todos os carrinhos criados e cancelados — o esperado dado que
a baixa é read-then-write sem controle de concorrência.

## Executar

```powershell
$env:BASE_URL = "http://localhost:3000"
k6 run .\scripts\stress\cart-stock-race.js
```

Variáveis:

| Variável | Padrão | Descrição |
| --- | --- | --- |
| `BASE_URL` | obrigatório | URL da API autorizada |
| `RACE_VUS` | `10` | VUs disputando o mesmo produto |
| `RACE_QTY` | `1` | quantidade por carrinho |

O perfil completo não roda no CI: cria dados temporários e valida comportamento sensível a
concorrência. A validação usa dois VUs contra um stub local. Execute-o somente em ambiente autorizado.
