# Relatório final do plano mestre

## Underground Workshop 2.0

O [PR #6](https://github.com/rafaelvalquer/Drag_Physics_Sandbox_2D/pull/6) entrou na `main` no commit `101a1d6`, após a aprovação visual e a passagem dos testes locais e dos quatro workflows do GitHub. Campanha e Online usam a mesma oficina, com categorias à esquerda, famílias horizontais, carrossel, visualização do carro, detalhes e comparador com ganhos e perdas. As medidas partem do build resolvido. O slider continua disponível para inspecionar a mudança visual.

A [auditoria inicial](initial-audit.md) registra as falhas herdadas de layout e automação. O catálogo recolhido deixou de ocupar espaço no layout e os testes passaram a acessar os controles de pista e nitro pelo fluxo real. A suíte local aprovou 1.375 testes, 76 cenários E2E gerais e dois cenários E2E Online. A verificação de catálogo percorreu os 25 carros em navegador. Os testes de integração passaram pelos fluxos atômicos de compra, estoque, instalação, restauração e corrida.

- [Capturas da oficina](../workshop/underground/captures/) e [do comparador](../workshop/underground/comparator/)
- [Medições de seleção, cadência e memória](../workshop/underground/performance.md)

## Preparação mecânica

O [PR #8](https://github.com/rafaelvalquer/Drag_Physics_Sandbox_2D/pull/8) entrou na `main` no commit `2e7b64c`. A auditoria verificou 25 carros, 27 rivais, 2.794 combinações compatíveis com ganho, 821 séries e 2.463 comparações adjacentes aprovadas. As 25 árvores PP somam 583 nós alcançáveis. Na auditoria inicial, 12 mapas de conversão eram medidos sem o kit obrigatório. Agora os três estágios são comparados sobre o mesmo kit Stage 3 no Astra, Civic Si, 350Z e 370Z. A exigência do kit continua valendo na instalação. As medições passaram a incluir 201 m e 1 km junto dos 402 m e dos intervalos de aceleração.

Cada novo snapshot de corrida guarda as versões de catálogo, simulação, resolver, árvore PP e perfil acústico, além da configuração resolvida do carro. O registro permanece vinculado à montagem da largada depois de o jogador alterar o carro. Os snapshots existentes continuam legíveis com a configuração que já armazenavam. Os saves antigos continuam aproveitando a migração de IDs legados. A execução da rota econômica reproduziu os resultados da `main` anterior à oficina, incluindo os três capítulos, 27 vitórias principais e 146 provas livres.

A validação local aprovou 1.379 testes, 76 cenários em navegador e dois cenários Online. Uma execução do GitHub atingiu o limite de tempo do primeiro grupo de navegador após 23 testes aprovados. O workflow passou a distribuir os 76 testes em cinco grupos, com um worker por grupo e os mesmos critérios. Os quatro workflows do PR passaram na execução com essa divisão. [Campanha, Sandbox e áudio](https://github.com/rafaelvalquer/Drag_Physics_Sandbox_2D/actions/runs/49360530973), [oficina](https://github.com/rafaelvalquer/Drag_Physics_Sandbox_2D/actions/runs/49360530863), [multiplayer](https://github.com/rafaelvalquer/Drag_Physics_Sandbox_2D/actions/runs/49360531028), [eventos livres](https://github.com/rafaelvalquer/Drag_Physics_Sandbox_2D/actions/runs/49360531187).

- [Matriz de cobertura](../workshop/parts-coverage.md) e [ganhos individuais com os dados da física](../workshop/parts-coverage.json)
- [Categorias e estágios](../workshop/parts-stage.md)
- [Árvores de preparação](../workshop/parts-preparation-trees.md) e [compatibilidade de transmissão e diferenciais](../workshop/parts-transmission-compatibility.md)
- [Rota de economia](../workshop/parts-economy.md) e [verificações de regressão](../workshop/validation.md)

## Turbo Acoustics 2.1

O rotor híbrido D aprovado já está na `main`. O [PR #9](https://github.com/rafaelvalquer/Drag_Physics_Sandbox_2D/pull/9) documenta a reprodução do diagnóstico a 48 kHz, dos níveis de comparação e dos relatórios espectrais em qualidade alta e baixa a 48, 44,1 e 32 kHz. A matriz identifica 164 montagens aceitas e seus perfis de hardware. As 624 renderizações físicas do laboratório ficaram sem saturação e sem amostras não finitas no canal de turbo. Os ensaios por camada e de duas vozes passaram, assim como os 39 testes focados que cobrem física, demais canais, perfis, rotor e interpolação dos snapshots Online. Os WAVs de homologação continuam disponíveis como referência para o modelo D.

O grupo com as campanhas longas atingiu o limite de tempo do runner no PR #9, após 11 testes aprovados. Para separar esses cenários, a matriz final divide a suíte em oito grupos de nove ou dez testes. A enumeração conferiu os 76 cenários exatamente uma vez, com o mesmo limite de tempo e os mesmos critérios por cenário.

- [Revalidação, metodologia e medições de CPU](../audio-turbo/v21/regression.md)
- [Matriz acústica](../audio-turbo/v21/perfis.json), [leituras espectrais e faixas A/B/C/D](../audio-turbo/v21/README.md)

## Limites observados

- Os ensaios físicos usam um piloto avançado e uma pista de referência. Os campos de velocidade e distância ficam vazios quando a marca não é atingida em 45 s. Ganhos de capacidade, temperatura e dirigibilidade aparecem nas medidas físicas mesmo quando a potência máxima ou o tempo na pista variam pouco.
- A tração integral representa o acoplamento central e a partilha de torque. Diferenciais laterais dianteiro e traseiro ficam fora do modelo 2D atual.
- As medições de seleção da oficina e de renderização do áudio foram feitas na máquina de desenvolvimento. A validação de duas sessões Online usa um banco e um provedor OAuth de teste. A latência de uma sessão pública depende do navegador, da conexão e do servidor.
