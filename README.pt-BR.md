# performance-k6

[English](README.md) | **Português**

## Cenários e organização

- [Smoke](scripts/smoke/README.md): verificações funcionais básicas.
- [Load](scripts/load/README.md), [spike](scripts/spike/README.md) e [stress](scripts/stress/README.md): diferentes perfis de carga.
- [Endurance](scripts/endurance/README.md), [scalability](scripts/scalability/README.md) e [volume](scripts/volume/README.md): duração, escalabilidade e volume de dados.
- [Concorrência de estoque](scripts/stress/RACE-README.md): disputa pelo mesmo produto.
- [Avaliação do ServeRest](docs/avaliacao-upstream.md): evidências e requisitos observados no upstream.

Os cenários ficam em `scripts/<tipo>/`; código compartilhado, em [`scripts/lib/`](scripts/lib/), e verificações locais, em [`scripts/checks/`](scripts/checks/).

## Validação rápida 

Antes de enviar alterações, execute as mesmas verificações usadas pelo workflow:

```powershell
npm ci --ignore-scripts
npm run check
```

As verificações exigem Node.js 22+ e k6 no `PATH`. Após a instalação das dependências, `npm run validate` lê sem acesso à rede o contrato incluído no pacote ServeRest fixado e descobre automaticamente os cenários em `scripts/`. `npm run validate:fixtures` usa um stub local, incluindo falhas simuladas de setup e limpeza, sem acessar a API pública. `npm run check` executa ambos.

O GitHub Actions executa cada smoke test em uma instância ServeRest local isolada, com usuários temporários e sem credenciais configuradas. A disponibilidade externa é verificada apenas em execução manual; smoke tests externos exigem a opção `external_smoke`. Consulte [`scripts/smoke/README.pt-BR.md`](scripts/smoke/README.pt-BR.md).

Testes de load, spike, stress, endurance, scalability e volume exigem `BASE_URL` explícita para evitar tráfego acidental ao serviço público. Seus perfis completos não são executados automaticamente na CI; a validação executa iterações reduzidas de alguns cenários contra um stub local. Consulte o README de cada categoria antes de executá-los.

Configuração, verificações de resposta, ciclo de vida de fixtures e perfis k6 são separados em módulos em [`scripts/lib/`](scripts/lib/); [`scripts/common.js`](scripts/common.js) os reexporta para os cenários.

As requisições de performance usam tags `phase=setup`, `phase=workload` ou `phase=teardown` e nomes descritivos. Os thresholds globais permanecem; a taxa de erros HTTP da carga também deve ser inferior a 5% separadamente. Falhas não são repetidas automaticamente.

## Arquivos locais

`scripts/course/`, `logs/` e `serverest.json` são ignorados pelo Git e não são necessários para as verificações. A fonte do contrato usada pela validação é o pacote ServeRest fixado em `package-lock.json`; o arquivo local `serverest.json`, quando presente, pode estar desatualizado.
