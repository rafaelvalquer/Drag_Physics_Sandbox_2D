# Revalidação do Turbo Acoustics 2.1

O rotor híbrido (D) aprovado continua como modelo do jogo. A regeneração reproduziu a tabela de níveis, a matriz de 164 combinações, o diagnóstico a 48 kHz e os resultados espectrais nas três taxas, incluindo pressão e rotação física. Os tempos de CPU variam a cada execução. Os [WAVs A/B/C/D já homologados](README.md#comparação-para-homologação) permanecem como referência.

## Condução física e assinatura de hardware

O laboratório comparou A, B, C e D com a mesma sequência de acelerador, trocas e alívio em 26 montagens de referência por combinação de taxa e qualidade. A tabela cobre o canal de turbo isolado. O pico usa escala linear de amplitude, com saturação em 1.

| Taxa | Qualidade | Renderizações A/B/C/D | Pico máximo em D | Clipping | Amostras não finitas |
| --- | --- | ---: | ---: | ---: | ---: |
| 48 kHz | Alta | 104 | 0,10493 | 0 | 0 |
| 48 kHz | Baixa | 104 | 0,09319 | 0 | 0 |
| 44,1 kHz | Alta | 104 | 0,10064 | 0 | 0 |
| 44,1 kHz | Baixa | 104 | 0,09385 | 0 | 0 |
| 32 kHz | Alta | 104 | 0,09369 | 0 | 0 |
| 32 kHz | Baixa | 104 | 0,08125 | 0 | 0 |

A matriz inclui turbos de fábrica, clássicos preparados, conversões e biturbos. Os Vetra RS e Orion XR são referências do Sandbox. O Lexus IS 350 continua aspirado no catálogo atual. A [matriz por veículo](../coverage-matrix.md) e o [inventário de variantes](perfis.json) registram o perfil base, a arquitetura e os modificadores de hardware. A seleção do perfil parte do build resolvido na Campanha, no Sandbox e no Online.

Os relatórios de [48 kHz](report-48000.json), [44,1 kHz](report-44100.json) e [32 kHz](report-32000.json) medem 29 montagens em cada qualidade. Trazem RMS, centroide, relação tonal/ruído, energia por faixa, níveis de comparação e resultados de largada, carga plena, alívio e carga parcial. O [diagnóstico de ordens](diagnostico-48000.json) separa 1X, 2X, 3X, BPF, whoosh e ressonâncias no Gol, no BMW 320i e no GT-R.

## Custo do rotor e das camadas

O [ensaio de camadas](regression/layers-48000.json) amostra uma chamada a cada 64, em 42 renderizações a 48 kHz. Inclui regime estável, spool, troca, alívio, biturbo, marcha lenta e motor desligado. O canal de turbo coincidiu amostra por amostra com a saída sem instrumentação. As faixas abaixo são os menores e maiores p95 por cenário e incluem o custo do relógio.

| Camada | Alta (ns) | Baixa (ns) |
| --- | ---: | ---: |
| Rotor primário | 100–600 | 100–600 |
| Segundo rotor | 200–300 | 100–300 |
| Whoosh | 200–400 | 200–300 |
| Blow-off | 100–400 | 100–400 |
| Flutter | 100–300 | 100–300 |
| Wastegate | 100–300 | 100–200 |
| Dutos | 200–400 | 200–400 |

O [ensaio de duas vozes](regression/pair-48000.json) reproduz os sete canais do BMW 320i e do GT-R em blocos de 400 amostras, com telemetria da física gravada uma vez por carro e reaproveitada para B e D. Os valores são medianas de três repetições após aquecimento, em milissegundos de CPU por segundo de áudio.

| Qualidade | B | D |
| --- | ---: | ---: |
| Alta | 340,9 | 353,1 |
| Baixa | 207,3 | 201,6 |

As faixas dessa execução se sobrepõem em ambas as qualidades. Uma repetição durante a suíte de testes registrou 327,3 e 363,5 ms/s em alta, e 304,6 e 310,0 ms/s em baixa, para B e D respectivamente. Os sete canais passaram pela checagem de amostras finitas, e o pico do canal de turbo ficou abaixo de 0,039. O ensaio usa Node.js na máquina de desenvolvimento. O teste de snapshots Online cobre separadamente a interpolação do fluxo de blow-off com a telemetria de rede.

## Reprodução

```powershell
node --import tsx scripts/audio-turbo-lab.ts --all --scenario=physics --rate=48000 --quality=high --json=dist-assets/turbo-lab.json
node --import tsx scripts/audio-turbo-report.ts --no-wav --out=dist-assets/turbo-report
node --import tsx scripts/audio-turbo-layer-benchmark.ts
node --import tsx scripts/audio-turbo-pair-benchmark.ts
npx vitest run tests/unit/audio
```

Para a matriz do laboratório, execute nas qualidades `high` e `low` a 48, 44,1 e 32 kHz. Use `--write-levels` numa cópia isolada quando a intenção for comparar a tabela gerada com a tabela publicada. Os testes de regressão verificam as assinaturas da física e dos demais canais, a identidade dos perfis, o rotor, as válvulas, o flutter, a wastegate e o comportamento Online.
