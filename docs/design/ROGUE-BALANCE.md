# Balanceamento do Ultimato — relatório dos bots

> Gerado por `npx tsx scripts/rogue-sim.ts --seeds 200` (ruleset `v3`). Não edite à mão: rode o script de novo.

Perfil da onda (60 s de jogo): 0–10 s ×0,8, 10–22 s ×1, 22–28 s ×1,4 (pico), 28–42 s ×1, 42–50 s ×1,6 (pico), 50–60 s ×1.
Ruleset `v3`: carga `1000 × 1,45^(r−1)`, Tesouro (teto) `300 + 0,35 × rps` + bônus, SLO 99,5 % / p99 300 ms, Integridade 100.
200 sementes por bot (sementes `7919 × i`), 5 bots, mais a mesma rodada sem Bênçãos: 269,7 s no total (idle 3,3 s, greedy 25,0 s, cache-first 27,2 s, textbook 31,6 s, reactive 51,2 s).

## Bots

- `idle`: sela o desenho inicial (Cliente → LB → App ×3 de 2 vCPU → SQL com réplica) todas as rodadas.
- `greedy`: soma uma unidade no nó mais quente (réplica; no SQL, réplica de leitura até 3 e depois shard) enquanto a previsão da onda está Ferida e o custo cabe no Tesouro.
- `cache-first`: põe Cache assim que a runa existe e depois faz o `greedy`.
- `textbook`: (o LB já vem no desenho inicial) tenta Cache → réplicas do SQL → fila → CDN → shards, guarda cada passo que cabe no Tesouro e não piora a previsão, depois `greedy`.
- `reactive` (onda ao vivo, AD-110): monta como o `greedy` e, durante a onda, quando um trecho começa a falhar, reforça o nó que cede 2 s depois e tira o reforço quando o trecho acaba. Só guarda o conserto que baixa o dano e cabe no teto (o custo é a média segundo a segundo).
- Os outros bots não mexem no desenho com a onda rolando: selam e esperam o fim.
- Todos: na Encruzilhada escolhem o "mal menor" pelo dano que teriam jogando a próxima onda do próprio jeito (remontando, e com os consertos no meio no caso do `reactive`); empate → maior perigo; sacam quando até o mal menor quebraria a corrida (o `idle` nunca saca e olha só a prévia da carta). Bênção: a de maior dano evitado, ou pulam se nenhuma evita dano (T27).

## Resultado por bot

| Bot | Vitória | Saque | Quebra | Rodada da quebra (mediana) | Rodada do saque (mediana) | Ondas Limpas | Pontuação média |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `idle` | 0% | 0% | 100% | 4 | — | 50% | 205 |
| `greedy` | 23% | 25% | 52% | 6 | 8 | 67% | 4277 |
| `cache-first` | 27% | 23% | 50% | 6 | 8 | 68% | 4759 |
| `textbook` | 27% | 27% | 47% | 6 | 8 | 66% | 4543 |
| `reactive` | 48% | 20% | 33% | 10 | 8 | 71% | 6779 |

### Rodada em que a corrida termina (todas as causas)

| Bot | R1 | R2 | R3 | R4 | R5 | R6 | R7 | R8 | R9 | R10 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `idle` | 0 | 0 | 0 | 197 | 3 | 0 | 0 | 0 | 0 | 0 |
| `greedy` | 0 | 0 | 0 | 3 | 0 | 68 | 0 | 49 | 0 | 80 |
| `cache-first` | 0 | 0 | 0 | 3 | 0 | 62 | 0 | 41 | 0 | 94 |
| `textbook` | 0 | 0 | 0 | 10 | 0 | 72 | 0 | 42 | 0 | 76 |
| `reactive` | 0 | 0 | 0 | 2 | 0 | 24 | 0 | 36 | 0 | 138 |

## Tesouro (teto de custo)

| Rodada | RPS | Teto sem bônus |
| --- | --- | --- |
| 1 | 1000 | $650 |
| 2 | 1450 | $808 |
| 3 | 2100 | $1035 |
| 4 | 3050 | $1368 |
| 5 | 4400 | $1840 |
| 6 | 6400 | $2540 |
| 7 | 9300 | $3555 |
| 8 | 13500 | $5025 |
| 9 | 19550 | $7143 |
| 10 | 28350 | $10223 |

| Bot | Custo/teto médio | Ondas em que o teto parou o bot | Dano de custo (total) |
| --- | --- | --- | --- |
| `idle` | 78 % | 0% | 0 |
| `greedy` | 87 % | 24% | 0 |
| `cache-first` | 87 % | 23% | 0 |
| `textbook` | 90 % | 29% | 0 |
| `reactive` | 88 % | 28% | 0 |

## Maldições: pick rate e dano previsto ao escolher

Pick rate = escolhida ÷ oferecida (todas as mãos de todos os bots). Dano = dano marginal da maldição na previsão da onda seguinte, no momento da escolha.

| Maldição | Oferecida | Escolhida | Pick rate | Dano médio | Dano máx. no grau I (`textbook`) |
| --- | --- | --- | --- | --- | --- |
| `az_outage` | 85 | 19 | 22% | 2,8 | 5 |
| `bad_peering` | 507 | 135 | 27% | 0,7 | 0 |
| `bot_swarm` | 322 | 29 | 9% | 20,1 | 54 |
| `cache_node_loss` | 9 | 7 | 78% | 4,6 | 5 |
| `cache_stampede` | 19 | 12 | 63% | 0,0 | 0 |
| `cdn_purge` | 2 | 1 | 50% | 0,0 | 0 |
| `cfo_audit` | 657 | 415 | 63% | 0,0 | 0 |
| `crash_compute` | 627 | 215 | 34% | 15,3 | 42 |
| `disk_corruption` | 445 | 33 | 7% | 4,3 | 0 |
| `eviction_storm` | 26 | 16 | 62% | 1,0 | 5 |
| `flaky_link` | 580 | 27 | 5% | 5,4 | 7 |
| `healthcheck_off` | 451 | 39 | 9% | 2,9 | 8 |
| `hot_key` | 197 | 14 | 7% | 0,0 | 0 |
| `iops_ceiling` | 194 | 29 | 15% | 16,4 | 22 |
| `latency_slo` | 681 | 459 | 67% | 0,0 | 0 |
| `memory_leak` | 521 | 199 | 38% | 25,1 | 54 |
| `missing_index` | 575 | 45 | 8% | 44,3 | 54 |
| `noisy_neighbor` | 700 | 372 | 53% | 25,8 | 34 |
| `primary_failover` | 207 | 32 | 15% | 1,4 | 0 |
| `replica_lag` | 407 | 84 | 21% | 4,9 | 6 |
| `sla_contract` | 179 | 108 | 60% | 1,4 | 12 |
| `traffic_surge` | 478 | 71 | 15% | 22,1 | 44 |
| `vendor_freeze` | 16 | 11 | 69% | 0,0 | 0 |
| `write_burst` | 354 | 72 | 20% | 5,6 | 20 |
| `zombie_instance` | 515 | 285 | 55% | 7,6 | 28 |

## Bênçãos (T27)

| Bênção | Oferecida | Escolhida | Pick rate |
| --- | --- | --- | --- |
| `accepted_answer` | 225 | 0 | 0% |
| `autoscaling` | 221 | 0 | 0% |
| `calm_oncall` | 248 | 0 | 0% |
| `canary` | 52 | 16 | 31% |
| `cloud_credits` | 1 | 0 | 0% |
| `coffee` | 509 | 221 | 43% |
| `feature_flag` | 654 | 432 | 66% |
| `friday_freeze` | 494 | 0 | 0% |
| `pair_programming` | 31 | 8 | 26% |
| `postmortem` | 32 | 17 | 53% |
| `pre_scale` | 386 | 190 | 49% |
| `right_index` | 161 | 47 | 29% |
| `rollback` | 272 | 0 | 0% |
| `rubber_duck` | 451 | 0 | 0% |
| `runbook` | 48 | 8 | 17% |
| `spot_instances` | 490 | 0 | 0% |
| `staff_oncall` | 65 | 40 | 62% |
| `warm_cache` | 10 | 1 | 10% |

| Bot | Rodada final média com Bênçãos | Sem Bênçãos (sempre pula) | Pulos com Bênçãos |
| --- | --- | --- | --- |
| `idle` | 4,01 | 4,00 | 11 |
| `greedy` | 8,06 | 7,88 | 107 |
| `cache-first` | 8,26 | 8,06 | 100 |
| `textbook` | 7,84 | 7,70 | 104 |
| `reactive` | 9,10 | 9,00 | 148 |

## Metas do design §7.2

| Meta | Medido | Situação |
| --- | --- | --- |
| `idle` quebra até a rodada 5 em todas as sementes | 200/200 terminam até a R5 (100% quebradas) | cumpre |
| `greedy` (sem conserto no meio) vence 20–25 % | 23% vencem; 65% passam da R6 | cumpre |
| `reactive` (conserta no meio) vence mais que o `greedy` | 48% contra 23% | cumpre |
| `textbook` vence numa fração pequena, só com males menores | 27% vencem; sempre o mal menor: sim | cumpre |
| Nenhuma maldição isolada > 40 de dano no `textbook` grau I | máximo 54 | **não cumpre** |

## Leitura

- Com o Tesouro do `v3` o teto para o `greedy` em 24 % das ondas e ele vence 23% das corridas só somando réplicas antes da onda. O `reactive` monta igual e conserta no meio em 35 % das ondas (média de 2,9 mudanças por onda consertada): vence 48%. A diferença vem dos picos (×1,4 e ×1,6) e dos golpes: quem reforça só durante o pico paga a média, quem reforça antes paga o pico a onda inteira e bate no teto.
- Antes da onda ao vivo (ruleset `v2`, sem perfil de carga) o `greedy` vencia 24 %. Com os picos e sem consertar no meio ele caiu para 7 % com picos de ×1,2/×1,3 e a escolha pela prévia da carta; a escolha passou a olhar a onda jogada do jeito do bot e os picos subiram para ×1,4/×1,6 até o `greedy` voltar para a faixa de 20–25 %. `SIM_PEAKS=1.35,1.5` e `SIM_CAP=300,0.3` testam outros números só em memória.
- Os bônus de Tesouro ficaram como estavam: a recompensa "Tesouro: +$X" é fixa por perigo e rodada e os Créditos de nuvem multiplicam o teto (×1,12), e nenhuma linha deste relatório aponta excesso (dano de custo 0, `greedy` perto do alvo). Se o Tesouro ganho começar a anular o teto, o ajuste previsto é ×0,7 na recompensa.
- Bênçãos sem efeito na previsão da onda (as de Integridade, runa, Encruzilhada e carga de Rollback) aparecem com 0 % porque o bot só escolhe pelo dano evitado previsto; isso é limite do bot, não prova de Bênção fraca.
- O `cache-first` quase não difere do `greedy` porque a runa de Cache depende da recompensa da carta, e os bots escolhem pelo mal menor, não pela recompensa.

Decisão do usuário (sessão 11): teto 300 + 0,35×rps. Sessão 13 (AD-110): onda ao vivo com perfil de carga, ruleset `v3`.
