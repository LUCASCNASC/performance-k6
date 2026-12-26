# Smoke tests do ServeRest

[English](README.md) | **Português**

Os quatro scripts cobrem os métodos documentados no contrato OpenAPI do pacote ServeRest fixado no lockfile: login; listagem, criação, consulta, atualização e exclusão de usuários e produtos; e listagem, criação, consulta, cancelamento e conclusão de carrinhos. Cada execução roda uma vez, com um VU. Os módulos compartilhados ficam em [`scripts/lib/`](../lib/) e são reexportados por [`scripts/common.js`](../common.js).

Os testes que alteram dados criam registros temporários com valores únicos, validam o estado após atualizações/exclusões e tentam limpar os registros ao final. `login.js` cria e remove um usuário temporário quando nenhuma credencial é configurada. Se `USER_EMAIL` e `USER_PASSWORD` forem informados juntos, testa essas credenciais; informar somente uma variável faz o check falhar.

Como o ambiente pode ser limpo todas as noites, os testes não dependem de usuários, produtos ou carrinhos pré-existentes. Execute-os somente em um ambiente no qual a criação e remoção temporária desses dados esteja autorizada.

As verificações de exclusão consultam o recurso novamente e esperam `400` com a mensagem de não encontrado. Por isso, o indicador `http_req_failed` do k6 pode incluir essas respostas esperadas; o resultado do smoke é determinado pelos checks, que precisam ficar em 100%.

## Executar

Na raiz do repositório, rode cada script com k6:

```powershell
k6 run .\scripts\smoke\login.js
k6 run .\scripts\smoke\users.js
k6 run .\scripts\smoke\products.js
k6 run .\scripts\smoke\carts.js
```

Para smoke tests, `BASE_URL` tem o padrão `https://serverest.dev`. Os testes de carga, stress, spike, endurance, scalability e volume exigem que essa variável seja configurada explicitamente para impedir tráfego acidental contra o host público. Configure a URL e, se necessário, as credenciais de login:

| Variável | Padrão | Usada por |
| --- | --- | --- |
| `BASE_URL` | `https://serverest.dev` | Todos |
| `USER_EMAIL` | vazio (usa usuário temporário) | `login.js` |
| `USER_PASSWORD` | vazio (usa usuário temporário) | `login.js` |

Exemplo no PowerShell:

```powershell
$env:BASE_URL = "https://serverest.dev"
$env:USER_EMAIL = "seu-usuario@exemplo.com"
$env:USER_PASSWORD = "sua-senha"
```

`users.js`, `products.js` e `carts.js` criam seus próprios dados de teste; não é necessário configurar IDs existentes. Os usuários e produtos temporários são removidos durante a execução.

## GitHub Actions

O workflow [API checks](../../.github/workflows/api-checks.yml) é executado em `push`, `pull_request` e sob demanda. Ele valida o contrato fornecido pelo pacote ServeRest fixado no lockfile, carrega os scripts k6 e verifica fixtures com um stub local, incluindo falhas de setup e limpeza. Cada smoke test roda em seu próprio job com uma instância ServeRest isolada e cria seu próprio usuário temporário.

O job `health` externo é executado somente sob demanda. Ele usa `GET /produtos`, pois o ServeRest não documenta um endpoint dedicado de health check. Para executar também os smoke tests no ambiente externo, selecione `external_smoke` ao iniciar manualmente o workflow; a opção fica desativada por padrão.

Para apontar o health check e os smoke tests externos a outro ambiente, configure a variável de repositório `SERVEREST_BASE_URL`. A pipeline não utiliza credenciais persistentes nos smoke tests; localmente, as variáveis de credenciais continuam opcionais.

Os cenários de carga e seu perfil padrão estão documentados em [`scripts/load/README.pt-BR.md`](../load/README.pt-BR.md); os de pico estão em [`scripts/spike/README.pt-BR.md`](../spike/README.pt-BR.md).
