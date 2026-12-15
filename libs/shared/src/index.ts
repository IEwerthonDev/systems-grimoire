export type {
  AccessPattern,
  ApiGatewayConfig,
  ArchitectureFinding,
  FanOutRule,
  ArchitectureGraph,
  AuthConfig,
  CacheConfig,
  CacheEviction,
  CdnConfig,
  ComponentConfig,
  ComponentNode,
  ComputeConfig,
  ConnectionEdge,
  EdgeIntent,
  ConsistencyMode,
  DbTopologyRole,
  DeliveryGuarantee,
  FindingCode,
  FindingSeverity,
  KafkaConfig,
  LbAlgorithm,
  LbConfig,
  MqConfig,
  MqDurability,
  NosqlConsistency,
  NosqlDbConfig,
  NosqlModel,
  NotificationChannel,
  NotificationConfig,
  ObjectStorageConfig,
  OutboxConfig,
  GameServerConfig,
  OutboxMode,
  PartitioningStrategy,
  PressureLevel,
  RateLimitAlgorithm,
  RateLimitOverflow,
  RateLimitScope,
  RateLimiterConfig,
  SearchConfig,
  SessionStore,
  SimulationSettings,
  SqlDbConfig,
  StorageClass,
  StorageReplication,
  Vec2,
  WorkerConfig,
  WsConfig,
} from './schema/architecture-graph';
export {
  BASE_RPS,
  cacheWorkloadFor,
  DEFAULT_SIMULATION,
  SANDBOX_PROBLEM_ID,
  defaultConfigForType,
  hasAbsoluteWorkload,
  normalizeGraph,
  normalizeEdge,
  normalizeNode,
  normalizeSimulation,
  applySimulationChange,
  resolveIngressRps,
  resolveWorkload,
  resolveEffectiveWorkload,
  DEFAULT_TARGET_AVAILABILITY,
  DEFAULT_OUTBOX_POLL_MS,
  MIN_OUTBOX_POLL_MS,
  MAX_OUTBOX_POLL_MS,
  trafficTierForRps,
} from './schema/normalize-graph';
export type { EffectiveWorkload, ResolvedWorkload } from './schema/normalize-graph';
export { evaluateSimulation } from './simulation/evaluate-simulation';
export { withoutGatewayBreaker } from './simulation/circuit-breaker';
export { withoutIdempotency } from './simulation/idempotency';
export type { SimulationEvaluation, ChaosContext, NodeRuntime, PathLatency } from './simulation/evaluate-simulation';
export { engineReasonText, ENGINE_REASON_CODES } from './simulation/engine-reasons';
export type { EngineReason, EngineReasonCode } from './simulation/engine-reasons';
export {
  COMPONENT_PROFILES,
  COMPUTE_USD_PER_VCPU_MONTH,
  computeMonthlyCostUsd,
  computeRpsPerReplica,
  DEFAULT_VCPU,
  GAME_CPU_MS_PER_PLAYER_TICK,
  GAME_MATCH_MINUTES,
  GAME_TICK_RATES,
  MAX_PLAYERS_PER_MATCH,
  MIN_PLAYERS_PER_MATCH,
  gameMatchesPerReplica,
  gamePlayersPerReplica,
  gameTickWaitMs,
  rpsPerReplica,
  TRAFFIC_TIER_RPS,
  VCPU_SIZES,
} from './simulation/component-profiles';
export { scaleOutLoad, type ScaleOutInput, type ScaleOutLoad } from './simulation/game-server';
export {
  formatMillions,
  MAX_CONFIG_RATE,
  MAX_INGRESS_RPS,
  MAX_REPLICAS,
  rpsToTrafficPosition,
  stepTrafficMark,
  TRAFFIC_MARKS_RPS,
  TRAFFIC_MAX_RPS,
  TRAFFIC_MIN_RPS,
  TRAFFIC_SLIDER_STEPS,
  trafficPositionToRps,
} from './simulation/traffic-scale';
export {
  cacheHitRate,
  cacheMonthlyCostUsd,
  cdnHitRate,
  DEFAULT_CACHE_TTL_SECONDS,
  DEFAULT_WORKING_SET_KEYS,
  percent1,
  ttlFreshness,
  zipfCoverage,
} from './simulation/cache-hit-rate';
export type { CacheHitRate, CacheWorkload } from './simulation/cache-hit-rate';
export { effectiveShards, hotShardShare, MAX_WORKER_CONCURRENCY, serversOf, workerRpsPerReplica } from './simulation/node-capacity';
export { unitMonthlyCostUsd } from './simulation/node-cost';
export { findHeadroom, waitingRoomPass } from './simulation/headroom';
export type { Headroom, WaitingRoomPass } from './simulation/headroom';
export { HEALTH_STRAIN_FROM, healthTone, nodeHealth } from './simulation/node-health';
export type { HealthTone, NodeStrain } from './simulation/node-health';
export { analyzeDualWrites, analyzeDuplicateWrites, analyzePaths, analyzeTopology } from './simulation/analyze-topology';
export { duplicateWritesMatterIn } from './simulation/idempotency';
export {
  getChaosEvent,
  listChaosEvents,
  QUICK_CHAOS_IDS,
} from './resilience/failure-catalog';
export type {
  ChaosEventDef,
  ChaosEventGroup,
  ChaosEventId,
  ChaosEventScope,
} from './resilience/failure-catalog';
export { composeChaosEffects, neutralChaosEffects, pickChaosTarget, resolveChaosEffects, scaleChaosEffects } from './resilience/chaos-modifiers';
export {
  BOT_SWARM_KEY_SHARE,
  CELEBRITY_WINDOW_SECONDS,
  getMissionEvent,
  isMissionEvent,
  PRIMARY_FAILOVER_SECONDS,
  type MissionEventDef,
} from './resilience/mission-events';
export { EDGE_INTENTS } from './schema/architecture-graph';
export type { ChaosEffects } from './resilience/chaos-modifiers';
export { deriveLiveMetrics } from './resilience/derive-live-metrics';
export type { LiveMetrics, SloStatus, SloTargets } from './resilience/derive-live-metrics';
export { runResilienceProbe } from './resilience/run-resilience-probe';
export type { ResilienceResult, ResilienceVerdict } from './resilience/run-resilience-probe';
export type { ComponentCategory, ComponentType, ComponentTypeMeta } from './schema/component-types';
export type {
  CostBudget,
  Difficulty,
  EstimatedMinutes,
  JudgeRubric,
  Locale,
  Problem,
  ProblemCopy,
  ProblemDefinition,
  ProblemMetrics,
  StructuralAntiPattern,
  StructuralConfigRule,
  StructuralDepth,
  SuggestedRequirements,
} from './schema/problem';
export { CORE_REALISM_IDS, isCoreRealismProblem } from './problems/structural-depth';
export type { CoreRealismId } from './problems/structural-depth';
export { attachBilingualCopy, localizeProblem } from './i18n/localize-problem';
export { hasLoosePercent, percentText } from './i18n/percent';
export type {
  FeedbackItem,
  GameMode,
  JudgeDebate,
  JudgeInput,
  JudgePartialResult,
  JudgeResult,
  ReqCoverageItem,
  Verdict,
  JudgeBudget,
} from './schema/judge';
export { INTERVIEW_TIME_LIMIT_MS, parseGameMode } from './schema/judge';
export type { MentorAction, MentorBudget, MentorGoal, MentorInput, MentorRequirement, MentorResult } from './schema/mentor';
export { MENTOR_ACTIONS, MENTOR_REQUEST_ACTIONS } from './schema/mentor';
export { buildMentorPrompt } from './mentor/mentor-prompt';
export { SANDBOX_PROBLEM } from './problems/index';
export { isValidNickname, normalizeNickname, NICKNAME_MAX_LENGTH, NICKNAME_MIN_LENGTH } from './schema/nickname';
export type {
  AuthMeResponse,
  AuthMergeInput,
  AuthNicknameClaimInput,
  AuthUser,
} from './schema/auth';
export type {
  DesignSessionRecord,
  DesignSessionStatus,
  DesignSessionUpsertInput,
} from './schema/design-session';
export {
  SESSION_CAP_PER_NICKNAME,
  verdictToSessionStatus,
} from './schema/design-session';
export { applyVerdictRules, isBlocker } from './judge/apply-verdict';
export { evaluateStructuralRubric } from './judge/evaluate-structural-rubric';
export {
  evaluateMissionGoals,
  goalCeiling,
  GOAL_SHARE,
  GOAL_WEIGHTS,
  JUDGE_VERSION,
  OPEN_OBJECTIVE_CEILING,
  OPEN_STEP_CEILING,
  scoreWithGoals,
  type MissionGoalsReport,
} from './judge/mission-goals';
export {
  BUDGET_MAX_PENALTY,
  BUDGET_NEAR_RATIO,
  evaluateCostBudget,
  formatUsd,
  withBudgetWorkload,
} from './judge/evaluate-cost-budget';
export type { CostBudgetReport, CostBudgetStatus } from './judge/evaluate-cost-budget';
export { BUDGET_REFERENCE_GRAPHS } from './problems/budget-fixtures';
export { compareDesigns, compareMetrics, measureDesign, resolveCompareWorkload } from './compare/compare-designs';
export type { Better, CompareWorkload, DesignComparison, DesignMetrics } from './compare/compare-designs';
export type {
  EvaluateStructuralRubricInput,
  StructuralReport,
} from './judge/evaluate-structural-rubric';
export { analyzeRequirementCoverage, classifyRequirement } from './judge/requirement-coverage';
export { AI_ADJUST_RANGE, combineJudgeScore, CONTRACT_WEIGHT, type CombineScoreInput } from './judge/combine-score';
export {
  DECOY_PENALTY,
  evaluateRequirementContract,
  requirementChips,
  requirementKey,
  type ClauseStatus,
  type ContractClause,
  type ContractReport,
  type RequirementContractInput,
  type RequirementKind,
} from './contract/requirement-contract';
export { migrateRequirements, type RequirementLists } from './contract/requirement-migration';
export { sloFromRequirements, type RequirementSlo, type SloOptions } from './contract/slo';
export {
  DEFAULT_WS_CONNECTIONS_PER_REPLICA,
  estimateWithinTolerance,
  measureDrawing,
  missionLoadFacts,
  type EstimateFact,
  type MissionLoadFacts,
} from './contract/mission-load-facts';
export type {
  RequirementCapability,
  RequirementCoverageInput,
} from './judge/requirement-coverage';
export { getGoldenGraph } from './judge/golden-graphs';
export type { GoldenGraphTier } from './judge/golden-graphs';
export {
  getProblem,
  listProblems,
  listArchivedProblems,
  listProblemsByDifficulty,
  URL_SHORTENER,
  URL_SHORTENER_ID,
} from './problems/index';
export {
  CATEGORY_RARITY,
  componentDisplayName,
  getComponentMeta,
  getComponentsByCategory,
  getComponentsForTier,
  TIER_1_TYPES,
  TIER_2_TYPES,
} from './catalog/component-catalog';
export type { CatalogTier, RuneRarity } from './catalog/component-catalog';
export { validateGraph } from './validation/validate-graph';
export type { ValidationError, ValidationResult } from './validation/validate-graph';
export { assessConnectionPair } from './validation/connection-pair';
export type {
  ConnectionPairAssessment,
  ConnectionPairStatus,
} from './validation/connection-pair';
export {
  BASE_XP,
  DIAGNOSIS_XP,
  ESTIMATE_XP,
  FOLLOW_UP_XP,
  FOLLOW_UPS_PER_MISSION,
  STAR_XP,
  STARS_PER_MISSION,
  PLAN_STAR_ID,
  PLAN_STAR_MIN_CONTRACT,
  earnsPlanStar,
  INCIDENT_GRADE_XP,
  POSTMORTEM_GRADE_XP,
  bestGrade,
  gradeAtLeast,
  incidentXp,
  levelOf,
  levelThreshold,
  questXp,
  questXpPreview,
  rogueXp,
  ROGUE_XP_CAP,
  titleOf,
} from './progress/xp';
export type { IncidentGrade, QuestXpInput, TitleKey, XpLine, XpLineKey } from './progress/xp';
export { SEAL_MIN_SCORE, goalShare, goalsComplete, isQuestSealed, isSealed, sealGap } from './progress/seal';
export type { GoalTally, SealCheck, SealGap } from './progress/seal';
export { SUBMISSION_XP_PARTS, submissionXp } from './progress/submission-xp';
export type { SubmissionXp, SubmissionXpPart } from './progress/submission-xp';
export { victorySpoils } from './progress/victory-loot';
export type { VictoryGauge, VictoryInput, VictoryLoot, VictoryLootKind, VictorySpoils, VictoryStar } from './progress/victory-loot';
export {
  ACHIEVEMENT_IDS,
  ACHIEVEMENT_XP,
  SWIFT_INTERVIEW_MS,
  PROGRESS_LIMITS,
  ROGUE_ACHIEVEMENT_IDS,
  ROGUE_FLAWLESS_ROUNDS,
  ROGUE_STACK_CURSES,
  ROGUE_ASCETIC_OFFERS,
  applyProgressEvent,
  diagnosisStreak,
  isRogueRunKey,
  emptyProgress,
  mergeProgress,
  settleAchievements,
  missionTrack,
  nextMission,
  nextMissionAfter,
  questBonusXp,
  sanitizeProgress,
  totalXp,
} from './progress/progress';
export type {
  AchievementId,
  IncidentRecord,
  MissionTrackEntry,
  ProgressEvent,
  ProgressOutcome,
  ProgressState,
  QuestRecord,
  RogueRecord,
} from './progress/progress';
export {
  ARCHIVED_PROBLEM_DIFFICULTY,
  ARCHIVED_PROBLEM_IDS,
  V2_MISSION_DIFFICULTY,
  V2_MISSION_IDS,
  V2_MISSION_TIER,
  isArchivedProblemId,
  isV2MissionId,
} from './problems/archive';
export type { ArchivedProblemId, V2MissionId, V2MissionTier } from './problems/archive';
export { mulberry32 } from './incident/prng';
export { diffGraphs } from './incident/diff-graphs';
export type { GraphChange } from './incident/diff-graphs';
export {
  DEFAULT_LATENCY_TARGET_MS,
  INCIDENT_DURATION_S,
  INCIDENT_EVENT_POOL,
  INCIDENT_ONSET_S,
  INCIDENT_RECOVERY_TICKS,
  acknowledgeIncident,
  createScenario,
  endIncident,
  gradeIncident,
  recordAction,
  startIncident,
  stepIncident,
  summarizeIncident,
} from './incident/incident';
export type {
  CreateScenarioOptions,
  IncidentGradeReport,
  IncidentScenario,
  IncidentState,
  IncidentSummary,
  IncidentTick,
  TimelineEntry,
  TimelineKind,
} from './incident/incident';
export {
  POSTMORTEM_MAX_ACTIONS,
  POSTMORTEM_SECTION_MAX,
  emptyPostmortem,
  gradeFromScore,
  gradePostmortem,
  mentionsRootCause,
} from './incident/postmortem-rubric';
export type {
  PostmortemAction,
  PostmortemActionType,
  PostmortemContext,
  PostmortemDraft,
  PostmortemGrade,
  RubricItem,
  RubricItemId,
} from './incident/postmortem-rubric';
export * from './missions';
export * from './rogue';
export {
  SHARE_MAX_EDGES,
  SHARE_MAX_ID_LENGTH,
  SHARE_MAX_LABEL_LENGTH,
  SHARE_MAX_NODES,
  SHARE_NOTES_MAX_BYTES,
  SHARE_PUBLISH_MAX_BYTES,
  SHARE_SLUG_LENGTH,
  SHARE_TITLE_MAX_CHARS,
  isShareSlug,
  isShareableProblemId,
  isSharedDesign,
  isValidSharedGraph,
  makeShareSlug,
  parseSharePublish,
} from './share/shared-design';
export type { ShareLang, SharedDesign, SharePublishParse } from './share/shared-design';
export { computeShareStats, formatCompactNumber, servesNothing } from './share/share-stats';
export { BRAND_SPIRAL, RUNES_V2 } from './runes/runes-v2';
export type { ShareStats } from './share/share-stats';
export { computeShareVerdict, parseShareVerdict, shareFindingTexts, SHARE_VERDICT_TOP } from './share/share-verdict';
export type { ShareFindingSeverity, ShareFindingText, ShareVerdict, ShareVerdictFinding } from './share/share-verdict';
export {
  CANVAS_NOTES_MAX,
  CANVAS_NOTES_MAX_BYTES,
  CANVAS_NOTE_MAX_CHARS,
  NOTE_CARD,
  cleanNoteText,
  detachNotesFromNode,
  layoutCanvasNotes,
  normalizeCanvasNotes,
  notePlainText,
  parseCanvasNotes,
  parseNoteInline,
  parseNoteMarkdown,
  safeNoteHref,
} from './share/canvas-notes';
export type { CanvasNote, CanvasNoteAnchor, CanvasNotesParse, NoteBlock, NoteBox, NoteInline } from './share/canvas-notes';
export { REAL_BRANDS, REAL_BRAND_GENERIC, mentionsRealBrand, neutralizeRealBrands, realBrandsInstruction } from './i18n/real-brands';
export {
  cleanDuelName,
  compareDuel,
  computeDuelScore,
  DUEL_BOARD_TOP,
  DUEL_MAX_RESPONSES,
  DUEL_NAME_MAX_CHARS,
  duelMetricWinners,
  duelWinner,
  isDuelPlayerId,
  isDuelProblemId,
  parseDuelBody,
  parseDuelEntry,
  parseStoredDuel,
  rankDuelEntries,
} from './share/duel';
export type { DuelBodyParse, DuelEntry, DuelRejectCode, DuelScore, DuelSide, StoredDuel } from './share/duel';
export { duelGraphFingerprint, sameDuelDesign } from './share/duel-fingerprint';
export * from './interview';
