# TODO

## Done: AXOLOTL SURVIVAL (Realm 34568298, slot 2) updated with add-ons

- [x] Pull slot 2 and bake `hello-world` in → `dist/_realm/my-world.mcworld`
- [x] Confirm slot 2 is "AXOLOTL SURVIVAL" (Realm slot names live server-side;
      `levelname.txt` inside the archive still says "My World")
- [x] Capture stage 2 of the upload protocol: the upload host answers
      `Allow: HEAD, POST, GET, OPTIONS` and serves `application/x-mcworld`,
      so the write is a POST of the archive with the Bearer token
- [x] Implement the upload: `uploadWorldArchive()` in the client, `--upload`
      flag (gated behind `--yes`) in `realm.ts`, tests against the stand-in
      server
- [x] First live run: stage 1 refused with 403 "Could not set upload state" —
      the session-minting endpoint is stateful; two probe-minted sessions were
      likely still pending. Added `--close` (close Realm -> upload -> reopen,
      routes from prismarine-realms) and a proper explanation for that 403
- [x] Retry live with `--close`: POST answered 201 Created with an SSE stream
      ending VALIDATION_SUCCEEDED -> ARCHIVING_SUCCEEDED. Captured in
      CLAUDE.md. The immediate reopen failed (service likely mid-swap); CLI
      now prints the reopen error
- [x] Verified in-game (2026-09-01): world replaced, packs active. `--upload`
      promoted from experimental in README/CLAUDE.md

## Next deploy: remove the backpack add-on from the Realm

The backpack add-on was deleted from the repo on 2026-09-12 (the form-based
tap-to-move interaction was not good enough), but version 1.1.2 is still
applied to Realm 34568298 "Blub the Axolotl". `pnpm realm` can only add or
update packs, so removing it takes these steps, in this order:

- [ ] In-game, before the upload, clean up what the script left behind:
      `/tickingarea remove steveo_backpack_vault` and
      `/kill @e[type=steveo:backpack_storage]`. Backpack items in inventories
      and chests turn into unknown items once the pack is gone; take out
      anything stored in a backpack first, or it is lost with the entity.
- [ ] Remove the packs from the world. Either add a `--remove <slug>` flag to
      `tools/realm.ts` (delete the pack folders and drop the entries from
      `world_behavior_packs.json` / `world_resource_packs.json` by UUID), or
      deactivate them from the client's Realm world settings. The UUIDs, which
      are no longer in the repo: behavior pack
      `426faf68-ac27-46f5-bb0e-8dd48aef373a`, resource pack
      `6eb5e5f5-7790-4770-9fd1-6cc063af7827`.
- [ ] Verify with `pnpm realm --realm 34568298 --list` after someone has joined
      (the download lags the upload until then).

## Next deploy: remove the Blub the Axolotl add-on from the Realm

The blub add-on was deleted from the repo on 2026-11-21 (we were not happy with
how it played), but its packs are still applied to Realm 34568298. Applying
never removes anything, so:

- [ ] In-game, before the upload: `/kill @e[type=steveo:blub]`. Blub eggs,
      crowns and bucketed Blubs in inventories and chests turn into unknown
      items once the pack is gone.
- [ ] Strip the packs: `pnpm realm <slugs> --realm 34568298 --remove
      52284003-58b7-4b69-bcda-3cab7e7555df,46bf8921-123c-42ff-aa96-35de6c3a4408
      --upload --close --yes` (behavior pack, then resource pack header UUIDs,
      which are no longer in the repo).
- [ ] Verify with `pnpm realm --realm 34568298 --list` after someone has joined
      (the download lags the upload until then).

## Add-ons to build next

- [ ] **Advent Presents** (new add-on). One present to open each real day in
      December, ending in a Christmas Eve surprise. **Needs to ship by about
      Nov 25.** `Date.now()` already works in portal-gun.
- [x] **Mob Arena** (new add-on, built as `battle-arena`). Place a block to start waves of mobs that keep
      getting harder, with a boss every five waves and rewards between rounds.
      Gives the super gear something to fight, and it is co-op.
- [ ] **Mario Kart Race Kit** (improves `mario`). Boost pads, item boxes,
      bananas, green shells, and a lap counter, so two players can race.
- [ ] **Cloud Dimension** (`cloud-dimension`). Dimension, portal, starter
      island and safety net verified on the Realm (1.0.0, 2026-11-06). 1.1.0
      adds the rest, not yet tried in-game:
  - [ ] Island chain with Gust Pads (launch strength may need tuning with
        `/scriptevent steveo:clouds padpower`)
  - [ ] Sky Castle with Charge minions in the courtyard and tower chests
  - [ ] Floatatoes in the glass case: cloud blocks that can be placed in mid-air
  - [ ] Nimbus King: 1500 HP, boss bar, volleys, summons Charges, Storm Altar
  - [ ] Cloud Staff: wind charge, 3 second cooldown

## Later

- [ ] Parse the upload SSE events for progress and a clean failure signal
      (`VALIDATION_FAILED`?) instead of dumping the raw stream
- [ ] Reopen handling: confirm why the immediate `PUT /worlds/{id}/open`
      fails after upload (mid-swap?) — the CLI now prints the error — and
      decide on a short wait-and-retry
- [ ] `--slots` flag: `GET /worlds/{id}` returns per-slot `options` JSON with
      `slotName`, game mode, enabled packs — print a table so identifying a
      slot doesn't need a one-off script (endpoint verified against
      prismarine-realms and captured live 2026-09-01)
- [ ] Replace the placeholder 128×128 `pack_icon.png` in `hello-world`
