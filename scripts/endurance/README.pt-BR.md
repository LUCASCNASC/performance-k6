# Endurance tests do ServeRest

[English](README.md) | **Português**

Os cenários demonstram uma carga estável e prolongada sobre autenticação ou consultas de usuários, produtos e carrinhos. Para evitar uma execução longa ou excessiva por padrão, o perfil é somente uma demonstração: mantém 5 VUs por 1 minuto, além de 10 segundos para subida e 10 segundos para encerramento (80 segundos no total).

Cada script cria uma fixture antes da carga e a remove ao final. Os testes não dependem de dados preexistentes, que podem ser apagados diariamente. Defina `BASE_URL` explicitamente para o ambiente autorizado antes de executar:

## Executar

Na raiz do repositório:

```powershell
$env:BASE_URL = "http://localhost:3000"
k6 run .\scripts\endurance\login.js
k6 run .\scripts\endurance\users.js
k6 run .\scripts\endurance\products.js
k6 run .\scripts\endurance\carts.js
```

O perfil tem thresholds de 100% de checks bem-sucedidos e menos de 5% de requisições HTTP com erro. Esses limites são critérios da demonstração, não um SLA do ServeRest.

Endurance tests podem manter carga por longos períodos. O perfil completo não é executado automaticamente na pipeline; a validação executa uma iteração reduzida do cenário de produtos contra um stub local. Este perfil curto é apenas uma representação didática; aumente duração ou VUs somente em um ambiente autorizado e preparado.
