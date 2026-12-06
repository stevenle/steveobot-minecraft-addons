/**
 * Character & boss behaviors:
 *   - Singing Dog: plays cheerful music notes and buffs nearby players.
 *   - Plib: tap/right-click him for a timed Mega Power-Up.
 *   - Billip: hurting a player inflicts Slowness (draining their speed/power).
 *   - Rocket-Robo: jetpack flame particles and thruster hops.
 *   - Robo-Lizard: occasional short-range zap bolts.
 *   - King Viking: battle cry, Boom Bolts, and Viking-Bot reinforcements.
 *   - Crew Bosses: Robo-Rabbit Boy (dash + bolts), Super Rabbit Boss (leap +
 *     ground-pound shockwave), Mega-Robo (splash rockets + reinforcements).
 */
import { Player, system, world, type Entity } from '@minecraft/server';

import { launchBolt } from './bolts';
import {
  add,
  announceNear,
  BILLIP,
  CREW_BOSSES,
  dist,
  forEachDimension,
  isVulnerable,
  KING_VIKING,
  log,
  MEGA_ROBO,
  normalize,
  PLIB,
  ROBO_LIZARD,
  ROBO_RABBIT_BOY,
  ROCKET_ROBO,
  say,
  SINGING_DOG,
  SMART_BOT,
  sub,
  SUPER_RABBIT_BOSS,
  VACU_BOT,
  VIKING_BOT,
  yaw,
  ZOOM_BOT,
} from './common';

const AI_INTERVAL = 10;
const nextAction = new Map<string, number>();
const lastDrainMessage = new Map<string, number>();

function nearestPlayer(mob: Entity, range: number): Player | undefined {
  return mob.dimension
    .getPlayers({ location: mob.location, maxDistance: range })
    .filter(isVulnerable)
    .sort((a, b) => dist(a.location, mob.location) - dist(b.location, mob.location))[0];
}

// ---------- Billip: Slowness on hit (power-draining touch) ----------

world.afterEvents.entityHurt.subscribe((event) => {
  const victim = event.hurtEntity;
  const attacker = event.damageSource.damagingEntity;
  if (!(victim instanceof Player) || !attacker || attacker.typeId !== BILLIP) return;
  try {
    victim.addEffect('slowness', 100, { amplifier: 1, showParticles: true });
    victim.dimension.playSound('random.fizz', victim.location, { volume: 0.9, pitch: 0.75 });
    victim.dimension.spawnParticle('minecraft:dragon_breath_trail', add(victim.location, { x: 0, y: 1, z: 0 }));
    const tick = system.currentTick;
    if (tick - (lastDrainMessage.get(victim.id) ?? -200) >= 80) {
      lastDrainMessage.set(victim.id, tick);
      say(victim, 'super_rabbit.billip.drain');
    }
  } catch (err) {
    log.warn(`Billip slowness failed: ${String(err)}`);
  }
});

// ---------- Singing Dog: Music & Fun Aura ----------

const MELODY_PITCHES = [0.75, 0.89, 1.0, 1.12, 1.25, 1.5];

function tickSingingDog(dog: Entity, tick: number): void {
  // Spawn floating music notes frequently so Singing Dog is always visibly singing!
  const noteOffset = {
    x: (Math.random() - 0.5) * 0.9,
    y: 1.45 + Math.random() * 0.45,
    z: (Math.random() - 0.5) * 0.9,
  };
  dog.dimension.spawnParticle('minecraft:note_particle', add(dog.location, noteOffset));

  if (tick < (nextAction.get(dog.id) ?? 0)) return;
  nextAction.set(dog.id, tick + 24 + Math.floor(Math.random() * 14));
  const loc = add(dog.location, { x: 0, y: 1.6, z: 0 });
  const pitch = MELODY_PITCHES[Math.floor(Math.random() * MELODY_PITCHES.length)] ?? 1.0;
  dog.dimension.playSound('note.harp', loc, { volume: 0.9, pitch });
  dog.dimension.spawnParticle('minecraft:note_particle', loc);
  for (const player of dog.dimension.getPlayers({ location: dog.location, maxDistance: 8 })) {
    player.addEffect('regeneration', 80, { amplifier: 0, showParticles: false });
    player.addEffect('speed', 80, { amplifier: 0, showParticles: false });
  }
}

// ---------- Plib: Mega Power-Up on interact ----------

const POWER_UP_TICKS = 60 * 20;
const POWER_UP_COOLDOWN_TICKS = 120 * 20;
const POWER_UP_EFFECTS: ReadonlyArray<readonly [string, number]> = [
  ['speed', 2],
  ['jump_boost', 2],
  ['strength', 1],
  ['resistance', 0],
  ['regeneration', 0],
];
/** Player id -> tick at which Plib can power them up again. */
const powerUpReady = new Map<string, number>();

function givePowerUp(player: Player, plib: Entity): void {
  if (!player.isValid || !plib.isValid) return;
  const tick = system.currentTick;
  const ready = powerUpReady.get(player.id) ?? 0;
  if (tick < ready) {
    say(player, 'super_rabbit.plib.recharging', `${Math.ceil((ready - tick) / 20)}`);
    plib.dimension.playSound('note.bass', plib.location, { volume: 0.7, pitch: 0.8 });
    return;
  }
  powerUpReady.set(player.id, tick + POWER_UP_COOLDOWN_TICKS);
  for (const [effect, amplifier] of POWER_UP_EFFECTS) {
    player.addEffect(effect, POWER_UP_TICKS, { amplifier, showParticles: true });
  }
  const dim = player.dimension;
  dim.playSound('random.levelup', player.location, { volume: 1.0, pitch: 1.3 });
  dim.playSound('beacon.power', plib.location, { volume: 0.8, pitch: 1.5 });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    dim.spawnParticle('minecraft:totem_particle', add(player.location, { x: Math.cos(a) * 0.7, y: 1, z: Math.sin(a) * 0.7 }));
  }
  dim.spawnParticle('minecraft:villager_happy', add(plib.location, { x: 0, y: 1.2, z: 0 }));
  say(player, 'super_rabbit.plib.power_up');
}

world.afterEvents.playerInteractWithEntity.subscribe((event) => {
  if (event.target.typeId !== PLIB) return;
  try {
    givePowerUp(event.player, event.target);
  } catch (err) {
    log.warn(`Plib power-up failed: ${String(err)}`);
  }
});

world.afterEvents.playerLeave.subscribe((event) => {
  powerUpReady.delete(event.playerId);
});

// ---------- Robot Minions ----------

function tickRocketRobo(robo: Entity, tick: number): void {
  robo.dimension.spawnParticle('minecraft:basic_flame_particle', add(robo.location, { x: 0, y: 0.2, z: 0 }));
  if (tick < (nextAction.get(robo.id) ?? 0)) return;
  const target = nearestPlayer(robo, 16);
  if (!target) return;
  nextAction.set(robo.id, tick + 50 + Math.floor(Math.random() * 20));
  const dir = normalize(sub(target.location, robo.location));
  robo.applyKnockback({ x: dir.x * 0.7, z: dir.z * 0.7 }, 0.55);
  robo.dimension.playSound('mob.blaze.shoot', robo.location, { volume: 0.5, pitch: 1.5 });
}

function tickRoboLizard(lizard: Entity, tick: number): void {
  if (tick < (nextAction.get(lizard.id) ?? 0)) return;
  const target = nearestPlayer(lizard, 14);
  if (!target || dist(target.location, lizard.location) < 4) return;
  nextAction.set(lizard.id, tick + 75 + Math.floor(Math.random() * 25));
  const from = add(lizard.getHeadLocation(), { x: 0, y: 0.1, z: 0 });
  const aim = normalize(sub(add(target.location, { x: 0, y: 1, z: 0 }), from));
  launchBolt(lizard, add(from, aim), aim, { speed: 0.7, damage: 3, splashRadius: 0, maxTicks: 35 });
  lizard.dimension.playSound('random.orb', from, { volume: 0.8, pitch: 1.8 });
}

// ---------- King Viking ----------

function tickKingViking(kv: Entity, tick: number): void {
  if (tick < (nextAction.get(kv.id) ?? 0)) return;
  const target = nearestPlayer(kv, 22);
  if (!target) return;
  nextAction.set(kv.id, tick + 80 + Math.floor(Math.random() * 30));

  const d = dist(target.location, kv.location);
  const nearbyBots = kv.dimension.getEntities({ type: VIKING_BOT, location: kv.location, maxDistance: 20 });
  if (nearbyBots.length < 3 && Math.random() < 0.35) {
    kv.dimension.playSound('mob.pillager.celebrate', kv.location, { volume: 1.4, pitch: 0.8 });
    announceNear(kv.dimension, kv.location, 24, 'super_rabbit.king_viking.cry');
    for (const ox of [-1.5, 1.5]) {
      try {
        kv.dimension.spawnEntity(VIKING_BOT, add(kv.location, { x: ox, y: 0.2, z: 0 }));
      } catch {
        // Blocked spot.
      }
    }
    return;
  }

  if (d >= 4) {
    const from = kv.getHeadLocation();
    const aim = normalize(sub(add(target.location, { x: 0, y: 1, z: 0 }), from));
    launchBolt(kv, add(from, aim), aim, { speed: 0.65, damage: 5, splashRadius: 1.8, maxTicks: 45 });
    kv.dimension.playSound('mob.ghast.fireball', from, { volume: 1.2, pitch: 0.9 });
  }
}

// ---------- Crew Bosses ----------

function tickBillip(billip: Entity, tick: number): void {
  if (tick < (nextAction.get(billip.id) ?? 0)) return;
  const target = nearestPlayer(billip, 18);
  if (!target) return;
  nextAction.set(billip.id, tick + 55 + Math.floor(Math.random() * 20));
  const dir = normalize(sub(target.location, billip.location));
  billip.applyKnockback({ x: dir.x * 1.05, z: dir.z * 1.05 }, 0.42);
  billip.dimension.playSound('mob.irongolem.throw', billip.location, { volume: 0.9, pitch: 1.3 });
}

function tickRoboRabbitBoy(ally: Entity, tick: number): void {
  if (tick < (nextAction.get(ally.id) ?? 0)) return;
  const target = ally.dimension
    .getEntities({ location: ally.location, maxDistance: 16, families: ['monster'] })
    .filter((m) => m.id !== ally.id && !(m instanceof Player))
    .sort((a, b) => dist(a.location, ally.location) - dist(b.location, ally.location))[0];
  if (!target) return;
  nextAction.set(ally.id, tick + 55 + Math.floor(Math.random() * 20));
  const dir = normalize(sub(target.location, ally.location));
  ally.applyKnockback({ x: dir.x * 0.9, z: dir.z * 0.9 }, 0.45);
}

function tickSuperRabbitBoss(boss: Entity, tick: number): void {
  if (tick < (nextAction.get(boss.id) ?? 0)) return;
  const target = nearestPlayer(boss, 20);
  if (!target) return;
  nextAction.set(boss.id, tick + 75 + Math.floor(Math.random() * 25));

  const dir = normalize(sub(target.location, boss.location));
  boss.applyKnockback({ x: dir.x * 0.9, z: dir.z * 0.9 }, 0.65);
  boss.dimension.playSound('mob.ravager.roar', boss.location, { volume: 1.2, pitch: 0.85 });
}

const MEGA_SUMMONED_PROP = 'steveo:mega_summoned';

function tickMegaRobo(boss: Entity, tick: number): void {
  if (tick < (nextAction.get(boss.id) ?? 0)) return;
  const target = nearestPlayer(boss, 24);
  if (!target) return;
  nextAction.set(boss.id, tick + 70 + Math.floor(Math.random() * 25));

  const health = boss.getComponent('minecraft:health');
  if (health && health.currentValue <= health.effectiveMax * 0.5 && boss.getDynamicProperty(MEGA_SUMMONED_PROP) !== true) {
    boss.setDynamicProperty(MEGA_SUMMONED_PROP, true);
    boss.dimension.playSound('mob.irongolem.repair', boss.location, { volume: 1.5, pitch: 0.7 });
    for (const ox of [-2, 2]) {
      try {
        boss.dimension.spawnEntity(VIKING_BOT, add(boss.location, { x: ox, y: 0.2, z: 0 }));
      } catch {
        // Blocked spot.
      }
    }
  }

  const from = boss.getHeadLocation();
  const aim = normalize(sub(add(target.location, { x: 0, y: 1, z: 0 }), from));
  for (const angle of [-10, 0, 10]) {
    launchBolt(boss, add(from, aim), yaw(aim, angle), { speed: 0.62, damage: 6, splashRadius: 2.2, maxTicks: 50 });
  }
  boss.dimension.playSound('mob.ghast.fireball', from, { volume: 1.5, pitch: 0.65 });
}

function tickZoomBot(boss: Entity, tick: number): void {
  boss.dimension.spawnParticle('minecraft:basic_smoke_particle', add(boss.location, { x: 0, y: 0.4, z: 0 }));
  if (tick < (nextAction.get(boss.id) ?? 0)) return;
  const target = nearestPlayer(boss, 24);
  if (!target) return;
  nextAction.set(boss.id, tick + 40 + Math.floor(Math.random() * 15));
  const dir = normalize(sub(target.location, boss.location));
  boss.applyKnockback({ x: dir.x * 1.65, z: dir.z * 1.65 }, 0.32);
  boss.dimension.spawnParticle('minecraft:basic_flame_particle', add(boss.location, { x: 0, y: 0.6, z: 0 }));
  boss.dimension.playSound('mob.blaze.shoot', boss.location, { volume: 1.1, pitch: 1.6 });
}

function tickSmartBot(boss: Entity, tick: number): void {
  if (tick < (nextAction.get(boss.id) ?? 0)) return;
  const target = nearestPlayer(boss, 24);
  if (!target) return;
  nextAction.set(boss.id, tick + 65 + Math.floor(Math.random() * 20));

  const d = dist(target.location, boss.location);
  // Tactical blink away if a player crowds Smart Bot
  if (d < 4.5) {
    const away = normalize({ x: boss.location.x - target.location.x, y: 0, z: boss.location.z - target.location.z });
    const dest = {
      x: Math.floor(boss.location.x + away.x * 6) + 0.5,
      y: Math.floor(boss.location.y),
      z: Math.floor(boss.location.z + away.z * 6) + 0.5,
    };
    const feetBlock = boss.dimension.getBlock({ x: Math.floor(dest.x), y: dest.y, z: Math.floor(dest.z) });
    const headBlock = boss.dimension.getBlock({ x: Math.floor(dest.x), y: dest.y + 1, z: Math.floor(dest.z) });
    if (feetBlock?.isAir && headBlock?.isAir) {
      boss.dimension.spawnParticle('minecraft:dragon_breath_trail', add(boss.location, { x: 0, y: 1, z: 0 }));
      boss.teleport(dest);
      boss.dimension.playSound('mob.endermen.portal', dest, { volume: 1.2, pitch: 1.2 });
      boss.dimension.spawnParticle('minecraft:dragon_breath_trail', add(dest, { x: 0, y: 1, z: 0 }));
      return;
    }
  }

  // Otherwise fire a precise 3-bolt tactical spread
  const from = boss.getHeadLocation();
  const aim = normalize(sub(add(target.location, { x: 0, y: 1, z: 0 }), from));
  for (const angle of [-12, 0, 12]) {
    launchBolt(boss, add(from, aim), yaw(aim, angle), { speed: 0.72, damage: 5, splashRadius: 0, maxTicks: 45 });
  }
  boss.dimension.playSound('random.orb', from, { volume: 1.2, pitch: 1.5 });
}

function tickVacuBot(boss: Entity, tick: number): void {
  if (tick < (nextAction.get(boss.id) ?? 0)) return;
  const targets = boss.dimension
    .getPlayers({ location: boss.location, maxDistance: 11 })
    .filter(isVulnerable);
  if (targets.length === 0) return;
  nextAction.set(boss.id, tick + 55 + Math.floor(Math.random() * 20));

  const mouth = add(boss.location, { x: 0, y: 1.1, z: 0 });
  boss.dimension.playSound('mob.enderdragon.flap', mouth, { volume: 1.4, pitch: 1.5 });
  boss.dimension.spawnParticle('minecraft:basic_smoke_particle', mouth);
  for (const player of targets) {
    const d = dist(player.location, boss.location);
    if (d < 2.2) continue;
    const pull = normalize({ x: boss.location.x - player.location.x, y: 0, z: boss.location.z - player.location.z });
    player.applyKnockback({ x: pull.x * 1.25, z: pull.z * 1.25 }, 0.28);
    boss.dimension.spawnParticle('minecraft:basic_smoke_particle', add(player.location, { x: 0, y: 1, z: 0 }));
  }
}

// ---------- Main AI loop ----------

system.runInterval(() => {
  const tick = system.currentTick;
  forEachDimension((dim) => {
    const runAll = (type: string, fn: (e: Entity, t: number) => void) => {
      for (const entity of dim.getEntities({ type })) {
        try {
          fn(entity, tick);
        } catch (err) {
          log.warn(`AI for ${type} failed: ${String(err)}`);
        }
      }
    };
    runAll(SINGING_DOG, tickSingingDog);
    runAll(ROCKET_ROBO, tickRocketRobo);
    runAll(ROBO_LIZARD, tickRoboLizard);
    runAll(KING_VIKING, tickKingViking);
    runAll(BILLIP, tickBillip);
    runAll(ROBO_RABBIT_BOY, tickRoboRabbitBoy);
    runAll(SUPER_RABBIT_BOSS, tickSuperRabbitBoss);
    runAll(MEGA_ROBO, tickMegaRobo);
    runAll(ZOOM_BOT, tickZoomBot);
    runAll(SMART_BOT, tickSmartBot);
    runAll(VACU_BOT, tickVacuBot);
  });
}, AI_INTERVAL);

// ---------- Boss defeat announcements & cleanup ----------

const BOSS_NAMES: Record<string, string> = {
  [BILLIP]: 'Billip',
  [SUPER_RABBIT_BOSS]: 'Super Rabbit Boss',
  [MEGA_ROBO]: 'Mega-Robo',
  [ZOOM_BOT]: 'Zoom Bot',
  [SMART_BOT]: 'Smart Bot',
  [VACU_BOT]: 'Vacu Bot',
  [KING_VIKING]: 'King Viking',
};

world.afterEvents.entityDie.subscribe(
  (event) => {
    const dead = event.deadEntity;
    nextAction.delete(dead.id);
    const label = BOSS_NAMES[dead.typeId];
    if (!label) return;
    try {
      dead.dimension.playSound('random.levelup', dead.location, { volume: 0.9 });
      announceNear(dead.dimension, dead.location, 36, 'super_rabbit.boss.defeated', label);
    } catch {
      // Unloading.
    }
  },
  { entityTypes: [...CREW_BOSSES] },
);
