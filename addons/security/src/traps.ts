/**
 * Ground Spikes & Floor Traps:
 *   - Iron Bed of Nails (`steveo:iron_spikes`): retractable 3x3 steel spikes, rapid pierce (5 dmg / 0.6s)
 *   - Hazard Spear Plate (`steveo:hazard_spikes`): 5 heavy lances, heavy pierce (8 dmg / 0.9s + knock-up)
 *   - Split-Leaf Pitfall Hatch (`steveo:pitfall_trap`): disguised oak hatch that swings open to drop mobs below
 *   - Bear-Jaw Snare Trap (`steveo:snare_trap`): snapping iron jaws that bite (7 dmg) and clamp mobs in place
 *
 * All spikes and traps completely ignore players and tamed pets.
 */
import {
  EntityDamageCause,
  system,
  type Block,
  type Entity,
  type Vector3,
} from '@minecraft/server';

import {
  blockKey,
  getSettings,
  HAZARD_SPIKES,
  IRON_SPIKES,
  isDefenseTarget,
  PITFALL_TRAP,
  setBlockState,
  SNARE_TRAP,
  sound,
} from './common';

const SPIKE_RETRACT_TICKS = 22;
const PITFALL_OPEN_TICKS = 50;
const SNARE_CLAMP_TICKS = 60;
const SNARE_REARM_TICKS = 74;

/** Active timer/cooldown state per trap block key. */
const spikeActiveUntil = new Map<string, number>();
const spikeNextHit = new Map<string, number>();
const pitfallCloseAt = new Map<string, number>();

interface SnareState {
  clampedId: string | undefined;
  sprungAt: number;
  secondBiteDone: boolean;
}
const snareStates = new Map<string, SnareState>();

/**
 * Finds all targetable mobs currently standing on or just above `block`.
 * Uses a generous vertical window so slabs, soul sand, and thin trap plates
 * never miss a mob's feet.
 */
function mobsOnBlock(block: Block): Entity[] {
  const cx = block.location.x + 0.5;
  const cy = block.location.y + 0.35;
  const cz = block.location.z + 0.5;
  let nearby: Entity[];
  try {
    nearby = block.dimension.getEntities({ location: { x: cx, y: cy, z: cz }, maxDistance: 1.45 });
  } catch {
    return [];
  }
  const bx = block.location.x;
  const by = block.location.y;
  const bz = block.location.z;
  return nearby.filter((e) => {
    if (!isDefenseTarget(e)) return false;
    const loc = e.location;
    return (
      loc.x >= bx - 0.2 &&
      loc.x <= bx + 1.2 &&
      loc.z >= bz - 0.2 &&
      loc.z <= bz + 1.2 &&
      loc.y >= by - 0.25 &&
      loc.y <= by + 1.25
    );
  });
}

// ---------- Ground Spikes ----------

function triggerSpikes(block: Block, targets: Entity[]): void {
  const isHazard = block.typeId === HAZARD_SPIKES;
  const key = blockKey(block.dimension.id, block.location);
  const now = system.currentTick;
  const wasActive = block.permutation.getState('steveo:active' as never) === true;

  spikeActiveUntil.set(key, now + SPIKE_RETRACT_TICKS);
  if (!wasActive) {
    setBlockState(block, 'steveo:active', true);
    sound(block.dimension, 'tile.piston.out', block.location, isHazard ? 0.9 : 1.35, 0.75);
  }

  const nextHit = spikeNextHit.get(key) ?? 0;
  if (now < nextHit) return;

  const interval = isHazard ? 18 : 12;
  const damage = isHazard ? 8 : 5;
  spikeNextHit.set(key, now + interval);

  let hitAny = false;
  for (const mob of targets) {
    try {
      if (mob.applyDamage(damage, { cause: EntityDamageCause.thorns })) {
        hitAny = true;
        if (isHazard && mob.isValid) {
          mob.addEffect('slowness', 25, { amplifier: 1, showParticles: false });
          mob.applyImpulse({ x: 0, y: 0.26, z: 0 });
        }
      }
    } catch {
      // Mob may have died.
    }
  }
  if (hitAny) {
    sound(block.dimension, 'damage.thorns', block.location, isHazard ? 0.85 : 1.25, 0.7);
  }
}

export function onSpikesStep(block: Block, entity: Entity | undefined): void {
  if (!getSettings().armed || !entity || !isDefenseTarget(entity)) return;
  triggerSpikes(block, [entity]);
}

export function tickSpikes(block: Block): void {
  if (block.typeId !== IRON_SPIKES && block.typeId !== HAZARD_SPIKES) return;
  const key = blockKey(block.dimension.id, block.location);
  const now = system.currentTick;

  if (!getSettings().armed) {
    setBlockState(block, 'steveo:active', false);
    spikeActiveUntil.delete(key);
    return;
  }

  const targets = mobsOnBlock(block);
  if (targets.length > 0) {
    triggerSpikes(block, targets);
    return;
  }

  const activeUntil = spikeActiveUntil.get(key);
  const isActive = block.permutation.getState('steveo:active' as never) === true;
  if (isActive && (activeUntil === undefined || now >= activeUntil)) {
    setBlockState(block, 'steveo:active', false);
    spikeActiveUntil.delete(key);
    sound(block.dimension, 'tile.piston.in', block.location, 1.2, 0.45);
  }
}

// ---------- Split-Leaf Pitfall Hatch ----------

function openPitfall(block: Block, targets: Entity[]): void {
  const key = blockKey(block.dimension.id, block.location);
  const now = system.currentTick;
  const wasOpen = block.permutation.getState('steveo:open' as never) === true;

  pitfallCloseAt.set(key, now + PITFALL_OPEN_TICKS);
  if (!wasOpen) {
    setBlockState(block, 'steveo:open', true);
    sound(block.dimension, 'open.iron_trapdoor', block.location, 1.1, 0.85);
  }

  // Pull stepped-on mobs smoothly toward the shaft center and nudge down so edges never catch them.
  const cx = block.location.x + 0.5;
  const cz = block.location.z + 0.5;
  for (const mob of targets) {
    try {
      if (!mob.isValid) continue;
      const dx = cx - mob.location.x;
      const dz = cz - mob.location.z;
      mob.applyImpulse({
        x: Math.max(-0.25, Math.min(0.25, dx * 0.45)),
        y: -0.25,
        z: Math.max(-0.25, Math.min(0.25, dz * 0.45)),
      });
    } catch {
      // Ignore invalid entity.
    }
  }
}

export function onPitfallStep(block: Block, entity: Entity | undefined): void {
  if (!getSettings().armed || !entity || !isDefenseTarget(entity)) return;
  openPitfall(block, [entity]);
}

export function tickPitfall(block: Block): void {
  if (block.typeId !== PITFALL_TRAP) return;
  const key = blockKey(block.dimension.id, block.location);
  const now = system.currentTick;
  const isOpen = block.permutation.getState('steveo:open' as never) === true;

  if (!getSettings().armed) {
    if (isOpen) setBlockState(block, 'steveo:open', false);
    pitfallCloseAt.delete(key);
    return;
  }

  const targets = mobsOnBlock(block);
  if (targets.length > 0) {
    openPitfall(block, targets);
    return;
  }

  const closeAt = pitfallCloseAt.get(key);
  if (isOpen && (closeAt === undefined || now >= closeAt)) {
    setBlockState(block, 'steveo:open', false);
    pitfallCloseAt.delete(key);
    sound(block.dimension, 'close.iron_trapdoor', block.location, 1.0, 0.65);
  }
}

// ---------- Bear-Jaw Snare Trap ----------

function snapSnare(block: Block, target: Entity): void {
  const key = blockKey(block.dimension.id, block.location);
  const now = system.currentTick;
  if (snareStates.has(key)) return;

  snareStates.set(key, { clampedId: target.id, sprungAt: now, secondBiteDone: false });
  setBlockState(block, 'steveo:sprung', true);
  sound(block.dimension, 'random.anvil_land', block.location, 1.5, 0.7);

  try {
    target.applyDamage(7, { cause: EntityDamageCause.contact });
    if (target.isValid) {
      target.addEffect('slowness', SNARE_CLAMP_TICKS + 8, { amplifier: 6, showParticles: false });
      target.teleport(
        { x: block.location.x + 0.5, y: block.location.y + 0.14, z: block.location.z + 0.5 },
        { dimension: block.dimension, keepVelocity: false },
      );
    }
  } catch {
    // Target may have died on impact.
  }
}

export function onSnareStep(block: Block, entity: Entity | undefined): void {
  if (!getSettings().armed || !entity || !isDefenseTarget(entity)) return;
  const isSprung = block.permutation.getState('steveo:sprung' as never) === true;
  if (isSprung) return;
  snapSnare(block, entity);
}

export function tickSnare(block: Block): void {
  if (block.typeId !== SNARE_TRAP) return;
  const key = blockKey(block.dimension.id, block.location);
  const now = system.currentTick;
  const isSprung = block.permutation.getState('steveo:sprung' as never) === true;

  if (!getSettings().armed) {
    if (isSprung) setBlockState(block, 'steveo:sprung', false);
    snareStates.delete(key);
    return;
  }

  const state = snareStates.get(key);
  if (state) {
    const elapsed = now - state.sprungAt;
    if (elapsed < SNARE_CLAMP_TICKS && state.clampedId) {
      // Keep the trapped mob pinned inside the jaws and deliver a secondary clamp bite.
      const center = { x: block.location.x + 0.5, y: block.location.y + 0.14, z: block.location.z + 0.5 };
      const trapped = mobsOnBlock(block).find((m) => m.id === state.clampedId);
      if (trapped && trapped.isValid) {
        try {
          trapped.addEffect('slowness', 15, { amplifier: 6, showParticles: false });
          if (Math.hypot(trapped.location.x - center.x, trapped.location.z - center.z) > 0.22) {
            trapped.teleport(center, { dimension: block.dimension, keepVelocity: false });
          }
          if (!state.secondBiteDone && elapsed >= 30) {
            state.secondBiteDone = true;
            trapped.applyDamage(3, { cause: EntityDamageCause.contact });
            sound(block.dimension, 'damage.thorns', block.location, 1.1, 0.55);
          }
        } catch {
          state.clampedId = undefined;
        }
      }
    }
    if (elapsed >= SNARE_REARM_TICKS) {
      snareStates.delete(key);
      setBlockState(block, 'steveo:sprung', false);
      sound(block.dimension, 'random.click', block.location, 0.85, 0.5);
    }
    return;
  }

  // If block was left sprung across a reload, reset cleanly.
  if (isSprung) {
    setBlockState(block, 'steveo:sprung', false);
    return;
  }

  const targets = mobsOnBlock(block);
  const first = targets[0];
  if (first) snapSnare(block, first);
}

export function onTrapBroken(dimensionId: string, location: Vector3): void {
  const key = blockKey(dimensionId, location);
  spikeActiveUntil.delete(key);
  spikeNextHit.delete(key);
  pitfallCloseAt.delete(key);
  snareStates.delete(key);
}
