// Floatatoes: potato-cloud blocks matching Java 24w14potato's Floatato.
// Unlike normal blocks, a Floatato can be placed 2 blocks away from the player
// in mid-air without looking at another block.
import { EquipmentSlot, GameMode, system, world, type Player, type Vector3 } from '@minecraft/server';

import { FLOATATO } from './layout';

/** Matches vanilla's 4-tick repeat rate when holding right-click. */
const PLACE_COOLDOWN = 4;
/** Primary mid-air placement distance is 2 blocks (with 3 as fallback if 2 overlaps the player). */
const DISTANCES = [2, 3] as const;

const placedAt = new Map<string, number>();
const lastMidAirAt = new Map<string, number>();

function overlapsPlayer(player: Player, at: Vector3): boolean {
  const loc = player.location;
  return (
    at.x < loc.x + 0.3 &&
    at.x + 1 > loc.x - 0.3 &&
    at.z < loc.z + 0.3 &&
    at.z + 1 > loc.z - 0.3 &&
    at.y < loc.y + 1.8 &&
    at.y + 1 > loc.y
  );
}

function consumeOne(player: Player): void {
  const equippable = player.getComponent('minecraft:equippable');
  const held = equippable?.getEquipment(EquipmentSlot.Mainhand);
  if (!held || held.typeId !== FLOATATO) return;
  if (held.amount > 1) {
    held.amount -= 1;
    equippable?.setEquipment(EquipmentSlot.Mainhand, held);
  } else {
    equippable?.setEquipment(EquipmentSlot.Mainhand, undefined);
  }
}

function tryPlaceInAir(player: Player): void {
  const mode = player.getGameMode();
  if (mode === GameMode.Adventure || mode === GameMode.Spectator) return;

  const now = system.currentTick;
  if ((lastMidAirAt.get(player.id) ?? -PLACE_COOLDOWN) + PLACE_COOLDOWN > now) return;
  const nativePlaced = placedAt.get(player.id);
  if (nativePlaced !== undefined && now - nativePlaced <= 1) return;

  // If the player is aiming at a block within reach, let vanilla placement handle it.
  const reach = mode === GameMode.Creative ? 6 : 5;
  try {
    if (player.getBlockFromViewDirection({ maxDistance: reach, includePassableBlocks: true })) return;
  } catch {
    return;
  }

  const dimension = player.dimension;
  const range = dimension.heightRange;
  const head = player.getHeadLocation();
  const dir = player.getViewDirection();

  for (const dist of DISTANCES) {
    const target: Vector3 = {
      x: Math.floor(head.x + dir.x * dist),
      y: Math.floor(head.y + dir.y * dist),
      z: Math.floor(head.z + dir.z * dist),
    };
    if (target.y < range.min || target.y >= range.max) continue;
    if (overlapsPlayer(player, target)) continue;
    let block;
    try {
      block = dimension.getBlock(target);
    } catch {
      continue;
    }
    if (!block || (!block.isAir && !block.isLiquid)) continue;

    block.setType(FLOATATO);
    lastMidAirAt.set(player.id, now);
    if (mode !== GameMode.Creative) consumeOne(player);
    try {
      dimension.playSound(
        'dig.cloth',
        { x: target.x + 0.5, y: target.y + 0.5, z: target.z + 0.5 },
        { pitch: 0.8, volume: 1.0 },
      );
    } catch {
      // Placement succeeded even without sound.
    }
    return;
  }
}

export function installFloatatoes(): void {
  world.afterEvents.playerPlaceBlock.subscribe((event) => {
    placedAt.set(event.player.id, system.currentTick);
  });
  world.afterEvents.playerLeave.subscribe((event) => {
    placedAt.delete(event.playerId);
    lastMidAirAt.delete(event.playerId);
  });
  world.afterEvents.itemUse.subscribe((event) => {
    if (event.itemStack.typeId !== FLOATATO) return;
    tryPlaceInAir(event.source);
  });
}
