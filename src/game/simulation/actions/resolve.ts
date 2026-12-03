import {
  BATTLE_ACTION_DEFINITIONS,
  HALF_DRAGON_TELEPORT_ACTION_ID,
  WATER_WARRIOR_SHOT_ACTION_ID,
  isVirtActionId,
  type VirtActionId,
} from "../../content/actions";
import { immuneToPhysicalShootingFor, killRewardFor } from "../../content/classes";
import type { BattleUnit, Position, UnitStats } from "../../types";
import type { DeterministicRng } from "../rng";
import { iceShielded, type BattleRuleOptions } from "../rule-options";
import { cloneUnitStatuses, magicGuardCounterFor } from "../status";
import { waterWarriorGroupIn, waterWarriorRootId } from "../water-warrior-split";
import { planIceDisplacement } from "./ice-displacement";
import {
  stompEffectRange,
  techniqueEffectRange,
  techniqueSelectionPath,
  type ActionBattlefield,
  type ActionViewport,
} from "./range-map";
import type {
  ActionBlockReason,
  BattleActionId,
  BattleActionIntent,
  PreparedBattleAction,
  PrayerOutcomeKind,
  SpecialActionAffectedUnit,
} from "./types";

export interface SpecialActionResolutionContext {
  units: readonly BattleUnit[];
  battlefield: ActionBattlefield;
  statsFor: (unit: Pick<BattleUnit, "classId" | "experience" | "side">) => UnitStats;
  viewport?: ActionViewport;
  /**
   * `REMAKE-174` 原版Debug技術測試：以目標為中心的範圍技（落雷、回復）只作用於這一方。
   * 原版的掃描比對 DS:`1EF6`，它記的是所選目標的陣營（`1000:4264`），而除錯選格按絕對
   * 陣營篩目標，所以傷害技是 side 2、輔助技是 side 1，與施法者是哪一方無關。沒有設定時
   * 照一般施法，以施法者為準。施法者自己一律不受自己的傷害技影響（`[SR]`）。
   */
  areaSide?: BattleUnit["side"];
  /**
   * `REMAKE-216` 懷舊規則選項；沒有給時按複刻規則（冰封單位不受攻治、破邪解冰、落點冰封、
   * 連線方向外推）。
   */
  rules?: BattleRuleOptions;
}

const positionKey = ({ x, y }: Position): string => `${x},${y}`;
const copyPosition = ({ x, y }: Position): Position => ({ x, y });
const isFireAction = (actionId: BattleActionId): actionId is "fire-1" | "fire-2" | "fire-3" | "fire-4" =>
  actionId === "fire-1" || actionId === "fire-2" || actionId === "fire-3" || actionId === "fire-4";
const isHealAction = (actionId: BattleActionId): actionId is "heal-1" | "heal-2" | "heal-3" =>
  actionId === "heal-1" || actionId === "heal-2" || actionId === "heal-3";
/**
 * Single-target shots resolved by the shared roll below. The magic archer is
 * deliberately absent: its line splash and doubled selected-target damage are
 * resolved on their own path.
 */
const isSingleTargetShootingAction = (
  actionId: BattleActionId,
): actionId is "archer-shot" | "crossbow-shot" | typeof WATER_WARRIOR_SHOT_ACTION_ID =>
  actionId === "archer-shot"
  || actionId === "crossbow-shot"
  || actionId === WATER_WARRIOR_SHOT_ACTION_ID;

/**
 * `REMAKE-099`: the swift dragon knight's native ~50% PIT coin flip against
 * shots becomes a deterministic immunity, but only to *physical* projectiles —
 * the three single-target shots above. The magic archer is explicitly excluded:
 * its damage is magical, so it is answered by `magicGuard`, not by this trait.
 * That also keeps the magic archer's line splash coherent, since splash never
 * consulted this check for non-selected targets in the first place.
 */
function shootingEvaded(target: BattleUnit): boolean {
  return immuneToPhysicalShootingFor(target.classId);
}

/**
 * `REMAKE-137`: the kill component of shooting and technique experience comes
 * from the shared death scan, not from the effect's own target list. Native
 * `0000:96C2` walks all 2,500 board cells and, for every cell whose slot is at
 * zero life, adds `0000:95DB`'s class reward into `DS:7993` before clearing
 * that single cell. `0000:63CF` returns the total, which each effector hands
 * back as `CX` — shooting `1747:000C+7A`, lightning `1000:7166+0F`. A split
 * water warrior shares one unit slot across up to four cells, so the scan pays
 * its reward once per body, no matter which body took the lethal hit or how
 * many bodies stood inside the effect. Victims are therefore grouped by shared
 * slot: each group pays `bodies x reward` exactly once.
 */
function killRewardTotalFor(
  units: readonly BattleUnit[],
  victims: readonly BattleUnit[],
): number {
  const counted = new Set<string>();
  let total = 0;
  for (const victim of victims) {
    const groupKey = waterWarriorRootId(victim) ?? victim.id;
    if (counted.has(groupKey)) continue;
    counted.add(groupKey);
    total += killRewardFor(victim.classId, victim.side)
      * waterWarriorGroupIn(units, victim).length;
  }
  return total;
}

/**
 * The life a multi-cell effect may still remove, per unit slot.
 *
 * Native `1000:736D` resolves each effect cell to its unit record (`0000:5058`),
 * reads that record's **current** life from `DS:319F`, does
 * `sub ax,[0x6CB7] / jnc / mov ax,0` and writes the clamped result back through
 * `DS:31B9`. A split water warrior's cells all point at one record (`BAT-054`),
 * so one effect drains a single pool: later cells only remove what is left, no
 * effect can take more life than the slot had, and the cell that empties the
 * pool is the one the death scan `0000:96C2` later finds at zero. Every other
 * class owns its cell alone, so its pool is simply its own life.
 *
 * Cells must be drained in the scan's own order — ascending board index, which
 * every caller already sorts by — because that is what decides how much is left
 * for each of them.
 */
function sharedLifePool(): {
  drain: (unit: BattleUnit, requested: number) => { damage: number; died: boolean };
} {
  const remaining = new Map<string, number>();
  return {
    drain(unit, requested) {
      const key = waterWarriorRootId(unit) ?? unit.id;
      const before = remaining.get(key) ?? unit.life;
      const damage = Math.min(before, requested);
      remaining.set(key, before - damage);
      return { damage, died: damage > 0 && damage === before };
    },
  };
}

function defeatedUnitsIn(
  units: readonly BattleUnit[],
  affectedUnits: readonly SpecialActionAffectedUnit[],
): BattleUnit[] {
  return affectedUnits
    .filter(({ died }) => died)
    .map(({ unitId }) => units.find(({ id }) => id === unitId))
    .filter((unit): unit is BattleUnit => Boolean(unit));
}

function affectedUnit(
  unit: BattleUnit,
  patch: Partial<Pick<SpecialActionAffectedUnit,
    "positionAfter" | "lifeAfter" | "experienceAfter" | "actionDisabledAfter" | "statusesAfter"
    | "damage" | "healing" | "blocked" | "blockReason" | "prayerOutcome" | "prayerRolledAmount"
    | "died">>,
): SpecialActionAffectedUnit {
  const positionBefore = copyPosition(unit);
  const positionAfter = patch.positionAfter ? copyPosition(patch.positionAfter) : copyPosition(unit);
  const lifeAfter = patch.lifeAfter ?? unit.life;
  return {
    unitId: unit.id,
    positionBefore,
    positionAfter,
    lifeBefore: unit.life,
    lifeAfter,
    experienceBefore: unit.experience,
    experienceAfter: patch.experienceAfter ?? unit.experience,
    actionDisabledBefore: unit.actionDisabled,
    actionDisabledAfter: patch.actionDisabledAfter ?? unit.actionDisabled,
    statusesBefore: cloneUnitStatuses(unit.statuses),
    statusesAfter: patch.statusesAfter
      ? cloneUnitStatuses(patch.statusesAfter)
      : cloneUnitStatuses(unit.statuses),
    damage: patch.damage ?? 0,
    healing: patch.healing ?? 0,
    blocked: patch.blocked ?? false,
    blockReason: patch.blockReason,
    // Shared-slot victims override this: `lifeAfter` stays a per-cell delta
    // against the group's common life, so only the pool knows who fell.
    died: patch.died ?? lifeAfter === 0,
    moved: positionKey(positionBefore) !== positionKey(positionAfter),
    prayerOutcome: patch.prayerOutcome,
    prayerRolledAmount: patch.prayerRolledAmount,
  };
}

function preparePrayer(
  context: SpecialActionResolutionContext,
  trial: DeterministicRng,
): { affectedUnits: SpecialActionAffectedUnit[]; eligibleUnitIds: string[] } {
  const definition = BATTLE_ACTION_DEFINITIONS.prayer;
  const eligible = context.units
    .filter((unit) => unit.side === definition.scan.eligibleSide)
    .sort((left, right) => left.y * context.battlefield.width + left.x
      - (right.y * context.battlefield.width + right.x));
  const affectedUnits: SpecialActionAffectedUnit[] = [];
  // Split water-warrior bodies all point at one unit slot (BAT-054), and the scan
  // resolves that record again at every cell it visits (`1000:5963 → 0000:5058`).
  // Each body that passes the gate therefore lands its own outcome on the shared
  // record: the healing branch re-reads the record's current life before capping
  // (`1000:5B4D`), and experience and the status words go through the same record
  // writers. A later body starts from whatever the earlier bodies left.
  const sharedRecords = new Map<string, Pick<BattleUnit, "life" | "experience" | "statuses">>();

  for (const candidate of eligible) {
    if ((trial.nextUint() & (1 << definition.scan.gateBit)) === 0) continue;
    const recordKey = waterWarriorRootId(candidate) ?? candidate.id;
    const record = sharedRecords.get(recordKey);
    const unit: BattleUnit = record
      ? { ...candidate, ...record, statuses: cloneUnitStatuses(record.statuses) }
      : candidate;
    const outcomeRoll = trial.between(0, 3);
    const outcome: PrayerOutcomeKind = outcomeRoll === definition.outcomes.healing.roll
      ? "healing"
      : outcomeRoll === definition.outcomes.experience.roll
        ? "experience"
        : outcomeRoll === definition.outcomes.attackUp.roll
          ? "attackUp"
          : "defenseUp";
    const statusesAfter = cloneUnitStatuses(unit.statuses);
    let lifeAfter = unit.life;
    let experienceAfter = unit.experience;
    let healing = 0;
    let blocked = false;
    let blockReason: ActionBlockReason | undefined;
    let prayerRolledAmount: number | undefined;

    if (outcome === "healing") {
      prayerRolledAmount = trial.between(
        definition.outcomes.healing.minimum,
        definition.outcomes.healing.maximum,
      );
      if (iceShielded(unit, context.rules)) {
        blocked = true;
        blockReason = "frozen";
      } else {
        const maximumLife = context.statsFor(unit).maxLife;
        // REMAKE-156, in both rulesets: heal the roll the result text shows. The native
        // write-back (`1000:5B50`) adds DS:522C instead — the lightning wave's leftover
        // threshold, 10 until a wave runs and −11..−26 after — so the original heals a
        // fixed 10, or drains, zeroes or fully heals once anyone has cast lightning.
        healing = Math.min(maximumLife - unit.life, prayerRolledAmount);
        lifeAfter += healing;
      }
    } else if (outcome === "experience") {
      prayerRolledAmount = trial.between(
        definition.outcomes.experience.minimum,
        definition.outcomes.experience.maximum,
      );
      experienceAfter += prayerRolledAmount;
    } else if (outcome === "attackUp") {
      statusesAfter.attackUp = definition.outcomes.attackUp.counter;
    } else {
      statusesAfter.defenseUp = definition.outcomes.defenseUp.counter;
    }

    const affected = affectedUnit(unit, {
      lifeAfter,
      experienceAfter,
      statusesAfter,
      healing,
      blocked,
      blockReason,
      prayerOutcome: outcome,
      prayerRolledAmount,
    });
    sharedRecords.set(recordKey, {
      life: affected.lifeAfter,
      experience: affected.experienceAfter,
      statuses: affected.statusesAfter,
    });
    affectedUnits.push(affected);
  }

  return {
    affectedUnits,
    eligibleUnitIds: eligible.map(({ id }) => id),
  };
}

function prepareSingleTarget(
  intent: BattleActionIntent,
  target: BattleUnit,
  trial: DeterministicRng,
  context: SpecialActionResolutionContext,
): { affected: SpecialActionAffectedUnit; experienceGained: number } {
  const targetMaximumLife = context.statsFor(target).maxLife;
  let damage = 0;
  let healing = 0;
  let blocked = false;
  let blockReason: ActionBlockReason | undefined;
  const targetStatusesAfter = cloneUnitStatuses(target.statuses);

  if (isSingleTargetShootingAction(intent.actionId)) {
    const definition = BATTLE_ACTION_DEFINITIONS[intent.actionId];
    if (iceShielded(target, context.rules)) {
      blocked = true;
      blockReason = "frozen";
    } else if (shootingEvaded(target)) {
      damage = 0;
    } else {
      // REMAKE-009 uses the player-visible action definition for both sides;
      // legacyStrict owns the native side-2 50..89 crossbow range.
      damage = trial.between(definition.damage.minimum, definition.damage.maximum);
    }
  } else if (isFireAction(intent.actionId)) {
    const definition = BATTLE_ACTION_DEFINITIONS[intent.actionId];
    if (iceShielded(target, context.rules)) {
      blocked = true;
      blockReason = "frozen";
    } else {
      // REMAKE-005 classifies fire as magic damage: the guard blocks it and is
      // then consumed. The native per-point tick `0000:64D6 → 783D` already
      // skips guarded targets and `0000:CFFB` clears +0C afterwards, so this
      // is the original rule, not a repair of it.
      const guarded = target.statuses.magicGuard > 0;
      targetStatusesAfter.magicGuard = 0;
      if (guarded) {
        blocked = true;
        blockReason = "magicGuard";
      } else {
        damage = Math.min(
          target.life,
          definition.damage.cap,
          Math.floor(targetMaximumLife * definition.damage.maxLifePercent / 100),
        );
      }
    }
  } else if (isHealAction(intent.actionId)) {
    const definition = BATTLE_ACTION_DEFINITIONS[intent.actionId];
    if (iceShielded(target, context.rules)) {
      blocked = true;
      blockReason = "frozen";
    } else {
      healing = Math.min(
        targetMaximumLife - target.life,
        Math.floor(targetMaximumLife * definition.healing.maxLifePercent / 100),
      );
    }
  } else if (intent.actionId === "attack-up") {
    const definition = BATTLE_ACTION_DEFINITIONS["attack-up"];
    targetStatusesAfter.attackUp = definition.status.counter;
    return {
      affected: affectedUnit(target, { statusesAfter: targetStatusesAfter }),
      experienceGained: definition.experience.base + trial.between(
        definition.experience.randomMinimum,
        definition.experience.randomMaximum,
      ),
    };
  } else if (intent.actionId === "defense-up") {
    const definition = BATTLE_ACTION_DEFINITIONS["defense-up"];
    targetStatusesAfter.defenseUp = definition.status.counter;
    return {
      affected: affectedUnit(target, { statusesAfter: targetStatusesAfter }),
      experienceGained: definition.experience.base + trial.between(
        definition.experience.randomMinimum,
        definition.experience.randomMaximum,
      ),
    };
  } else if (intent.actionId === "magic-guard") {
    const definition = BATTLE_ACTION_DEFINITIONS["magic-guard"];
    // The recipient shares the caster's side, so its side names the phase the
    // cast happens in — REMAKE-140 lets a side-2 guard reach the player phase.
    targetStatusesAfter.magicGuard = magicGuardCounterFor(target.side, definition.status.counter);
    return {
      affected: affectedUnit(target, { statusesAfter: targetStatusesAfter }),
      experienceGained: definition.experience.base + trial.between(
        definition.experience.randomMinimum,
        definition.experience.randomMaximum,
      ),
    };
  } else if (intent.actionId === "poison") {
    const definition = BATTLE_ACTION_DEFINITIONS.poison;
    if (definition.status.immuneClasses.some((classId) => classId === target.classId)) {
      blocked = true;
      blockReason = "classImmune";
    } else {
      targetStatusesAfter.poison = definition.status.counter;
    }
    return {
      affected: affectedUnit(target, {
        statusesAfter: targetStatusesAfter,
        blocked,
        blockReason,
      }),
      experienceGained: definition.experience.base + trial.between(
        definition.experience.randomMinimum,
        definition.experience.randomMaximum,
      ),
    };
  } else if (intent.actionId === "confusion") {
    const definition = BATTLE_ACTION_DEFINITIONS.confusion;
    if (definition.status.immuneClasses.some((classId) => classId === target.classId)) {
      blocked = true;
      blockReason = "classImmune";
    } else {
      targetStatusesAfter.confusion = definition.status.counter;
    }
    return {
      affected: affectedUnit(target, {
        statusesAfter: targetStatusesAfter,
        blocked,
        blockReason,
      }),
      experienceGained: definition.experience.base + trial.between(
        definition.experience.randomMinimum,
        definition.experience.randomMaximum,
      ),
    };
  } else if (intent.actionId === "attack-down") {
    const definition = BATTLE_ACTION_DEFINITIONS["attack-down"];
    targetStatusesAfter.attackDown = definition.status.counter;
    return {
      affected: affectedUnit(target, { statusesAfter: targetStatusesAfter }),
      experienceGained: definition.experience.base + trial.between(
        definition.experience.randomMinimum,
        definition.experience.randomMaximum,
      ),
    };
  } else if (intent.actionId === "defense-down") {
    const definition = BATTLE_ACTION_DEFINITIONS["defense-down"];
    targetStatusesAfter.defenseDown = definition.status.counter;
    return {
      affected: affectedUnit(target, { statusesAfter: targetStatusesAfter }),
      experienceGained: definition.experience.base + trial.between(
        definition.experience.randomMinimum,
        definition.experience.randomMaximum,
      ),
    };
  } else if (intent.actionId === "spell-seal") {
    const definition = BATTLE_ACTION_DEFINITIONS["spell-seal"];
    if (definition.status.immuneClasses.some((classId) => classId === target.classId)) {
      blocked = true;
      blockReason = "classImmune";
    } else {
      targetStatusesAfter.techniqueSeal = definition.status.counter;
    }
    return {
      affected: affectedUnit(target, {
        statusesAfter: targetStatusesAfter,
        blocked,
        blockReason,
      }),
      experienceGained: definition.experience.base + trial.between(
        definition.experience.randomMinimum,
        definition.experience.randomMaximum,
      ),
    };
  } else if (intent.actionId === "dispel") {
    const definition = BATTLE_ACTION_DEFINITIONS.dispel;
    targetStatusesAfter.confusion = 0;
    targetStatusesAfter.attackDown = 0;
    targetStatusesAfter.defenseDown = 0;
    targetStatusesAfter.poison = 0;
    targetStatusesAfter.techniqueSeal = 0;
    return {
      affected: affectedUnit(target, {
        // REMAKE-013 adds the freeze to TR's five cleanses. Native TR never reads
        // the separate ice array, so `REMAKE-216`'s original ice leaves it alone.
        actionDisabledAfter: context.rules?.originalIce ? target.actionDisabled : false,
        statusesAfter: targetStatusesAfter,
      }),
      experienceGained: definition.experience.base + trial.between(
        definition.experience.randomMinimum,
        definition.experience.randomMaximum,
      ),
    };
  } else {
    throw new Error(`unsupported single-target action ${intent.actionId}`);
  }

  const lifeAfter = Math.max(0, Math.min(targetMaximumLife, target.life - damage + healing));
  const targetDied = lifeAfter === 0;
  let experienceGained = 0;
  if (isSingleTargetShootingAction(intent.actionId)) {
    const definition = BATTLE_ACTION_DEFINITIONS[intent.actionId];
    // REMAKE-138: the native archer and crossbow tails roll `0000:72E3` and
    // then `add cx,<flat>` without the `add cx,ax` that every lightning wrapper
    // has, so the roll cannot reach CX. The cast reward is flat and, because
    // the discarded native value came from a PIT read rather than a
    // reproducible sequence, no simulation PRNG draw is consumed for it.
    experienceGained = definition.experience.fixed;
    if (targetDied) experienceGained += killRewardTotalFor(context.units, [target]);
  } else if (isFireAction(intent.actionId)) {
    const definition = BATTLE_ACTION_DEFINITIONS[intent.actionId];
    experienceGained = definition.experience.base + trial.between(
      definition.experience.randomMinimum,
      definition.experience.randomMaximum,
    );
    if (targetDied) experienceGained += killRewardTotalFor(context.units, [target]);
  } else if (isHealAction(intent.actionId)) {
    const definition = BATTLE_ACTION_DEFINITIONS[intent.actionId];
    const q = Math.floor(healing * 10 / targetMaximumLife);
    experienceGained = trial.between(
      definition.experience.randomMinimum,
      definition.experience.randomMaximum,
    ) + (q === 0 ? 0 : q + definition.experience.base);
  }

  return {
    affected: affectedUnit(target, {
      lifeAfter,
      statusesAfter: targetStatusesAfter,
      damage,
      healing,
      blocked,
      blockReason,
    }),
    experienceGained,
  };
}

function prepareMagicArcher(
  actor: BattleUnit,
  target: BattleUnit,
  linePath: readonly Position[] | undefined,
  trial: DeterministicRng,
  context: SpecialActionResolutionContext,
): { affectedUnits: SpecialActionAffectedUnit[]; experienceGained: number; effectCells: PreparedBattleAction["result"]["effectCells"] } {
  const definition = BATTLE_ACTION_DEFINITIONS["magic-archer-shot"];
  if (!linePath) throw new Error("magic archer action requires an explicit line path");
  const path = linePath.map(copyPosition);
  // REMAKE-009 likewise excludes the native side-2 50..59 upper bound.
  const roll = trial.between(
    definition.damage.minimum,
    definition.damage.maximum,
  );
  const halfDamage = Math.floor(roll / 2);
  const lineUnits = path
    .slice(1)
    .map((position) => context.units.find((unit) => unit.x === position.x && unit.y === position.y
      && unit.side !== actor.side && !iceShielded(unit, context.rules)))
    .filter((unit): unit is BattleUnit => Boolean(unit));
  const pool = sharedLifePool();
  const affectedUnits = lineUnits.map((unit) => {
    const statusesAfter = cloneUnitStatuses(unit.statuses);
    const guarded = unit.statuses.magicGuard > 0;
    // REMAKE-099 removes the swift dragon knight's evasion from this path: the
    // magic archer deals magic damage, so `magicGuard` is its only counter.
    statusesAfter.magicGuard = 0;
    const requested = unit.id === target.id
      ? (guarded ? halfDamage : halfDamage * 2)
      : (guarded ? 0 : halfDamage);
    const { damage, died } = pool.drain(unit, requested);
    return affectedUnit(unit, {
      lifeAfter: unit.life - damage,
      damage,
      died,
      blocked: guarded && requested === 0,
      blockReason: guarded && requested === 0 ? "magicGuard" : undefined,
      statusesAfter,
    });
  });
  // REMAKE-138: the magic archer borrows the `3V` handler `0000:CCA4`, which
  // already returns kill + randomBelow(5) + 13; the native branch then adds a
  // second 13 at `0000:72DC`. That duplicate is fixed as an original defect, so
  // only `3V`'s own base and roll survive here — one draw, same shape as every
  // tiered technique.
  const experienceGained = definition.experience.base + trial.between(
    definition.experience.randomMinimum,
    definition.experience.randomMaximum,
  ) + killRewardTotalFor(context.units, defeatedUnitsIn(context.units, affectedUnits));
  return {
    affectedUnits,
    experienceGained,
    effectCells: path.map((position) => ({ position, value: 1 })),
  };
}

/**
 * `REMAKE-174` VIRT（`1V/2V/3V`，只由原版Debug技術測試施放）：`164A:0006` 把傷害輸入減半，從施法者
 * 那一端起對路線上每一格扣一次，再對目標補一次。只扣與目標同一方的單位（DS:`1EF4`）；防魔擋下一次
 * 並用掉。`[SR]` 施法者不受自己的傷害（原版目標與施法者同一方時施法者也挨打，倒下後經驗落到別的
 * 單位記錄上）；與魔弓的 `REMAKE-178` 一樣，只有挨打那一方消耗防魔。經驗為雙方擊倒 + 13 + 0..4。
 */
function prepareVirt(
  actionId: VirtActionId,
  actor: BattleUnit,
  target: BattleUnit,
  linePath: readonly Position[] | undefined,
  trial: DeterministicRng,
  context: SpecialActionResolutionContext,
): { affectedUnits: SpecialActionAffectedUnit[]; experienceGained: number; effectCells: PreparedBattleAction["result"]["effectCells"] } {
  const definition = BATTLE_ACTION_DEFINITIONS[actionId];
  if (!linePath) throw new Error("VIRT requires an explicit line path");
  const path = linePath.map(copyPosition);
  const halfDamage = Math.floor(definition.damage.input / 2);
  const lineUnits = path
    .slice(1)
    .map((position) => context.units.find((unit) => unit.x === position.x && unit.y === position.y
      && unit.id !== actor.id && unit.side === target.side && !iceShielded(unit, context.rules)))
    .filter((unit): unit is BattleUnit => Boolean(unit));
  const pool = sharedLifePool();
  const affectedUnits = lineUnits.map((unit) => {
    const statusesAfter = cloneUnitStatuses(unit.statuses);
    const guarded = unit.statuses.magicGuard > 0;
    statusesAfter.magicGuard = 0;
    const requested = unit.id === target.id
      ? (guarded ? halfDamage : halfDamage * 2)
      : (guarded ? 0 : halfDamage);
    const { damage, died } = pool.drain(unit, requested);
    return affectedUnit(unit, {
      lifeAfter: unit.life - damage,
      damage,
      died,
      blocked: guarded && requested === 0,
      blockReason: guarded && requested === 0 ? "magicGuard" : undefined,
      statusesAfter,
    });
  });
  const experienceGained = definition.experience.base + trial.between(
    definition.experience.randomMinimum,
    definition.experience.randomMaximum,
  ) + killRewardTotalFor(context.units, defeatedUnitsIn(context.units, affectedUnits));
  return {
    affectedUnits,
    experienceGained,
    effectCells: path.map((position) => ({ position, value: 1 })),
  };
}

function prepareWd(
  actor: BattleUnit,
  target: BattleUnit,
  trial: DeterministicRng,
  context: SpecialActionResolutionContext,
): {
  affectedUnits: SpecialActionAffectedUnit[];
  experienceGained: number;
  effectCells: PreparedBattleAction["result"]["effectCells"];
} {
  const definition = BATTLE_ACTION_DEFINITIONS.wd;
  const path = techniqueSelectionPath(
    actor,
    target,
    context.battlefield,
    definition.range.selectionRadius,
    (candidateCount) => candidateCount === 1 ? 0 : trial.between(0, candidateCount - 1),
  );
  if (path.length === 0) throw new Error("WD target has no valid predecessor path");
  const pathKeys = new Set(path.map(positionKey));
  const pool = sharedLifePool();
  const affectedUnits = context.units
    .filter((unit) => unit.side === target.side
      && !iceShielded(unit, context.rules)
      && pathKeys.has(positionKey(unit)))
    .sort((left, right) => path.findIndex((cell) => positionKey(cell) === positionKey(left))
      - path.findIndex((cell) => positionKey(cell) === positionKey(right)))
    .map((unit) => {
      const guarded = unit.statuses.magicGuard > 0;
      const { damage, died } = pool.drain(
        unit,
        guarded ? 0 : definition.damage.perEligibleLineCell,
      );
      return affectedUnit(unit, {
        lifeAfter: unit.life - damage,
        damage,
        died,
        blocked: guarded,
        blockReason: guarded ? "magicGuard" : undefined,
      });
    });
  return {
    affectedUnits,
    experienceGained: definition.experience.fixed,
    effectCells: path.map((position) => ({ position, value: 1 })),
  };
}

function prepareLightning(
  actionId: Extract<BattleActionId, "lightning-1" | "lightning-2" | "lightning-3" | "lightning-4">,
  actor: BattleUnit,
  center: Position,
  context: SpecialActionResolutionContext,
  trial: DeterministicRng,
): { affectedUnits: SpecialActionAffectedUnit[]; experienceGained: number; effectCells: PreparedBattleAction["result"]["effectCells"] } {
  const definition = BATTLE_ACTION_DEFINITIONS[actionId];
  const damageByRangeValue: Readonly<Record<number, number>> = definition.damage.byRangeValue;
  const effect = techniqueEffectRange(
    center,
    context.battlefield.width,
    context.battlefield.height,
    definition.range.effectRadius,
  );
  const pool = sharedLifePool();
  const affectedUnits = context.units
    .filter((unit) => (context.areaSide === undefined
      ? unit.side !== actor.side
      : unit.side === context.areaSide && unit.id !== actor.id) && effect.valueAt(unit) > 0)
    .sort((left, right) => left.y * context.battlefield.width + left.x
      - (right.y * context.battlefield.width + right.x))
    .map((unit) => {
      const statusesAfter = cloneUnitStatuses(unit.statuses);
      const frozen = iceShielded(unit, context.rules);
      const guarded = unit.statuses.magicGuard > 0;
      const blocked = frozen || guarded;
      const blockReason: ActionBlockReason | undefined = frozen
        ? "frozen"
        : guarded
          ? "magicGuard"
          : undefined;
      if (!frozen) statusesAfter.magicGuard = 0;
      const rangeValue = effect.valueAt(unit);
      const { damage, died } = pool.drain(
        unit,
        blocked ? 0 : damageByRangeValue[rangeValue] ?? 0,
      );
      return affectedUnit(unit, {
        statusesAfter,
        blocked,
        blockReason,
        damage,
        died,
        lifeAfter: unit.life - damage,
      });
    });
  return {
    affectedUnits,
    // The native inner effect returns kill rewards first. CB0B/CB28/CB45/CB62
    // then unconditionally make one tier roll and add its base, even if every
    // target was guarded/frozen or nobody died (REMAKE-128).
    experienceGained: killRewardTotalFor(
      context.units,
      defeatedUnitsIn(context.units, affectedUnits),
    ) + definition.experience.base + trial.between(
      definition.experience.randomMinimum,
      definition.experience.randomMaximum,
    ),
    effectCells: effect.cells().map((position) => ({ position, value: effect.valueAt(position) })),
  };
}

function prepareIce(
  actionId: Extract<BattleActionId, "ice-1" | "ice-2" | "ice-3" | "ice-4">,
  actor: BattleUnit,
  center: Position,
  context: SpecialActionResolutionContext,
  trial: DeterministicRng,
): { affectedUnits: SpecialActionAffectedUnit[]; experienceGained: number; effectCells: PreparedBattleAction["result"]["effectCells"] } {
  const definition = BATTLE_ACTION_DEFINITIONS[actionId];
  const { effect, targets } = planIceDisplacement(
    actionId,
    actor,
    center,
    context.units,
    context.battlefield,
    undefined,
    context.rules,
  );
  const affectedUnits = targets.map(({ unit, positionAfter, freezes, blocked, blockReason }) => {
    const statusesAfter = cloneUnitStatuses(unit.statuses);
    if (blockReason === "magicGuard") statusesAfter.magicGuard = 0;
    return affectedUnit(unit, {
      positionAfter,
      // REMAKE-094: the ice bit follows the settled landing cell. Targets shoved
      // onto a value-0 cell leave the effect and keep their action; blocked and
      // stationary targets stay inside and freeze exactly as before.
      actionDisabledAfter: freezes ? true : unit.actionDisabled,
      statusesAfter,
      blocked,
      blockReason,
    });
  });
  // REMAKE-177: one tier roll when the cast acts on at least one target, frozen
  // or pushed. 2C..4C set the native success flag from the freeze loop before
  // any push (`1000:6A3A/6A4A`); 1C's stub never reloads that flag, which the
  // remake treats as a bug. Blocked targets (already frozen, guarded, immune)
  // do not count, even when their guard is consumed. Under original ice an
  // already frozen target is not blocked: the native freeze loop rewrites its
  // bit and sets the flag (REMAKE-221).
  const experienceGained = targets.some(({ blocked }) => !blocked)
    ? trial.between(definition.experience.base + definition.experience.randomMinimum,
      definition.experience.base + definition.experience.randomMaximum)
    : 0;
  return {
    affectedUnits,
    experienceGained,
    effectCells: effect.cells().map((position) => ({ position, value: effect.valueAt(position) })),
  };
}

function prepareRecovery(
  actionId: Extract<BattleActionId, "recovery-1" | "recovery-2" | "recovery-3">,
  actor: BattleUnit,
  center: Position,
  context: SpecialActionResolutionContext,
  trial: DeterministicRng,
): { affectedUnits: SpecialActionAffectedUnit[]; experienceGained: number; effectCells: PreparedBattleAction["result"]["effectCells"] } {
  const definition = BATTLE_ACTION_DEFINITIONS[actionId];
  const effect = techniqueEffectRange(
    center,
    context.battlefield.width,
    context.battlefield.height,
    definition.range.effectRadius,
  );
  let totalActualHealing = 0;
  const affectedUnits = context.units
    .filter((unit) => unit.side === (context.areaSide ?? actor.side) && effect.valueAt(unit) > 0)
    .sort((left, right) => left.y * context.battlefield.width + left.x
      - (right.y * context.battlefield.width + right.x))
    .map((unit) => {
      const frozen = iceShielded(unit, context.rules);
      const rangeValue = effect.valueAt(unit);
      const healingForRangeValue = Object.entries(definition.healing.byRangeValue)
        .find(([value]) => Number(value) === rangeValue)?.[1];
      if (healingForRangeValue === undefined) {
        throw new Error(`${actionId} has no recovery value for range ${rangeValue}`);
      }
      const maximumLife = context.statsFor(unit).maxLife;
      const healing = frozen
        ? 0
        : Math.min(maximumLife - unit.life, healingForRangeValue);
      totalActualHealing += healing;
      return affectedUnit(unit, {
        lifeAfter: unit.life + healing,
        healing,
        blocked: frozen,
        blockReason: frozen ? "frozen" : undefined,
      });
    });
  const quotient = Math.floor(totalActualHealing / definition.experience.divisor);
  const experienceGained = quotient === 0
    ? 0
    : Math.min(quotient, definition.experience.quotientCap)
      + definition.experience.base
      + trial.between(
        definition.experience.randomMinimum,
        definition.experience.randomMaximum,
      );
  return {
    affectedUnits,
    experienceGained,
    effectCells: effect.cells().map((position) => ({ position, value: effect.valueAt(position) })),
  };
}

function prepareStomp(
  actionId: Extract<BattleActionId, "stomp-1" | "stomp-2" | "stomp-3">,
  actor: BattleUnit,
  target: BattleUnit,
  center: Position,
  context: SpecialActionResolutionContext,
  trial: DeterministicRng,
): { affectedUnits: SpecialActionAffectedUnit[]; experienceGained: number; effectCells: PreparedBattleAction["result"]["effectCells"] } {
  const definition = BATTLE_ACTION_DEFINITIONS[actionId];
  const viewport = context.viewport ?? {
    origin: { x: 0, y: 0 },
    width: definition.range.viewportWidth,
    height: definition.range.viewportHeight,
  };
  const effect = stompEffectRange(actor, center, context.battlefield, viewport);
  const pool = sharedLifePool();
  const affectedUnits = context.units
    .filter((unit) => unit.side === target.side && effect.valueAt(unit) > 0)
    .sort((left, right) => left.y * context.battlefield.width + left.x
      - (right.y * context.battlefield.width + right.x))
    .map((unit) => {
      const frozen = iceShielded(unit, context.rules);
      // The roll happens per cell whatever the pool has left, so an already
      // drained group still costs the same PRNG draws.
      const rolledDamage = frozen
        ? 0
        : trial.between(
          definition.damage.base,
          definition.damage.base + definition.damage.randomBelow - 1,
        );
      const { damage, died } = pool.drain(unit, rolledDamage);
      return affectedUnit(unit, {
        lifeAfter: unit.life - damage,
        damage,
        died,
        blocked: frozen,
        blockReason: frozen ? "frozen" : undefined,
      });
    });
  // REMAKE-125: the native stomp handler returned its fixed five points after
  // the shared finalizer had already accumulated kill rewards, silently
  // replacing them. Keep the native per-cast reward and add every defeated
  // unit's normal class reward, counted per board entity like every other
  // death-scan path.
  const killExperience = killRewardTotalFor(
    context.units,
    defeatedUnitsIn(context.units, affectedUnits),
  );
  return {
    affectedUnits,
    experienceGained: definition.experience.fixed + killExperience,
    effectCells: effect.cells().map((position) => ({ position, value: effect.valueAt(position) })),
  };
}

export function prepareSpecialAction(
  intent: BattleActionIntent,
  actor: BattleUnit,
  target: BattleUnit | undefined,
  rng: DeterministicRng,
  context: SpecialActionResolutionContext,
  center: Position,
): PreparedBattleAction {
  const trial = rng.clone();
  let affectedUnits: SpecialActionAffectedUnit[];
  let experienceGained: number;
  let effectCells: PreparedBattleAction["result"]["effectCells"] = [];
  let prayerEligibleUnitIds: readonly string[] | undefined;

  if (intent.actionId === "prayer") {
    const prayer = preparePrayer(context, trial);
    affectedUnits = prayer.affectedUnits;
    prayerEligibleUnitIds = prayer.eligibleUnitIds;
    experienceGained = 0;
  } else if (intent.actionId === "magic-archer-shot") {
    if (!target) throw new Error("magic archer action requires a target unit");
    ({ affectedUnits, experienceGained, effectCells } = prepareMagicArcher(
      actor,
      target,
      intent.linePath,
      trial,
      context,
    ));
  } else if (isVirtActionId(intent.actionId)) {
    if (!target) throw new Error("VIRT requires a target unit");
    ({ affectedUnits, experienceGained, effectCells } = prepareVirt(
      intent.actionId,
      actor,
      target,
      intent.linePath,
      trial,
      context,
    ));
  } else if (intent.actionId === "wd") {
    if (!target) throw new Error("WD action requires a target unit");
    if (iceShielded(target, context.rules)) throw new Error("WD cannot target a frozen unit");
    ({ affectedUnits, experienceGained, effectCells } = prepareWd(
      actor,
      target,
      trial,
      context,
    ));
  } else if (intent.actionId === "lightning-1"
    || intent.actionId === "lightning-2"
    || intent.actionId === "lightning-3"
    || intent.actionId === "lightning-4") {
    ({ affectedUnits, experienceGained, effectCells } = prepareLightning(
      intent.actionId,
      actor,
      center,
      context,
      trial,
    ));
  } else if (intent.actionId === "ice-1"
    || intent.actionId === "ice-2"
    || intent.actionId === "ice-3"
    || intent.actionId === "ice-4") {
    ({ affectedUnits, experienceGained, effectCells } = prepareIce(
      intent.actionId,
      actor,
      center,
      context,
      trial,
    ));
  } else if (intent.actionId === "recovery-1"
    || intent.actionId === "recovery-2"
    || intent.actionId === "recovery-3") {
    ({ affectedUnits, experienceGained, effectCells } = prepareRecovery(
      intent.actionId,
      actor,
      center,
      context,
      trial,
    ));
  } else if (intent.actionId === "stomp-1"
    || intent.actionId === "stomp-2"
    || intent.actionId === "stomp-3") {
    if (!target) throw new Error("stomp action requires a target unit");
    ({ affectedUnits, experienceGained, effectCells } = prepareStomp(
      intent.actionId,
      actor,
      target,
      center,
      context,
      trial,
    ));
  } else if (intent.actionId === HALF_DRAGON_TELEPORT_ACTION_ID) {
    affectedUnits = [affectedUnit(actor, { positionAfter: center })];
    experienceGained = 0;
  } else {
    if (!target) throw new Error("single-target action requires a target unit");
    const single = prepareSingleTarget(intent, target, trial, context);
    affectedUnits = [single.affected];
    experienceGained = single.experienceGained;
  }

  const primary = target
    ? affectedUnits.find(({ unitId }) => unitId === target.id)
    : affectedUnits[0];
  const emptyStatuses = cloneUnitStatuses(target?.statuses ?? actor.statuses);
  return {
    intent,
    result: {
      actionId: intent.actionId,
      actorId: actor.id,
      targetId: target?.id,
      target: copyPosition(center),
      damage: affectedUnits.reduce((total, affected) => total + affected.damage, 0),
      healing: affectedUnits.reduce((total, affected) => total + affected.healing, 0),
      blocked: affectedUnits.length > 0 && affectedUnits.every(({ blocked }) => blocked),
      blockReason: primary?.blockReason,
      targetDied: primary?.died ?? false,
      experienceGained,
      affectedUnits,
      effectCells,
      prayerEligibleUnitIds,
    },
    rngBefore: rng.state,
    rngAfter: trial.state,
    rngCallsBefore: rng.calls,
    rngCallsAfter: trial.calls,
    actorExperienceBefore: actor.experience,
    actorExperienceAfter: intent.actionId === "prayer"
      ? affectedUnits.find(({ unitId }) => unitId === actor.id)?.experienceAfter ?? actor.experience
      : actor.experience + experienceGained,
    targetLifeBefore: primary?.lifeBefore ?? 0,
    targetLifeAfter: primary?.lifeAfter ?? 0,
    targetStatusesBefore: primary?.statusesBefore ?? emptyStatuses,
    targetStatusesAfter: primary?.statusesAfter ?? emptyStatuses,
    affectedUnits,
  };
}
