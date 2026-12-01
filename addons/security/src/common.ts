/**
 * Shared constants, settings, target filtering, and math helpers for the Security add-on.
 */
import {
  EntityComponentTypes,
  EquipmentSlot,
  Player,
  world,
  type Block,
  type Dimension,
  type Entity,
  type ItemStack,
  type MolangVariableMap,
  type RawMessage,
  type Vector3,
} from '@minecraft/server';

import { Format } from '@shared/chat';
import { createLogger } from '@shared/log';

export const log = createLogger('security');

// ---------- Identifiers ----------
export const SENTRY_TURRET = 'steveo:sentry_turret';
export const CYBER_TURRET = 'steveo:cyber_turret';
export const IRON_SPIKES = 'steveo:iron_spikes';
export const HAZARD_SPIKES = 'steveo:hazard_spikes';
export const PITFALL_TRAP = 'steveo:pitfall_trap';
export const SNARE_TRAP = 'steveo:snare_trap';
export const CCTV_CAMERA = 'steveo:cctv_camera';
export const SENTINEL_CAMERA = 'steveo:sentinel_camera';
export const SECURITY_MONITOR = 'steveo:security_monitor';
export const SECURITY_TERMINAL = 'steveo:security_terminal';
export const SECURITY_TABLET = 'steveo:security_tablet';

export const LASER_CORE_PARTICLE = 'steveo:security_laser_core';
export const LASER_GLOW_PARTICLE = 'steveo:security_laser_glow';
export const LASER_IMPACT_PARTICLE = 'steveo:security_laser_impact';

export const ALL_SECURITY_ITEMS = [
  SENTRY_TURRET,
  CYBER_TURRET,
  IRON_SPIKES,
  HAZARD_SPIKES,
  PITFALL_TRAP,
  SNARE_TRAP,
  CCTV_CAMERA,
  SENTINEL_CAMERA,
  SECURITY_TABLET,
  SECURITY_MONITOR,
  SECURITY_TERMINAL,
] as const;

const PREFIX: RawMessage = { text: `${Format.aqua}[Security]${Format.reset} ` };

export function msg(key: string, ...args: string[]): RawMessage {
  return args.length ? { translate: key, with: args } : { translate: key };
}

export function say(player: Player, key: string, ...args: string[]): void {
  try {
    player.sendMessage({ rawtext: [PREFIX, msg(key, ...args)] });
  } catch {
    // Player may be mid-disconnect.
  }
}

export function actionBar(player: Player, key: string, ...args: string[]): void {
  try {
    player.onScreenDisplay.setActionBar(msg(key, ...args));
  } catch {
    // Player may be mid-disconnect.
  }
}

export function mainhand(player: Player): ItemStack | undefined {
  try {
    return player.getComponent(EntityComponentTypes.Equippable)?.getEquipment(EquipmentSlot.Mainhand);
  } catch {
    return undefined;
  }
}

export function particle(dimension: Dimension, id: string, location: Vector3, vars?: MolangVariableMap): void {
  try {
    dimension.spawnParticle(id, location, vars);
  } catch {
    // Decoration only.
  }
}

export function sound(dimension: Dimension, id: string, location: Vector3, pitch = 1, volume = 1): void {
  try {
    dimension.playSound(id, location, { pitch, volume });
  } catch {
    // Decoration only.
  }
}

export function add(a: Vector3, b: Vector3): Vector3 {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

export function sub(a: Vector3, b: Vector3): Vector3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

export function scale(v: Vector3, s: number): Vector3 {
  return { x: v.x * s, y: v.y * s, z: v.z * s };
}

export function lengthOf(v: Vector3): number {
  return Math.hypot(v.x, v.y, v.z);
}

export function blockKey(dimensionId: string, loc: Vector3): string {
  return `${dimensionId}:${Math.floor(loc.x)},${Math.floor(loc.y)},${Math.floor(loc.z)}`;
}

/** Middle of an entity's body; `location` is its feet. */
export function centerOf(entity: Entity): Vector3 {
  const feet = entity.location;
  const head = entity.getHeadLocation();
  return { x: feet.x, y: (feet.y + head.y) / 2, z: feet.z };
}

// ---------- Cardinal Direction Helpers ----------
export type CardinalDir = 'north' | 'south' | 'east' | 'west';

export function blockFacing(block: Block): CardinalDir {
  try {
    const raw = block.permutation.getState('minecraft:cardinal_direction' as never);
    if (raw === 'north' || raw === 'south' || raw === 'east' || raw === 'west') return raw;
  } catch {
    // Fall back to north.
  }
  return 'north';
}

/** Unit forward vector in world coordinates for a block facing. */
export function dirVector(dir: CardinalDir): Vector3 {
  switch (dir) {
    case 'north': return { x: 0, y: 0, z: -1 };
    case 'south': return { x: 0, y: 0, z: 1 };
    case 'east':  return { x: 1, y: 0, z: 0 };
    case 'west':  return { x: -1, y: 0, z: 0 };
  }
}

/** Bedrock yaw in degrees (0 = south +z, 90 = west -x, 180 = north -z, -90 = east +x). */
export function dirYaw(dir: CardinalDir): number {
  switch (dir) {
    case 'south': return 0;
    case 'west':  return 90;
    case 'north': return 180;
    case 'east':  return -90;
  }
}

/** Closest cardinal direction matching horizontal delta (dx, dz). */
export function directionFromDelta(dx: number, dz: number): CardinalDir {
  if (Math.abs(dx) >= Math.abs(dz)) return dx >= 0 ? 'east' : 'west';
  return dz >= 0 ? 'south' : 'north';
}

export function setBlockState(block: Block, state: string, value: boolean | string): void {
  try {
    const perm = block.permutation;
    if (perm.getState(state as never) === value) return;
    block.setPermutation(perm.withState(state as never, value as never));
  } catch {
    // Block may have been broken or unloaded.
  }
}

// ---------- Persistent Global Security Settings ----------
const SETTINGS_KEY = 'steveo:security_settings';

export type TargetMode = 'hostile' | 'all_mobs';

export interface SecuritySettings {
  armed: boolean;
  targetMode: TargetMode;
}

const DEFAULT_SETTINGS: SecuritySettings = {
  armed: true,
  targetMode: 'hostile',
};

let cachedSettings: SecuritySettings | undefined;

export function getSettings(): SecuritySettings {
  if (cachedSettings) return cachedSettings;
  try {
    const raw = world.getDynamicProperty(SETTINGS_KEY);
    if (typeof raw === 'string') {
      const parsed = JSON.parse(raw) as Partial<SecuritySettings>;
      cachedSettings = {
        armed: typeof parsed.armed === 'boolean' ? parsed.armed : DEFAULT_SETTINGS.armed,
        targetMode: parsed.targetMode === 'all_mobs' ? 'all_mobs' : 'hostile',
      };
      return cachedSettings;
    }
  } catch {
    // Fall back to defaults.
  }
  cachedSettings = { ...DEFAULT_SETTINGS };
  return cachedSettings;
}

export function updateSettings(patch: Partial<SecuritySettings>): SecuritySettings {
  const next: SecuritySettings = { ...getSettings(), ...patch };
  cachedSettings = next;
  try {
    world.setDynamicProperty(SETTINGS_KEY, JSON.stringify(next));
  } catch (err) {
    log.warn(`failed to persist security settings: ${String(err)}`);
  }
  return next;
}

// ---------- Target Filtering (NEVER targets players or tamed pets!) ----------
const HOSTILE_FAMILIES = [
  'monster',
  'slime',
  'phantom',
  'ghast',
  'magma_cube',
  'shulker',
  'hoglin',
  'warden',
  'breeze',
  'ravager',
  'illager',
  'blaze',
  'wither',
  'dragon',
];

const ALWAYS_PROTECTED_TYPES = new Set([
  'minecraft:player',
  'minecraft:armor_stand',
  'minecraft:villager',
  'minecraft:villager_v2',
  'minecraft:wandering_trader',
  'minecraft:iron_golem',
  'minecraft:snow_golem',
  'minecraft:allay',
  'steveo:floatato',
]);

/**
 * True when an entity should be engaged by home security turrets, spikes, traps,
 * and camera motion alerts. Always ignores ALL players and tamed pets.
 */
export function isDefenseTarget(entity: Entity): boolean {
  try {
    if (!entity.isValid) return false;
    if (entity instanceof Player || entity.typeId === 'minecraft:player') return false;
    if (entity.getComponent(EntityComponentTypes.Health) === undefined) return false;
    if (entity.getComponent(EntityComponentTypes.IsTamed) !== undefined) return false;

    const family = entity.getComponent(EntityComponentTypes.TypeFamily);
    if (family?.hasTypeFamily('inanimate')) return false;
    if (family?.hasTypeFamily('steveo_ally') || family?.hasTypeFamily('steveo_singing_dog')) return false;

    if (getSettings().targetMode === 'all_mobs') {
      return entity.typeId !== 'minecraft:armor_stand';
    }

    if (ALWAYS_PROTECTED_TYPES.has(entity.typeId)) return false;
    if (family) {
      for (const f of HOSTILE_FAMILIES) {
        if (family.hasTypeFamily(f)) return true;
      }
    }
    return false;
  } catch {
    return false;
  }
}
