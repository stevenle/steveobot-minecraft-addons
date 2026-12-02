/**
 * Security Cameras (`steveo:cctv_camera`, `steveo:sentinel_camera`):
 *   - Persistent camera registry stored in world dynamic properties
 *   - Motion detection with alert LEDs & tablet notifications
 *   - Live camera viewing via Bedrock's `minecraft:free` camera API with smooth
 *     look-to-pan/tilt, Jump to cycle cameras, Sneak to exit, and automatic
 *     Infrared Night Vision on Pan-Tilt Sentinel feeds.
 */
import {
  ButtonState,
  EasingType,
  InputButton,
  InputPermissionCategory,
  system,
  world,
  type Block,
  type Entity,
  type Player,
  type Vector2,
  type Vector3,
} from '@minecraft/server';

import {
  actionBar,
  blockFacing,
  blockKey,
  CCTV_CAMERA,
  dirVector,
  dirYaw,
  getSettings,
  isDefenseTarget,
  log,
  mainhand,
  say,
  SECURITY_TABLET,
  SENTINEL_CAMERA,
  setBlockState,
  sound,
  type CardinalDir,
} from './common';

const REGISTRY_KEY = 'steveo:security_cameras';
const MOTION_RANGE = 14;
const ALERT_NOTIFY_COOLDOWN = 240; // 12 seconds
const MAX_PAN_DEG = 80;
const MIN_PITCH_DEG = -22;
const MAX_PITCH_DEG = 68;
const DEFAULT_PITCH_DEG = 14;

export type CameraKind = 'cctv' | 'sentinel';

export interface CameraRecord {
  id: string;
  name: string;
  kind: CameraKind;
  dim: string;
  x: number;
  y: number;
  z: number;
  facing: CardinalDir;
  alert: boolean;
}

interface ViewerSession {
  player: Player;
  cameraId: string;
  baseYaw: number;
  panOffset: number;
  pitch: number;
  lastPlayerRot: Vector2;
  startedAt: number;
  grantedNightVision: boolean;
  lastHudAt: number;
}

let cachedCameras: CameraRecord[] | undefined;
const lastAlertNotifyAt = new Map<string, number>();
const viewers = new Map<string, ViewerSession>();

// ---------- Persistent Camera Registry ----------

function loadCameras(): CameraRecord[] {
  if (cachedCameras) return cachedCameras;
  try {
    const raw = world.getDynamicProperty(REGISTRY_KEY);
    if (typeof raw === 'string') {
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed)) {
        cachedCameras = parsed as CameraRecord[];
        return cachedCameras;
      }
    }
  } catch {
    // Start fresh if malformed.
  }
  cachedCameras = [];
  return cachedCameras;
}

function saveCameras(): void {
  if (!cachedCameras) return;
  try {
    world.setDynamicProperty(REGISTRY_KEY, JSON.stringify(cachedCameras));
  } catch (err) {
    log.warn(`failed to persist cameras: ${String(err)}`);
  }
}

export function cameraKindOf(typeId: string): CameraKind | undefined {
  if (typeId === CCTV_CAMERA) return 'cctv';
  if (typeId === SENTINEL_CAMERA) return 'sentinel';
  return undefined;
}

function nextDefaultName(kind: CameraKind, existing: CameraRecord[]): string {
  const prefix = kind === 'sentinel' ? 'Sentinel' : 'CCTV';
  const used = new Set(existing.map((c) => c.name));
  for (let n = 1; n <= 999; n++) {
    const candidate = `${prefix} #${n}`;
    if (!used.has(candidate)) return candidate;
  }
  return `${prefix} #${existing.length + 1}`;
}

export function registerCamera(block: Block): CameraRecord | undefined {
  const kind = cameraKindOf(block.typeId);
  if (!kind) return undefined;
  const list = loadCameras();
  const id = blockKey(block.dimension.id, block.location);
  const facing = blockFacing(block);
  const existing = list.find((c) => c.id === id);
  if (existing) {
    if (existing.facing !== facing || existing.kind !== kind) {
      existing.facing = facing;
      existing.kind = kind;
      saveCameras();
    }
    return existing;
  }
  const record: CameraRecord = {
    id,
    name: nextDefaultName(kind, list),
    kind,
    dim: block.dimension.id,
    x: block.location.x,
    y: block.location.y,
    z: block.location.z,
    facing,
    alert: false,
  };
  list.push(record);
  saveCameras();
  return record;
}

export function unregisterCamera(dimensionId: string, location: Vector3): void {
  const id = blockKey(dimensionId, location);
  const list = loadCameras();
  const idx = list.findIndex((c) => c.id === id);
  if (idx >= 0) {
    list.splice(idx, 1);
    saveCameras();
  }
  lastAlertNotifyAt.delete(id);
  for (const session of [...viewers.values()]) {
    if (session.cameraId === id) {
      stopViewingCamera(session.player, 'security.camera.lost_signal');
    }
  }
}

export function removeCameraById(id: string): boolean {
  const list = loadCameras();
  const idx = list.findIndex((c) => c.id === id);
  if (idx < 0) return false;
  list.splice(idx, 1);
  saveCameras();
  for (const session of [...viewers.values()]) {
    if (session.cameraId === id) {
      stopViewingCamera(session.player, 'security.camera.lost_signal');
    }
  }
  return true;
}

export function renameCamera(id: string, rawName: string): CameraRecord | undefined {
  const cleaned = rawName.trim().slice(0, 28);
  if (!cleaned) return undefined;
  const cam = loadCameras().find((c) => c.id === id);
  if (!cam) return undefined;
  cam.name = cleaned;
  saveCameras();
  return cam;
}

/** Removes cameras whose chunks are currently loaded and no longer contain a camera block. */
export function pruneLoadedCameras(): CameraRecord[] {
  const list = loadCameras();
  let changed = false;
  for (let i = list.length - 1; i >= 0; i--) {
    const cam = list[i];
    if (!cam) continue;
    try {
      const dim = world.getDimension(cam.dim);
      const block = dim.getBlock({ x: cam.x, y: cam.y, z: cam.z });
      // `undefined` means unloaded chunk — keep it.
      if (block !== undefined && cameraKindOf(block.typeId) === undefined) {
        list.splice(i, 1);
        changed = true;
      }
    } catch {
      // Unloaded dimension or chunk — keep record.
    }
  }
  if (changed) saveCameras();
  return list;
}

export function listCameras(dimensionId?: string): CameraRecord[] {
  const list = pruneLoadedCameras();
  if (!dimensionId) return [...list];
  return list.filter((c) => c.dim === dimensionId);
}

export function findCameraAt(dimensionId: string, location: Vector3): CameraRecord | undefined {
  const id = blockKey(dimensionId, location);
  return loadCameras().find((c) => c.id === id);
}

export function hasAnyActiveAlert(): boolean {
  return loadCameras().some((c) => c.alert);
}

// ---------- Motion Detection ----------

function hasMobInView(block: Block, facing: CardinalDir): boolean {
  const origin = { x: block.location.x + 0.5, y: block.location.y + 0.6, z: block.location.z + 0.5 };
  const fwd = dirVector(facing);
  let entities: Entity[];
  try {
    entities = block.dimension.getEntities({ location: origin, maxDistance: MOTION_RANGE });
  } catch {
    return false;
  }
  for (const entity of entities) {
    if (!isDefenseTarget(entity)) continue;
    const dx = entity.location.x - origin.x;
    const dz = entity.location.z - origin.z;
    const dist = Math.hypot(dx, dz) || 1;
    // Only alert for mobs in the camera's forward hemisphere (not behind the wall).
    if ((dx * fwd.x + dz * fwd.z) / dist >= -0.2) return true;
  }
  return false;
}

export function tickCamera(block: Block): void {
  const record = registerCamera(block);
  if (!record) return;

  const detected = getSettings().armed && hasMobInView(block, record.facing);
  setBlockState(block, 'steveo:alert', detected);

  if (record.alert !== detected) {
    record.alert = detected;
    saveCameras();
  }

  if (detected) {
    const now = system.currentTick;
    const last = lastAlertNotifyAt.get(record.id) ?? 0;
    if (now - last >= ALERT_NOTIFY_COOLDOWN) {
      lastAlertNotifyAt.set(record.id, now);
      for (const player of world.getAllPlayers()) {
        if (player.dimension.id !== record.dim || viewers.has(player.id)) continue;
        if (mainhand(player)?.typeId === SECURITY_TABLET) {
          actionBar(player, 'security.camera.motion_alert', record.name);
          sound(player.dimension, 'note.pling', player.location, 1.8, 0.35);
        }
      }
    }
  }
}

// ---------- Live Camera Viewing ----------

function wrap180(deg: number): number {
  let d = ((deg + 180) % 360 + 360) % 360 - 180;
  if (d < -180) d += 360;
  return d;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function lensLocation(cam: CameraRecord): Vector3 {
  const fwd = dirVector(cam.facing);
  return {
    x: cam.x + 0.5 + fwd.x * 0.52,
    y: cam.y + 0.56,
    z: cam.z + 0.5 + fwd.z * 0.52,
  };
}

function setFeedPermissions(player: Player, locked: boolean): void {
  try {
    player.inputPermissions.setPermissionCategory(InputPermissionCategory.LateralMovement, !locked);
    player.inputPermissions.setPermissionCategory(InputPermissionCategory.Mount, !locked);
    player.inputPermissions.setPermissionCategory(InputPermissionCategory.Dismount, !locked);
  } catch {
    // Player may be invalid.
  }
}

/** Safety cleanup called on spawn / disconnect / clear to ensure no player is ever locked. */
export function restorePlayerControls(player: Player): void {
  try {
    player.camera.clear();
  } catch {
    // Ignore.
  }
  setFeedPermissions(player, false);
}

function applyNightVision(player: Player, session: ViewerSession, enable: boolean): void {
  try {
    if (enable) {
      const existing = player.getEffect('night_vision');
      // Track if we are the ones granting it so we never strip a player's own long potion.
      if (!existing || existing.duration <= 320 || session.grantedNightVision) {
        player.addEffect('night_vision', 280, { amplifier: 0, showParticles: false });
        session.grantedNightVision = true;
      }
    } else if (session.grantedNightVision) {
      player.removeEffect('night_vision');
      session.grantedNightVision = false;
    }
  } catch {
    // Ignore.
  }
}

function showFeedHud(session: ViewerSession, cam: CameraRecord, dimCams: CameraRecord[]): void {
  const idx = Math.max(0, dimCams.findIndex((c) => c.id === cam.id)) + 1;
  const total = Math.max(1, dimCams.length);
  const key = cam.kind === 'sentinel' ? 'security.camera.hud_ir' : 'security.camera.hud';
  actionBar(session.player, key, cam.name, String(idx), String(total));
  session.lastHudAt = system.currentTick;
}

export function isViewingCamera(player: Player): boolean {
  return viewers.has(player.id);
}

export function startViewingCamera(player: Player, cameraId: string): boolean {
  const cams = listCameras(player.dimension.id);
  const cam = cams.find((c) => c.id === cameraId);
  if (!cam) {
    say(player, 'security.camera.not_in_dimension');
    return false;
  }

  const existing = viewers.get(player.id);
  const baseYaw = dirYaw(cam.facing);
  const currentRot = player.getRotation();
  const session: ViewerSession = existing ?? {
    player,
    cameraId: cam.id,
    baseYaw,
    panOffset: 0,
    pitch: DEFAULT_PITCH_DEG,
    lastPlayerRot: currentRot,
    startedAt: system.currentTick,
    grantedNightVision: false,
    lastHudAt: 0,
  };

  session.cameraId = cam.id;
  session.baseYaw = baseYaw;
  session.panOffset = 0;
  session.pitch = DEFAULT_PITCH_DEG;
  session.lastPlayerRot = currentRot;
  session.startedAt = system.currentTick;

  try {
    player.camera.setCamera('minecraft:free', {
      location: lensLocation(cam),
      rotation: { x: session.pitch, y: session.baseYaw },
      easeOptions: { easeTime: 0.2, easeType: EasingType.InOutQuad },
    });
  } catch (err) {
    log.warn(`setCamera failed: ${String(err)}`);
    say(player, 'security.camera.view_failed');
    return false;
  }

  viewers.set(player.id, session);
  setFeedPermissions(player, true);
  applyNightVision(player, session, cam.kind === 'sentinel');
  sound(player.dimension, 'random.click', player.location, 1.4, 0.5);
  showFeedHud(session, cam, cams);
  return true;
}

export function cycleCamera(player: Player, delta = 1): void {
  const session = viewers.get(player.id);
  if (!session) return;
  const cams = listCameras(player.dimension.id);
  if (cams.length <= 1) {
    const only = cams[0];
    if (only) showFeedHud(session, only, cams);
    return;
  }
  const idx = cams.findIndex((c) => c.id === session.cameraId);
  const nextIdx = ((idx < 0 ? 0 : idx) + delta + cams.length) % cams.length;
  const next = cams[nextIdx];
  if (next) startViewingCamera(player, next.id);
}

export function stopViewingCamera(player: Player, messageKey?: string): void {
  const session = viewers.get(player.id);
  if (!session) return;
  viewers.delete(player.id);
  applyNightVision(player, session, false);
  restorePlayerControls(player);
  if (player.isValid) {
    sound(player.dimension, 'random.click', player.location, 0.85, 0.45);
    if (messageKey) actionBar(player, messageKey);
    else actionBar(player, 'security.camera.exited');
  }
}

export function handleCameraButton(player: Player, button: InputButton, state: ButtonState): void {
  if (state !== ButtonState.Pressed) return;
  const session = viewers.get(player.id);
  if (!session) return;
  // Short grace window so the click/sneak that opened the menu never immediately exits.
  if (system.currentTick - session.startedAt < 6) return;

  if (button === InputButton.Sneak) {
    stopViewingCamera(player);
  } else if (button === InputButton.Jump) {
    cycleCamera(player, 1);
  }
}

export function onViewerInterrupted(player: Player, reasonKey?: string): void {
  if (viewers.has(player.id)) stopViewingCamera(player, reasonKey);
}

export function onPlayerLeftCameras(playerId: string): void {
  viewers.delete(playerId);
}

/** Runs every 2 ticks to smoothly apply player look pan/tilt and refresh HUD/IR. */
export function tickCameraViewers(): void {
  if (viewers.size === 0) return;
  const now = system.currentTick;
  for (const session of [...viewers.values()]) {
    const { player } = session;
    if (!player.isValid) {
      viewers.delete(player.id);
      continue;
    }
    const dimCams = listCameras(player.dimension.id);
    const cam = dimCams.find((c) => c.id === session.cameraId);
    if (!cam) {
      stopViewingCamera(player, 'security.camera.lost_signal');
      continue;
    }

    const rot = player.getRotation();
    const dYaw = wrap180(rot.y - session.lastPlayerRot.y);
    const dPitch = rot.x - session.lastPlayerRot.x;
    session.lastPlayerRot = rot;

    if (Math.abs(dYaw) > 0.05 || Math.abs(dPitch) > 0.05) {
      session.panOffset = clamp(session.panOffset + dYaw, -MAX_PAN_DEG, MAX_PAN_DEG);
      session.pitch = clamp(session.pitch + dPitch, MIN_PITCH_DEG, MAX_PITCH_DEG);
      try {
        player.camera.setCamera('minecraft:free', {
          location: lensLocation(cam),
          rotation: { x: session.pitch, y: wrap180(session.baseYaw + session.panOffset) },
        });
      } catch {
        stopViewingCamera(player, 'security.camera.lost_signal');
        continue;
      }
    }

    if (cam.kind === 'sentinel' && now % 80 === 0) {
      applyNightVision(player, session, true);
    }
    if (now - session.lastHudAt >= 20) {
      showFeedHud(session, cam, dimCams);
    }
  }
}
