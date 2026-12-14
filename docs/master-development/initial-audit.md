# Auditoria inicial do plano mestre

## Base e entregas do GitHub

A `main` remota está em `7965843605a81ffe18ccfc88c0ee222a4c7b4057`, o commit que registra a aprovação do rotor híbrido D. O acervo de trabalho local mantém protótipos da oficina fora do Git.

| Entrega | Branch | Commit | Estado inicial |
| --- | --- | --- | --- |
| [PR #4](https://github.com/rafaelvalquer/Drag_Physics_Sandbox_2D/pull/4) | `feature/career-complete-parts-upgrades` | `9ba862a` | Integrado à main |
| [PR #5](https://github.com/rafaelvalquer/Drag_Physics_Sandbox_2D/pull/5) | `feature/online-multiplayer-progression` | `e406d77` | Integrado à main |
| [PR #6](https://github.com/rafaelvalquer/Drag_Physics_Sandbox_2D/pull/6) | `feature/unified-underground-workshop` | `f17b5ba` | Aberto para main |
| [PR #7](https://github.com/rafaelvalquer/Drag_Physics_Sandbox_2D/pull/7) | `codex/workshop-performance-comparator` | `2809391` | Aberto para a branch do PR #6 |
| Turbo Acoustics 2.1 | `feature/turbo-acoustics-v2` | `7965843` | Integra a main |

Outras branches remotas observadas são `feat/reformulacao-grafica`, `feature/p1-brazilian-cars-sandbox-audio`, `feature/procedural-free-events`, `feature/workshop-premium-expansion` e `fix/sandbox-all-cars-selector`. O plano usa os commits dos PRs acima como referência para evitar duplicação.

## Validação e defeitos do PR #6

O [workflow P1](https://github.com/rafaelvalquer/Drag_Physics_Sandbox_2D/actions/runs/46084196675) aprovou a validação geral, as quatro combinações acústicas de qualidade e frequência e o shard 3. Os logs dos shards 1 e 2 identificaram três falhas.

| Job | Teste | Evidência |
| --- | --- | --- |
| [Shard 1](https://github.com/rafaelvalquer/Drag_Physics_Sandbox_2D/actions/runs/46084196675/job/140789833981) | `career-screens-3.spec.ts`, fluxo de dinamômetro até encerramento | A captura da oficina encontrou seis controles cortados no teste de responsividade |
| [Shard 2](https://github.com/rafaelvalquer/Drag_Physics_Sandbox_2D/actions/runs/46084196675/job/140789833966) | `features.spec.ts`, condições da pista | O seletor de expansíveis encontrou tanto as condições da pista quanto o laboratório A/B/C/D |
| [Shard 2](https://github.com/rafaelvalquer/Drag_Physics_Sandbox_2D/actions/runs/46084196675/job/140789833966) | `nitrous.spec.ts`, ajuste pelo Dyno Lab | O teste procura a indicação de nitro antes de abrir o painel de detalhes da oficina compartilhada |

Também passaram a [validação da oficina](https://github.com/rafaelvalquer/Drag_Physics_Sandbox_2D/actions/runs/46084196642), a [validação multiplayer](https://github.com/rafaelvalquer/Drag_Physics_Sandbox_2D/actions/runs/46084196666) e a [validação de eventos livres](https://github.com/rafaelvalquer/Drag_Physics_Sandbox_2D/actions/runs/46084196701).

## Implementação existente e dependências

- **Oficina.** O PR #6 usa componentes compartilhados com adaptadores de Campanha e Online. Há prévia 2D, detalhes, carrossel, persistência local e compra atômica no servidor. O PR #7 já contém a classificação semântica, os deltas, as estimativas e as capturas de comparação. A frente 1 precisa incorporar essa implementação no PR #6, resolver os três cenários reprovados e validar as capturas.
- **Mecânica.** A linha de base registra 25 carros, 27 rivais, 830 séries e 2.490 comparações adjacentes aprovadas. Reexecutar os quatro relatórios é necessário para identificar lacunas atuais por veículo, medir ganho de peças de suporte e verificar árvore de PP, transmissão e diferencial. A branch de correções começa após integrar a oficina. [Validação](../workshop/validation.md) · [Cobertura](../workshop/parts-coverage.md) · [Estágios](../workshop/parts-stage.md) · [Economia](../workshop/parts-economy.md)
- **Acústica.** A main já contém perfis por hardware, rotor híbrido D aprovado, ressonâncias e cobertura de conversões e biturbo. A frente 3 precisa conferir a cobertura contra a mecânica consolidada, repetir os relatórios espectrais nas três frequências e validar o custo por qualidade e a integração dos modos. Os artefatos existentes servem de comparação para detectar regressões. [Arquitetura](../audio-turbo/README.md) · [Matriz acústica](../audio-turbo/coverage-matrix.md) · [Turbo Acoustics 2.1](../audio-turbo/v21/README.md)

A sequência de integração é oficina, mecânica e acústica. O resolver alimenta a simulação, o dinamômetro, a prévia e o perfil acústico. A integração em main depende da revisão e da aprovação previstas no plano.

O servidor registra as versões do catálogo e da simulação em cada partida, além de preservar a configuração resolvida, a revisão e o hash do projeto nos snapshots individuais. As versões do resolver e da árvore já existem na garagem. O snapshot individual atual não explicita essas duas versões nem a versão dos perfis acústicos. Essa lacuna pertence à auditoria de integração das frentes seguintes.
