# Validação da expansão da oficina

| Verificação | Resultado |
|---|---|
| Cobertura por veículo | 25 carros, 27 rivais e três níveis em cada categoria aplicável |
| Ganho por peça | 2.794 combinações compatíveis com ganho no contexto medido |
| Progressão entre níveis | 821 séries e 2.463 comparações adjacentes aprovadas |
| Árvores Online | 583 nós alcançáveis, custos PP inteiros e peças compatíveis desbloqueadas uma vez por árvore |
| Progressão e economia | 27 vitórias da história, 146 corridas livres e os três capítulos concluídos na rota simulada |

Os resultados por veículo e por montagem estão na [matriz de cobertura](parts-coverage.md), nos [ganhos por peça com os dados dos builds](parts-coverage.json), no [relatório de estágios](parts-stage.md) e no [relatório de economia](parts-economy.md). A [calibração](calibration.md) descreve as hipóteses físicas e as medidas usadas. As [árvores PP](parts-preparation-trees.md), a [compatibilidade da transmissão](parts-transmission-compatibility.md) e o [inventário por nó e por slot](parts-architecture.json) identificam custos, dependências e alternativas por carro.

## Revisão das medições

A linha de base histórica listava 830 séries. A rodada atual reflete a retirada já integrada de 13 séries genéricas de ECU de fábrica e a inclusão de quatro séries de mapas para motores convertidos. Os identificadores genéricos dos saves antigos são migrados para os mapas da família do motor.

Na pré-auditoria, os mapas do Astra, Civic Si, 350Z e 370Z apareciam bloqueados porque o ensaio não instalava o kit exigido pelo resolver. A auditoria mede os estágios 1, 2 e 3 dos mapas sobre o mesmo kit Stage 3 e o mesmo conjunto de apoio. O teste automatizado também confirma que a montagem sem kit continua inválida. Os parâmetros físicos e os requisitos de instalação são os mesmos da oficina.

As medições estendidas registram 0–100 km/h, 100–200 km/h, 201,168 m, 402,336 m e 1 km. Os tempos partem da primeira movimentação e usam a mesma pista e o mesmo piloto para os dois builds de cada par. A alteração acrescenta parciais ao ensaio e preserva os critérios de ganho usados nas auditorias anteriores.

## Regressões verificadas

- Os saves antigos mantêm IDs e peças. Os veículos dos capítulos Liga e Elite usam o resolver moderno ao serem adquiridos e ao abrir saves anteriores.
- O teste E2E da oficina percorre catálogo, estados bloqueados, compra e substituição do Stage 1 ao Stage 3, débito único, reinstalação original, saldo e estoque persistidos. O cenário móvel verifica o acesso às categorias em uma coluna.
- No Lexus IS 350, o kickdown passa a reconhecer a aplicação gradual do acelerador. A relação final genérica e a suspensão traseira legada foram comparadas com os mesmos pneus esportivos nos dois builds. Os resultados com pneus originais estão no [relatório da transmissão](modern-driveline.md).
- Os testes de áudio verificam as configurações de fábrica e a síntese procedural dos carros preparados. A expansão preserva as configurações acústicas por veículo e usa os novos parâmetros de admissão, escape, turbo e rotação.
- Um teste de integração confere as versões de catálogo, simulação, resolver, árvore PP e perfil sonoro no snapshot da corrida. A inspeção após restaurar o carro confirma que o snapshot mantém a revisão e o turbo usados na largada.

## Limites das medições

O intervalo de 100–200 km/h e as parciais de distância ficam vazios quando o carro não atinge a marca em 45 segundos simulados. Peças de suporte podem melhorar temperatura, fluxo ou capacidade mesmo quando o tempo aumenta ligeiramente na referência.

A rota de economia usa a física das corridas e o controlador da campanha em memória. Ela demonstra que os três capítulos são alcançáveis com as compras e recompensas do quadro de eventos livres persistente. As 146 provas livres refletem essa estratégia de compra e esse piloto. A execução não estima o mínimo de corridas necessário para terminar.

## Reprodução

```powershell
node --import tsx scripts/parts-coverage-report.ts docs/workshop --extended --fail
node --import tsx scripts/parts-stage-report.ts --out=docs/workshop --extended --fail
node --import tsx scripts/parts-gain-report.ts --fail
node --import tsx scripts/parts-economy-report.ts docs/workshop --fail
node --import tsx scripts/parts-architecture-report.ts docs/workshop
```
