/**
 * Laser Blaster Auto-Turrets:
 *   - Heavy Sentry Turret (`steveo:sentry_turret`): 16m range, twin heavy laser bursts (8 dmg)
 *   - Cyber-Pod Auto-Turret (`steveo:cyber_turret`): 14m range, rapid-fire pop-out wing bursts (4 dmg)
 *
 * Both turrets automatically rotate to face the closest hostile mob with clear
 * line-of-sight and ignore all players and tamed pets.
 */
import {
  EntityDamageCause,
  MolangVariableMap,
  system,
  type Block,
  type Dimension,
  type Entity,
  type Player,
  type Vector3,
} from '@minecraft/server';

import {
  add,
  blockKey,
  centerOf,
  CYBER_TURRET,
  directionFromDelta,
  getSettings,
  isDefenseTarget,
  LASER_CORE_PARTICLE,
  LASER_GLOW_PARTICLE,
  LASER_IMPACT_PARTICLE,
  lengthOf,
  particle,
  scale,
  SENTRY_TURRET,
  setBlockState,
  sound,
  sub,
} from './common';

interface TurretSpec {
  id: string;
  nameKey: string;
  range: number;
  cooldownTicks: number;
  damage: number;
  muzzleHeight: number;
  barrelSpread: number;
  knockback: number;
  pitch: number;
}

const SPECS: Record<string, TurretSpec> = {
  [SENTRY_TURRET]: {
    id: SENTRY_TURRET,
    nameKey: 'tile.steveo:sentry_turret.name',
    range: 16,
    cooldownTicks: 22,
    damage: 8,
    muzzleHeight: 0.62,
    barrelSpread: 0.16,
    knockback: 0.32,
    pitch: 1.25,
  },
  [CYBER_TURRET]: {
    id: CYBER_TURRET,
    nameKey: 'tile.steveo:cyber_turret.name',
    range: 14,
    cooldownTicks: 10,
    damage: 4,
    muzzleHeight: 0.72,
    barrelSpread: 0.34,
    knockback: 0.16,
    pitch: 1.85,
  },
};

const BEAM_SEGMENT = 2.0;
const IDLE_RESET_TICKS = 26;

/** Last tick each turret fired, keyed by blockKey. */
const lastFiredAt = new Map<string, number>();

function hasLineOfSight(dimension: Dimension, from: Vector3, to: Vector3): boolean {
  const delta = sub(to, from);
  const dist = lengthOf(delta);
  if (dist < 0.75) return true;
  const dir = scale(delta, 1 / dist);
  // Start just outside the turret's own block so it never occludes itself.
  const start = add(from, scale(dir, 0.65));
  const checkDist = Math.max(0.2, dist - 0.85);
  try {
    const hit = dimension.getBlockFromRay(start, dir, {
      maxDistance: checkDist,
      includeLiquidBlocks: false,
      includePassableBlocks: false,
    });
    return hit === undefined;
  } catch {
    return false;
  }
}

function drawLaserLine(dimension: Dimension, from: Vector3, to: Vector3, impact: boolean): void {
  const delta = sub(to, from);
  const dist = lengthOf(delta);
  if (dist < 0.1) return;
  const dir = scale(delta, 1 / dist);
  for (let d = 0; d < dist; d += BEAM_SEGMENT) {
    const vars = new MolangVariableMap();
    vars.setVector3('variable.dir', dir);
    vars.setFloat('variable.len', Math.min(BEAM_SEGMENT, dist - d));
    const at = add(from, scale(dir, d));
    particle(dimension, LASER_CORE_PARTICLE, at, vars);
    particle(dimension, LASER_GLOW_PARTICLE, at, vars);
  }
  if (impact) particle(dimension, LASER_IMPACT_PARTICLE, to);
}

function findBestTarget(dimension: Dimension, muzzle: Vector3, range: number): Entity | undefined {
  let candidates: Entity[];
  try {
    candidates = dimension.getEntities({ location: muzzle, maxDistance: range });
  } catch {
    return undefined;
  }
  let best: Entity | undefined;
  let bestDist = Infinity;
  for (const entity of candidates) {
    if (!isDefenseTarget(entity)) continue;
    const targetPos = centerOf(entity);
    const dist = lengthOf(sub(targetPos, muzzle));
    if (dist > range || dist >= bestDist) continue;
    if (!hasLineOfSight(dimension, muzzle, targetPos)) continue;
    best = entity;
    bestDist = dist;
  }
  return best;
}

export function tickTurret(block: Block): void {
  const spec = SPECS[block.typeId];
  if (!spec) return;

  const key = blockKey(block.dimension.id, block.location);
  const now = system.currentTick;

  if (!getSettings().armed) {
    setBlockState(block, 'steveo:active', false);
    return;
  }

  const muzzle: Vector3 = {
    x: block.location.x + 0.5,
    y: block.location.y + spec.muzzleHeight,
    z: block.location.z + 0.5,
  };

  const target = findBestTarget(block.dimension, muzzle, spec.range);
  if (!target) {
    const last = lastFiredAt.get(key) ?? 0;
    if (now - last >= IDLE_RESET_TICKS) {
      setBlockState(block, 'steveo:active', false);
    }
    return;
  }

  // Aim block quadrant toward the hostile target and enter active firing stance.
  const targetPos = centerOf(target);
  const dx = targetPos.x - muzzle.x;
  const dz = targetPos.z - muzzle.z;
  const facing = directionFromDelta(dx, dz);
  setBlockState(block, 'minecraft:cardinal_direction', facing);
  setBlockState(block, 'steveo:active', true);

  const last = lastFiredAt.get(key) ?? 0;
  if (now - last < spec.cooldownTicks) return;
  lastFiredAt.set(key, now);

  // Compute perpendicular right vector for twin-barrel laser origins.
  const horiz = Math.hypot(dx, dz) || 1;
  const rx = -dz / horiz;
  const rz = dx / horiz;
  const fwdX = dx / horiz;
  const fwdZ = dz / horiz;

  const leftMuzzle: Vector3 = {
    x: muzzle.x + fwdX * 0.45 + rx * spec.barrelSpread,
    y: muzzle.y,
    z: muzzle.z + fwdZ * 0.45 + rz * spec.barrelSpread,
  };
  const rightMuzzle: Vector3 = {
    x: muzzle.x + fwdX * 0.45 - rx * spec.barrelSpread,
    y: muzzle.y,
    z: muzzle.z + fwdZ * 0.45 - rz * spec.barrelSpread,
  };

  drawLaserLine(block.dimension, leftMuzzle, targetPos, true);
  drawLaserLine(block.dimension, rightMuzzle, targetPos, false);
  sound(block.dimension, 'mob.blaze.shoot', muzzle, spec.pitch, 0.55);

  try {
    target.applyDamage(spec.damage, { cause: EntityDamageCause.magic });
    if (target.isValid && spec.knockback > 0) {
      target.applyImpulse({
        x: fwdX * spec.knockback,
        y: 0.12,
        z: fwdZ * spec.knockback,
      });
    }
  } catch {
    // Target may have died or become invalid mid-tick.
  }
}

export function onTurretInteract(player: Player, block: Block): void {
  const spec = SPECS[block.typeId];
  if (!spec) return;
  const settings = getSettings();
  const statusKey = settings.armed ? 'security.status.armed' : 'security.status.disarmed';
  player.onScreenDisplay.setActionBar({
    rawtext: [
      { translate: spec.nameKey },
      { text: ' | ' },
      { translate: statusKey },
      { text: ` (${spec.range}m)` },
    ],
  });
}

export function onTurretBroken(dimensionId: string, location: Vector3): void {
  lastFiredAt.delete(blockKey(dimensionId, location));
}
