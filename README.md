# performance-k6

## Cenários e organização

- [Smoke](scripts/smoke/README.md): verificações funcionais básicas.
- [Load](scripts/load/README.md), [spike](scripts/spike/README.md) e [stress](scripts/stress/README.md): diferentes perfis de carga.
- [Endurance](scripts/endurance/README.md), [scalability](scripts/scalability/README.md) e [volume](scripts/volume/README.md): duração, escalabilidade e volume de dados.
- [Concorrência de estoque](scripts/stress/RACE-README.md): disputa pelo mesmo produto.
- [Avaliação do ServeRest](docs/avaliacao-upstream.md): evidências e requisitos observados no upstream.

Os cenários ficam em `scripts/<tipo>/`; código compartilhado, em [`scripts/lib/`](scripts/lib/), e verificações locais, em [`scripts/checks/`](scripts/checks/).

## Fast validation

Before pushing changes, run the same validation checks used by the workflow:

```powershell
npm ci --ignore-scripts
npm run check
```

The checks require Node.js 22+ and k6 on `PATH`. After dependency installation, `npm run validate` reads the contract shipped with the locked ServeRest package without network access and discovers scenario scripts under `scripts/` automatically. `npm run validate:fixtures` uses a local stub, including injected setup and cleanup failures; it does not call the public API. `npm run check` runs both.

The GitHub Actions workflow runs each smoke test against its own isolated local ServeRest instance, with temporary users and no configured credentials. External health is checked only when the workflow is manually dispatched; external smoke tests require the explicit `external_smoke` input. See [`scripts/smoke/README.md`](scripts/smoke/README.md).

Load, spike, stress, endurance, scalability, and volume tests require `BASE_URL` to be set explicitly, to avoid accidentally generating traffic against the public default. They are not run automatically in CI. Check each category's README before running them.

Shared configuration, response checks, fixture lifecycle, and k6 profiles are separated into modules under [`scripts/lib/`](scripts/lib/); [`scripts/common.js`](scripts/common.js) re-exports them for the scenario scripts.

Performance requests carry `phase=setup`, `phase=workload`, or `phase=teardown` tags and descriptive request names. The original global thresholds remain in place; the workload HTTP error rate must also be below 5% independently. Failures are not retried automatically.

## Arquivos locais

`scripts/course/`, `logs/` e `serverest.json` são ignorados pelo Git e não são necessários para as verificações. A fonte do contrato usada pela validação é o pacote ServeRest fixado em `package-lock.json`; o arquivo local `serverest.json`, quando presente, pode estar desatualizado.
