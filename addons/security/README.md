# Security

Home defense add-on with automated laser turrets, retractable ground spikes,
pitfall and snare floor traps, live viewable security cameras, and control
monitors. All defenses **ignore all players and tamed pets**.

## Devices

### Laser Blasters (Auto-Turrets)

- **Heavy Sentry Turret** (`steveo:sentry_turret`) — Armored pedestal turret
  with twin laser barrels. Tracks hostile mobs within 16 blocks with clear
  line-of-sight and fires twin high-impact crimson laser bursts (8 damage +
  knockback every 1.1 s).
- **Cyber-Pod Auto-Turret** (`steveo:cyber_turret`) — Sleek tripod sentry whose
  side wing blasters pop outward when engaging targets. Tracks hostile mobs
  within 14 blocks and fires rapid twin bursts (4 damage every 0.5 s).

### Ground Spikes

- **Iron Bed of Nails** (`steveo:iron_spikes`) — Flush slotted steel floor
  grate with 9 retractable razor spikes. Players walk right over it; hostile
  mobs trigger the spikes upward for rapid piercing damage (5 damage / 0.6 s).
- **Hazard Spear Plate** (`steveo:hazard_spikes`) — Bolted hazard-striped
  pressure plate with 5 massive iron lances. Punches upward for heavy damage
  (8 damage / 0.9 s), brief Slowness, and an upward jolt.

### Floor Traps

- **Split-Leaf Pitfall Hatch** (`steveo:pitfall_trap`) — Disguised oak hatch in
  a slim stone rim. Solid for players; swings wide open when a hostile mob
  steps onto it, removing collision and dropping them into whatever pit or
  spikes you built below, then closes after 2.5 s.
- **Bear-Jaw Snare Trap** (`steveo:snare_trap`) — Spring-loaded toothed iron
  jaws. Players pass safely; hostile mobs get bitten (7 damage + 3 bleed) and
  clamped in place for 3 seconds before the jaws re-arm.

### Security Cameras (Live Feeds!)

- **Classic Box CCTV** (`steveo:cctv_camera`) — Wall-mounted weatherproof box
  camera with motion detection (lights up its alert indicator when hostile mobs
  enter its 14-block field of view).
- **Pan-Tilt Sentinel Camera** (`steveo:sentinel_camera`) — Robotic gimbal
  camera with infrared night-vision LEDs. Viewing its live feed automatically
  grants **Infrared Night Vision** so you can watch your base in pitch darkness.

#### Watching Live Camera Feeds

Open any **Handheld Security Tablet**, **Guard Desk Monitor**, or **Wall
Security Terminal** (or click a camera block directly) and pick a camera:

- **Look around** (mouse, controller stick, or touch drag) to pan (±80°) and
  tilt (-22° to +68°) the live camera lens.
- **Jump** to cycle to the next camera.
- **Sneak** (or use the Tablet again) to exit the feed.
- Taking damage, dying, or changing dimensions automatically exits the feed and
  restores normal camera controls.

### Monitors & Controllers

- **Handheld Security Tablet** (`steveo:security_tablet`) — Portable 3D
  attachable monitor. Use anywhere to watch cameras, rename cameras, switch
  between *Hostile Mobs Only* and *All Non-Pet Mobs*, or Arm/Disarm your base.
  Holding it also receives live motion-alert pings when a camera spots a mob.
- **Guard Desk Monitor** (`steveo:security_monitor`) — Placeable command desk
  console whose rooftop red siren lights up whenever any camera detects motion.
- **Wall Security Terminal** (`steveo:security_terminal`) — Wall-mounted keypad
  and screen for beside your front door. Click to open the control menu, or
  **sneak-click** for an instant 1-tap Arm/Disarm toggle.

## Crafting

All 11 devices have Survival crafting recipes (automatically unlocked in the
recipe book once you pick up iron, redstone, quartz, or an observer).

Quick test kit in Creative/cheats:

```text
/scriptevent steveo:security give
/scriptevent steveo:security status
/scriptevent steveo:security arm
/scriptevent steveo:security disarm
/scriptevent steveo:security clear
```

## Regenerating 3D Models & Textures

The `.geo.json` files, texture atlases, tablet attachable, particle texture,
and pack icons are generated from `assets/models.mjs`:

```bash
node addons/security/assets/models.mjs addons/security
```
