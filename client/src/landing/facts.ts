/**
 * Números que a landing mostra. Ficam como constantes pra a home não carregar os catálogos inteiros;
 * `facts.test.ts` confere cada um contra o catálogo real e quebra o gate se o jogo mudar.
 */
export const LANDING_FACTS = {
  quests: 5,
  components: 28,
  failures: 18,
  achievements: 23,
  minRps: 500,
  maxRps: 80_000,
  incidentOnsetS: 10,
  latencySloMs: 200,
  xpEasy: 100,
  xpMedium: 200,
  xpHard: 350,
  incidentGradeAXp: 90,
  /** Limiar de XP do primeiro nível de cada título: Aprendiz, Artífice, Arquiteto, Mestre-arquiteto, Arquimago, Lenda. */
  titleThresholds: [0, 200, 500, 1300, 3400, 8900],
} as const;

/** Ultimato ainda não existe no jogo: com a flag desligada a seção diz "Em breve" e não tem botão. */
export const ULTIMATUM_ENABLED = import.meta.env?.VITE_ULTIMATUM_ENABLED === 'true';
