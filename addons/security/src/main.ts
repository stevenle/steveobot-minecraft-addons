/**
 * Security Add-on — Home defense laser turrets, ground spikes, floor traps,
 * live security cameras, and control monitors.
 *
 *   common.ts   IDs, persistent settings, hostile-mob target filter, cardinal math
 *   turrets.ts  Heavy Sentry Turret & Cyber-Pod Auto-Turret (auto-aiming lasers)
 *   traps.ts    Iron Bed of Nails, Hazard Spear Plate, Pitfall Hatch, Bear-Jaw Snare
 *   cameras.ts  Classic CCTV & Pan-Tilt Sentinel (motion alerts + live camera feed)
 *   ui.ts       Security Control Center menu for Tablet, Desk Monitor, Wall Terminal
 *
 * Debug: /scriptevent steveo:security <give|status|arm|disarm|clear>
 */
import {
  EntityComponentTypes,
  ItemStack,
  Player,
  system,
  world,
  type Block,
} from '@minecraft/server';

import { onItemUse } from '@shared/use';

import {
  handleCameraButton,
  hasAnyActiveAlert,
  isViewingCamera,
  listCameras,
  onPlayerLeftCameras,
  onViewerInterrupted,
  registerCamera,
  restorePlayerControls,
  stopViewingCamera,
  tickCamera,
  tickCameraViewers,
  unregisterCamera,
} from './cameras';
import {
  ALL_SECURITY_ITEMS,
  CCTV_CAMERA,
  CYBER_TURRET,
  getSettings,
  HAZARD_SPIKES,
  IRON_SPIKES,
  log,
  PITFALL_TRAP,
  say,
  SECURITY_MONITOR,
  SECURITY_TABLET,
  SECURITY_TERMINAL,
  SENTINEL_CAMERA,
  SENTRY_TURRET,
  setBlockState,
  SNARE_TRAP,
  updateSettings,
} from './common';
import {
  onPitfallStep,
  onSnareStep,
  onSpikesStep,
  onTrapBroken,
  tickPitfall,
  tickSnare,
  tickSpikes,
} from './traps';
import { onTurretBroken, onTurretInteract, tickTurret } from './turrets';
import {
  clearMenuDebounce,
  onCameraBlockInteract,
  openSecurityControl,
  quickToggleTerminal,
} from './ui';

// ---------- Custom Block Components ----------
system.beforeEvents.startup.subscribe((event) => {
  const reg = event.blockComponentRegistry;

  const turretComponent = {
    onTick: (e: { block: Block }) => {
      const block = e.block;
      system.run(() => {
        if (block.isValid) tickTurret(block);
      });
    },
    onPlayerInteract: (e: { player?: Player; block: Block }) => {
      const { player, block } = e;
      if (!player) return;
      system.run(() => {
        if (player.isValid && block.isValid) onTurretInteract(player, block);
      });
    },
    onBreak: (e: { block: Block }) => {
      onTurretBroken(e.block.dimension.id, e.block.location);
    },
  };
  reg.registerCustomComponent(SENTRY_TURRET, turretComponent);
  reg.registerCustomComponent(CYBER_TURRET, turretComponent);

  const spikesComponent = {
    onStepOn: (e: { block: Block; entity?: import('@minecraft/server').Entity }) => {
      const { block, entity } = e;
      system.run(() => {
        if (block.isValid) onSpikesStep(block, entity);
      });
    },
    onTick: (e: { block: Block }) => {
      const block = e.block;
      system.run(() => {
        if (block.isValid) tickSpikes(block);
      });
    },
    onBreak: (e: { block: Block }) => {
      onTrapBroken(e.block.dimension.id, e.block.location);
    },
  };
  reg.registerCustomComponent(IRON_SPIKES, spikesComponent);
  reg.registerCustomComponent(HAZARD_SPIKES, spikesComponent);

  reg.registerCustomComponent(PITFALL_TRAP, {
    onStepOn: (e) => {
      const { block, entity } = e;
      system.run(() => {
        if (block.isValid) onPitfallStep(block, entity);
      });
    },
    onTick: (e) => {
      const block = e.block;
      system.run(() => {
        if (block.isValid) tickPitfall(block);
      });
    },
    onBreak: (e) => {
      onTrapBroken(e.block.dimension.id, e.block.location);
    },
  });

  reg.registerCustomComponent(SNARE_TRAP, {
    onStepOn: (e) => {
      const { block, entity } = e;
      system.run(() => {
        if (block.isValid) onSnareStep(block, entity);
      });
    },
    onTick: (e) => {
      const block = e.block;
      system.run(() => {
        if (block.isValid) tickSnare(block);
      });
    },
    onBreak: (e) => {
      onTrapBroken(e.block.dimension.id, e.block.location);
    },
  });

  const cameraComponent = {
    onPlace: (e: { block: Block }) => {
      const block = e.block;
      system.run(() => {
        if (block.isValid) {
          const rec = registerCamera(block);
          if (rec) {
            for (const p of block.dimension.getPlayers({ location: block.location, maxDistance: 8 })) {
              say(p, 'security.msg.camera_registered', rec.name);
            }
          }
        }
      });
    },
    onTick: (e: { block: Block }) => {
      const block = e.block;
      system.run(() => {
        if (block.isValid) tickCamera(block);
      });
    },
    onPlayerInteract: (e: { player?: Player; block: Block }) => {
      const { player, block } = e;
      if (!player) return;
      system.run(() => {
        if (player.isValid && block.isValid) void onCameraBlockInteract(player, block);
      });
    },
    onBreak: (e: { block: Block }) => {
      unregisterCamera(e.block.dimension.id, e.block.location);
    },
  };
  reg.registerCustomComponent(CCTV_CAMERA, cameraComponent);
  reg.registerCustomComponent(SENTINEL_CAMERA, cameraComponent);

  reg.registerCustomComponent(SECURITY_MONITOR, {
    onPlayerInteract: (e) => {
      const player = e.player;
      if (!player) return;
      system.run(() => {
        if (player.isValid) void openSecurityControl(player);
      });
    },
    onTick: (e) => {
      const block = e.block;
      system.run(() => {
        if (block.isValid) setBlockState(block, 'steveo:alert', hasAnyActiveAlert());
      });
    },
  });

  reg.registerCustomComponent(SECURITY_TERMINAL, {
    onPlayerInteract: (e) => {
      const { player, block } = e;
      if (!player) return;
      system.run(() => {
        if (!player.isValid || !block.isValid) return;
        if (player.isSneaking) {
          quickToggleTerminal(player, block);
          setBlockState(block, 'steveo:disarmed', !getSettings().armed);
        } else {
          void openSecurityControl(player);
        }
      });
    },
    onTick: (e) => {
      const block = e.block;
      system.run(() => {
        if (block.isValid) setBlockState(block, 'steveo:disarmed', !getSettings().armed);
      });
    },
  });
});

// ---------- Handheld Security Tablet ----------
onItemUse(
  (typeId) => typeId === SECURITY_TABLET,
  (player) => {
    if (isViewingCamera(player)) {
      stopViewingCamera(player);
      return;
    }
    void openSecurityControl(player);
  },
);

// ---------- Live Camera Controls & Safety Cleanup ----------
system.runInterval(() => {
  tickCameraViewers();
}, 2);

world.afterEvents.playerButtonInput.subscribe((event) => {
  handleCameraButton(event.player, event.button, event.newButtonState);
});

world.afterEvents.entityHurt.subscribe((event) => {
  if (event.hurtEntity instanceof Player) {
    onViewerInterrupted(event.hurtEntity, 'security.camera.interrupted');
  }
});

world.afterEvents.entityDie.subscribe((event) => {
  if (event.deadEntity instanceof Player) {
    onViewerInterrupted(event.deadEntity);
  }
});

world.afterEvents.playerDimensionChange.subscribe((event) => {
  onViewerInterrupted(event.player);
});

world.afterEvents.playerSpawn.subscribe((event) => {
  if (event.initialSpawn) {
    restorePlayerControls(event.player);
  }
});

world.afterEvents.playerLeave.subscribe((event) => {
  onPlayerLeftCameras(event.playerId);
  clearMenuDebounce(event.playerId);
});

// Backup cleanup in case a block is broken via playerBreakBlock.
world.afterEvents.playerBreakBlock.subscribe((event) => {
  const typeId = event.brokenBlockPermutation.type.id;
  if (typeId === CCTV_CAMERA || typeId === SENTINEL_CAMERA) {
    unregisterCamera(event.dimension.id, event.block.location);
  } else if (typeId === SENTRY_TURRET || typeId === CYBER_TURRET) {
    onTurretBroken(event.dimension.id, event.block.location);
  } else if (
    typeId === IRON_SPIKES ||
    typeId === HAZARD_SPIKES ||
    typeId === PITFALL_TRAP ||
    typeId === SNARE_TRAP
  ) {
    onTrapBroken(event.dimension.id, event.block.location);
  }
});

// ---------- Debug / Helper Script Event ----------
// Usage: /scriptevent steveo:security <give|status|arm|disarm|clear>
system.afterEvents.scriptEventReceive.subscribe(
  (event) => {
    if (event.id !== 'steveo:security') return;
    const cmd = event.message.trim().toLowerCase();
    const player = event.sourceEntity instanceof Player ? event.sourceEntity : world.getAllPlayers()[0];

    if (cmd === 'give' && player) {
      const inv = player.getComponent(EntityComponentTypes.Inventory)?.container;
      if (!inv) return;
      for (const id of ALL_SECURITY_ITEMS) {
        try {
          inv.addItem(new ItemStack(id, 1));
        } catch (err) {
          log.warn(`could not give ${id}: ${String(err)}`);
        }
      }
      say(player, 'security.debug.gave_kit');
      return;
    }

    if (cmd === 'arm' || cmd === 'disarm') {
      const armed = cmd === 'arm';
      updateSettings({ armed });
      if (player) say(player, armed ? 'security.msg.armed' : 'security.msg.disarmed');
      return;
    }

    if (cmd === 'clear' && player) {
      stopViewingCamera(player);
      restorePlayerControls(player);
      say(player, 'security.camera.exited');
      return;
    }

    if (player) {
      const s = getSettings();
      const cams = listCameras();
      say(
        player,
        'security.debug.status',
        s.armed ? 'ARMED' : 'DISARMED',
        s.targetMode,
        String(cams.length),
      );
    }
  },
  { namespaces: ['steveo'] },
);

log.info('loaded');
