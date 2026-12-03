import {
  BATTLE_ACTION_DEFINITIONS,
  isShootingActionId,
  shootingActionIdFor,
  techniqueActionIdsFor,
} from "../content/actions";
import {
  classCombatRole,
  classDefinition,
  classTargetPriorityProfile,
  mitigateOrdinaryDamage,
  suppressesOrdinaryCounterFor,
  terrainDefensePercentFor,
} from "../content/classes";
import type { BattleUnit, Position, UnitStats } from "../types";
import type { AlliedAiAction } from "./ai-contracts";
import type { BattleActionId } from "./actions/types";
import { planIceDisplacement } from "./actions/ice-displacement";
import { iceShielded, type BattleRuleOptions } from "./rule-options";
import {
  techniqueEffectRange,
  techniqueSelectionPath,
  type NumericRangeMap,
} from "./actions/range-map";
import { manhattan } from "./grid";

export interface ExpertAiEvaluationContext {
  width: number;
  height: number;
  units: readonly BattleUnit[];
  terrainSlotAt: (position: Position) => number;
  statsFor: (unit: Pick<BattleUnit, "classId" | "experience" | "side">) => UnitStats;
  effectiveStatsFor: (unit: BattleUnit) => UnitStats;
  cache?: ExpertAiEvaluationCache;
  /** `REMAKE-216`：估值與結算讀同一份規則選項，原版冰雪下冰封單位照常是攻治目標。 */
  rules?: BattleRuleOptions;
}

/** All entries belong to one immutable battle-state signature. */
export interface ExpertAiEvaluationCache {
  readonly exposureByKey: Map<string, number>;
  readonly effectRangeByKey: Map<string, NumericRangeMap>;
  readonly selectionPathByKey: Map<string, readonly Position[]>;
  readonly targetThreatByUnitId: Map<string, number>;
}

/**
 * Deterministic, player-state-only estimate used by REMAKE-033. Values are
 * deliberately semantic rather than tied to a class or a particular stage so
 * every enemy action family can enter the same comparison.
 */
export interface ExpertAiUtility {
  guaranteedKills: number;
  wizardHits: number;
  criticalSaves: number;
  effectiveDamage: number;
  effectiveHealing: number;
  control: number;
  support: number;
  targetThreat: number;
  counterRisk: number;
  exposure: number;
  firingDistance: number;
  terrainDefense: number;
  objectiveProgress: number;
  queueAdvance: number;
  trafficRelease: number;
  trafficProgress: number;
  pathLength: number;
  waste: number;
}

export interface ExpertAiCandidateTrace {
  action: AlliedAiAction;
  score: number;
  reasons: readonly string[];
}

export interface ExpertAiDecisionTrace {
  unitId: string;
  policy: "stable-remake-expert";
  chosen?: ExpertAiCandidateTrace;
  candidates: readonly ExpertAiCandidateTrace[];
}

export function emptyExpertAiUtility(): ExpertAiUtility {
  return {
    guaranteedKills: 0,
    wizardHits: 0,
    criticalSaves: 0,
    effectiveDamage: 0,
    effectiveHealing: 0,
    control: 0,
    support: 0,
    targetThreat: 0,
    counterRisk: 0,
    exposure: 0,
    firingDistance: 0,
    terrainDefense: 0,
    objectiveProgress: 0,
    queueAdvance: 0,
    trafficRelease: 0,
    trafficProgress: 0,
    pathLength: 0,
    waste: 0,
  };
}

export function expertAiPriorityBand(utility: ExpertAiUtility): number {
  if (utility.guaranteedKills > 0) return 2_000_000_000;
  if (utility.wizardHits > 0) return 1_000_000_000;
  return 0;
}

export function compareExpertAiPriorityBand(
  left: ExpertAiUtility,
  right: ExpertAiUtility,
): number {
  return expertAiPriorityBand(right) - expertAiPriorityBand(left);
}

/**
 * REMAKE-143: whether an action changes the board in the actor's favour —
 * a kill, a Wizard hit, a save, real damage or healing, a control effect or a
 * non-redundant buff. Positioning value alone (terrain, exposure, progress)
 * does not count; callers that only want attacks and techniques must also
 * check the action kind, because a rest carries its own healing here.
 */
export function isEffectiveExpertUtility(utility: ExpertAiUtility): boolean {
  return utility.guaranteedKills > 0
    || utility.wizardHits > 0
    || utility.criticalSaves > 0
    || utility.effectiveDamage > 0
    || utility.effectiveHealing > 0
    || utility.control > 0
    || utility.support > 0;
}

function countEffectiveWizardHit(
  utility: ExpertAiUtility,
  target: BattleUnit,
  effective: boolean,
): void {
  if (effective && target.classId === "wizard") utility.wizardHits += 1;
}

/**
 * Kills and effective pressure on a Wizard are strict priority bands. The
 * remaining weights compare real HP swing, saves, control and positioning
 * without allowing additive tie-break value to cross either tactical band.
 */
export function expertAiScore(utility: ExpertAiUtility): number {
  return expertAiPriorityBand(utility)
    + utility.guaranteedKills * 1_000_000
    + utility.criticalSaves * 600_000
    + utility.effectiveDamage * 100
    + utility.effectiveHealing * 80
    + utility.control * 100
    + utility.support * 60
    + utility.targetThreat * 10
    - utility.counterRisk * 90
    - utility.exposure * 1_200
    + utility.firingDistance * 100
    + utility.terrainDefense * 15
    + utility.objectiveProgress * 300
    - utility.pathLength * 3
    - utility.waste * 50_000;
}

export function compareExpertAiUtility(
  left: ExpertAiUtility,
  right: ExpertAiUtility,
): number {
  return expertAiScore(right) - expertAiScore(left);
}

export function expertAiReasons(utility: ExpertAiUtility): string[] {
  const reasons: string[] = [];
  if (utility.guaranteedKills > 0) reasons.push(`確定擊殺×${utility.guaranteedKills}`);
  if (utility.wizardHits > 0) reasons.push(`巫師仇恨×${utility.wizardHits}`);
  if (utility.criticalSaves > 0) reasons.push(`緊急救援×${utility.criticalSaves}`);
  if (utility.effectiveDamage > 0) reasons.push(`有效傷害 ${utility.effectiveDamage}`);
  if (utility.effectiveHealing > 0) reasons.push(`有效治療 ${utility.effectiveHealing}`);
  if (utility.control > 0) reasons.push(`控制 ${utility.control}`);
  if (utility.support > 0) reasons.push(`支援 ${utility.support}`);
  if (utility.targetThreat > 0) reasons.push(`目標威脅 ${utility.targetThreat}`);
  if (utility.counterRisk > 0) reasons.push(`反擊風險 ${utility.counterRisk}`);
  if (utility.exposure > 0) reasons.push(`暴露 ${utility.exposure}`);
  if (utility.firingDistance > 0) reasons.push(`射距 ${utility.firingDistance}`);
  if (utility.terrainDefense > 0) reasons.push(`地形防禦 ${utility.terrainDefense}%`);
  if (utility.objectiveProgress > 0) reasons.push(`目標推進 ${utility.objectiveProgress}`);
  if (utility.queueAdvance > 0) reasons.push("隊列推進");
  if (utility.trafficRelease > 0) reasons.push(`讓路×${utility.trafficRelease}`);
  if (utility.trafficProgress > 0) reasons.push(`通路縮短 ${utility.trafficProgress}`);
  if (utility.waste > 0) reasons.push(`無效／重複 ${utility.waste}`);
  if (reasons.length === 0) reasons.push("穩定待命");
  return reasons;
}

export function expertAiCandidateTrace(
  action: AlliedAiAction,
  utility: ExpertAiUtility,
): ExpertAiCandidateTrace {
  return {
    action: {
      ...action,
      path: action.path.map((position) => ({ ...position })),
      ...(action.linePath ? {
        linePath: action.linePath.map((position) => ({ ...position })),
      } : {}),
    },
    score: expertAiScore(utility),
    reasons: expertAiReasons(utility),
  };
}

function targetThreat(context: ExpertAiEvaluationContext, unit: BattleUnit): number {
  const cached = context.cache?.targetThreatByUnitId.get(unit.id);
  if (cached !== undefined) return cached;
  const stats = context.effectiveStatsFor(unit);
  // `level` is the current-profession HUD level (promotion resets experience),
  // while REMAKE-082 keeps target priority independent from menus and combat
  // roles.
  const profile = classTargetPriorityProfile(unit.classId);
  const priorityBonus = profile === "caster" ? 50 : profile === "shooter" ? 30 : 0;
  const threat = stats.attack + stats.level * 8 + priorityBonus;
  context.cache?.targetThreatByUnitId.set(unit.id, threat);
  return threat;
}

function cachedTechniqueEffectRange(
  context: ExpertAiEvaluationContext,
  center: Position,
  effectRadius: number,
): NumericRangeMap {
  const key = `${center.x},${center.y}:${effectRadius}`;
  const cached = context.cache?.effectRangeByKey.get(key);
  if (cached) return cached;
  const range = techniqueEffectRange(center, context.width, context.height, effectRadius);
  context.cache?.effectRangeByKey.set(key, range);
  return range;
}

function cachedTechniqueSelectionPath(
  context: ExpertAiEvaluationContext,
  actor: BattleUnit,
  position: Position,
  target: BattleUnit,
  selectionSeed: number,
): readonly Position[] {
  const key = `${actor.classId}:${position.x},${position.y}:${target.x},${target.y}:${selectionSeed}`;
  const cached = context.cache?.selectionPathByKey.get(key);
  if (cached) return cached;
  const path = techniqueSelectionPath(
    { ...actor, x: position.x, y: position.y },
    target,
    {
      width: context.width,
      height: context.height,
      terrainSlotAt: context.terrainSlotAt,
    },
    selectionSeed,
  );
  context.cache?.selectionPathByKey.set(key, path);
  return path;
}

export function expertExposureAt(
  context: ExpertAiEvaluationContext,
  actor: BattleUnit,
  position: Position,
  ignoredTargetId?: string,
): number {
  const key = `${actor.id}:${position.x},${position.y}:${ignoredTargetId ?? ""}`;
  const cached = context.cache?.exposureByKey.get(key);
  if (cached !== undefined) return cached;
  const exposure = context.units.filter((candidate) => {
    if (candidate.side === actor.side
      || candidate.id === ignoredTargetId
      || candidate.actionDisabled) return false;
    const stats = context.statsFor(candidate);
    let maximumReach = stats.movement + 1;
    const shootingActionId = shootingActionIdFor(candidate.classId, candidate.side);
    if (shootingActionId) {
      maximumReach = Math.max(
        maximumReach,
        stats.movement + BATTLE_ACTION_DEFINITIONS[shootingActionId].range.maximumDistance,
      );
    }
    // Threat reach is a remake-only estimate, so it keeps the raw table words
    // rather than the seed-minus-one cell counts the range maps use. Reading
    // one cell wide here only makes the AI more cautious about standing in a
    // caster's shadow; it never widens a real action.
    if (candidate.statuses.techniqueSeal === 0) {
      if (candidate.classId === "dragon" || candidate.classId === "empress") {
        maximumReach = Math.max(maximumReach, BATTLE_ACTION_DEFINITIONS.wd.range.selectionRadius);
      }
      for (const actionId of techniqueActionIdsFor(candidate)) {
        const definition = BATTLE_ACTION_DEFINITIONS[actionId];
        if (definition.target !== "enemy" && definition.target !== "self-area") continue;
        if (isShootingActionId(actionId)) continue;
        const selectionRadius = "aiCandidateSelectionRadius" in definition.range
          ? definition.range.aiCandidateSelectionRadius
          : "selectionRadius" in definition.range
            ? definition.range.selectionRadius
            : 0;
        const effectExtension = "effectRadius" in definition.range
          ? Math.max(0, definition.range.effectRadius - 1)
          : 0;
        maximumReach = Math.max(
          maximumReach,
          definition.target === "self-area"
            ? effectExtension
            : selectionRadius + effectExtension,
        );
      }
    }
    return manhattan(position, candidate) <= maximumReach;
  }).length;
  context.cache?.exposureByKey.set(key, exposure);
  return exposure;
}

export function expertTacticalScore(utility: ExpertAiUtility): number {
  return expertAiPriorityBand(utility)
    + utility.guaranteedKills * 1_000_000
    + utility.criticalSaves * 600_000
    + utility.effectiveDamage * 100
    + utility.effectiveHealing * 80
    + utility.control * 100
    + utility.support * 60
    + utility.targetThreat * 10
    - utility.counterRisk * 90
    - utility.waste * 50_000;
}

export function expertOrdinaryUtility(
  context: ExpertAiEvaluationContext,
  actor: BattleUnit,
  target: BattleUnit,
  path: readonly Position[],
): ExpertAiUtility {
  const utility = emptyExpertAiUtility();
  const position = path.at(-1) ?? actor;
  const attackerStats = context.effectiveStatsFor(actor);
  const defenderStats = context.effectiveStatsFor(target);
  const terrainDefense = Math.floor(
    defenderStats.defense
    * terrainDefensePercentFor(target.classId, context.terrainSlotAt(target))
    / 100,
  );
  const baseDamage = Math.max(0, attackerStats.attack - defenderStats.defense - terrainDefense);
  // REMAKE-100: model the magic armor warrior's missing-life mitigation, or the
  // AI over-values hitting a wounded one and mis-reads guaranteed kills.
  const minimumDamage = mitigateOrdinaryDamage(target, defenderStats.maxLife, baseDamage + 8);
  const expectedDamage = mitigateOrdinaryDamage(target, defenderStats.maxLife, baseDamage + 11);
  const guaranteedKill = minimumDamage >= target.life;
  utility.guaranteedKills = guaranteedKill ? 1 : 0;
  utility.effectiveDamage = Math.min(target.life, expectedDamage);
  countEffectiveWizardHit(utility, target, utility.effectiveDamage > 0);
  utility.targetThreat = targetThreat(context, target);
  utility.terrainDefense = terrainDefensePercentFor(actor.classId, context.terrainSlotAt(position));
  utility.pathLength = Math.max(0, path.length - 1);
  utility.exposure = expertExposureAt(
    context,
    actor,
    position,
    guaranteedKill ? target.id : undefined,
  );
  if (!guaranteedKill && !suppressesOrdinaryCounterFor(actor.classId)) {
    const attackerTerrainDefense = Math.floor(
      attackerStats.defense * utility.terrainDefense / 100,
    );
    const normalCounter = Math.floor(Math.max(
      0,
      defenderStats.attack - attackerStats.defense - attackerTerrainDefense,
    ) / 2);
    // REMAKE-098 made this exact rather than a worst-case guess: the bone
    // knight now always counters for max(reflected, normal).
    const rawCounter = target.classId === "bone-knight"
      ? Math.max(expectedDamage, normalCounter)
      : normalCounter;
    // REMAKE-100: a wounded magic armor warrior also soaks the counter it eats.
    utility.counterRisk = mitigateOrdinaryDamage(actor, attackerStats.maxLife, rawCounter);
  }
  return utility;
}

export function expertSpecialUtility(
  context: ExpertAiEvaluationContext,
  actor: BattleUnit,
  actionId: BattleActionId,
  target: BattleUnit,
  path: readonly Position[],
  linePath?: readonly Position[],
): ExpertAiUtility {
  const utility = emptyExpertAiUtility();
  const position = path.at(-1) ?? actor;
  utility.terrainDefense = terrainDefensePercentFor(actor.classId, context.terrainSlotAt(position));
  utility.pathLength = Math.max(0, path.length - 1);
  utility.exposure = expertExposureAt(context, actor, position);

  if (actionId === "fire-1" || actionId === "fire-2"
    || actionId === "fire-3" || actionId === "fire-4") {
    const definition = BATTLE_ACTION_DEFINITIONS[actionId];
    const damage = iceShielded(target, context.rules) || target.statuses.magicGuard > 0
      ? 0
      : Math.min(
        target.life,
        definition.damage.cap,
        Math.floor(context.statsFor(target).maxLife * definition.damage.maxLifePercent / 100),
      );
    utility.guaranteedKills = damage >= target.life && damage > 0 ? 1 : 0;
    utility.effectiveDamage = damage;
    utility.support = target.statuses.magicGuard > 0 && !iceShielded(target, context.rules) ? 20 : 0;
    countEffectiveWizardHit(utility, target, damage > 0 || utility.support > 0);
    utility.targetThreat = targetThreat(context, target);
    if (damage === 0 && utility.support === 0) utility.waste = 1;
    return utility;
  }

  if (actionId === "wd") {
    // REMAKE-052: expert ranking uses the stable first predecessor at every
    // tie. Only the committed action consumes gameplay PRNG for the native
    // PIT-influenced walk, so planning cannot peek at or advance randomness.
    const line = cachedTechniqueSelectionPath(
      context,
      actor,
      position,
      target,
      BATTLE_ACTION_DEFINITIONS.wd.range.selectionRadius,
    );
    const lineCells = new Set(line.map((cell) => `${cell.x},${cell.y}`));
    for (const affected of context.units) {
      if (affected.side !== target.side
        || iceShielded(affected, context.rules)
        || affected.statuses.magicGuard > 0
        || !lineCells.has(`${affected.x},${affected.y}`)) continue;
      const damage = Math.min(
        affected.life,
        BATTLE_ACTION_DEFINITIONS.wd.damage.perEligibleLineCell,
      );
      utility.effectiveDamage += damage;
      utility.targetThreat += targetThreat(context, affected);
      countEffectiveWizardHit(utility, affected, damage > 0);
      if (damage >= affected.life && damage > 0) utility.guaranteedKills += 1;
    }
    if (utility.effectiveDamage === 0) utility.waste = 1;
    return utility;
  }

  if (isShootingActionId(actionId)) {
    if (actionId === "magic-archer-shot" && !linePath) {
      utility.waste = 1;
      return utility;
    }
    const definition = BATTLE_ACTION_DEFINITIONS[actionId];
    // REMAKE-099: physical shots cannot touch a swift dragon knight at all, so
    // the shot is pure waste; the magic archer is unaffected by the trait.
    if (target.classId === "swift-dragon-knight" && actionId !== "magic-archer-shot") {
      utility.waste = 1;
      return utility;
    }
    const expectedRoll = Math.floor((definition.damage.minimum + definition.damage.maximum) / 2);
    const guardedMagicShot = actionId === "magic-archer-shot" && target.statuses.magicGuard > 0;
    const selectedDamage = actionId === "magic-archer-shot"
      ? guardedMagicShot
        ? Math.floor(expectedRoll / 2)
        : expectedRoll
      : expectedRoll;
    const minimumDamage = actionId === "magic-archer-shot"
      ? guardedMagicShot
        ? Math.floor(definition.damage.minimum / 2)
        : definition.damage.minimum
      : definition.damage.minimum;
    utility.effectiveDamage = Math.min(target.life, selectedDamage);
    countEffectiveWizardHit(utility, target, utility.effectiveDamage > 0);
    utility.guaranteedKills = minimumDamage >= target.life ? 1 : 0;
    if (utility.guaranteedKills > 0) {
      utility.exposure = expertExposureAt(context, actor, position, target.id);
    }
    utility.targetThreat = targetThreat(context, target);
    utility.firingDistance = manhattan(position, target);
    if (actionId === "magic-archer-shot") {
      const lineCells = new Set(linePath?.map((cell) => `${cell.x},${cell.y}`) ?? []);
      const expectedHalfDamage = Math.floor(expectedRoll / 2);
      const minimumHalfDamage = Math.floor(definition.damage.minimum / 2);
      for (const affected of context.units) {
        if (affected.side === actor.side || affected.id === target.id
          || iceShielded(affected, context.rules)) continue;
        if (!lineCells.has(`${affected.x},${affected.y}`)) continue;
        if (affected.statuses.magicGuard > 0) {
          utility.support += 20;
          countEffectiveWizardHit(utility, affected, true);
          continue;
        }
        const expectedDamage = Math.min(affected.life, expectedHalfDamage);
        utility.effectiveDamage += expectedDamage;
        countEffectiveWizardHit(utility, affected, expectedDamage > 0);
        utility.targetThreat += targetThreat(context, affected);
        if (minimumHalfDamage >= affected.life) {
          utility.guaranteedKills += 1;
        }
      }
    }
    return utility;
  }

  if (actionId === "lightning-1" || actionId === "lightning-2"
    || actionId === "lightning-3" || actionId === "lightning-4") {
    const definition = BATTLE_ACTION_DEFINITIONS[actionId];
    const effect = cachedTechniqueEffectRange(context, target, definition.range.effectRadius);
    const damageByRangeValue: Readonly<Record<number, number>> = definition.damage.byRangeValue;
    for (const affected of context.units.filter((candidate) =>
      candidate.side !== actor.side && effect.valueAt(candidate) > 0)) {
      const rangeValue = effect.valueAt(affected);
      const shielded = iceShielded(affected, context.rules);
      const damage = shielded || affected.statuses.magicGuard > 0
        ? 0
        : Math.min(affected.life, damageByRangeValue[rangeValue] ?? 0);
      utility.effectiveDamage += damage;
      countEffectiveWizardHit(
        utility,
        affected,
        damage > 0 || (affected.statuses.magicGuard > 0 && !shielded),
      );
      if (damage >= affected.life && damage > 0) utility.guaranteedKills += 1;
      utility.targetThreat += targetThreat(context, affected);
      if (affected.statuses.magicGuard > 0 && !shielded) utility.support += 20;
    }
    if (utility.effectiveDamage === 0 && utility.support === 0) utility.waste = 1;
    return utility;
  }

  if (actionId === "ice-1" || actionId === "ice-2"
    || actionId === "ice-3" || actionId === "ice-4") {
    // REMAKE-094: score the same plan the resolver will commit, so a cast that
    // only shoves its targets out of the effect never reads as control — nor as
    // an effective wizard hit for the REMAKE-036 priority band.
    // REMAKE-171: the positioning forecast scores a cast from the cell it would
    // move to, so the plan is centred there and the caster's old cell is free.
    const definition = BATTLE_ACTION_DEFINITIONS[actionId];
    const units = position.x === actor.x && position.y === actor.y
      ? context.units
      : context.units.map((unit) => unit.id === actor.id
        ? { ...unit, x: position.x, y: position.y }
        : unit);
    const { targets } = planIceDisplacement(
      actionId,
      actor,
      position,
      units,
      { width: context.width, height: context.height, terrainSlotAt: context.terrainSlotAt },
      cachedTechniqueEffectRange(context, position, definition.range.effectRadius),
      context.rules,
    );
    for (const { unit: affected, blockReason, freezes } of targets) {
      if (blockReason === "frozen" || blockReason === "classImmune") continue;
      const threat = targetThreat(context, affected);
      if (blockReason === "magicGuard") {
        utility.support += 20;
        utility.targetThreat += threat;
        countEffectiveWizardHit(utility, affected, true);
        continue;
      }
      // REMAKE-221: original ice pushes and re-freezes a target that is already
      // frozen, but that adds no control the board did not already have.
      if (!freezes || affected.actionDisabled) continue;
      utility.control += 120 + threat;
      countEffectiveWizardHit(utility, affected, true);
      utility.targetThreat += threat;
    }
    if (utility.control === 0) utility.waste = 1;
    return utility;
  }

  if (actionId === "heal-1" || actionId === "heal-2" || actionId === "heal-3") {
    const definition = BATTLE_ACTION_DEFINITIONS[actionId];
    const maximumLife = context.statsFor(target).maxLife;
    const healing = iceShielded(target, context.rules)
      ? 0
      : Math.min(
        maximumLife - target.life,
        Math.floor(maximumLife * definition.healing.maxLifePercent / 100),
      );
    utility.effectiveHealing = healing;
    utility.criticalSaves = healing > 0 && target.life * 100 < maximumLife * 40 ? 1 : 0;
    utility.targetThreat = targetThreat(context, target);
    if (healing === 0) utility.waste = 1;
    return utility;
  }

  if (actionId === "recovery-1" || actionId === "recovery-2" || actionId === "recovery-3") {
    const definition = BATTLE_ACTION_DEFINITIONS[actionId];
    const effect = cachedTechniqueEffectRange(context, target, definition.range.effectRadius);
    const healingByRangeValue: Readonly<Record<number, number>> = definition.healing.byRangeValue;
    for (const affected of context.units.filter((candidate) =>
      candidate.side === actor.side && effect.valueAt(candidate) > 0
      && !iceShielded(candidate, context.rules))) {
      const maximumLife = context.statsFor(affected).maxLife;
      const rangeValue = effect.valueAt(affected);
      const healing = Math.min(maximumLife - affected.life, healingByRangeValue[rangeValue] ?? 0);
      utility.effectiveHealing += healing;
      utility.targetThreat += targetThreat(context, affected);
      if (healing > 0 && affected.life * 100 < maximumLife * 40) utility.criticalSaves += 1;
    }
    if (utility.effectiveHealing === 0) utility.waste = 1;
    return utility;
  }

  if (actionId === "stomp-1" || actionId === "stomp-2" || actionId === "stomp-3") {
    const definition = BATTLE_ACTION_DEFINITIONS[actionId];
    const expectedDamage = definition.damage.base
      + Math.floor((definition.damage.randomBelow - 1) / 2);
    const conservativeEffect = cachedTechniqueEffectRange(context, target, 4);
    for (const affected of context.units.filter((candidate) =>
      candidate.side !== actor.side
      && !iceShielded(candidate, context.rules)
      && conservativeEffect.valueAt(candidate) > 0)) {
      utility.effectiveDamage += Math.min(affected.life, expectedDamage);
      countEffectiveWizardHit(utility, affected, expectedDamage > 0);
      if (definition.damage.base >= affected.life) utility.guaranteedKills += 1;
      utility.targetThreat += targetThreat(context, affected);
    }
    if (utility.effectiveDamage === 0) utility.waste = 1;
    return utility;
  }

  if (actionId === "dispel") {
    const harmfulStatuses = target.statuses.confusion
      + target.statuses.attackDown
      + target.statuses.defenseDown
      + target.statuses.poison
      + target.statuses.techniqueSeal;
    // Only the remake's TR thaws a frozen ally (REMAKE-013); native TR never
    // reads the ice array, so under REMAKE-216's original ice a freeze is no
    // reason to cast it.
    const thaws = target.actionDisabled && !context.rules?.originalIce;
    utility.support = harmfulStatuses * 60 + (thaws ? 500 : 0);
    utility.criticalSaves = thaws ? 1 : 0;
    utility.targetThreat = targetThreat(context, target);
    if (utility.support === 0) utility.waste = 1;
    return utility;
  }

  if (actionId === "attack-up" || actionId === "defense-up" || actionId === "magic-guard") {
    const statusValue = actionId === "attack-up"
      ? target.statuses.attackUp
      : actionId === "defense-up"
        ? target.statuses.defenseUp
        : target.statuses.magicGuard;
    // REMAKE-102: the `+20` only reaches a damage table through the ordinary
    // attack chain, and REMAKE-066 never lets a planned caster or shooter open
    // one — the 魔導師 itself included. Their attack value cashes out solely on
    // counters they are meant to avoid, yet a tier-one 巫師 and 魔導師 both show
    // 53 attack against the 戰士's 50, so `攻擊 + 40` used to outbid the escort.
    // REMAKE-140: automatic FM never lands on a 魔導師 — itself included. A
    // flat 120 with the caster usually the highest-threat recipient made
    // self-FM the default every time the guard lapsed, and two casters side by
    // side would simply trade guards every round; either way the caster stood
    // still instead of closing on the allies it exists to cover.
    const guardOnCaster = actionId === "magic-guard" && target.classId === "magic-guide";
    if (statusValue > 0
      || (actionId === "attack-up" && classCombatRole(target.classId) !== "melee")
      || guardOnCaster) {
      utility.waste = 1;
    } else {
      const stats = context.effectiveStatsFor(target);
      utility.support = actionId === "attack-up"
        ? stats.attack + 40
        : actionId === "defense-up"
          ? stats.defense + 30
          : 120;
      utility.targetThreat = targetThreat(context, target);
    }
    return utility;
  }

  if (actionId === "poison" || actionId === "confusion"
    || actionId === "attack-down" || actionId === "defense-down"
    || actionId === "spell-seal") {
    const statusKey = actionId === "poison"
      ? "poison"
      : actionId === "confusion"
        ? "confusion"
        : actionId === "attack-down"
          ? "attackDown"
          : actionId === "defense-down"
            ? "defenseDown"
            : "techniqueSeal";
    const definition = BATTLE_ACTION_DEFINITIONS[actionId];
    const immune = "immuneClasses" in definition.status
      && definition.status.immuneClasses.some((classId) => classId === target.classId);
    // REMAKE-083 treats confusion as the broader disable. Spell seal only
    // matters when the target's primary action menu is actually sealable.
    const spellSealHasEffect = actionId !== "spell-seal"
      || classDefinition(target.classId).actionCategory === "technique";
    // REMAKE-116 mirrors REMAKE-102 on the debuff side: `SA` only moves the
    // panel attack the ordinary-attack chain reads, and REMAKE-066 never lets a
    // planned caster or shooter open one. Shooting and techniques resolve off
    // fixed action tables, so a `-20` on them buys nothing but the counter they
    // are already positioned to avoid.
    const attackDownHasEffect = actionId !== "attack-down"
      || classCombatRole(target.classId) === "melee";
    if (immune || target.statuses[statusKey] > 0 || !spellSealHasEffect || !attackDownHasEffect) {
      utility.waste = 1;
      return utility;
    }
    const threat = targetThreat(context, target);
    utility.control = actionId === "confusion"
      ? 140 + Math.floor(threat / 2)
      : actionId === "poison"
        ? 80 + Math.floor(target.life / 4)
        : actionId === "spell-seal"
          ? 120 + Math.floor(threat / 2)
          : 40 + Math.floor(threat / 4);
    utility.targetThreat = threat;
    countEffectiveWizardHit(utility, target, true);
    return utility;
  }

  utility.waste = 1;
  return utility;
}

export function expertUtilityForAction(
  context: ExpertAiEvaluationContext,
  unit: BattleUnit,
  action: AlliedAiAction,
): ExpertAiUtility {
  const target = action.targetId
    ? context.units.find((candidate) => candidate.id === action.targetId)
    : undefined;
  if (action.kind === "attack" && target) {
    const utility = expertOrdinaryUtility(context, unit, target, action.path);
    utility.trafficRelease = action.trafficRelease ?? 0;
    utility.trafficProgress = action.trafficProgress ?? 0;
    return utility;
  }
  if (action.kind === "special" && action.actionId && target) {
    return expertSpecialUtility(
      context,
      unit,
      action.actionId,
      target,
      action.path,
      action.linePath,
    );
  }
  const utility = emptyExpertAiUtility();
  const destination = action.path.at(-1) ?? unit;
  utility.terrainDefense = terrainDefensePercentFor(unit.classId, context.terrainSlotAt(destination));
  utility.pathLength = Math.max(0, action.path.length - 1);
  utility.exposure = expertExposureAt(context, unit, destination);
  if (action.kind === "rest") {
    const maximumLife = context.statsFor(unit).maxLife;
    utility.effectiveHealing = Math.min(
      maximumLife - unit.life,
      Math.floor(maximumLife * 15 / 100),
    );
    utility.criticalSaves = unit.life * 100 < maximumLife * 40 ? 1 : 0;
  } else if (action.kind === "move") {
    utility.queueAdvance = action.queueAdvance ? 1 : 0;
    if (action.pursuitProgress !== undefined) {
      utility.objectiveProgress = action.pursuitProgress;
    } else {
      const opponents = context.units.filter((candidate) => candidate.side !== unit.side);
      if (opponents.length > 0) {
        const before = Math.min(...opponents.map((candidate) => manhattan(unit, candidate)));
        const after = Math.min(...opponents.map((candidate) => manhattan(destination, candidate)));
        utility.objectiveProgress = Math.max(0, before - after);
      }
    }
  } else if (action.kind === "route-pulse") {
    utility.objectiveProgress = Math.max(1, action.path.length - 1);
    utility.support = 100;
  }
  return utility;
}
