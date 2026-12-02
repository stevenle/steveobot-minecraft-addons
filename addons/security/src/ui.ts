/**
 * Security Control Center UI — shared by:
 *   - Handheld Security Tablet (`steveo:security_tablet`)
 *   - Guard Desk Monitor (`steveo:security_monitor`)
 *   - Wall Security Terminal (`steveo:security_terminal`)
 *   - Direct interaction on any placed camera (quick rename / live view)
 */
import { system, type Block, type Player, type RawMessage } from '@minecraft/server';
import { ActionFormData, ModalFormData } from '@minecraft/server-ui';

import {
  findCameraAt,
  listCameras,
  registerCamera,
  removeCameraById,
  renameCamera,
  startViewingCamera,
  type CameraRecord,
} from './cameras';
import {
  actionBar,
  getSettings,
  msg,
  say,
  sound,
  updateSettings,
} from './common';

/** Prevents opening two menus on the exact same click (e.g. holding tablet while clicking monitor). */
const lastMenuAt = new Map<string, number>();

function canOpenMenu(player: Player): boolean {
  const now = system.currentTick;
  if (lastMenuAt.get(player.id) === now) return false;
  lastMenuAt.set(player.id, now);
  return true;
}

export function clearMenuDebounce(playerId: string): void {
  lastMenuAt.delete(playerId);
}

function cameraButtonLabel(cam: CameraRecord): RawMessage {
  const kindKey = cam.kind === 'sentinel' ? 'security.camera.badge_ir' : 'security.camera.badge_cctv';
  const parts: RawMessage[] = [
    { text: `${cam.name} ` },
    { translate: kindKey },
  ];
  if (cam.alert) {
    parts.push({ text: ' ' }, { translate: 'security.camera.badge_alert' });
  }
  return { rawtext: parts };
}

export async function openSecurityControl(player: Player): Promise<void> {
  if (!player.isValid || !canOpenMenu(player)) return;

  const settings = getSettings();
  const cams = listCameras(player.dimension.id);
  const alerts = cams.filter((c) => c.alert).length;

  const statusKey = settings.armed ? 'security.status.armed' : 'security.status.disarmed';
  const targetKey = settings.targetMode === 'hostile' ? 'security.target.hostile' : 'security.target.all_mobs';

  const body: RawMessage = {
    rawtext: [
      msg('security.ui.status_line'),
      { text: ' ' },
      msg(statusKey),
      { text: '\n' },
      msg('security.ui.target_line'),
      { text: ' ' },
      msg(targetKey),
      { text: '\n' },
      msg('security.ui.cameras_line', String(cams.length), String(alerts)),
    ],
  };

  const form = new ActionFormData()
    .title(msg('security.ui.title'))
    .body(body);

  for (const cam of cams) {
    form.button(cameraButtonLabel(cam));
  }

  const toggleArmIdx = cams.length;
  form.button(msg(settings.armed ? 'security.ui.btn_disarm' : 'security.ui.btn_arm'));

  const toggleTargetIdx = cams.length + 1;
  form.button(msg(settings.targetMode === 'hostile' ? 'security.ui.btn_target_all' : 'security.ui.btn_target_hostile'));

  const manageIdx = cams.length + 2;
  if (cams.length > 0) {
    form.button(msg('security.ui.btn_manage_cameras'));
  }

  const res = await form.show(player);
  if (res.canceled || res.selection === undefined || !player.isValid) return;

  if (res.selection < cams.length) {
    const picked = cams[res.selection];
    if (picked) startViewingCamera(player, picked.id);
    return;
  }

  if (res.selection === toggleArmIdx) {
    const next = updateSettings({ armed: !settings.armed });
    sound(player.dimension, 'random.click', player.location, next.armed ? 1.3 : 0.7, 0.7);
    say(player, next.armed ? 'security.msg.armed' : 'security.msg.disarmed');
    return;
  }

  if (res.selection === toggleTargetIdx) {
    const nextMode = settings.targetMode === 'hostile' ? 'all_mobs' : 'hostile';
    updateSettings({ targetMode: nextMode });
    sound(player.dimension, 'random.click', player.location, 1.15, 0.6);
    say(player, nextMode === 'hostile' ? 'security.msg.target_hostile' : 'security.msg.target_all');
    return;
  }

  if (res.selection === manageIdx && cams.length > 0) {
    await openManageCameras(player);
  }
}

async function openManageCameras(player: Player): Promise<void> {
  const cams = listCameras(player.dimension.id);
  if (cams.length === 0) return;

  const form = new ActionFormData()
    .title(msg('security.ui.manage_title'))
    .body(msg('security.ui.manage_body'));
  for (const cam of cams) {
    form.button({ text: `${cam.name}\n(${cam.x}, ${cam.y}, ${cam.z})` });
  }
  const res = await form.show(player);
  if (res.canceled || res.selection === undefined || !player.isValid) return;
  const cam = cams[res.selection];
  if (cam) await openCameraSettings(player, cam);
}

export async function openCameraSettings(player: Player, cam: CameraRecord): Promise<void> {
  if (!player.isValid) return;
  const modal = new ModalFormData()
    .title(msg('security.ui.edit_camera_title'))
    .textField(msg('security.ui.edit_camera_name'), msg('security.ui.edit_camera_placeholder'), {
      defaultValue: cam.name,
    })
    .toggle(msg('security.ui.edit_camera_remove'), { defaultValue: false });

  const res = await modal.show(player);
  if (res.canceled || !res.formValues || !player.isValid) return;
  const [rawName, shouldRemove] = res.formValues;
  if (shouldRemove === true) {
    removeCameraById(cam.id);
    say(player, 'security.msg.camera_removed', cam.name);
    return;
  }
  if (typeof rawName === 'string' && rawName.trim() && rawName.trim() !== cam.name) {
    const updated = renameCamera(cam.id, rawName);
    if (updated) say(player, 'security.msg.camera_renamed', updated.name);
  }
}

/** Clicking a placed CCTV or Sentinel block directly lets you view or rename it right away. */
export async function onCameraBlockInteract(player: Player, block: Block): Promise<void> {
  if (!player.isValid || !canOpenMenu(player)) return;
  const cam = findCameraAt(block.dimension.id, block.location) ?? registerCamera(block);
  if (!cam) return;

  const form = new ActionFormData()
    .title({ text: cam.name })
    .body(msg(cam.kind === 'sentinel' ? 'security.camera.desc_sentinel' : 'security.camera.desc_cctv'))
    .button(msg('security.ui.btn_view_feed'))
    .button(msg('security.ui.btn_rename_camera'));

  const res = await form.show(player);
  if (res.canceled || res.selection === undefined || !player.isValid) return;
  if (res.selection === 0) startViewingCamera(player, cam.id);
  else if (res.selection === 1) await openCameraSettings(player, cam);
}

/** Sneak-clicking a Wall Security Terminal performs a fast 1-tap Arm / Disarm toggle. */
export function quickToggleTerminal(player: Player, block: Block): void {
  const next = updateSettings({ armed: !getSettings().armed });
  sound(block.dimension, 'random.click', block.location, next.armed ? 1.4 : 0.7, 0.75);
  actionBar(player, next.armed ? 'security.msg.armed' : 'security.msg.disarmed');
}
