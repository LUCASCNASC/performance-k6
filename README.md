# performance-k6

## Fast validation

Before pushing changes, run the same validation checks used by the workflow:

```powershell
npm ci --ignore-scripts
node .\scripts\checks\validate.mjs
node .\scripts\checks\validate-fixtures.mjs
```

The checks require Node.js 22+ and k6 on `PATH`. After dependency installation, validation reads the contract shipped with the locked ServeRest package without network access and asks k6 to load every script. Fixture checks use a local stub, including injected setup and cleanup failures; they do not call the public API.

The GitHub Actions workflow runs each smoke test against its own isolated local ServeRest instance, with temporary users and no configured credentials. External health is checked only when the workflow is manually dispatched; external smoke tests require the explicit `external_smoke` input. See [`scripts/smoke/README.md`](scripts/smoke/README.md).

Load, spike, stress, endurance, scalability, and volume tests require `BASE_URL` to be set explicitly, to avoid accidentally generating traffic against the public default. They are not run automatically in CI. Check each category's README before running them.

Shared configuration, response checks, fixture lifecycle, and k6 profiles are separated into modules under [`scripts/lib/`](scripts/lib/); [`scripts/common.js`](scripts/common.js) re-exports them for the scenario scripts.

Performance requests carry `phase=setup`, `phase=workload`, or `phase=teardown` tags and descriptive request names. The original global thresholds remain in place; the workload HTTP error rate must also be below 5% independently. Failures are not retried automatically.
