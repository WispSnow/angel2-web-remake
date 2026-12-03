import { BATTLE_ACTION_DEFINITIONS, type IceActionId } from "../../content/actions";
import { movementRulesFor } from "../../content/classes";
import type { BattleUnit, Position } from "../../types";
import type { BattleRuleOptions } from "../rule-options";
import {
  techniqueEffectRange,
  type ActionBattlefield,
  type NumericRangeMap,
} from "./range-map";
import type { ActionBlockReason } from "./types";

/**
 * `REMAKE-095` replaced the native "down, up, left, right" scan with a radial
 * one; `REMAKE-096` then took the direction set back to these four. The list
 * order survives as the tie-break below, so it stays in native order — and
 * `REMAKE-216`'s original-ice option scans it as is.
 */
const DISPLACEMENT_OFFSETS = [
  { x: 0, y: 1 },
  { x: 0, y: -1 },
  { x: -1, y: 0 },
  { x: 1, y: 0 },
] as const;

type DisplacementOffset = (typeof DISPLACEMENT_OFFSETS)[number];

/**
 * `REMAKE-095`/`REMAKE-096`: the four directions ordered by how closely each
 * matches the caster→target line. They share a length, so the plain integer dot
 * product already is the angle order — no `atan2`, no floating point that could
 * drift between platforms. A target on an exact 45° diagonal ties two
 * directions; `REMAKE-096` breaks that with the native order, which lands it
 * vertically.
 */
function radialOffsetOrder(dx: number, dy: number): readonly DisplacementOffset[] {
  return DISPLACEMENT_OFFSETS
    .map((offset, index) => ({ offset, index, dot: dx * offset.x + dy * offset.y }))
    .sort((left, right) => (right.dot - left.dot) || (left.index - right.index))
    .map(({ offset }) => offset);
}

export interface IcePlannedTarget {
  readonly unit: BattleUnit;
  readonly positionAfter: Position;
  readonly moved: boolean;
  /**
   * `REMAKE-094`: the ice bit follows the settled landing cell, not the cell the
   * target occupied when the range map was built. A target pushed onto a value-0
   * cell leaves the effect and keeps acting; one that cannot be pushed stays on a
   * positive-value cell and freezes as before. Under `REMAKE-216`'s original-ice
   * option every unblocked target freezes, as the native loop writes the bit
   * before any push — and `REMAKE-221` confirms no native push leaves the effect.
   */
  readonly freezes: boolean;
  readonly blocked: boolean;
  readonly blockReason?: ActionBlockReason;
}

export interface IceDisplacementPlan {
  readonly effect: NumericRangeMap;
  readonly targets: readonly IcePlannedTarget[];
}

const positionKey = ({ x, y }: Position): string => `${x},${y}`;

/** Push gate `1000:6948..696E`: only the target's own movement rule `99` refuses a cell. */
const passableFor = (
  unit: Pick<BattleUnit, "classId">,
  position: Position,
  battlefield: ActionBattlefield,
): boolean => (movementRulesFor(unit.classId)[battlefield.terrainSlotAt(position)] ?? 99) < 99;

const isClassImmune = (unit: Pick<BattleUnit, "classId">): boolean =>
  unit.classId === "dragon" || unit.classId === "head" || unit.classId === "hand";

const stationary = (unit: BattleUnit, blockReason: ActionBlockReason): IcePlannedTarget => ({
  unit,
  positionAfter: { x: unit.x, y: unit.y },
  moved: false,
  freezes: false,
  blocked: true,
  blockReason,
});

/**
 * REMAKE-171: the farthest distance from which an AI cast can still freeze a
 * target. The AI candidate gate is a native range seed, so it reaches `seed − 1`
 * cells; and every push gains one range value, so a target on the value-1 ring
 * is shoved out of the effect (REMAKE-094). For 2C/3C/4C both limits fall on
 * the same ring — 4C's is four cells, not the five its effect reaches.
 */
export function iceAiFreezeReach(actionId: IceActionId): number {
  const { range } = BATTLE_ACTION_DEFINITIONS[actionId];
  const candidateSeed = "aiCandidateSelectionRadius" in range
    ? range.aiCandidateSelectionRadius
    : range.selectionRadius;
  return Math.max(1, Math.min(candidateSeed - 1, range.effectRadius - 2));
}

/**
 * Shared by the authoritative resolver and the expert AI scorer so a wizard can
 * never value a cast that its own resolution would turn into a pure shove.
 * Pure: it reads public simulation state only and never touches the gameplay RNG.
 *
 * `REMAKE-216`: with `rules.originalIce` the plan is the native one — see
 * `planNativeIce`. Range geometry, the in-range target set and the magic-guard
 * and dragon/head/hand chains are shared.
 */
export function planIceDisplacement(
  actionId: IceActionId,
  actor: Pick<BattleUnit, "side">,
  center: Position,
  units: readonly BattleUnit[],
  battlefield: ActionBattlefield,
  /** Callers that already hold the range map for this centre may pass it in;
   *  building one walks the whole board and the AI scores many candidates. */
  cachedEffect?: NumericRangeMap,
  rules?: BattleRuleOptions,
): IceDisplacementPlan {
  const definition = BATTLE_ACTION_DEFINITIONS[actionId];
  const effect = cachedEffect ?? techniqueEffectRange(
    center,
    battlefield.width,
    battlefield.height,
    definition.range.effectRadius,
  );
  const inRange = units
    .filter((unit) => unit.side !== actor.side && effect.valueAt(unit) > 0)
    .sort((left, right) => left.y * battlefield.width + left.x
      - (right.y * battlefield.width + right.x));
  const targets = rules?.originalIce === true
    ? planNativeIce(center, inRange, units, effect, battlefield)
    : planRemakeIce(center, inRange, units, effect, battlefield);
  return { effect, targets };
}

/**
 * The remake's single pass (`REMAKE-013`/`REMAKE-036`/`REMAKE-094`/`REMAKE-096`):
 * row-major order, one radial push per target, value 0 is a legal destination,
 * and the freeze follows the landing cell. An already frozen target is left
 * alone (`REMAKE-013` does not stack the freeze).
 */
function planRemakeIce(
  center: Position,
  inRange: readonly BattleUnit[],
  units: readonly BattleUnit[],
  effect: NumericRangeMap,
  battlefield: ActionBattlefield,
): IcePlannedTarget[] {
  const occupied = new Set(units.map(positionKey));
  return inRange.map((unit) => {
    if (unit.actionDisabled) return stationary(unit, "frozen");
    if (unit.statuses.magicGuard > 0) return stationary(unit, "magicGuard");
    if (isClassImmune(unit)) return stationary(unit, "classImmune");

    const currentValue = effect.valueAt(unit);
    // REMAKE-096: every orthogonal push gains exactly one range value, so the
    // candidates are all equidistant and the angle order is the whole ordering
    // — the closest direction first, then the rest as its fallback.
    const destination = radialOffsetOrder(unit.x - center.x, unit.y - center.y)
      .map((offset) => ({ x: unit.x + offset.x, y: unit.y + offset.y }))
      .find((position) => effect.contains(position)
        && effect.valueAt(position) < currentValue
        && !occupied.has(positionKey(position))
        && passableFor(unit, position, battlefield));

    let positionAfter: Position = { x: unit.x, y: unit.y };
    if (destination) {
      occupied.delete(positionKey(unit));
      occupied.add(positionKey(destination));
      positionAfter = destination;
    }
    return {
      unit,
      positionAfter,
      moved: Boolean(destination),
      freezes: effect.valueAt(positionAfter) > 0,
      blocked: false,
    };
  });
}

/** `1000:67C1` calls the scan `1000:6835` six times per ring, once per `UN/50` frame. */
const NATIVE_ICE_SCANS_PER_RING = 6;

/**
 * `REMAKE-221`: the native resolution, read from `1000:6771` (2C..4C share it
 * with 1C's stub).
 *
 * 1. `1000:69CA` freezes before anything moves: every enemy on a positive cell,
 *    unless guarded (`[31ABh] & 8000h`) or `1P/2P/3P`. It never reads the ice
 *    array, so an already frozen target is frozen again — and pushed below.
 * 2. `1000:6814` takes the peak value `R` (the centre); `1000:67C1` then walks
 *    the rings `R-1 .. 1`, scanning the board six times per ring. Each scan
 *    (`1000:6835`) draws the cells equal to the ring and tries to push every
 *    enemy standing on a cell *above* it. The smallest ring is 1, so a target on
 *    the value-1 outer ring is never pushed, and the inner rings move first.
 * 3. A push (`1000:68CA`/`690B`) tries down, up, left, right: the cell must not
 *    be rule `99` for the target, must hold a strictly lower range value and
 *    must be empty. The landing cell's range value is then zeroed
 *    (`1000:69B6..69BE`), so a target moves at most one cell, and a pushed
 *    target never reaches value 0 — neighbours of a value-2+ cell are positive.
 *    A target that fails is tried again in every later scan, so it can follow
 *    a neighbour that moved out after it.
 *
 * Two native details have no remake counterpart: the side-2 refusal on scene
 * 37 (`1000:6936..6942`) only ever meets the head and hands, which are already
 * immune; and the linear `±1` offsets wrap across rows at the map edge, which
 * the remake keeps inside the board like every other push.
 */
function planNativeIce(
  center: Position,
  inRange: readonly BattleUnit[],
  units: readonly BattleUnit[],
  effect: NumericRangeMap,
  battlefield: ActionBattlefield,
): IcePlannedTarget[] {
  const range = Uint8Array.from(effect.values);
  const indexOf = ({ x, y }: Position): number => y * effect.width + x;
  const occupied = new Set(units.map(positionKey));
  const positions = new Map<string, Position>(inRange.map((unit) => [unit.id, { x: unit.x, y: unit.y }]));
  const positionOf = (unit: BattleUnit): Position => positions.get(unit.id) ?? unit;
  const blockReasonOf = (unit: BattleUnit): ActionBlockReason | undefined => unit.statuses.magicGuard > 0
    ? "magicGuard"
    : isClassImmune(unit)
      ? "classImmune"
      : undefined;
  const movers = inRange.filter((unit) => blockReasonOf(unit) === undefined);

  for (let ring = effect.valueAt(center) - 1; ring >= 1; ring -= 1) {
    for (let scan = 0; scan < NATIVE_ICE_SCANS_PER_RING; scan += 1) {
      // Only the target being scanned can move, and its landing cell reads 0
      // afterwards, so the row-major order taken now holds for the whole scan.
      const scanned = movers
        .filter((unit) => (range[indexOf(positionOf(unit))] ?? 0) > ring)
        .sort((left, right) => indexOf(positionOf(left)) - indexOf(positionOf(right)));
      let anyMoved = false;
      for (const unit of scanned) {
        const from = positionOf(unit);
        const value = range[indexOf(from)] ?? 0;
        const destination = DISPLACEMENT_OFFSETS
          .map((offset) => ({ x: from.x + offset.x, y: from.y + offset.y }))
          .find((position) => effect.contains(position)
            && passableFor(unit, position, battlefield)
            && (range[indexOf(position)] ?? 0) < value
            && !occupied.has(positionKey(position)));
        if (!destination) continue;
        occupied.delete(positionKey(from));
        occupied.add(positionKey(destination));
        positions.set(unit.id, destination);
        range[indexOf(destination)] = 0;
        anyMoved = true;
      }
      // The remaining scans of this ring would replay an unchanged board.
      if (!anyMoved) break;
    }
  }

  return inRange.map((unit) => {
    const blockReason = blockReasonOf(unit);
    if (blockReason) return stationary(unit, blockReason);
    const positionAfter = positionOf(unit);
    return {
      unit,
      positionAfter: { x: positionAfter.x, y: positionAfter.y },
      moved: positionAfter.x !== unit.x || positionAfter.y !== unit.y,
      freezes: true,
      blocked: false,
    };
  });
}
