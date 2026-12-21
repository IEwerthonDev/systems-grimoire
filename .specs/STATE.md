# Systems Grimoire — estado

- Produção: https://systems-grimoire.vercel.app (push em `main` publica; sem branches de feature).
- Jogo: 5 missões da trilha (F1 → D1, chefe na D1), Laboratório, Entrevista e Ultimato (atrás de `VITE_ULTIMATUM_ENABLED`); link curto com notas e prévia.
- Gate: `npm run gate` (eslint + typecheck + test); CI roda o mesmo, o bundle de produção e o orçamento de JS da landing.
- Funções da Vercel: 8 de 12 (auth, cron, judge, mentor, progress, rogue, sessions, share).
- `main` com a AD-172 (14/12/2026): limpeza visual do inventário de poluição (AD-170), cartão compacto na horda (AD-171) e sons temáticos sintetizados com volume nas Configurações (AD-172). Antes, AD-169: juiz e mentor de IA sem marca real (AD-166), desequilíbrio do Game Server ao escalar no canvas, nota ao clicar numa peça, prévia do link com desenho pequeno maior. Antes, AD-165: runa Game Server só no Laboratório (servidor com estado: tick, partida presa a uma réplica, LB Por sessão, queda leva as partidas), motivo da sala de espera ensina que espera acima de 30 s vira falha, textos sem marca real (lista única em `libs/shared/src/i18n/real-brands.ts`).
- Orçamento da landing: entrada 15,1 KB de 35 KB gzip (AD-160: o motor do palco é import dinâmico; AD-185: a demo também).
- AD-173 a AD-175 (14/12/2026): importar YAML de compose ou manifestos no Laboratório (parser próprio, chunk sob demanda) e vídeo vertical 9:16 do desenho para postar.
- AD-176 a AD-179 (14/12/2026): entrevistador ao vivo (perguntas do motor no momento certo, nota de comunicação por regras ou IA ±15, resposta falada) e duelo assíncrono por link (placar recalculado no servidor, `/duelo/<slug>`).
- AD-180 a AD-184 (15/12/2026): Quadro sem salto de layout, duelo com uma resposta por navegador e sem cópia do desafiante, prévia PNG do duelo, "Minha IA" no entrevistador e sons medidos no Chromium; som ambiente opcional (na AD-172) e aviso de vídeo sem MediaRecorder no WebKit (na AD-175).
- AD-185 e AD-186 (16/12/2026): demo jogável na landing (horda derruba o App Server, + réplica conserta, aguenta) com CTA para o tutorial guiado da F1 levando o recado da demo.
- AD-187 a AD-189 (16/12/2026): sair do canvas desmonta a sessão (horda, efeitos, sons e timers param, também indo para a landing), varredura de vazamentos por troca de tela com e2e de passeio, e o tutorial da F1 + "O que é isso?" no Inspetor explicando runa, seta, números, barras, gargalo, horda, estrelas e nota.
- AD-190 e AD-191 (21/12/2026): nada que ensina some por tempo (cartões do tutorial, recados, "Runa nova!", chefe e Ultimato ficam até "Entendi"/×/Esc, "Ver dica de novo" na meta atual; toasts em 5 s + 60 ms/caractere) e "Pedir uma dica ao Mentor" na meta atual, com oferta discreta quando empaca e a IA só sob pedido.
- Última decisão: AD-191. Próxima: AD-192.

Resumo das ADs 146 a 191 (texto completo e testes no [ADS.md](ADS.md)):
- AD-146 — Rate Limiter global com `overflow: 'wait'` é sala de espera: aceita tudo, deixa passar o limite, o resto espera em fila (sem 429).
- AD-147 — Fila entrega no ritmo de quem consome; excesso vira lag (`QUEUE_LAG`), consumidor fica `warn` no limite.
- AD-148 — Botão da paleta no topo (landing, Quadro, corrida do Ultimato, Termos/Privacidade/Status/404/Runas); a landing segue a paleta.
- AD-149 — Health check desligado no LB tira o failover só das peças atrás dele.
- AD-150 — Monitoring e Logging ficam fora do caminho crítico também na capacidade (amostram, nunca gargalo).
- AD-151 — Consumidor que grava num banco anda no ritmo da folga de escrita do banco (`store-paced`).
- AD-152 — DNS fica em cache pelo TTL: só 1 % das requisições consulta o DNS.
- AD-153 — Serverless escala até o limite de concorrência da conta (1.000 execuções); réplicas não mudam capacidade.
- AD-154 — `SPOF` também para Microservice, Auth, WebSocket Gateway e Reverse Proxy com 1 réplica sozinhos.
- AD-155 — Auth com JWT: só login e renovação chamam o Auth; sessão no servidor consulta em toda requisição.
- AD-156 — Escrita que altera chave lida invalida o cache-aside (`updatePct` na carga).
- AD-157 — Mobile App paga 40 ms de rádio na primeira seta, do p50 ao p99.
- AD-158 — Load Balancer gerenciado não é SPOF; Reverse Proxy sozinho continua.
- AD-159 — F1 com Mobile App: meta de p99 de 80 + 40 ms.
- AD-160 — Motor do palco fora do chunk de entrada da landing (import dinâmico + modulepreload; teste do fecho de imports).
- AD-161 — Espera na sala de espera soma na latência de quem passa por ela; o aviso do topo separa aceitar de deixar passar.
- AD-162 — Chip de requisito renomeado (`MissionContract.renamed`): sessão, rascunho e juiz trocam o texto antigo pelo atual (F1: meta de antes da AD-159 vira a de 120 ms com Mobile App).
- AD-163 — Prévia do link com sala de espera mostra "Deixa passar L req/s", da mesma `waitingRoomPass` do aviso do topo.
- AD-164 — Link que não atende nada a tempo (vazão 0 com carga) mostra "Atende a tempo 0 req/s" em vez de "p95 0 ms"; a página só-leitura mostra "—".
- AD-165 — Runa Game Server (só no Laboratório): partidas inteiras por réplica (0,25 ms de CPU por jogador por tick), LB sem afinidade erra 1 − 1/N, queda leva 1/N, escalar não move partida; números na seção `### AD-165` do ADS.md.
- AD-166 — Juiz e mentor de IA proibidos de citar marca real (instrução em PT/EN com a lista de `real-brands.ts`) e salvaguarda `neutralizeRealBrands` troca a marca que escapar pelo nome genérico da runa.
- AD-167 — Escalar o Game Server anima acima do cartão as réplicas antigas cheias e as novas vazias, minuto a minuto da partida, até equilibrar; parado no minuto 0 com Reduzir movimento.
- AD-168 — Ferramenta Nota armada + clique na peça prende a nota nela; uma nota por peça/conexão (abre a existente); no link, clicar na peça com nota abre o leitor.
- AD-169 — Prévia do link com poucas peças aproxima a constelação (até 2,2× com 1 peça); `OG_IMAGE_VERSION` 3.
- AD-170 — Limpeza visual: tutorial 2× no Quadro, título Laboratório, achados com título humano, p99 das Métricas = meta da missão, entrada visível do Glossário, "Ressalvas" com Aprovado, gargalo não repetido na linha de capacidade durante a horda, Ultimato com um botão de tempo e sem aviso de onda repetido.
- AD-171 — Cartão na horda: uma linha de números (não cobre o vizinho a 160 px); os quatro números e o porquê no cartão selecionado.
- AD-172 — Sons temáticos sintetizados com Web Audio, kit em chunk próprio carregado no primeiro som; ligado a 60 %, "Sons" e "Volume" salvos nas Configurações.
- AD-173 — Importar YAML (compose ou manifestos) no Laboratório: imagem → porta → nome viram runas, réplicas e HPA (máximo), setas de dependência e de hosts no ambiente; sem marca na tela; desconhecida vira App Server com aviso.
- AD-174 — Parser YAML próprio (subconjunto de compose/manifestos), sem dependência, no chunk do import.
- AD-175 — Vídeo vertical 1080×1920, 12 s (arquitetura, horda, resultado, URL), MediaRecorder sob demanda; MP4 só com H.264, senão WebM.
- AD-176 — Entrevistador ao vivo: perguntas do desenho e do motor (nunca da IA) no momento certo, nota da resposta por regras (IA move ±15), comunicação ao lado da nota técnica, nunca dentro.
- AD-177 — Resposta falada pela Web Speech API onde existe, texto onde não; `microphone=(self)`.
- AD-178 — Duelo assíncrono só nas missões; o servidor recalcula nota, selo, estrelas, custo e p99 do grafo; desenho do desafiante só para quem responde.
- AD-179 — `/duelo/<slug>` com prévia de texto (nota a bater), sem as runas do desafiante.
- AD-180 — Quadro sem salto: legenda da vitrine com duas linhas reservadas; cartões medidos quadro a quadro.
- AD-181 — Duelo: uma resposta por navegador (id anônimo + IP, HMAC no KV) e recusa do desenho equivalente ao do desafiante (impressão digital sem posições).
- AD-182 — `/duelo/<slug>/og-v1.png`: missão, nota a bater e apelido, sem runas.
- AD-183 — Entrevistador com a IA do jogador (cofre), mesmas regras do servidor (±15, sem marca real).
- AD-184 — Sons medidos num OfflineAudioContext do Chromium: nada mudo, sem clipping, duração e volume relativo.
- AD-185 — Demo jogável na landing logo depois do topo: 4 peças, 3.000 req/s, horda → App Server cai → + réplica → aguenta; motor real por import() sob demanda; `window.__LANDING_DEMO__`.
- AD-186 — CTA da demo: `/play?tutorial=f1` abre o tutorial guiado da F1 com o recado do que a demo ensinou.
- AD-187 — Sair do canvas (Início, landing, voltar, troca de tela) chama o `destroy` da sessão: horda parada, efeitos e sons fora, nada agendado; voltar da landing reabre só `?d=`/`?ultimato=`, o resto vai ao Quadro com o rascunho.
- AD-188 — e2e de passeio por todas as telas (desktop e celular girando): zero erro, nenhum overlay/efeito órfão, nenhum timer a mais; vídeo vertical cancelado ao sair, Configurações sem ouvintes órfãos.
- AD-189 — Tutorial da F1 com uma linha por meta sobre o que a tela mostra e "ⓘ O que é isso?" no Inspetor (PT/EN).
- AD-190 — Texto que ensina nunca some por tempo (botão ou Esc; reler pela meta atual); aviso que não ensina some em 5 s + 60 ms/caractere, pausando no ponteiro/foco.
- AD-191 — "Pedir uma dica ao Mentor" na meta atual (abre o Mentor e pede a dica); oferta 1 vez por meta quando empaca (150 s ou 2 quedas); IA só no clique; falha → dica das regras.

Decisões ativas (restrições): [ADS.md](ADS.md).
Histórico completo até a AD-127 (texto original de cada AD, handoffs, roadmap): [history/STATE-ate-AD-127.md](history/STATE-ate-AD-127.md).

Nova AD: uma linha em [ADS.md](ADS.md) com a regra e onde ela é imposta; se a decisão precisar de prosa, uma seção `### AD-NNN` abaixo.

### AD-144

Paletas como dados. As cores saem de `palettes.ts` e viram `palettes.css` gerado, para o CSS carregar no caminho crítico (sem JS antes do primeiro paint e sem custo no orçamento de JS da landing, AD-061); o teste compara o arquivo com o gerador, então não há duas fontes. O `route-guard.js` guarda uma cópia mínima (esquema e fundo de cada paleta) só para as metas, conferida por teste. Os seletores levam `:not([data-route='landing'])`: a landing segue Ametista por enquanto, e as páginas estáticas e o cofre da chave (que não têm rota) seguem a escolha. Obsidiana automática fica no CSS (`@media (prefers-contrast: more)` sem `data-palette`), não no JS, para não gravar escolha que o jogador não fez.

Números escolhidos: texto ≥ 4,5:1 (WCAG AA) em toda paleta e ≥ 7:1 na Obsidiana; borda de controle ≥ 3:1 (WCAG 1.4.11); estados ≥ 3:1 e tinta sobre estado ≥ 4,5:1 (botão Parar a horda); distância OKLab × 100 ≥ 15 na visão típica e ≥ 10 nas três simulações de Machado (severidade 1) com o modo daltônico. A Ametista sem o modo daltônico fica abaixo de 10 na deuteranopia (ok–gargalo 8,9) e o Pergaminho na protanopia/deuteranopia, por isso o modo existe; o Pergaminho daltônico é azul / âmbar / ameixa (`#1b62b0` / `#a35a00` / `#6b0f4f`), porque o magenta claro proposto ficava a 9,6 do âmbar na deuteranopia.

Fallbacks de cor em `var(--g-x, #hex)` saíram em vez de corrigidos: o token sempre existe onde o estilo é usado, e um quarto deles já divergia. Sombras continuam pretas (sombra clara some no Pergaminho); fundos translúcidos de marca viram `color-mix` com o token.

Mais paletas (dezembro): 14 novas. As cores foram afinadas com os mesmos testes: cada paleta partiu de matizes escolhidos à mão e a luminosidade OKLCH de texto, borda e estados foi empurrada até passar com folga de 0,08 no contraste; ok/aviso/gargalo foram ajustados à mão até ≥ 15 em OKLab (Ouro Velho, Cinza Arcano e as claras tinham aviso e gargalo perto demais: o aviso foi para o amarelo e o gargalo para o carmim escuro). O teste de matiz existe porque contraste e distância não garantem que "ok" pareça bom: numa paleta verde, o ok é verde-água/menta com ≥ 5,7:1 sobre a pedra, não some no fundo. Trio daltônico: o escuro (`#3fb7ff`/`#ffb000`/`#ff4f9a`) serve a todas as escuras menos a Obsidiana, que tem o seu; o claro (`#1b62b0`/`#a35a00`/`#6b0f4f`) às claras, com o âmbar levemente ajustado na Sépia (`#9f5a0f`), e a Tinta tem um trio próprio mais escuro. Pior caso daltônico: Tinta 11,4 (tritanopia aviso–gargalo) e Obsidiana 12,1.

Opções de exibição. O tamanho do texto usa `zoom` no filho dos painéis, não `font-size`: a UI inteira está em px (~900 declarações), e `zoom` no filho faz o conteúdo ocupar a largura do pai e só quebrar mais linhas. Ficou limitado ao painel da direita, às Configurações, ao Ctrl+K e à resposta do mentor: aplicar no documento inteiro mexe na conta de ponteiro do canvas e nos painéis fixos, risco alto para pouco ganho. Brilho suave multiplica a porcentagem do `color-mix` por `--g-glow` (com `var(--g-glow, 1)` para o cofre, que não carrega o global.css); anéis de foco e bordas não mudam. A grade troca só o token `--sdq-canvas-grid`. A prévia não grava nem avisa (`PALETTE_CHANGE_EVENT`), então o cofre e as amostras não piscam. O menu "Mais ações" passou a rolar por dentro: com as Configurações abertas nele, passava do fim da tela no celular (o painel no celular deitado ficava inalcançável).

### AD-143

Prévia do link redesenhada para o feed do X, onde ela aparece a ~500×262 (2,4× menor): a v1 tinha texto de 18–26 px (7–11 px no feed), uma miniatura de caixas vazias em 40 % da largura e nenhum gancho. A v2 põe o gancho (selo com a nota real do juiz) e a beleza (constelação de runas) lado a lado. Título em até 3 linhas, não 2: a Grenze é larga ("system design não oficial" mede 700 px a 76 px) e 2 linhas de 560 px cortavam os títulos reais; com 3 linhas o selo encolhe (raio 75 → 68) e os vãos apertam para o bloco caber acima da faixa do domínio. A marca é a espiral do DESIGN.md §A.5 (o path que o client já usava), não o livro: o livro detalhado vive em `client/public`, fora do alcance do bundle da função. Algarismos da contagem do Laboratório em mono porque os da Grenze são de estilo antigo ("0" parece "o"). Desenho comprido e baixo estica o eixo curto até 1,8× para usar a altura. URL nova em vez de purgar cache: o X guarda o cartão pela URL e a resposta é `immutable`.

### AD-142

Idempotência como opção, não runa: a chave é conferida por quem grava, então a opção mora no App Server, no Microservice e no Worker. Números escolhidos: o retry do gateway gera, por escrita, as tentativas que o motor já calcula (`attemptsPerRequest` com a chance de uma tentativa dar certo, dentro do orçamento), sem a tolerância de 0,1 % que o laço de capacidade usa, porque 0,05 % de escritas repetidas é ruído para capacidade e cobrança em dobro para o cliente; a reentrega da fila é 1 − disponibilidade da instância do consumidor (0,995 → 0,5 %), a fração de mensagens que uma instância que cai leva sem ack, mais o erro do caos. Exactly-once no broker não cobre a escrita no banco fora dele; at-most-once não repete (perde). Custo: 1 leitura da chave por escrita no banco que o serviço grava (carga e latência), em vez de latência solta, para nada sair de graça (AD-080). Na D1 ótima, sem a opção, o Worker de pagamento repete 0,57 % das cobranças (~10/s, gateway e reentrega do Kafka) e a atribuição 0,07 % dos pedidos (retry do gateway); com a opção nas duas, 0, custo igual (US$ 16.372) e p99 76 → 79 ms. O achado fica só onde o enunciado pede exatamente uma vez, para não poluir F1/F2/M1/M2 ótimas (a F2 ótima tem retry no gateway e repete 0,12 % das escritas). O Ultimato descarta a opção como o breaker (AD-139); a prévia usa a mesma função e o achado some lá porque o cliente analisa sem problema.

### AD-139

Circuit breaker no API Gateway, fora do Ultimato. O efeito é o da relíquia Disjuntor (no máximo 1 retry, orçamento de 10 %), agora numa função só (`simulation/circuit-breaker.ts`) que a relíquia e o motor usam; a parte da relíquia que faz leituras do cache virarem sucesso na Conexão instável continua só no Ultimato. Num gateway com 3 retries e 300 % de orçamento na frente de um App lento, chegam ~3,7× as requisições no App; com o breaker, 1,1×. O Ultimato descarta a flag ao montar a onda: deixar o breaker do jogador agir lá mudaria ondas e tornaria a relíquia e a bênção `circuit_breaker_boon` inúteis, o que pede ruleset novo (AD-083). A prévia ao vivo do Ultimato (canvas, métricas, achados e Inspetor) passa pela mesma `withoutGatewayBreaker` da onda, senão o jogador veria "aguenta" na prévia e perderia na onda; lá o campo aparece desabilitado, com a dica de que quem faz isso é a relíquia Disjuntor. O bônus "Sem tempestade de retentativas" da F2 continua olhando `retryMax ≤ 2` (não mexemos em bônus); só a armadilha passou a considerar o breaker. Nenhum caso do golden mudou; o caso novo `f2/retry-alto-com-breaker` dá PASS 100 com ou sem a flag, porque a nota da F2 não roda o cenário de App lento: ele segura regressão, não discrimina.

### AD-138

Runa Outbox Relay (CDC) para ensinar o dual write. Números escolhidos: a linha de saída custa meia escrita por evento no banco de origem (um insert pequeno na mesma transação); polling gasta uma leitura por evento consultando a tabela e move 60 % do que move lendo o log, com atraso mínimo de meio intervalo; lendo o log, ~0,1 s. Preço de US$ 45 por réplica fica entre a fila (US$ 30) e um worker (US$ 62); 5.000 eventos/s por réplica: os 1.800 eventos/s da D1 cabem em 1 réplica (36 %) e os 3.600 do almoço em 2 réplicas abaixo de 70 %. O relay é `queue` no motor: o caminho da escrita termina no banco (store não segue seta), por isso o broker fora vira lag no relay. `DUAL_WRITE` é aviso e não tira ponto, e só aparece onde a runa já está aberta (D1, Laboratório, sem problema): as referências ótimas de F2, M1 e M2 publicam direto do serviço e o jogador ainda não tem o relay ali. A D1 ensina e pratica: a referência ótima publica pelo relay (custo US$ 16.282 → US$ 16.372, teto US$ 20.000, segue PASS 100 com selo) e a armadilha de dual write tem gatilho. Efeito colateral aceito: o adversarial `d1/posicoes-no-sql` (posições no banco de pedidos) passa de US$ 16.749 para US$ 20.259 e de 59 para 58, porque 25 mil escritas/s viram eventos de outbox.
