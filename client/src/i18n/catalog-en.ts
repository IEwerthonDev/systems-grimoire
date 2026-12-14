import type { Locale } from './locale';

/** Extensible UI chrome string keys (library, sessions, result, continue, share, undo). */
export type UiStringKey =
  | 'panel.component'
  | 'component.replicas'
  | 'component.fewer'
  | 'component.more'
  | 'component.load'
  | 'component.configure'
  | 'component.delete'
  | 'canvas.load'
  | 'canvas.loadTitle'
  | 'canvas.loadReads'
  | 'canvas.loadUsers'
  | 'canvas.loadSlo'
  | 'canvas.loadMore'
  | 'canvas.loadClose'
  | 'panel.incident'
  | 'incident.title'
  | 'incident.banner'
  | 'incident.bannerOpen'
  | 'incident.start'
  | 'incident.startHint'
  | 'incident.pick'
  | 'incident.random'
  | 'incident.needGraph'
  | 'incident.ack'
  | 'incident.acked'
  | 'incident.hint'
  | 'incident.end'
  | 'incident.writePostmortem'
  | 'incident.pause'
  | 'incident.resume'
  | 'incident.availability'
  | 'incident.p99'
  | 'incident.failed'
  | 'incident.errorBudget'
  | 'incident.slo'
  | 'incident.since'
  | 'incident.calm'
  | 'incident.status.calm'
  | 'incident.status.active'
  | 'incident.status.mitigated'
  | 'incident.status.ended'
  | 'incident.timeline'
  | 'incident.seed'
  | 'incident.chaosLocked'
  | 'incident.tl.onset'
  | 'incident.tl.onsetTarget'
  | 'incident.tl.alertAvailability'
  | 'incident.tl.alertLatency'
  | 'incident.tl.ack'
  | 'incident.tl.replicas'
  | 'incident.tl.nodeAdded'
  | 'incident.tl.nodeRemoved'
  | 'incident.tl.config'
  | 'incident.tl.edgeAdded'
  | 'incident.tl.edgeRemoved'
  | 'incident.tl.recover'
  | 'incident.tl.noImpact'
  | 'incident.tl.end'
  | 'incident.tl.endEarly'
  | 'incident.field.hitRate'
  | 'incident.field.topologyRole'
  | 'incident.field.shardCount'
  | 'incident.field.replicationFactor'
  | 'incident.field.partitionCount'
  | 'incident.field.concurrency'
  | 'incident.field.maxRpsPerReplica'
  | 'incident.field.accessPattern'
  | 'postmortem.title'
  | 'postmortem.lede'
  | 'postmortem.incidentGrade'
  | 'postmortem.ttd'
  | 'postmortem.tta'
  | 'postmortem.ttm'
  | 'postmortem.notMitigated'
  | 'postmortem.none'
  | 'postmortem.summary'
  | 'postmortem.summaryPh'
  | 'postmortem.impact'
  | 'postmortem.impactPrefill'
  | 'postmortem.timeline'
  | 'postmortem.timelineNotes'
  | 'postmortem.rootCause'
  | 'postmortem.rootCausePh'
  | 'postmortem.worked'
  | 'postmortem.didNotWork'
  | 'postmortem.actions'
  | 'postmortem.actionPh'
  | 'postmortem.owner'
  | 'postmortem.type.prevent'
  | 'postmortem.type.detect'
  | 'postmortem.type.mitigate'
  | 'postmortem.type'
  | 'postmortem.addAction'
  | 'postmortem.removeAction'
  | 'postmortem.lessons'
  | 'postmortem.submit'
  | 'postmortem.grade'
  | 'postmortem.review'
  | 'postmortem.reviewing'
  | 'postmortem.reviewNote'
  | 'postmortem.reviewFailed'
  | 'postmortem.edit'
  | 'postmortem.close'
  | 'postmortem.rubric.summary'
  | 'postmortem.rubric.impact'
  | 'postmortem.rubric.rootCause'
  | 'postmortem.rubric.actions'
  | 'postmortem.rubric.realFix'
  | 'postmortem.rubric.blameless'
  | 'result.incident'
  | 'xp.gained'
  | 'xp.details'
  | 'xp.level'
  | 'xp.levelShort'
  | 'xp.levelUp'
  | 'xp.none'
  | 'xp.line.quest'
  | 'xp.line.interview'
  | 'xp.line.budget'
  | 'xp.line.alreadyEarned'
  | 'xp.line.incident'
  | 'xp.line.postmortem'
  | 'xp.line.achievement'
  | 'xp.line.star'
  | 'xp.line.followUp'
  | 'xp.line.estimate'
  | 'xp.achievement'
  | 'xp.total'
  | 'level.title.apprentice'
  | 'level.title.artisan'
  | 'level.title.architect'
  | 'level.title.masterArchitect'
  | 'level.title.archmage'
  | 'level.title.legend'
  | 'ach.first_seal.name'
  | 'ach.first_seal.desc'
  | 'ach.no_spof.name'
  | 'ach.no_spof.desc'
  | 'ach.light_purse.name'
  | 'ach.light_purse.desc'
  | 'ach.act_1.name'
  | 'ach.act_1.desc'
  | 'ach.act_2.name'
  | 'ach.act_2.desc'
  | 'ach.act_3.name'
  | 'ach.act_3.desc'
  | 'ach.swift.name'
  | 'ach.swift.desc'
  | 'ach.flawless.name'
  | 'ach.flawless.desc'
  | 'ach.cartographer.name'
  | 'ach.cartographer.desc'
  | 'ach.survivor.name'
  | 'ach.survivor.desc'
  | 'ach.scribe.name'
  | 'ach.scribe.desc'
  | 'ach.chaos_tamer.name'
  | 'ach.chaos_tamer.desc'
  | 'ach.polyglot.name'
  | 'ach.polyglot.desc'
  | 'ach.constellation.name'
  | 'ach.constellation.desc'
  | 'ach.full_sky.name'
  | 'ach.full_sky.desc'
  | 'ach.unaided.name'
  | 'ach.unaided.desc'
  | 'ach.interviewer.name'
  | 'ach.interviewer.desc'
  | 'profile.title'
  | 'profile.open'
  | 'profile.track'
  | 'profile.achievements'
  | 'profile.locked'
  | 'profile.unlocked'
  | 'profile.synced'
  | 'profile.local'
  | 'profile.close'
  | 'versions.button'
  | 'versions.title'
  | 'versions.seal'
  | 'versions.empty'
  | 'versions.hint'
  | 'versions.compare'
  | 'versions.compareCurrent'
  | 'versions.pick'
  | 'versions.rename'
  | 'versions.renamePrompt'
  | 'versions.delete'
  | 'versions.close'
  | 'versions.sealed'
  | 'versions.oversize'
  | 'versions.emptyCanvas'
  | 'versions.submitted'
  | 'versions.current'
  | 'versions.limit'
  | 'compare.title'
  | 'compare.workload'
  | 'compare.metric'
  | 'compare.better'
  | 'compare.row.headroom'
  | 'compare.row.maxRps'
  | 'compare.row.bottleneck'
  | 'compare.row.readP50'
  | 'compare.row.readP99'
  | 'compare.row.writeP99'
  | 'compare.row.availability'
  | 'compare.row.cost'
  | 'compare.row.structural'
  | 'compare.row.judge'
  | 'compare.row.findings'
  | 'compare.restore'
  | 'compare.restored'
  | 'compare.close'
  | 'compare.showMap'
  | 'compare.none'
  | 'compare.notJudged'
  | 'xp.reward'
  | 'library.filter.budget'
  | 'library.budget.cap'
  | 'board.summary'
  | 'board.lede'
  | 'board.trail.label'
  | 'board.tier.tutorial'
  | 'board.tier.next'
  | 'board.tier.sealed'
  | 'board.lock'
  | 'board.unlocks'
  | 'board.stars'
  | 'board.seal'
  | 'board.action.tutorial'
  | 'board.action.studyFree'
  | 'board.side.label'
  | 'board.diagnosis.title'
  | 'board.diagnosis.today'
  | 'board.diagnosis.prompt'
  | 'board.diagnosis.cta'
  | 'board.unlocks.diagnosis'
  | 'board.ult.title'
  | 'board.ult.soon'
  | 'board.ult.blurb'
  | 'board.ult.cta'
  | 'budget.purse.label'
  | 'budget.purse.aria'
  | 'budget.purse.title'
  | 'budget.purse.capacity'
  | 'budget.briefing.label'
  | 'budget.briefing.value'
  | 'budget.briefing.rule.hard'
  | 'budget.briefing.rule.soft'
  | 'budget.result.title'
  | 'budget.result.under'
  | 'budget.result.near'
  | 'budget.result.over'
  | 'budget.result.penalty'
  | 'budget.result.hard'
  | 'notFound.title'
  | 'notFound.body'
  | 'notFound.home'
  | 'share.copyFailed'
  | 'share.linkLabel'
  | 'palette.addAria'
  | 'difficulty.easy'
  | 'difficulty.medium'
  | 'difficulty.hard'
  | 'briefing.metrics'
  | 'briefing.tags'
  | 'briefing.start'
  | 'briefing.peak'
  | 'briefing.explain'
  | 'req.title'
  | 'req.subtitle'
  | 'req.functional'
  | 'req.nonFunctional'
  | 'req.placeholder'
  | 'req.add'
  | 'req.remove'
  | 'req.advance'
  | 'req.advanceAnyway'
  | 'req.short'
  | 'req.emptyWarning'
  | 'sugg.title'
  | 'sugg.functional'
  | 'sugg.nonFunctional'
  | 'phase.home'
  | 'settings.title'
  | 'settings.sound'
  | 'submit.cta'
  | 'submit.empty'
  | 'submit.invalid'
  | 'judging.title'
  | 'judging.analyzing'
  | 'judging.rigorous'
  | 'judging.pragmatic'
  | 'judging.consensus'
  | 'judging.retry'
  | 'verdict.PASS'
  | 'verdict.PARTIAL'
  | 'verdict.FAIL'
  | 'coverage.covered'
  | 'coverage.partial'
  | 'coverage.missing'
  | 'coverage.functional'
  | 'coverage.nonFunctional'
  | 'coverage.title'
  | 'coverage.colRequirement'
  | 'coverage.colType'
  | 'coverage.colStatus'
  | 'coverage.colExplanation'
  | 'result.emptySection'
  | 'result.howToImprove'
  | 'result.why'
  | 'result.debate'
  | 'result.judgeRigorous'
  | 'result.judgePragmatic'
  | 'result.consensus'
  | 'result.nextStep'
  | 'confirm.approved.title'
  | 'confirm.approved.body'
  | 'confirm.rejected.title'
  | 'confirm.rejected.body'
  | 'confirm.partial.title'
  | 'confirm.partial.body'
  | 'confirm.back'
  | 'confirm.confirm'
  | 'sessions.tab.approved'
  | 'sessions.tab.rejected'
  | 'sessions.tab.partial'
  | 'sessions.tab.in_progress'
  | 'sessions.badge.approved'
  | 'sessions.badge.rejected'
  | 'sessions.badge.partial'
  | 'sessions.badge.in_progress'
  | 'sessions.loadFailed'
  | 'sessions.saveFailed'
  | 'error.authRequired'
  | 'library.title'
  | 'library.subtitle'
  | 'library.sessions'
  | 'library.filter.all'
  | 'library.filter.easy'
  | 'library.filter.medium'
  | 'library.filter.hard'
  | 'library.badge.recommended'
  | 'library.badge.tutorial'
  | 'library.badge.completed'
  | 'library.action.study'
  | 'library.action.sandbox'
  | 'library.action.tutorial'
  | 'guided.skipHint'
  | 'guided.skipTutorial'
  | 'library.sandbox.blurb'
  | 'library.warn.hard'
  | 'library.locale.en'
  | 'library.locale.ptBR'
  | 'library.badge.new'
  | 'library.maintenance'
  | 'sessions.title'
  | 'sessions.back'
  | 'sessions.empty'
  | 'sessions.player'
  | 'result.openSessions'
  | 'result.strengths'
  | 'result.critical'
  | 'result.improvements'
  | 'result.details'
  | 'result.detailsHide'
  | 'result.scale'
  | 'continue.cta'
  | 'draft.discard'
  | 'share.cta'
  | 'share.copied'
  | 'share.oversized'
  | 'share.invalid'
  | 'notice.close'
  | 'undo.label'
  | 'redo.label'
  | 'auth.signIn'
  | 'auth.signOut'
  | 'auth.nick.title'
  | 'auth.nick.hint'
  | 'auth.nick.submit'
  | 'auth.nick.taken'
  | 'auth.nick.invalid'
  | 'auth.merge.title'
  | 'auth.merge.body'
  | 'auth.merge.yes'
  | 'auth.merge.no'
  | 'auth.merge.failed'
  | 'auth.error'
  | 'auth.ok'
  | 'config.close'
  | 'config.notes'
  | 'config.notesHint'
  | 'config.label'
  | 'config.labelLongHint'
  | 'config.notesPlaceholder'
  | 'config.hitRate'
  | 'config.hitRate.result'
  | 'config.hitRate.cacheHint'
  | 'config.hitRate.cdnHint'
  | 'config.cacheTtl'
  | 'config.ttl'
  | 'config.shardCount'
  | 'config.partitioning'
  | 'config.partitionKey'
  | 'config.keySkew'
  | 'config.durability'
  | 'config.partitionCount'
  | 'config.fanOut'
  | 'config.fanOut.hint'
  | 'config.lbAlgorithm.hint'
  | 'config.keySkew.hint'
  | 'config.kafkaPartitions.hint'
  | 'config.algorithm'
  | 'config.accessPattern'
  | 'config.topologyRole'
  | 'config.access.read'
  | 'config.access.write'
  | 'config.access.read_write'
  | 'config.topology.primary'
  | 'config.topology.replica'
  | 'config.topology.standalone'
  | 'config.badge.read'
  | 'config.badge.write'
  | 'config.badge.read_write'
  | 'config.badge.replica'
  | 'config.badge.standalone'
  | 'config.advancedShow'
  | 'config.advancedHide'
  | 'config.eviction'
  | 'config.eviction.lru'
  | 'config.eviction.lfu'
  | 'config.eviction.ttl'
  | 'config.maxMemoryGb'
  | 'config.edgeRegions'
  | 'config.replicationFactor'
  | 'config.consistency'
  | 'config.consistency.strong'
  | 'config.consistency.eventual'
  | 'config.partitioning.hash'
  | 'config.partitioning.range'
  | 'config.partitioning.geographic'
  | 'config.partitioning.list'
  | 'config.model'
  | 'config.model.document'
  | 'config.model.kv'
  | 'config.model.wide_column'
  | 'config.nosqlConsistency.one'
  | 'config.nosqlConsistency.quorum'
  | 'config.nosqlConsistency.all'
  | 'config.delivery'
  | 'config.delivery.at_most_once'
  | 'config.delivery.at_least_once'
  | 'config.delivery.exactly_once'
  | 'config.durability.memory'
  | 'config.durability.disk'
  | 'config.retentionHours'
  | 'config.stickySessions'
  | 'config.healthCheck'
  | 'config.lbAlgorithm.round_robin'
  | 'config.lbAlgorithm.least_conn'
  | 'config.lbAlgorithm.ip_hash'
  | 'config.lbAlgorithm.session'
  | 'config.limitPerSec'
  | 'config.rateLimitAlgorithm.token_bucket'
  | 'config.rateLimitAlgorithm.sliding_window'
  | 'config.rateLimitAlgorithm.fixed_window'
  | 'config.scope'
  | 'config.scope.ip'
  | 'config.scope.user'
  | 'config.scope.global'
  | 'config.overflow'
  | 'config.overflow.reject'
  | 'config.overflow.wait'
  | 'config.authRequired'
  | 'config.timeoutMs'
  | 'config.retryMax'
  | 'config.retryBudget'
  | 'config.retryBudget.hint'
  | 'config.circuitBreaker'
  | 'config.circuitBreaker.hint'
  | 'config.circuitBreaker.ultimatum'
  | 'config.idempotency'
  | 'config.idempotency.hint'
  | 'config.idempotency.ultimatum'
  | 'config.storageClass'
  | 'config.storageClass.hot'
  | 'config.storageClass.cold'
  | 'config.replication'
  | 'config.storageReplication.single_region'
  | 'config.storageReplication.multi_region'
  | 'config.replicaCount'
  | 'config.refreshIntervalSec'
  | 'config.tokenTtlSec'
  | 'config.sessionStore'
  | 'config.sessionStore.jwt'
  | 'config.sessionStore.redis'
  | 'config.sessionStore.sticky'
  | 'config.mfa'
  | 'config.stateless'
  | 'config.memoryLimit'
  | 'config.memoryLimit.hint'
  | 'config.livenessProbe'
  | 'config.livenessProbe.hint'
  | 'config.backupPitr'
  | 'config.backupPitr.hint'
  | 'config.readYourWrites'
  | 'config.readYourWrites.hint'
  | 'config.reconnectBackoff'
  | 'config.reconnectBackoff.hint'
  | 'config.maxRpsPerReplica'
  | 'config.vcpu'
  | 'config.vcpu.option'
  | 'config.rpsPerReplica.result'
  | 'config.rpsPerReplica.hint'
  | 'config.tickRate'
  | 'config.tickRate.option'
  | 'config.playersPerMatch'
  | 'config.gameMatches.result'
  | 'config.gameMatches.value'
  | 'config.gameMatches.hint'
  | 'config.gameServer.hint'
  | 'config.concurrency'
  | 'config.concurrency.hint'
  | 'config.dlq'
  | 'config.channels'
  | 'config.channel.push'
  | 'config.channel.email'
  | 'config.channel.sms'
  | 'config.dedupeWindowSec'
  | 'config.outboxMode'
  | 'config.outboxMode.log_tailing'
  | 'config.outboxMode.polling'
  | 'config.outboxMode.hint'
  | 'config.pollIntervalMs'
  | 'canvas.reps'
  | 'canvas.aria.incReplicas'
  | 'canvas.aria.decReplicas'
  | 'canvas.aria.delete'
  | 'canvas.aria.config'
  | 'palette.title'
  | 'palette.fab'
  | 'palette.hint'
  | 'palette.collapse'
  | 'findings.title'
  | 'workload.title'
  | 'workload.fab'
  | 'workload.collapse'
  | 'workload.rps'
  | 'workload.readRps'
  | 'workload.writeRps'
  | 'workload.concurrentUsers'
  | 'workload.avgObjectKb'
  | 'workload.avgResponseKb'
  | 'workload.networkLatencyMs'
  | 'workload.bandwidthMbps'
  | 'workload.targetAvailability'
  | 'workload.growthFactor'
  | 'workload.dailyDataGb'
  | 'workload.updatePct'
  | 'mentor.title'
  | 'mentor.fab'
  | 'mentor.collapse'
  | 'mentor.evaluate'
  | 'mentor.hint'
  | 'mentor.bottlenecks'
  | 'mentor.improve'
  | 'mentor.missing'
  | 'mentor.own.title'
  | 'mentor.own.note'
  | 'mentor.own.provider'
  | 'mentor.own.model'
  | 'mentor.own.baseUrl'
  | 'mentor.own.key'
  | 'mentor.own.remember'
  | 'mentor.own.save'
  | 'mentor.own.remove'
  | 'mentor.own.active'
  | 'mentor.own.inactive'
  | 'mentor.own.missing_key'
  | 'mentor.own.missing_model'
  | 'mentor.own.insecure_base_url'
  | 'mentor.own.invalid_base_url'
  | 'mentor.ask.placeholder'
  | 'mentor.ask.send'
  | 'mentor.ask.needsOwn'
  | 'mentor.own.locked'
  | 'mentor.error'
  | 'metrics.title'
  | 'metrics.fab'
  | 'metrics.collapse'
  | 'metrics.empty'
  | 'metrics.totalRps'
  | 'metrics.servedRps'
  | 'metrics.readPath'
  | 'metrics.writePath'
  | 'metrics.queueLag'
  | 'metrics.monthlyCost'
  | 'metrics.headroom'
  | 'metrics.avgLatency'
  | 'metrics.p95p99'
  | 'metrics.errorRate'
  | 'metrics.availability'
  | 'metrics.availabilityTip'
  | 'metrics.budgetBurn'
  | 'metrics.slos'
  | 'metrics.met'
  | 'metrics.missed'
  | 'metrics.hottest'
  | 'metrics.activeFailing'
  | 'chaos.quickTitle'
  | 'chaos.clear'
  | 'chaos.labTitle'
  | 'chaos.fab'
  | 'chaos.collapse'
  | 'chaos.blurb'
  | 'chaos.infra'
  | 'chaos.network'
  | 'chaos.reportTitle'
  | 'chaos.reportEmpty'
  | 'chaos.colEvent'
  | 'chaos.colMetrics'
  | 'chaos.colStatus'
  | 'chaos.replicaTip'
  | 'chaos.node.down'
  | 'chaos.node.degraded'
  | 'sim.start'
  | 'sim.stop'
  | 'sim.speed'
  | 'sim.traffic'
  | 'sim.readRatio'
  | 'sim.readPct'
  | 'sim.hint.readHeavy'
  | 'sim.hint.writeHeavy'
  | 'sim.hint.balanced'
  | 'problem.tab'
  | 'problem.heading'
  | 'problem.constraints'
  | 'chaos.report.metrics'
  | 'rarity.normal'
  | 'rarity.magic'
  | 'rarity.rare'
  | 'rarity.unique'
  | 'rarity.rune'
  | 'category.client'
  | 'category.edge'
  | 'category.traffic'
  | 'category.compute'
  | 'category.data'
  | 'category.messaging'
  | 'category.observability'
  | 'category.security'
  | 'canvas.zoomIn'
  | 'canvas.zoomOut'
  | 'canvas.fit'
  | 'canvas.fitHint'
  | 'canvas.linkHintTouch'
  | 'canvas.linkHintDesktop'
  | 'canvas.linkCancel'
  | 'canvas.brandHome'
  | 'sim.ingress'
  | 'sim.clock'
  | 'sim.clockStopped'
  | 'sim.speedStep'
  | 'canvas.modes'
  | 'canvas.mode.design'
  | 'canvas.mode.diagram'
  | 'canvas.rail.label'
  | 'canvas.rail.mission'
  | 'canvas.rail.shortcuts'
  | 'canvas.rail.collapse'
  | 'canvas.hud.label'
  | 'canvas.hand.label'
  | 'canvas.hand.hint'
  | 'canvas.hand.hintDisaster'
  | 'canvas.hand.hintLocked'
  | 'canvas.map'
  | 'canvas.mapHint'
  | 'canvas.minimap'
  | 'canvas.lock'
  | 'canvas.unlock'
  | 'canvas.zoomLevel'
  | 'canvas.status.missionSpare'
  | 'canvas.status.missionShort'
  | 'palette.count'
  | 'palette.search'
  | 'palette.searchClear'
  | 'palette.results'
  | 'palette.result1'
  | 'palette.noResults'
  | 'palette.searchTip'
  | 'palette.suggested'
  | 'palette.footer'
  | 'palette.footerSearch'
  | 'cmd.title'
  | 'cmd.placeholder'
  | 'cmd.empty'
  | 'cmd.group.add'
  | 'cmd.group.mode'
  | 'cmd.group.action'
  | 'cmd.add'
  | 'cmd.searchGrimoire'
  | 'cmd.shortcuts'
  | 'cmd.collapseLeft'
  | 'cmd.collapseRight'
  | 'cmd.zoomIn'
  | 'cmd.zoomOut'
  | 'shortcuts.title'
  | 'shortcuts.close'
  | 'shortcuts.zoom'
  | 'shortcuts.zoomKeys'
  | 'shortcuts.pan'
  | 'shortcuts.panKeys'
  | 'shortcuts.fit'
  | 'shortcuts.waveSpeed'
  | 'shortcuts.wavePause'
  | 'shortcuts.lock'
  | 'shortcuts.map'
  | 'shortcuts.search'
  | 'shortcuts.commands'
  | 'shortcuts.modes'
  | 'shortcuts.simulate'
  | 'shortcuts.undo'
  | 'shortcuts.delete'
  | 'shortcuts.panels'
  | 'shortcuts.help'
  | 'shortcuts.duplicate'
  | 'shortcuts.glossary'
  | 'shortcuts.runeSheet'
  | 'diagram.title'
  | 'diagram.code'
  | 'diagram.preview'
  | 'diagram.copy'
  | 'diagram.copied'
  | 'diagram.download'
  | 'diagram.downloadSvg'
  | 'diagram.empty'
  | 'undo.shortcut'
  | 'redo.shortcut'
  | 'canvas.problem'
  | 'canvas.capacity.ok'
  | 'canvas.capacity.over'
  | 'canvas.capacity.ceiling'
  | 'canvas.capacity.empty'
  | 'canvas.capacity.waitingRoom'
  | 'canvas.capacity.waitingRoomSelf'
  | 'canvas.capacity.waitingRoomCeiling'
  | 'canvas.panels'
  | 'canvas.panelClose'
  | 'canvas.more'
  | 'canvas.costMonth'
  | 'canvas.introLink'
  | 'panel.findings'
  | 'panel.metrics'
  | 'panel.mentor'
  | 'panel.workload'
  | 'panel.chaos'
  | 'canvas.capacity.bottleneckOnly'
  | 'mentor.err.title'
  | 'mentor.err.key'
  | 'mentor.err.limit'
  | 'mentor.err.model'
  | 'mentor.err.timeout'
  | 'mentor.err.network'
  | 'mentor.err.no_key'
  | 'mentor.err.unknown'
  | 'mentor.err.detail'
  | 'mentor.err.providerFallback'
  | 'result.title'
  | 'result.quoteBy'
  | 'result.nav.next'
  | 'result.nav.canvas'
  | 'result.nav.retry'
  | 'result.nav.library'
  | 'result.nav.sessions'
  | 'result.saved'
  | 'result.judgeVersion'
  | 'result.judgeVersionLegacy'
  | 'result.tab.summary'
  | 'result.tab.critical'
  | 'result.tab.improvements'
  | 'result.tab.requirements'
  | 'result.tab.debate'
  | 'confirm.save'
  | 'library.next.title'
  | 'library.next.why'
  | 'library.next.whyOne'
  | 'sessions.score'
  | 'chaos.report.survived'
  | 'chaos.report.failed'
  | 'library.next.first'
  | 'library.next.startGuided'
  | 'library.next.skip'
  | 'library.act.count'
  | 'library.showMore'
  | 'library.introLink'
  | 'library.repoLink'
  | 'library.doneCount'
  | 'library.filter.pending'
  | 'library.filter.label'
  | 'library.sandbox.title'
  | 'library.act.hardNote'
  | 'chaos.clearFailure'
  | 'chaos.clearReport'
  | 'sessions.guest'
  | 'panel.inspector'
  | 'panel.failures'
  | 'node.summary.on'
  | 'node.summary.off'
  | 'node.summary.shards'
  | 'node.summary.partitions'
  | 'node.summary.fanOut'
  | 'node.summary.rpsPerReplica'
  | 'node.role.both'
  | 'node.role.from'
  | 'node.role.to'
  | 'node.role.alone'
  | 'node.metric.in'
  | 'node.metric.out'
  | 'node.metric.origin'
  | 'node.metric.success'
  | 'node.metric.latency'
  | 'node.metric.load'
  | 'node.flag.hot'
  | 'node.flag.warn'
  | 'node.flag.busy'
  | 'node.flag.backlog'
  | 'node.flag.target'
  | 'node.note.refused'
  | 'node.note.failing'
  | 'node.scale.old'
  | 'node.scale.new'
  | 'node.scale.clock'
  | 'node.scale.moving'
  | 'node.scale.balanced'
  | 'node.scale.static'
  | 'node.replicasAria'
  | 'node.deleted'
  | 'inspector.allSettings'
  | 'inspector.none'
  | 'inspector.noneHint'
  | 'inspector.components'
  | 'inspector.connections'
  | 'inspector.capacity'
  | 'inspector.nextTitle'
  | 'inspector.next.empty'
  | 'inspector.next.connect'
  | 'inspector.next.findings'
  | 'inspector.next.simulate'
  | 'inspector.perReplica'
  | 'inspector.perReplicaCost'
  | 'inspector.serverlessAuto'
  | 'inspector.now'
  | 'inspector.configureAll'
  | 'inspector.delete'
  | 'findings.empty'
  | 'findings.severity.blocker'
  | 'findings.severity.major'
  | 'findings.severity.minor'
  | 'findings.show'
  | 'availability.below'
  | 'chaos.targetLabel'
  | 'chaos.targetHint'
  | 'inspector.next.findingsOne'
  | 'sessions.guestNotice'
  | 'sessions.guestNoticeOne'
  | 'sessions.guestLater'
  | 'compare.done'
  | 'versions.today'
  | 'canvas.loadUsersPlaceholder'
  | 'canvas.loadUsersHelp'
  | 'sim.rpsUp'
  | 'sim.rpsDown'
  | 'canvas.land.label'
  | 'canvas.rhand.label'
  | 'canvas.tabbar.label'
  | 'node.line.lat'
  | 'canvas.ctx.nodeLabel'
  | 'canvas.ctx.canvasLabel'
  | 'canvas.ctx.configure'
  | 'canvas.ctx.duplicate'
  | 'canvas.ctx.link'
  | 'canvas.ctx.delete'
  | 'canvas.ctx.addHere'
  | 'mission.sheet.title'
  | 'mission.close'
  | 'mission.requirements'
  | 'mission.coverage'
  | 'mission.coverageLater'
  | 'mission.requirementsEmpty';

export type UiCatalog = Record<UiStringKey, string>;

export const CATALOG_EN: UiCatalog = {
  'notFound.title': 'Page not found',
  'notFound.body': 'This address does not exist in Systems Grimoire.',
  'notFound.home': 'Go to the quest board',
  'share.copyFailed': 'Could not copy automatically. Copy the link below:',
  'share.linkLabel': 'Share link',
  'palette.addAria': 'Add {name} to the canvas',
  'difficulty.easy': 'Easy',
  'difficulty.medium': 'Medium',
  'difficulty.hard': 'Hard',
  'briefing.metrics': 'Scale metrics',
  'briefing.tags': 'Technical domains',
  'briefing.start': 'Start',
  'briefing.peak': 'peak',
  'briefing.explain': 'Explain {label}',
  'req.title': 'Requirements gathering',
  'req.subtitle': 'List functional requirements (what the system does) and non-functional ones (scale, latency, availability).',
  'req.functional': 'Functional (FR)',
  'req.nonFunctional': 'Non-functional (NFR)',
  'req.placeholder': 'Describe the requirement...',
  'req.add': 'Add',
  'req.remove': 'Remove requirement',
  'req.advance': 'Go to canvas',
  'req.advanceAnyway': 'Continue anyway',
  'req.short': 'Type at least {n} characters',
  'req.emptyWarning': "One of the lists has no requirement. What you promise here becomes a goal on the canvas; kept, it raises the score and earns the planning star.",
  'sugg.title': 'Suggestions',
  'sugg.functional': 'Functional',
  'sugg.nonFunctional': 'Non-functional',
  'phase.home': 'Home',
  'settings.title': 'Settings',
  'settings.sound': 'Sounds',
  'submit.cta': 'Finish mission',
  'submit.empty': 'Add at least one component',
  'submit.invalid': 'Invalid graph',
  'judging.title': 'Judging your architecture',
  'judging.analyzing': 'Analyzing architecture…',
  'judging.rigorous': 'Rigorous judge reviewing…',
  'judging.pragmatic': 'Pragmatic judge reviewing…',
  'judging.consensus': 'Reaching consensus…',
  'judging.retry': 'Try again',
  'verdict.PASS': 'Approved',
  'verdict.PARTIAL': 'Partial',
  'verdict.FAIL': 'Failed',
  'coverage.covered': 'Covered',
  'coverage.partial': 'Partial',
  'coverage.missing': 'Missing',
  'coverage.functional': 'Functional',
  'coverage.nonFunctional': 'Non-functional',
  'coverage.title': 'Requirement coverage',
  'coverage.colRequirement': 'Requirement',
  'coverage.colType': 'Type',
  'coverage.colStatus': 'Status',
  'coverage.colExplanation': 'Explanation',
  'result.emptySection': 'No items in this section.',
  'result.howToImprove': 'How to improve: {text}',
  'result.why': 'Why: {text}',
  'result.debate': 'Judges\' debate',
  'result.judgeRigorous': 'Rigorous judge',
  'result.judgePragmatic': 'Pragmatic judge',
  'result.consensus': 'Consensus',
  'result.nextStep': "Next step",
  'confirm.approved.title': 'Design approved',
  'confirm.approved.body': 'Confirm saves this session as approved in your history.',
  'confirm.rejected.title': 'Design failed',
  'confirm.rejected.body': 'Confirm saves this session as failed in your history.',
  'confirm.partial.title': 'Partial design',
  'confirm.partial.body': 'Confirm saves this session as partial in your history.',
  'confirm.back': 'Back',
  'confirm.confirm': 'Confirm',
  'sessions.tab.approved': 'Approved',
  'sessions.tab.rejected': 'Failed',
  'sessions.tab.partial': 'Partial',
  'sessions.tab.in_progress': 'In progress',
  'sessions.badge.approved': 'Approved',
  'sessions.badge.rejected': 'Failed',
  'sessions.badge.partial': 'Partial',
  'sessions.badge.in_progress': 'In progress',
  'sessions.loadFailed': 'Could not load your sessions.',
  'sessions.saveFailed': 'Could not save the session.',
  'error.authRequired': 'Sign in to sync your sessions. Your attempts stay saved in this browser.',
  'library.title': "Quest board",
  'library.subtitle': "Design the systems behind features you use every day: short links, rides, streaming, messaging.",
  'library.sessions': 'My sessions',
  'library.filter.all': "All",
  'library.filter.easy': '◇ Easy',
  'library.filter.medium': '◈ Medium',
  'library.filter.hard': '◆ Hard',
  'library.badge.recommended': 'Recommended',
  'library.badge.tutorial': 'Tutorial',
  'library.badge.completed': 'Completed',
  'library.action.study': 'Practice',
  'library.action.tutorial': 'Start the guided tutorial',
  'guided.skipHint': 'Skip hint',
  'guided.skipTutorial': 'Skip tutorial',
  'library.action.sandbox': "Open the lab",
  'library.sandbox.blurb': "A canvas with no quest. You set RPS, users and SLOs, inject failures and call the Mentor when you want.",
  'library.warn.hard':
    'This is a hard problem — we recommend completing at least one ◇ Easy first. You can continue anyway.',
  'library.locale.en': 'EN',
  'library.locale.ptBR': 'PT-BR',
  'library.badge.new': 'New',
  'library.maintenance': 'Maintenance in progress — new sessions are temporarily unavailable.',
  'sessions.title': 'My sessions',
  'sessions.back': 'Back',
  'sessions.empty': 'No sessions in this status.',
  'sessions.player': 'Player',
  'result.openSessions': 'View in My sessions',
  'result.strengths': 'Strengths',
  'result.critical': 'Critical issues',
  'result.improvements': 'Suggested improvements',
  'result.details': 'Technical details',
  'result.detailsHide': 'Hide technical details',
  'result.scale': 'Scale analysis',
  'continue.cta': 'Continue where I left off',
  'draft.discard': 'Discard draft',
  'share.cta': 'Share',
  'share.copied': 'Link copied',
  'share.invalid': 'This shared link is broken or uses components we do not know. Opening the problem library instead.',
  'notice.close': 'Close',
  'share.oversized': 'Design is too large to share via URL. Export JSON instead.',
  'undo.label': 'Undo',
  'redo.label': 'Redo',
  'auth.signIn': 'Sign in with Google',
  'auth.signOut': 'Sign out',
  'auth.nick.title': 'Choose a public nickname',
  'auth.nick.hint':
    'This unique handle appears on the leaderboard and your saved sessions (3–20 letters, numbers, _ or -).',
  'auth.nick.submit': 'Save nickname',
  'auth.nick.taken': 'That nickname is already taken. Try another.',
  'auth.nick.invalid': 'Invalid nickname. Use 3–20 characters: letters, numbers, _ or -.',
  'auth.merge.title': 'Import guest progress?',
  'auth.merge.body':
    'This device has local sessions from guest play. Import them into your Google account?',
  'auth.merge.yes': 'Import',
  'auth.merge.no': 'Skip',
  'auth.merge.failed': 'Could not import some sessions. You can keep playing.',
  'auth.error': 'Google sign-in failed. You can keep playing as a guest.',
  'auth.ok': 'Signed in successfully.',
  'config.close': 'Close',
  'config.notes': 'Implementation notes',
  'config.notesHint': 'The AI judges read these notes when scoring your design.',
  'config.label': 'Piece name',
  'config.labelLongHint': 'Names longer than ~32 characters may show cut off in the drawing.',
  'config.notesPlaceholder':
    'e.g. cache-aside; 5m TTL; LRU eviction; invalidate on write',
  'config.hitRate': 'Hit rate',
  'config.hitRate.result': 'Resulting hit rate',
  'config.hitRate.cacheHint': '{k} of {n} keys fit in memory. More memory or a longer TTL raises it, and every GB shows up on the bill.',
  'config.hitRate.cdnHint': 'Comes from the TTL: every expiry sends one request back to the origin.',
  'config.cacheTtl': 'Entry TTL (s)',
  'config.ttl': 'TTL (seconds)',
  'config.shardCount': 'Shard count',
  'config.partitioning': 'Partitioning strategy',
  'config.partitionKey': 'Partition key (optional)',
  'config.keySkew': 'Key skew / hot partition',
  'config.durability': 'Durability',
  'config.partitionCount': 'Partition count',
  'config.fanOut': 'Fan-out limit',
  'config.fanOut.hint': 'Most recipients one message reaches. A limit adds no throughput: the gateway delivers a fixed number of messages per second per replica.',
  'config.lbAlgorithm.hint': 'No algorithm creates capacity. least_conn only trims the tail when one instance is slow. In front of a Game Server, only By session keeps a match on one replica.',
  'config.keySkew.hint': 'Share on the hot shard = 1/S + skew × (1 − 1/S). Under skew, each extra shard gives less.',
  'config.kafkaPartitions.hint': 'Workers in parallel = min(workers, partitions). Past that, replicas sit idle.',
  'config.algorithm': 'Algorithm',
  'config.accessPattern': 'Access pattern',
  'config.topologyRole': 'Topology role',
  'config.access.read': 'Read',
  'config.access.write': 'Write',
  'config.access.read_write': 'Read & write',
  'config.topology.primary': 'Primary',
  'config.topology.replica': 'Replica',
  'config.topology.standalone': 'Standalone',
  'config.badge.read': 'R',
  'config.badge.write': 'W',
  'config.badge.read_write': 'R+W',
  'config.badge.replica': 'repl',
  'config.badge.standalone': 'solo',
  'config.advancedShow': 'Advanced settings…',
  'config.advancedHide': 'Hide advanced settings',
  'config.eviction': 'Eviction policy',
  'config.eviction.lru': 'LRU',
  'config.eviction.lfu': 'LFU',
  'config.eviction.ttl': 'TTL',
  'config.maxMemoryGb': 'Max memory (GB)',
  'config.edgeRegions': 'Edge regions',
  'config.replicationFactor': 'Replication factor',
  'config.consistency': 'Consistency',
  'config.consistency.strong': 'Strong',
  'config.consistency.eventual': 'Eventual',
  'config.partitioning.hash': 'Hash',
  'config.partitioning.range': 'Range',
  'config.partitioning.geographic': 'Geographic / spatial',
  'config.partitioning.list': 'List',
  'config.model': 'Data model',
  'config.model.document': 'Document',
  'config.model.kv': 'Key-value',
  'config.model.wide_column': 'Wide column',
  'config.nosqlConsistency.one': 'One',
  'config.nosqlConsistency.quorum': 'Quorum',
  'config.nosqlConsistency.all': 'All',
  'config.delivery': 'Delivery guarantee',
  'config.delivery.at_most_once': 'At most once',
  'config.delivery.at_least_once': 'At least once',
  'config.delivery.exactly_once': 'Exactly once',
  'config.durability.memory': 'Memory',
  'config.durability.disk': 'Disk',
  'config.retentionHours': 'Retention (hours)',
  'config.stickySessions': 'Sticky sessions',
  'config.healthCheck': 'Health check',
  'config.lbAlgorithm.round_robin': 'Round robin',
  'config.lbAlgorithm.least_conn': 'Least connections',
  'config.lbAlgorithm.ip_hash': 'IP hash',
  'config.lbAlgorithm.session': 'By session (matchmaker)',
  'config.limitPerSec': 'Limit per second',
  'config.rateLimitAlgorithm.token_bucket': 'Token bucket',
  'config.rateLimitAlgorithm.sliding_window': 'Sliding window',
  'config.rateLimitAlgorithm.fixed_window': 'Fixed window',
  'config.scope': 'Scope',
  'config.scope.ip': 'Per IP',
  'config.scope.user': 'Per user',
  'config.scope.global': 'Global',
  'config.overflow': 'Excess',
  'config.overflow.reject': 'Reject (429)',
  'config.overflow.wait': 'Wait in line',
  'config.authRequired': 'Auth required',
  'config.timeoutMs': 'Timeout (ms)',
  'config.retryMax': 'Max retries',
  'config.retryBudget': 'Retry budget',
  'config.retryBudget.hint': 'Extra attempts allowed, as a share of traffic. Retrying into a saturated service only adds load.',
  'config.circuitBreaker': 'Circuit breaker',
  'config.circuitBreaker.hint': 'Fails fast when the service behind it is in trouble: at most 1 retry within 10% of the traffic, whatever the fields above say.',
  'config.idempotency': 'Idempotency (Idempotency-Key)',
  'config.idempotency.hint': 'The same key returns the saved response instead of processing again: a retry or a queue redelivery does not write (or charge) twice. Costs one key lookup in the database per write.',
  'config.idempotency.ultimatum': 'This option does nothing in the Ultimatum: its rules came before it.',
  'config.circuitBreaker.ultimatum': 'This option does nothing in the Ultimatum: there, the Circuit breaker relic is what makes the gateway fail fast.',
  'config.storageClass': 'Storage class',
  'config.storageClass.hot': 'Hot',
  'config.storageClass.cold': 'Cold',
  'config.replication': 'Replication',
  'config.storageReplication.single_region': 'Single region',
  'config.storageReplication.multi_region': 'Multi region',
  'config.replicaCount': 'Replica count',
  'config.refreshIntervalSec': 'Refresh interval (sec)',
  'config.tokenTtlSec': 'Token TTL (sec)',
  'config.sessionStore': 'Session store',
  'config.sessionStore.jwt': 'JWT',
  'config.sessionStore.redis': 'In-memory cache',
  'config.sessionStore.sticky': 'Sticky',
  'config.mfa': 'Multi-factor auth',
  'config.stateless': 'Stateless',
  'config.memoryLimit': 'Memory limit',
  'config.memoryLimit.hint': 'A leak kills only the instance that hit its limit, not the host.',
  'config.livenessProbe': 'Liveness probe',
  'config.livenessProbe.hint': 'A stuck or killed instance restarts on its own. With the limit and replicas, a leak costs 1/n for a few seconds.',
  'config.backupPitr': 'Checksums + backup/PITR',
  'config.backupPitr.hint': 'Catches and undoes corruption. Replicas do not: they copy the damaged data. Costs 15% more.',
  'config.readYourWrites': 'Read-your-writes',
  'config.readYourWrites.hint': 'Whoever just wrote reads from the primary: no stale read, more load on the primary.',
  'config.reconnectBackoff': 'Reconnect backoff + handshake limit',
  'config.reconnectBackoff.hint': 'Clients come back spread out (exponential backoff with jitter) instead of all at once.',
  'config.maxRpsPerReplica': 'Max RPS per replica',
  'config.vcpu': 'Instance size',
  'config.vcpu.option': '{n} vCPU',
  'config.rpsPerReplica.result': 'RPS per replica',
  'config.rpsPerReplica.hint': 'vCPU × 1000 ÷ {ms} ms of CPU per request. A bigger instance costs in proportion: ${usd}/month each.',
  'config.tickRate': 'Ticks per second',
  'config.tickRate.option': '{n} ticks/s',
  'config.playersPerMatch': 'Players per match',
  'config.gameMatches.result': 'Per replica',
  'config.gameMatches.value': '{matches} matches · {players} players',
  'config.gameMatches.hint': 'vCPU × 1000 ÷ (ticks × {ms} ms × players); a match never spans two machines. Each input waits half a tick: {wait}. ${usd}/month each.',
  'config.gameServer.hint': 'The match lives in memory: a new replica only gets new matches, and one that falls takes its matches with it. In front of 2+ replicas, use a Load Balancer By session.',
  'config.concurrency': 'Concurrency',
  'config.concurrency.hint': 'Throughput per replica = concurrency ÷ job time (40 ms). 4 at a time is 100 jobs/s.',
  'config.dlq': 'Dead-letter queue',
  'config.channels': 'Channels',
  'config.channel.push': 'Push',
  'config.channel.email': 'Email',
  'config.channel.sms': 'SMS',
  'config.dedupeWindowSec': 'Dedupe window (sec)',
  'config.outboxMode': 'Read mode',
  'config.outboxMode.log_tailing': 'Database log (CDC)',
  'config.outboxMode.polling': 'Polling the outbox table',
  'config.outboxMode.hint': 'Reading the log, the event leaves ~0.1 s after the commit. Polling queries the table: half the interval of delay, one read per event on the database and 60% of the throughput.',
  'config.pollIntervalMs': 'Polling interval',
  'canvas.reps': '{n} reps',
  'canvas.aria.incReplicas': 'Increase replicas',
  'canvas.aria.decReplicas': 'Decrease replicas',
  'canvas.aria.delete': 'Remove component',
  'canvas.aria.config': 'Component settings',
  'palette.title': "Grimoire",
  'palette.fab': 'Components',
  'palette.hint':
    'Tap a component to place it on the canvas. Drag cards and use the ○→ handle to connect.',
  'palette.collapse': 'Minimize components',
  'findings.title': 'Findings',
  'workload.title': 'Workload',
  'workload.fab': 'Workload',
  'workload.collapse': 'Minimize workload',
  'workload.rps': 'RPS',
  'workload.readRps': 'Reads/s',
  'workload.writeRps': 'Writes/s',
  'workload.concurrentUsers': 'Concurrent users',
  'workload.avgObjectKb': 'Avg object (KB)',
  'workload.avgResponseKb': 'Avg response (KB)',
  'workload.networkLatencyMs': 'Network latency (ms)',
  'workload.bandwidthMbps': 'Bandwidth (Mbps)',
  'workload.targetAvailability': 'Target availability %',
  'workload.growthFactor': 'Growth factor',
  'workload.dailyDataGb': 'Daily data (GB)',
  'workload.updatePct': 'Writes that change read keys (%)',
  'mentor.title': 'AI Mentor',
  'mentor.fab': 'Mentor',
  'mentor.collapse': 'Minimize mentor',
  'mentor.evaluate': 'Evaluate architecture',
  'mentor.hint': 'Give me a hint',
  'mentor.bottlenecks': 'Find bottlenecks',
  'mentor.improve': 'How to improve?',
  'mentor.missing': 'Am I missing something?',
  'mentor.own.title': 'Use my own AI',
  'mentor.own.note': 'The key is typed into a vault isolated from the rest of the game and goes straight to the provider. The game never sees the key.',
  'mentor.own.provider': 'Provider',
  'mentor.own.model': 'Model',
  'mentor.own.baseUrl': 'API base URL',
  'mentor.own.key': 'API key',
  'mentor.own.remember': 'Remember in this browser (stored encrypted)',
  'mentor.own.save': 'Save',
  'mentor.own.remove': 'Remove key',
  'mentor.own.active': 'Using your AI',
  'mentor.own.inactive': 'Using the default mentor',
  'mentor.own.missing_key': 'The API key is missing.',
  'mentor.own.missing_model': 'The model name is missing.',
  'mentor.own.insecure_base_url': 'Use https for the base URL (http only for localhost).',
  'mentor.own.invalid_base_url': 'Invalid base URL.',
  'mentor.ask.placeholder': 'Ask about your design (e.g. why did p99 blow up under Instance Crash?)',
  'mentor.ask.send': 'Ask',
  'mentor.ask.needsOwn': 'Free-form questions use your own AI. Set it up under "Use my own AI".',
  'mentor.own.locked': 'Key stored. Unlock it with the vault passphrase.',
  'mentor.error': 'Mentor error',
  'metrics.title': 'Live Metrics',
  'metrics.fab': 'Metrics',
  'metrics.collapse': 'Minimize metrics',
  'metrics.empty': 'Start the simulation or add components to see live metrics.',
  'metrics.totalRps': 'Total RPS',
  'metrics.servedRps': 'Served RPS',
  'metrics.readPath': 'Read p50 / p99',
  'metrics.writePath': 'Write p50 / p99',
  'metrics.queueLag': 'Queue lag (1 min)',
  'metrics.monthlyCost': 'Estimated cost/month',
  'metrics.headroom': 'Holds up to · first to saturate',
  'metrics.avgLatency': 'Avg latency',
  'metrics.p95p99': 'p95 / p99',
  'metrics.errorRate': 'Error rate',
  'metrics.availability': 'Availability',
  'metrics.availabilityTip': 'A lone instance goes down in every deploy and host failure; two behind the load balancer hold.',
  'metrics.budgetBurn': 'Budget burn',
  'metrics.slos': 'Problem SLOs',
  'metrics.met': 'met',
  'metrics.missed': 'missed',
  'metrics.hottest': 'Hottest',
  'metrics.activeFailing': 'Active / failing',
  'sim.start': "Release the horde",
  'sim.stop': 'Stop the horde',
  'sim.speed': 'Speed',
  'sim.traffic': 'Traffic',
  'sim.readRatio': "Read/write",
  'sim.readPct': "{n}% read",
  'sim.hint.readHeavy': 'Read-heavy · {n}% write',
  'sim.hint.writeHeavy': 'Write-heavy · {n}% read',
  'sim.hint.balanced': 'Balanced · {n}% write',
  'problem.tab': 'PROBLEM',
  'problem.heading': 'Problem',
  'problem.constraints': 'Constraints',
  'chaos.report.metrics': 'min avail {avail}% · p99 {p99}',
  'chaos.node.down': 'Down',
  'chaos.node.degraded': 'Degraded',
  'chaos.quickTitle': 'Quick failures',
  'chaos.clear': 'Clear',
  'chaos.labTitle': 'Disaster',
  'chaos.fab': 'Disaster',
  'chaos.collapse': 'Minimize Disaster panel',
  'chaos.blurb':
    'Inject failures into your design. Targeted failures apply to the bottleneck node. Global events affect everything.',
  'chaos.infra': 'Infrastructure Failures',
  'chaos.network': 'Network Failures',
  'chaos.reportTitle': 'Resilience Report',
  'chaos.reportEmpty': 'Inject a failure to populate the resilience report.',
  'chaos.colEvent': 'Event',
  'chaos.colMetrics': 'Metrics',
  'chaos.colStatus': 'Status',
  'chaos.replicaTip':
    'Database replicas add read capacity only; writes stay bound to the single primary.',
  'rarity.normal': "Normal",
  'rarity.magic': "Magic",
  'rarity.rare': "Rare",
  'rarity.unique': "Unique",
  'rarity.rune': "{rarity} rune",
  'category.client': "Client",
  'category.edge': "Edge",
  'category.traffic': "Traffic",
  'category.compute': "Compute",
  'category.data': "Data",
  'category.messaging': "Messaging",
  'category.observability': "Observability",
  'category.security': "Security",
  'canvas.zoomIn': "Zoom in",
  'canvas.zoomOut': "Zoom out",
  'canvas.fit': "Fit",
  'canvas.fitHint': "Fit the whole drawing on screen (F)",
  'canvas.linkHintTouch': "Tap another component to connect",
  'canvas.linkHintDesktop': "Click another component to connect · Esc cancels",
  'canvas.linkCancel': "Cancel",
  'canvas.brandHome': "Systems Grimoire — back to the missions",
  'sim.ingress': "Incoming traffic",
  'sim.clock': "Simulated time",
  'sim.clockStopped': "stopped",
  'sim.speedStep': "Speed {n}×",
  'canvas.modes': "Canvas mode",
  'canvas.mode.design': "Design",
  'canvas.mode.diagram': "Diagram",
  'canvas.rail.label': "Left panels",
  'canvas.rail.mission': "Mission",
  'canvas.rail.shortcuts': "Shortcuts",
  'canvas.rail.collapse': "Collapse left panel (Ctrl+B)",
  'canvas.hud.label': "Simulation",
  'canvas.hand.label': "Drawing tools",
  'canvas.hand.hint': "Scroll zooms at the cursor · Space + drag pans · F fits",
  'canvas.hand.hintDisaster': "Click a card to aim the failure at it",
  'canvas.hand.hintLocked': "Editing locked: navigation only. L unlocks.",
  'canvas.map': "Map",
  'canvas.mapHint': "Show or hide the minimap (M)",
  'canvas.minimap': "Minimap: click or drag to move the view",
  'canvas.lock': "Lock editing (L)",
  'canvas.unlock': "Unlock editing (L)",
  'canvas.zoomLevel': "Zoom {n}%",
  'canvas.status.missionSpare': "at the mission load ({rps} RPS) there is {n}× headroom",
  'canvas.status.missionShort': "does not hold the mission load ({rps} RPS)",
  'palette.count': "{n} components",
  'palette.search': "Search components",
  'palette.searchClear': "Clear search",
  'palette.results': "{n} results for “{q}”",
  'palette.result1': "1 result for “{q}”",
  'palette.noResults': "Nothing for “{q}”. Try by use: “queue”, “counter”, “429”.",
  'palette.searchTip': "Also searches by use: “queue”, “counter”, “429”.",
  'palette.suggested': "Suggested for this mission",
  'palette.footer': "Drag onto the canvas or select and press Enter",
  'palette.footerSearch': "↑ ↓ choose · Enter adds · Esc clears",
  'cmd.title': "Commands",
  'cmd.placeholder': "Type a command or a component",
  'cmd.empty': "No command matches “{q}”",
  'cmd.group.add': "Add component",
  'cmd.group.mode': "Mode",
  'cmd.group.action': "Actions",
  'cmd.add': "Add {name}",
  'cmd.searchGrimoire': "Search the Grimoire",
  'cmd.shortcuts': "Show shortcuts",
  'cmd.collapseLeft': "Collapse or open the left panel",
  'cmd.collapseRight': "Collapse or open the right panel",
  'cmd.zoomIn': "Zoom in",
  'cmd.zoomOut': "Zoom out",
  'shortcuts.title': "Canvas shortcuts",
  'shortcuts.close': "Close shortcuts",
  'shortcuts.zoom': "Zoom at the cursor",
  'shortcuts.zoomKeys': "Wheel · + · −",
  'shortcuts.pan': "Pan the view",
  'shortcuts.panKeys': "Space + drag · middle button",
  'shortcuts.fit': "Fit the drawing",
  'shortcuts.waveSpeed': "Ultimato: start the wave, then speed up / normal speed",
  'shortcuts.wavePause': "Ultimato: pause or resume the wave",
  'shortcuts.lock': "Lock or unlock editing",
  'shortcuts.map': "Minimap",
  'shortcuts.search': "Search the Grimoire",
  'shortcuts.commands': "Command menu",
  'shortcuts.modes': "Design · Disaster · Diagram",
  'shortcuts.simulate': "Release or stop the horde",
  'shortcuts.undo': "Undo · redo",
  'shortcuts.delete': "Delete the selection",
  'shortcuts.panels': "Collapse left · right panel",
  'shortcuts.help': "This list",
  'shortcuts.duplicate': "Duplicate the selected piece",
  'shortcuts.glossary': "Glossary",
  'shortcuts.runeSheet': "Rune sheet (with a rune of the Grimoire focused)",
  'diagram.title': "Drawing as a diagram",
  'diagram.code': "Mermaid code generated from the drawing (read-only)",
  'diagram.preview': "Preview",
  'diagram.copy': "Copy",
  'diagram.copied': "Copied",
  'diagram.download': "Download .mmd",
  'diagram.downloadSvg': "Download SVG",
  'diagram.empty': "Nothing drawn yet. Go back to Design (1) and connect a client to something that answers.",
  'undo.shortcut': "Undo (Ctrl+Z)",
  'redo.shortcut': "Redo (Ctrl+Shift+Z)",
  'canvas.problem': "Problem",
  'canvas.capacity.ok': "Holds up to {rps} RPS; bottleneck: {node}.",
  'canvas.capacity.over': "Over capacity.",
  'canvas.capacity.ceiling': "Holds more than {rps} RPS.",
  'canvas.capacity.empty': "Connect components to see how much traffic the design holds.",
  'canvas.capacity.waitingRoom': "Accepts up to {rps} RPS (bottleneck: {node}), but the waiting room ({room}) only lets {pass} RPS through; the rest waits in line.",
  'canvas.capacity.waitingRoomSelf': "The waiting room ({room}) accepts up to {rps} RPS but only lets {pass} RPS through; the rest waits in line.",
  'canvas.capacity.waitingRoomCeiling': "Accepts more than {rps} RPS, but the waiting room ({room}) only lets {pass} RPS through; the rest waits in line.",
  'canvas.panels': "Panels",
  'canvas.panelClose': "Collapse panels",
  'canvas.more': "More actions",
  'canvas.costMonth': "Cost/month",
  'canvas.introLink': "See the intro",
  'panel.findings': "Findings",
  'panel.metrics': "Metrics",
  'panel.mentor': "Mentor",
  'panel.workload': "Load",
  'panel.chaos': "Disaster",
  'canvas.capacity.bottleneckOnly': "Bottleneck: {node}.",
  'mentor.err.title': "The mentor did not answer",
  'mentor.err.key': "Invalid key or no permission at {provider}. Check the key (and the model's access) in the provider dashboard and paste it again.",
  'mentor.err.limit': "{provider} refused for usage limit or credits. Wait a bit or check your plan.",
  'mentor.err.model': "{provider} did not find this model. Check the model name in the vault.",
  'mentor.err.timeout': "{provider} took too long to answer. Try again.",
  'mentor.err.network': "Could not reach {provider}. Check your connection and try again.",
  'mentor.err.no_key': "No key in use. Open \"Use my AI\" and add one.",
  'mentor.err.unknown': "The mentor could not answer now. Try again in a moment.",
  'mentor.err.detail': "Technical detail",
  'mentor.err.providerFallback': "of the mentor",
  'result.title': "The judges' verdict",
  'result.quoteBy': "Summary from both judges",
  'result.nav.next': "Next quest: {title}",
  'result.nav.canvas': "Back to canvas",
  'result.nav.retry': "Try again",
  'result.nav.library': "Quest board",
  'result.nav.sessions': "My sessions",
  'result.saved': "Saved to your sessions.",
  'result.judgeVersion': 'Judge v{n}',
  'result.judgeVersionLegacy': 'Judge v1 (earlier criterion)',
  'result.tab.summary': "Summary",
  'result.tab.critical': "Critical",
  'result.tab.improvements': "Improvements",
  'result.tab.requirements': "Requirements",
  'result.tab.debate': "Debate",
  'confirm.save': "Save to my sessions",
  'library.next.title': "Pick up where you left off",
  'library.next.why': "Next on the track: you have {n} quests done.",
  'library.next.whyOne': "Next on the track: you have 1 quest done.",
  'sessions.score': "Score {n}",
  'chaos.report.survived': "Survived",
  'chaos.report.failed': "Failed",
  'library.next.first': "First time? Start here, with the walkthrough on.",
  'library.next.startGuided': "Start with the walkthrough",
  'library.next.skip': "I know the basics: show all",
  'library.act.count': "{done} of {total}",
  'library.showMore': "Show the other {n} quests",
  'library.introLink': "See the intro",
  'library.repoLink': "Code on GitHub",
  'library.doneCount': "{done} of {total} done",
  'library.filter.pending': "Not completed",
  'library.filter.label': "Filter quests",
  'library.sandbox.title': "Free lab",
  'library.act.hardNote': "Tip: pass an easy quest first; hard ones assume cache, queues and replicas.",
  'chaos.clearFailure': "Clear failure",
  'chaos.clearReport': "Clear report",
  'sessions.guest': "Guest",
  'library.filter.budget': "With cost cap",
  'library.budget.cap': "Cost cap: {usd}/month",
  'board.summary': "{sealed} of {total} sealed · {stars} of {starsTotal} stars",
  'board.lede': "The five systems interviews ask about most, from a URL shortener to a food delivery app. Each quest tells you the next step while you draw.",
  'board.trail.label': "Quest track",
  'board.tier.tutorial': "Tutorial",
  'board.tier.next': "up next",
  'board.tier.sealed': "sealed",
  'board.lock': "Seal {kind} to unlock.",
  'board.unlocks': "Sealing this one unlocks {kind}.",
  'board.stars': "{n} of {m} stars",
  'board.seal': "Sealed with score {score}",
  'board.action.tutorial': "Start the tutorial",
  'board.action.studyFree': "Practice without the guide",
  'board.side.label': "Off the track",
  'board.diagnosis.title': "Daily diagnosis",
  'board.diagnosis.today': "{date} · {kind}",
  'board.diagnosis.prompt': "After a change, the system stopped meeting the quest goal. Find the cause with as few changes as you can.",
  'board.diagnosis.cta': "Diagnose",
  'board.unlocks.diagnosis': "Sealing this one unlocks {kind} and the daily diagnosis.",
  'board.ult.title': "Ultimatum",
  'board.ult.soon': "Coming soon",
  'board.ult.blurb': "A roguelike run: the system grows every round and failures pile up.",
  'board.ult.cta': "Open the Ultimatum",
  'budget.purse.label': "Cost/month",
  'budget.purse.aria': "Cost per month at the quest load, against the cap",
  'budget.purse.title': "Cost at the quest load ({rps} RPS) against the {cap} cap. The Traffic slider does not change this number; Metrics shows the cost at the current load.",
  'budget.purse.capacity': "Does not hold the quest load",
  'budget.briefing.label': "Cost cap",
  'budget.briefing.value': "{usd}/month",
  'budget.briefing.rule.hard': "Your design is costed at {rps} RPS. Over the cap, it fails.",
  'budget.briefing.rule.soft': "Your design is costed at {rps} RPS. Over the cap, it loses up to 20 points.",
  'budget.result.title': "Cost at the quest load",
  'budget.result.under': "Under the cap",
  'budget.result.near': "Close to the cap",
  'budget.result.over': "Over the cap",
  'budget.result.penalty': "Soft cap: −{n} points",
  'budget.result.hard': "Hard cap: a design over it does not pass",
  'xp.reward': "Reward",
  'versions.button': "Versions",
  'versions.title': "Versions",
  'versions.seal': "Seal current version",
  'versions.empty': "No versions yet. Seal the drawing before a big change so you can compare or go back.",
  'versions.hint': "Pick two to compare.",
  'versions.compare': "Compare",
  'versions.compareCurrent': "Compare with current",
  'versions.pick': "Pick {name}",
  'versions.rename': "Rename",
  'versions.renamePrompt': "Version name",
  'versions.delete': "Delete",
  'versions.close': "Close versions",
  'versions.sealed': "Sealed: {name}",
  'versions.oversize': "This drawing is too big to seal (over 200 KB).",
  'versions.emptyCanvas': "Draw something before sealing a version.",
  'versions.submitted': "Submitted",
  'versions.current': "Current drawing",
  'versions.limit': "Keeps the last 12; judged versions stay longest.",
  'compare.title': "Compare versions",
  'compare.workload': "Compared at {rps} RPS, {read}% reads",
  'compare.metric': "Metric",
  'compare.better': "better",
  'compare.row.headroom': "Headroom",
  'compare.row.maxRps': "Holds up to",
  'compare.row.bottleneck': "Bottleneck",
  'compare.row.readP50': "Read p50",
  'compare.row.readP99': "Read p99",
  'compare.row.writeP99': "Write p99",
  'compare.row.availability': "Availability",
  'compare.row.cost': "Cost/month",
  'compare.row.structural': "Structural score",
  'compare.row.judge': "Judges' score",
  'compare.row.findings': "Findings",
  'compare.restore': "Restore {side}",
  'compare.restored': "{name} is back on the canvas. Undo brings the previous drawing.",
  'compare.close': "Close comparison",
  'compare.showMap': "Map {side}",
  'compare.none': "none",
  'compare.notJudged': "not judged",
  'xp.gained': "+{n} XP",
  'xp.details': "see the math",
  'xp.level': "Level {n} · {title}",
  'xp.levelShort': "Lv{n} {title}",
  'xp.levelUp': "Level up: {n} · {title}",
  'xp.none': "No new XP this time: only a better result than your best counts.",
  'xp.line.quest': "Quest ({score} × {base})",
  'xp.line.interview': "Interview within the 45 minutes",
  'xp.line.budget': "Under 85% of the cost cap",
  'xp.line.alreadyEarned': "Already earned on this quest",
  'xp.line.incident': "Incident (grade {g})",
  'xp.line.postmortem': "Postmortem (grade {g})",
  'xp.line.achievement': "Achievement: {name}",
  'xp.line.star': "Mission star",
  'xp.line.followUp': "Interviewer question",
  'xp.line.estimate': "Correct estimate",
  'xp.achievement': "Achievement: {name}",
  'xp.total': "{xp} XP in total",
  'level.title.apprentice': "Apprentice",
  'level.title.artisan': "Artisan",
  'level.title.architect': "Architect",
  'level.title.masterArchitect': "Master Architect",
  'level.title.archmage': "Archmage",
  'level.title.legend': "Legend",
  'ach.first_seal.name': "First seal",
  'ach.first_seal.desc': "Sealed a mission for the first time.",
  'ach.no_spof.name': "No single point of failure",
  'ach.no_spof.desc': "Sealed a mission with no SPOF in the drawing.",
  'ach.light_purse.name': "Light on the purse",
  'ach.light_purse.desc': "Sealed a mission with a cost cap spending at most 85% of it.",
  'ach.act_1.name': "Act I complete",
  'ach.act_1.desc': "Every easy mission sealed.",
  'ach.act_2.name': "Act II complete",
  'ach.act_2.desc': "Every medium mission sealed.",
  'ach.act_3.name': "Act III complete",
  'ach.act_3.desc': "Every hard mission sealed.",
  'ach.swift.name': "Swift",
  'ach.swift.desc': "Sealed a mission in an interview in half the time (22 min 30 s or less).",
  'ach.flawless.name': "Flawless",
  'ach.flawless.desc': "Sealed a mission with a score of 95 or more.",
  'ach.cartographer.name': "Cartographer",
  'ach.cartographer.desc': "Compared two versions of a design.",
  'ach.survivor.name': "Survivor",
  'ach.survivor.desc': "Grade A or S in an incident.",
  'ach.scribe.name': "Scribe",
  'ach.scribe.desc': "Postmortem graded A or S.",
  'ach.chaos_tamer.name': "Disaster tamer",
  'ach.chaos_tamer.desc': "Survived 5 different failures in the resilience report.",
  'ach.polyglot.name': "Polyglot",
  'ach.polyglot.desc': "Played a quest in Portuguese and in English.",
  'ach.constellation.name': "Constellation",
  'ach.constellation.desc': "Earned every star of one mission.",
  'ach.full_sky.name': "Full sky",
  'ach.full_sky.desc': "Earned all 20 stars.",
  'ach.unaided.name': "Unaided",
  'ach.unaided.desc': "Sealed all 5 missions without opening a level-3 hint and without calling the Mentor.",
  'ach.interviewer.name': "Interviewer",
  'ach.interviewer.desc': "Answered all 15 interviewer questions.",
  'profile.title': "Profile and achievements",
  'profile.open': "Open profile: {level}, {xp} XP",
  'profile.track': "Level up at {next} XP",
  'profile.achievements': "Achievements",
  'profile.locked': "Locked",
  'profile.unlocked': "Unlocked",
  'profile.synced': "Synced with your account",
  'profile.local': "Saved in this browser. Sign in to keep it in your account.",
  'profile.close': "Close profile",
  'panel.incident': "Incident",
  'incident.title': "Incident",
  'incident.banner': "Incident",
  'incident.bannerOpen': "Open the incident panel",
  'incident.start': "Simulate incident",
  'incident.startHint': "A failure hits 10 game seconds in. The SLO and the timeline show how you reacted; afterwards you write the postmortem.",
  'incident.pick': "Failure",
  'incident.random': "Random (by seed)",
  'incident.needGraph': "Draw at least one connected path before simulating an incident.",
  'incident.ack': "Acknowledge alert",
  'incident.acked': "Alert acknowledged",
  'incident.hint': "Ask for a hint",
  'incident.end': "End and write postmortem",
  'incident.writePostmortem': "Write postmortem",
  'incident.pause': "Pause",
  'incident.resume': "Resume",
  'incident.availability': "Availability",
  'incident.p99': "p99 latency",
  'incident.failed': "Failed requests",
  'incident.errorBudget': "Error budget",
  'incident.slo': "SLO {v}",
  'incident.since': "since T+{t}",
  'incident.calm': "Calm: the failure hits at T+0:{s}.",
  'incident.status.calm': "Calm",
  'incident.status.active': "In progress",
  'incident.status.mitigated': "Mitigated",
  'incident.status.ended': "Ended",
  'incident.timeline': "Timeline",
  'incident.seed': "Seed {seed}",
  'incident.chaosLocked': "Quick failures are off while an incident runs: one failure at a time.",
  'incident.tl.onset': "{event}.",
  'incident.tl.onsetTarget': "{event} on {target}.",
  'incident.tl.alertAvailability': "Alert: availability {availability}%, below the {target}% SLO.",
  'incident.tl.alertLatency': "Alert: p99 at {p99} ms, above the {target} ms SLO.",
  'incident.tl.ack': "You acknowledged the alert.",
  'incident.tl.replicas': "{label}: replicas {from} → {to}.",
  'incident.tl.nodeAdded': "Added {label}.",
  'incident.tl.nodeRemoved': "Removed {label}.",
  'incident.tl.config': "{label}: {field} {from} → {to}.",
  'incident.tl.edgeAdded': "New connection {from} → {to}.",
  'incident.tl.edgeRemoved': "Removed connection {from} → {to}.",
  'incident.tl.recover': "Mitigated at T+{ttm}: SLO held for 5 seconds.",
  'incident.tl.noImpact': "No impact: the design held the failure without any change.",
  'incident.tl.end': "End of the drill: the failure was removed.",
  'incident.tl.endEarly': "You ended the incident.",
  'incident.field.hitRate': "hit rate",
  'incident.field.topologyRole': "role",
  'incident.field.shardCount': "shards",
  'incident.field.replicationFactor': "replication factor",
  'incident.field.partitionCount': "partitions",
  'incident.field.concurrency': "concurrency",
  'incident.field.maxRpsPerReplica': "RPS per replica",
  'incident.field.accessPattern': "access",
  'postmortem.title': "Postmortem",
  'postmortem.lede': "Blameless: describe what the system did and what will change, not who made a mistake.",
  'postmortem.incidentGrade': "Incident grade",
  'postmortem.ttd': "Time to detect",
  'postmortem.tta': "Time to acknowledge",
  'postmortem.ttm': "Time to mitigate",
  'postmortem.notMitigated': "not mitigated",
  'postmortem.none': "—",
  'postmortem.summary': "Summary",
  'postmortem.summaryPh': "What happened, in two sentences",
  'postmortem.impact': "Impact",
  'postmortem.impactPrefill': "{d} s of incident · {failed} failed requests · minimum availability {min}% · peak p99 {p99} ms",
  'postmortem.timeline': "Timeline",
  'postmortem.timelineNotes': "Notes on the timeline",
  'postmortem.rootCause': "Root cause",
  'postmortem.rootCausePh': "Which failure, on which component, and why it hurt",
  'postmortem.worked': "What worked",
  'postmortem.didNotWork': "What did not",
  'postmortem.actions': "Actions",
  'postmortem.actionPh': "What will change",
  'postmortem.owner': "Owner (optional)",
  'postmortem.type.prevent': "Prevent",
  'postmortem.type.detect': "Detect",
  'postmortem.type.mitigate': "Mitigate",
  'postmortem.type': "Type",
  'postmortem.addAction': "Add action",
  'postmortem.removeAction': "Remove action {n}",
  'postmortem.lessons': "Lessons",
  'postmortem.submit': "Submit and see the grade",
  'postmortem.grade': "Postmortem grade",
  'postmortem.review': "Ask the mentor to review",
  'postmortem.reviewing': "Reviewing…",
  'postmortem.reviewNote': "The mentor's comment does not change the grade.",
  'postmortem.reviewFailed': "The review did not arrive. The grade above stands.",
  'postmortem.edit': "Edit postmortem",
  'postmortem.close': "Back to canvas",
  'postmortem.rubric.summary': "Summary of at least two sentences",
  'postmortem.rubric.impact': "Impact quotes at least two numbers",
  'postmortem.rubric.rootCause': "Root cause names the failure or the component",
  'postmortem.rubric.actions': "Two actions or more, one to prevent",
  'postmortem.rubric.realFix': "An action that changes the design for this failure",
  'postmortem.rubric.blameless': "Blameless",
  'result.incident': "Test this design in an incident",
  'panel.component': "Component",
  'component.replicas': "Replicas",
  'component.fewer': "One replica less",
  'component.more': "One replica more",
  'component.load': "Load at the current traffic",
  'component.configure': "Configure",
  'component.delete': "Delete component",
  'canvas.load': "Load",
  'canvas.loadTitle': "Load",
  'canvas.loadReads': "Reads (%)",
  'canvas.loadUsers': "Concurrent users",
  'canvas.loadSlo': "Availability target (%)",
  'canvas.loadMore': "All load settings",
  'canvas.loadClose': "Close load",
  'panel.inspector': "Inspector",
  'panel.failures': "Failures",
  'node.summary.on': "yes",
  'node.summary.off': "no",
  'node.summary.shards': "{n} shards",
  'node.summary.partitions': "{n} partitions",
  'node.summary.fanOut': "fan-out {n}",
  'node.summary.rpsPerReplica': "{n} RPS/replica",
  'node.role.both': "Receives from {from} and sends to {to}.",
  'node.role.from': "Receives from {from} and sends nowhere.",
  'node.role.to': "Sends to {to}; nothing reaches it yet.",
  'node.role.alone': "Not connected to anything in the drawing yet.",
  'node.metric.in': "In",
  'node.metric.out': "Out",
  'node.metric.origin': "Out (traffic origin)",
  'node.metric.success': "Success",
  'node.metric.latency': "Latency",
  'node.metric.load': "Load",
  'node.flag.hot': "Bottleneck",
  'node.flag.warn': "Near the limit",
  'node.flag.busy': "At its limit · busy",
  'node.flag.backlog': "Backing up · lag {lag}s",
  'node.flag.target': "Disaster target",
  'node.note.refused': "{n} refused",
  'node.note.failing': "{n} failing",
  'node.scale.old': "Old ×{n}",
  'node.scale.new': "New ×{n}",
  'node.scale.clock': "min {m} of {total}",
  'node.scale.moving': "Matches do not move: the new replicas fill up only with new matches.",
  'node.scale.balanced': "Balanced at min {m}: the old matches have ended.",
  'node.scale.static': "Matches do not move: the new replicas start empty and only catch up with the old ones at min {m} of {total}.",
  'node.replicasAria': "{n} replicas",
  'node.deleted': "{name} deleted.",
  'inspector.allSettings': "All settings",
  'inspector.none': "Nothing selected",
  'inspector.noneHint': "Click a card to see and change the component here.",
  'inspector.components': "Components",
  'inspector.connections': "Connections",
  'inspector.capacity': "Capacity",
  'inspector.nextTitle': "Next step",
  'inspector.next.empty': "Start with the client: search \"web\" in the Grimoire and press Enter.",
  'inspector.next.connect': "Connect the client to something that answers to measure capacity.",
  'inspector.next.findings': "Check the {n} findings and fix the worst first.",
  'inspector.next.simulate': "Release the horde at the mission load and see if it holds.",
  'inspector.perReplica': "Each replica serves {rps} RPS and costs {cost}/month.",
  'inspector.serverlessAuto': "The platform scales on its own up to {rps} RPS; changing replicas does not change capacity.",
  'inspector.perReplicaCost': "Each replica costs {cost}/month.",
  'inspector.now': "Now",
  'inspector.configureAll': "Configure all",
  'inspector.delete': "Delete",
  'findings.empty': "No findings in the drawing right now.",
  'findings.severity.blocker': "critical",
  'findings.severity.major': "warning",
  'findings.severity.minor': "tip",
  'findings.show': "Show on canvas",
  'availability.below': "{n} pp below",
  'chaos.targetLabel': "Target:",
  'chaos.targetHint': "Click a card to aim the failure at it.",
  'inspector.next.findingsOne': "Check the finding and fix it before submitting.",
  'sessions.guestNotice': "You're playing as a guest. These {n} sessions live only in this browser: clearing site data deletes them.",
  'sessions.guestNoticeOne': "You're playing as a guest. This session lives only in this browser: clearing site data deletes it.",
  'sessions.guestLater': "Not now",
  'compare.done': "Close",
  'versions.today': "today",
  'canvas.loadUsersPlaceholder': "e.g. 50,000",
  'canvas.loadUsersHelp': "Empty: traffic comes only from the RPS above.",
  'sim.rpsUp': "Next traffic tier",
  'sim.rpsDown': "Previous traffic tier",
  'canvas.land.label': "Panels and editing",
  'canvas.rhand.label': "Horde and finish",
  'canvas.tabbar.label': "Canvas actions",
  'node.line.lat': "lat.",
  'canvas.ctx.nodeLabel': "Component actions",
  'canvas.ctx.canvasLabel': "Canvas actions",
  'canvas.ctx.configure': "Configure",
  'canvas.ctx.duplicate': "Duplicate",
  'canvas.ctx.link': "Connect to…",
  'canvas.ctx.delete': "Delete",
  'canvas.ctx.addHere': "Add here…",
  'mission.sheet.title': "Mission",
  'mission.close': "Close mission",
  'mission.requirements': "Your requirements",
  'mission.coverage': "{n} of {m} covered in the last submission",
  'mission.coverageLater': "The judges mark what is covered when you submit.",
  'mission.requirementsEmpty': "You wrote no requirements for this mission.",
};

export type { Locale };
