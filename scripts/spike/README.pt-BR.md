# Spike tests do ServeRest

[English](README.md) | **Português**

Os cenários simulam um aumento súbito de carga na autenticação ou nas consultas de usuários, produtos e carrinhos. Como os dados do ambiente são apagados todas as noites, cada execução cria fixtures próprias antes do teste e as remove ao final. Configuração, fixtures e perfis ficam em módulos sob [`scripts/lib/`](../lib/), reexportados por [`scripts/common.js`](../common.js).

## Perfil padrão

O perfil dura 53 segundos: mantém 1 VU por 10 segundos, sobe para 20 VUs em 1 segundo, mantém o pico por 30 segundos, reduz para 1 VU em 1 segundo e encerra após 11 segundos de recuperação. A execução falha se algum check de status/contrato falhar ou se a taxa de requisições HTTP com erro atingir 5%.

## Executar

Na raiz do repositório, defina `BASE_URL` explicitamente para um ambiente autorizado antes de executar:

```powershell
$env:BASE_URL = "http://localhost:3000"
k6 run .\scripts\spike\login.js
k6 run .\scripts\spike\users.js
k6 run .\scripts\spike\products.js
k6 run .\scripts\spike\carts.js
```

Spike tests criam e removem dados temporários e podem gerar carga elevada em pouco tempo. Execute-os somente em ambientes autorizados. O perfil completo não é executado automaticamente no GitHub Actions; a validação executa uma iteração reduzida do cenário de produtos contra um stub local.
