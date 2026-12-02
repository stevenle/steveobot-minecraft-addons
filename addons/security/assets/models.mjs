// Generates all 3D models, textures, attachable files, particle textures, and
// pack icons for the Security add-on.
// Run from the repo root:
//   node addons/security/assets/models.mjs addons/security
//
// Models match the selected designs from security-models.html:
//   Laser Blasters:   Heavy Sentry Turret, Cyber-Pod Auto-Turret
//   Ground Spikes:    Iron Bed of Nails, Hazard Spear Plate
//   Floor Traps:      Split-Leaf Pitfall Hatch, Bear-Jaw Snare Trap
//   Security Cameras: Classic Box CCTV, Pan-Tilt Sentinel
//   Controllers:      Handheld Security Tablet, Guard Desk Monitor, Wall Security Terminal
//
// Cubes are [x, y, z, w, h, d, paint, glow] in Bedrock pixels (16 = 1 block,
// y up, front faces -z). Every block model stays cleanly inside Bedrock's
// 30x30x30 block geometry limits (x, z in -15..15, y in -7..23).
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const out = process.argv[2];
if (!out) throw new Error('usage: node addons/security/assets/models.mjs <addon dir>');

// ---------- PNG encoder ----------
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(zlib.crc32(td) >>> 0);
  return Buffer.concat([len, td, crc]);
}

function png(width, height, rgba) {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0;
    rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function writeFile(rel, data) {
  const file = path.join(out, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, data);
  console.log(`wrote ${file} (${data.length} bytes)`);
}

const writeJson = (rel, data) => writeFile(rel, JSON.stringify(data, null, 2) + '\n');

// ---------- procedural pixel art ----------
const hash = (x, y, s = 0) => {
  let h = (x * 374761393 + y * 668265263 + s * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
};
const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const sh = (c, f) => c.map((v) => Math.max(0, Math.min(255, Math.round(v * f))));
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
const r2 = (v) => Math.round(v * 100) / 100;

const speckle = (col, amt = 0.1, seed = 1) => (x, y) =>
  sh(hex(col), 1 - amt / 2 + hash(x, y, seed) * amt);

const metal = (col, seed = 3) => (x, y) => {
  const n = hash(x, y, seed);
  if (n > 0.95) return sh(hex(col), 1.26);
  if (n < 0.07) return sh(hex(col), 0.78);
  return sh(hex(col), 0.88 + n * 0.22);
};

const brushed = (col, seed = 6) => (x, y) => {
  const row = hash(0, y, seed) * 0.14;
  const px = hash(x, y, seed + 1) * 0.1;
  return sh(hex(col), 0.88 + row + px);
};

const masonry = (col, dark, seed = 8) => (x, y) => {
  const off = (Math.floor(y / 8) % 2) * 8;
  if (y % 8 === 7 || (x + off) % 16 === 15) return sh(hex(dark), 0.85 + hash(x, y, seed) * 0.15);
  return sh(hex(col), 0.86 + hash(x, y, seed + 1) * 0.24);
};

const oakPlank = (x, y) => {
  if (y % 4 === 3) return sh(hex('#7A5B36'), 0.88 + hash(x, y, 20) * 0.15);
  const grain = hash(x >> 1, y, 21) * 0.18 + hash(0, y, 22) * 0.1;
  return sh(hex('#B48C58'), 0.84 + grain);
};

const hazardStripe = (x, y) => {
  const band = ((x + y) >> 2) & 1;
  const base = band ? hex('#EAB308') : hex('#1D2026');
  return sh(base, 0.9 + hash(x, y, 25) * 0.16);
};

const ironGrate = (x, y) => {
  const slot = (x % 4 === 1 || x % 4 === 2) && (y % 4 === 1 || y % 4 === 2);
  if (slot) return hex('#11151B');
  return sh(hex('#444C59'), 0.86 + hash(x, y, 28) * 0.22);
};

const cameraGlass = (x, y) => {
  const dx = x - 15.5, dy = y - 15.5;
  const r = Math.hypot(dx, dy);
  if (r < 6.5) {
    if (dx < -1 && dy < -1 && r > 2 && r < 5.5) return hex('#7CE4FF');
    return mix(hex('#0A131E'), hex('#1A324A'), r / 7);
  }
  if (r < 11.5) return sh(hex('#1B2A3C'), 0.9 + hash(x, y, 31) * 0.16);
  if (Math.abs((x - y) - 9) <= 1 && x < 24 && y > 6) return hex('#6894B8');
  return sh(hex('#223244'), 0.88 + hash(x, y, 32) * 0.18);
};

const monitorScreen = (x, y) => {
  if (x === 0 || y === 0 || x === 31 || y === 31) return hex('#173E45');
  if (x === 16 || y === 16) return hex('#2EDDC0');
  const qx = x % 16, qy = y % 16;
  if (qx >= 12 && qx <= 13 && qy >= 2 && qy <= 3) return hex('#FF3B4E');
  const scan = y % 2 === 0 ? 1.08 : 0.9;
  const hill = qy > 10 + Math.round(Math.sin(qx * 0.5 + (x > 16 ? 2 : 0)) * 1.5);
  const col = hill ? hex('#1C5A58') : hex('#0D2B33');
  if ((qx === 4 || qx === 8) && (qy === 6 || qy === 10)) return hex('#4EF5C8');
  return sh(col, scan * (0.94 + hash(x, y, 35) * 0.12));
};

const keypadFace = (x, y) => {
  const bx = x % 10, by = y % 10;
  const inKey = x >= 2 && x <= 29 && y >= 2 && y <= 29 && bx >= 2 && bx <= 8 && by >= 2 && by <= 8;
  if (inKey) {
    if (bx === 2 || by === 2) return hex('#67E8F9');
    return sh(hex('#23384D'), 0.95 + hash(x, y, 39) * 0.1);
  }
  return sh(hex('#1B2029'), 0.9 + hash(x, y, 40) * 0.15);
};

const copperCoil = (x, y) => {
  const stripe = y % 3 === 0 ? 1.18 : 0.82;
  return sh(hex('#CE6F42'), stripe * (0.9 + hash(x, y, 42) * 0.18));
};

const PAINTS = {
  steel:    { fn: metal('#9BA5B5', 1) },
  steelD:   { fn: metal('#495261', 2) },
  charcoal: { fn: speckle('#262B35', 0.12, 3) },
  white:    { fn: brushed('#E7ECF4', 4) },
  whiteS:   { fn: brushed('#BCC6D6', 5) },
  stoneD:   { fn: masonry('#3F444E', '#25282F', 7) },
  oak:      { fn: oakPlank },
  copper:   { fn: copperCoil },
  hazard:   { fn: hazardStripe },
  grate:    { fn: ironGrate },
  glass:    { fn: cameraGlass, fullFace: true },
  screen:   { fn: monitorScreen, fullFace: true },
  keypad:   { fn: keypadFace, fullFace: true },
  laser:    { fn: speckle('#FF2942', 0.1, 9) },
  laserHot: { fn: speckle('#FFB3BC', 0.08, 10) },
  redLed:   { fn: speckle('#FF2626', 0.08, 11) },
  greenLed: { fn: speckle('#35F073', 0.08, 12) },
  cyan:     { fn: speckle('#4CF2FF', 0.1, 13) },
  amber:    { fn: speckle('#FFA324', 0.1, 14) },
  spikeTip: { fn: metal('#DCE6F2', 16) },
};

const SWATCH = 32;
const COLUMNS = 4;

/** Builds one shared texture atlas for one or more bone sets (e.g. idle + active). */
function atlasFor(boneSets, { emissiveAlpha }) {
  const keys = [];
  const index = new Map();
  for (const bones of boneSets) {
    for (const bone of bones) {
      for (const cube of bone.cubes) {
        const key = `${cube[6]}|${cube[7] ?? 0}`;
        if (!index.has(key)) {
          index.set(key, keys.length);
          keys.push(key);
        }
      }
    }
  }
  const rows = Math.ceil(keys.length / COLUMNS);
  const width = SWATCH * Math.min(COLUMNS, keys.length);
  const height = SWATCH * rows;
  const buf = Buffer.alloc(width * height * 4);
  keys.forEach((key, i) => {
    const [paint, glow] = key.split('|');
    const spec = PAINTS[paint];
    if (!spec) throw new Error(`unknown paint ${paint}`);
    // Lower alpha makes entity_emissive_alpha glow; keep above ~140 so alpha test never drops it.
    const alpha = emissiveAlpha ? 255 - Math.round(Number(glow) * 110) : 255;
    const x0 = (i % COLUMNS) * SWATCH;
    const y0 = Math.floor(i / COLUMNS) * SWATCH;
    for (let y = 0; y < SWATCH; y++) {
      for (let x = 0; x < SWATCH; x++) {
        const [r, g, b] = spec.fn(x, y);
        const o = ((y0 + y) * width + x0 + x) * 4;
        buf[o] = r;
        buf[o + 1] = g;
        buf[o + 2] = b;
        buf[o + 3] = alpha;
      }
    }
  });
  const origin = (key) => {
    const i = index.get(key);
    return [(i % COLUMNS) * SWATCH, Math.floor(i / COLUMNS) * SWATCH];
  };
  return { width, height, png: () => png(width, height, buf), origin };
}

const FACES = {
  north: (w, h, d) => [w, h],
  south: (w, h, d) => [w, h],
  east:  (w, h, d) => [d, h],
  west:  (w, h, d) => [d, h],
  up:    (w, h, d) => [w, d],
  down:  (w, h, d) => [w, d],
};

function toCube(cube, atlas, { blockGlow }, seed) {
  const [x, y, z, w, h, d, paint, glow = 0] = cube;
  const key = `${paint}|${glow}`;
  const [sx, sy] = atlas.origin(key);
  const spec = PAINTS[paint];
  const uv = {};
  Object.entries(FACES).forEach(([face, size], f) => {
    const [fw, fh] = size(w, h, d);
    if (fw > SWATCH || fh > SWATCH) throw new Error(`face ${face} of ${JSON.stringify(cube)} exceeds swatch`);
    if (spec.fullFace) {
      uv[face] = { uv: [sx, sy], uv_size: [SWATCH, SWATCH] };
    } else {
      const ox = Math.floor(hash(seed, f, 21) * (SWATCH - Math.ceil(fw) + 1));
      const oy = Math.floor(hash(seed, f, 22) * (SWATCH - Math.ceil(fh) + 1));
      uv[face] = { uv: [sx + ox, sy + oy], uv_size: [r2(fw), r2(fh)] };
    }
    if (blockGlow && glow > 0) uv[face].material_instance = 'glow';
  });
  return { origin: [r2(x), r2(y), r2(z)], size: [r2(w), r2(h), r2(d)], uv };
}

function buildGeometry(id, bones, atlas, opts) {
  let seed = 0;
  const bounds = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
  const outBones = bones.map((bone) => {
    const b = { name: bone.name, pivot: bone.pivot ?? [0, 0, 0] };
    if (bone.parent) b.parent = bone.parent;
    if (bone.rotation) b.rotation = bone.rotation;
    if (bone.binding) b.binding = bone.binding;
    if (bone.cubes.length) {
      b.cubes = bone.cubes.map((c) => {
        for (let i = 0; i < 3; i++) {
          bounds.min[i] = Math.min(bounds.min[i], c[i]);
          bounds.max[i] = Math.max(bounds.max[i], c[i] + c[3 + i]);
        }
        return toCube(c, atlas, opts, seed++);
      });
    }
    return b;
  });
  // Enforce Bedrock block geometry bounds (30x30x30 around block: x/z in -15..15, y in -7..23).
  if (opts.blockGlow) {
    if (bounds.min[0] < -15 || bounds.max[0] > 15 || bounds.min[2] < -15 || bounds.max[2] > 15 || bounds.min[1] < -7 || bounds.max[1] > 23) {
      throw new Error(`block geometry ${id} out of Bedrock 30x30x30 bounds: ${JSON.stringify(bounds)}`);
    }
  }
  const size = bounds.max.map((v, i) => v - bounds.min[i]);
  return {
    format_version: opts.formatVersion ?? '1.12.0',
    'minecraft:geometry': [
      {
        description: {
          identifier: id,
          texture_width: atlas.width,
          texture_height: atlas.height,
          visible_bounds_width: Math.max(2, Math.ceil(Math.max(size[0], size[2]) / 16) + 1),
          visible_bounds_height: Math.max(2, Math.ceil(size[1] / 16) + 1),
          visible_bounds_offset: [0, r2((bounds.min[1] + bounds.max[1]) / 32), 0],
        },
        bones: outBones,
      },
    ],
  };
}

function corners(h, y, w, height, paint, glow = 0) {
  return [[-h, -h], [h - w, -h], [-h, h - w], [h - w, h - w]]
    .map(([x, z]) => [x, y, z, w, height, w, paint, glow]);
}

function spikeExtended(cx, y0, cz, scale, basePaint = 'steelD', midPaint = 'steel', tipPaint = 'spikeTip') {
  const w1 = r2(2.2 * scale), h1 = r2(2.8 * scale);
  const w2 = r2(1.4 * scale), h2 = r2(3.0 * scale);
  const w3 = r2(0.7 * scale), h3 = r2(2.6 * scale);
  return [
    [r2(cx - w1 / 2), y0, r2(cz - w1 / 2), w1, h1, w1, basePaint],
    [r2(cx - w2 / 2), r2(y0 + h1), r2(cz - w2 / 2), w2, h2, w2, midPaint],
    [r2(cx - w3 / 2), r2(y0 + h1 + h2), r2(cz - w3 / 2), w3, h3, w3, tipPaint],
  ];
}

function spikeRetracted(cx, y0, cz, scale, basePaint = 'steelD', tipPaint = 'spikeTip') {
  const w1 = r2(1.6 * scale);
  const w2 = r2(0.8 * scale);
  return [
    [r2(cx - w1 / 2), y0, r2(cz - w1 / 2), w1, 0.5, w1, basePaint],
    [r2(cx - w2 / 2), r2(y0 + 0.5), r2(cz - w2 / 2), w2, 0.55, w2, tipPaint],
  ];
}

const BLOCK_OPTS = { emissiveAlpha: false, blockGlow: true, formatVersion: '1.16.0' };
const terrainTextures = {};

/** Writes one block's shared texture atlas and all of its state geometries. */
function writeBlockGroup(name, variants) {
  const atlas = atlasFor(Object.values(variants), BLOCK_OPTS);
  writeFile(`resource_pack/textures/blocks/${name}.png`, atlas.png());
  terrainTextures[`steveo_${name}`] = { textures: `textures/blocks/${name}` };
  for (const [suffix, bones] of Object.entries(variants)) {
    const fileStem = suffix ? `${name}_${suffix}` : name;
    const geo = buildGeometry(`geometry.steveo_${fileStem}`, bones, atlas, BLOCK_OPTS);
    writeJson(`resource_pack/models/blocks/${fileStem}.geo.json`, geo);
  }
}

// =====================================================================
// 1. Laser Blasters (2 variations)
// =====================================================================

// ---------- Heavy Sentry Turret ----------
function sentryTurretBones(firing) {
  const muzzlePaint = firing ? 'laserHot' : 'laser';
  const cubes = [
    [-4.5, 8, -3.8, 9, 5, 8.8, 'steelD'],
    [-5, 12.2, -4.4, 10, 1.3, 9.4, 'charcoal'],
    [-5.5, 8.6, -2, 1, 3.4, 1.4, 'steel'],
    [-5.5, 8.6, 0.4, 1, 3.4, 1.4, 'steel'],
    [-5.5, 8.6, 2.8, 1, 3.4, 1.4, 'steel'],
    [4.5, 8.6, -2, 1, 3.4, 1.4, 'steel'],
    [4.5, 8.6, 0.4, 1, 3.4, 1.4, 'steel'],
    [4.5, 8.6, 2.8, 1, 3.4, 1.4, 'steel'],
    [-2.5, 8.8, 5, 5, 3.2, 1.8, 'charcoal'],
    [-1.8, 9.4, 6.5, 3.6, 2, 0.7, firing ? 'laserHot' : 'laser', 1],
    [-3.2, 10.8, -4.1, 6.4, 1.1, 0.5, 'charcoal'],
    [-2.5, 11, -4.3, 5, 0.7, 0.4, muzzlePaint, 1],
    [-3.2, 8.6, -9.8, 1.8, 1.8, 6, 'charcoal'],
    [1.4, 8.6, -9.8, 1.8, 1.8, 6, 'charcoal'],
    [-3.5, 8.4, -7.2, 2.4, 2.2, 1.4, 'steel'],
    [1.1, 8.4, -7.2, 2.4, 2.2, 1.4, 'steel'],
    [-3, 8.8, -10.4, 1.4, 1.4, 0.8, muzzlePaint, 1],
    [1.6, 8.8, -10.4, 1.4, 1.4, 0.8, muzzlePaint, 1],
  ];
  if (firing) {
    cubes.push(
      [-2.8, 9.0, -12.6, 1.0, 1.0, 2.2, 'laser', 1],
      [1.8, 9.0, -12.6, 1.0, 1.0, 2.2, 'laser', 1],
    );
  }
  return [
    {
      name: 'base',
      pivot: [0, 0, 0],
      cubes: [
        [-6, 0, -6, 12, 2, 12, 'charcoal'],
        [-7.5, 0, -7.5, 3, 1.8, 3, 'steelD'],
        [4.5, 0, -7.5, 3, 1.8, 3, 'steelD'],
        [-7.5, 0, 4.5, 3, 1.8, 3, 'steelD'],
        [4.5, 0, 4.5, 3, 1.8, 3, 'steelD'],
        [-4.5, 2, -4.5, 9, 1.6, 9, 'hazard'],
        [-3.2, 3.6, -3.2, 6.4, 4.4, 6.4, 'steelD'],
        [-4, 5, -1, 8, 1.6, 2, 'steel'],
        [-1, 5, -4, 2, 1.6, 8, 'steel'],
      ],
    },
    { name: 'head', pivot: [0, 10.5, 0], cubes },
  ];
}
writeBlockGroup('sentry_turret', {
  '': sentryTurretBones(false),
  firing: sentryTurretBones(true),
});

// ---------- Cyber-Pod Auto-Turret ----------
function cyberTurretBones(firing) {
  const dx = firing ? 2.2 : 0;
  const tip = firing ? 'laserHot' : 'laser';
  return [
    {
      name: 'tripod',
      pivot: [0, 0, 0],
      cubes: [
        [-6.5, 0, -5.5, 2.2, 1.8, 2.2, 'charcoal'],
        [-5, 1.8, -4.2, 2, 2, 2, 'steelD'],
        [-3.5, 3.8, -2.8, 2, 2, 2, 'whiteS'],
        [4.3, 0, -5.5, 2.2, 1.8, 2.2, 'charcoal'],
        [3, 1.8, -4.2, 2, 2, 2, 'steelD'],
        [1.5, 3.8, -2.8, 2, 2, 2, 'whiteS'],
        [-1.1, 0, 4.8, 2.2, 1.8, 2.6, 'charcoal'],
        [-1, 1.8, 3.3, 2, 2, 2.2, 'steelD'],
        [-1, 3.8, 1.8, 2, 2, 2, 'whiteS'],
        [-2.8, 5.2, -2.8, 5.6, 2.2, 5.6, 'charcoal'],
      ],
    },
    {
      name: 'pod',
      pivot: [0, 10.5, 0],
      cubes: [
        [-2.8, 7.4, -2.8, 5.6, 8.2, 5.6, 'charcoal'],
        [-3.4, 8, -3.3, 6.8, 7, 1.4, 'white'],
        [-3.4, 8, 1.9, 6.8, 7, 1.4, 'white'],
        [-2.6, 15, -2.6, 5.2, 1.4, 5.2, 'white'],
        [-0.4, 16.4, 1, 0.8, 2.4, 0.8, 'steel'],
        [-0.6, 18.8, 0.8, 1.2, 1, 1.2, firing ? 'laserHot' : 'redLed', 1],
        [-1.7, 10.2, -3.7, 3.4, 3.4, 0.6, 'charcoal'],
        [-1.2, 10.7, -4.0, 2.4, 2.4, 0.5, 'laser', 1],
        [-0.5, 11.4, -4.2, 1, 1, 0.4, 'laserHot', 1],
      ],
    },
    {
      name: 'wings',
      pivot: [0, 11.5, 0],
      cubes: [
        [-4.8 - dx, 8.6, -2.2, 1.5, 5.8, 4.8, 'whiteS'],
        [-4.6 - dx, 9.6, -4.8, 1.2, 1.2, 3, 'charcoal'],
        [-4.6 - dx, 11.8, -4.8, 1.2, 1.2, 3, 'charcoal'],
        [-4.5 - dx, 9.8, -5.3, 1, 0.8, 0.6, tip, 1],
        [-4.5 - dx, 12, -5.3, 1, 0.8, 0.6, tip, 1],
        [3.3 + dx, 8.6, -2.2, 1.5, 5.8, 4.8, 'whiteS'],
        [3.4 + dx, 9.6, -4.8, 1.2, 1.2, 3, 'charcoal'],
        [3.4 + dx, 11.8, -4.8, 1.2, 1.2, 3, 'charcoal'],
        [3.5 + dx, 9.8, -5.3, 1, 0.8, 0.6, tip, 1],
        [3.5 + dx, 12, -5.3, 1, 0.8, 0.6, tip, 1],
        ...(firing
          ? [
              [-3.3 - dx, 10.7, -0.6, dx, 1.4, 1.4, 'steel'],
              [3.3, 10.7, -0.6, dx, 1.4, 1.4, 'steel'],
            ]
          : []),
      ],
    },
  ];
}
writeBlockGroup('cyber_turret', {
  '': cyberTurretBones(false),
  firing: cyberTurretBones(true),
});

// =====================================================================
// 2. Ground Spikes (2 variations)
// =====================================================================

// ---------- Iron Bed of Nails ----------
function ironSpikesBones(extended) {
  const spikeCubes = [-4.4, 0, 4.4].flatMap((sx) =>
    [-4.4, 0, 4.4].flatMap((sz) =>
      extended ? spikeExtended(sx, 2.0, sz, 0.92) : spikeRetracted(sx, 2.0, sz, 0.92),
    ),
  );
  return [
    {
      name: 'frame',
      pivot: [0, 0, 0],
      cubes: [
        [-8, 0, -8, 16, 2, 16, 'steelD'],
        [-6.8, 1.9, -6.8, 13.6, 0.4, 13.6, 'grate'],
        [-8, 2, -8, 16, 0.8, 1.2, 'steel'],
        [-8, 2, 6.8, 16, 0.8, 1.2, 'steel'],
        [-8, 2, -6.8, 1.2, 0.8, 13.6, 'steel'],
        [6.8, 2, -6.8, 1.2, 0.8, 13.6, 'steel'],
        ...corners(7.6, 2.8, 1.2, 0.4, 'charcoal'),
        [-1, 2.6, -7.8, 2, 0.4, 0.6, extended ? 'laserHot' : 'redLed', 1],
        [-1, 2.6, 7.2, 2, 0.4, 0.6, extended ? 'laserHot' : 'redLed', 1],
      ],
    },
    { name: 'spikes', pivot: [0, 2, 0], cubes: spikeCubes },
  ];
}
writeBlockGroup('iron_spikes', {
  '': ironSpikesBones(false),
  active: ironSpikesBones(true),
});

// ---------- Hazard Spear Plate ----------
function hazardSpikesBones(extended) {
  const spearCubes = extended
    ? [
        ...spikeExtended(-4.2, 2.2, -4.2, 1.25),
        ...spikeExtended(4.2, 2.2, -4.2, 1.25),
        ...spikeExtended(-4.2, 2.2, 4.2, 1.25),
        ...spikeExtended(4.2, 2.2, 4.2, 1.25),
        ...spikeExtended(0, 2.5, 0, 1.45, 'charcoal', 'steel', 'spikeTip'),
      ]
    : [
        ...spikeRetracted(-4.2, 2.2, -4.2, 1.25),
        ...spikeRetracted(4.2, 2.2, -4.2, 1.25),
        ...spikeRetracted(-4.2, 2.2, 4.2, 1.25),
        ...spikeRetracted(4.2, 2.2, 4.2, 1.25),
        ...spikeRetracted(0, 2.6, 0, 1.35, 'charcoal', 'spikeTip'),
      ];
  return [
    {
      name: 'plate',
      pivot: [0, 0, 0],
      cubes: [
        [-8, 0, -8, 16, 1.8, 16, 'charcoal'],
        [-8, 1.8, -8, 16, 0.9, 1.8, 'hazard'],
        [-8, 1.8, 6.2, 16, 0.9, 1.8, 'hazard'],
        [-8, 1.8, -6.2, 1.8, 0.9, 12.4, 'hazard'],
        [6.2, 1.8, -6.2, 1.8, 0.9, 12.4, 'hazard'],
        [-6.2, 1.8, -6.2, 12.4, 0.5, 12.4, 'steelD'],
        [-2.6, 2.3, -2.6, 5.2, 0.5, 5.2, 'charcoal'],
        [-1.8, 2.5, -1.8, 3.6, 0.4, 3.6, extended ? 'laser' : 'amber', 0.95],
      ],
    },
    { name: 'spears', pivot: [0, 2.2, 0], cubes: spearCubes },
  ];
}
writeBlockGroup('hazard_spikes', {
  '': hazardSpikesBones(false),
  active: hazardSpikesBones(true),
});

// =====================================================================
// 3. Floor Traps (2 variations)
// =====================================================================

// ---------- Split-Leaf Pitfall Hatch ----------
function pitfallTrapBones(open) {
  const rim = [
    [-8, 0, -8, 16, 3, 2, 'stoneD'],
    [-8, 0, 6, 16, 3, 2, 'stoneD'],
    [-8, 0, -6, 2, 3, 12, 'stoneD'],
    [6, 0, -6, 2, 3, 12, 'stoneD'],
    [-7.5, 3, -5, 1.8, 0.4, 2, 'steel'],
    [-7.5, 3, 3, 1.8, 0.4, 2, 'steel'],
    [5.7, 3, -5, 1.8, 0.4, 2, 'steel'],
    [5.7, 3, 3, 1.8, 0.4, 2, 'steel'],
    [-0.8, 3.05, -7.4, 1.6, 0.35, 0.8, open ? 'laserHot' : 'redLed', 1],
  ];
  // Axis-aligned hanging leaves when open (zero rotation-sign ambiguity in Bedrock!)
  const leaves = open
    ? [
        [-6.0, -3.4, -6, 1.4, 5.8, 12, 'oak'],
        [-6.1, 0.9, -4.5, 1.6, 1.4, 1.2, 'steelD'],
        [-6.1, 0.9, 3.3, 1.6, 1.4, 1.2, 'steelD'],
        [4.6, -3.4, -6, 1.4, 5.8, 12, 'oak'],
        [4.5, 0.9, -4.5, 1.6, 1.4, 1.2, 'steelD'],
        [4.5, 0.9, 3.3, 1.6, 1.4, 1.2, 'steelD'],
      ]
    : [
        [-6, 1.6, -6, 5.85, 1.4, 12, 'oak'],
        [-6, 1.5, -4.5, 1.4, 1.6, 1.2, 'steelD'],
        [-6, 1.5, 3.3, 1.4, 1.6, 1.2, 'steelD'],
        [0.15, 1.6, -6, 5.85, 1.4, 12, 'oak'],
        [4.6, 1.5, -4.5, 1.4, 1.6, 1.2, 'steelD'],
        [4.6, 1.5, 3.3, 1.4, 1.6, 1.2, 'steelD'],
      ];
  return [
    { name: 'rim', pivot: [0, 0, 0], cubes: rim },
    { name: 'leaves', pivot: [0, 2.5, 0], cubes: leaves },
  ];
}
writeBlockGroup('pitfall_trap', {
  '': pitfallTrapBones(false),
  open: pitfallTrapBones(true),
});

// ---------- Bear-Jaw Snare Trap ----------
function snareTrapBones(sprung) {
  const chassis = [
    [-7, 0, -7, 14, 1.2, 14, 'stoneD'],
    [-7.6, 0.6, -1.6, 15.2, 1.4, 3.2, 'charcoal'],
    [-7.8, 1.2, -1.2, 2.2, 1.6, 2.4, 'copper'],
    [5.6, 1.2, -1.2, 2.2, 1.6, 2.4, 'copper'],
    [-2.6, 1.2, -2.6, 5.2, 0.7, 5.2, 'steelD'],
    [-1.8, 1.9, -1.8, 3.6, 0.4, 3.6, sprung ? 'laserHot' : 'redLed', 0.95],
  ];
  // Open jaws lie flat; sprung jaws clamp upright over the center with interlocking inward teeth!
  const jaws = sprung
    ? [
        // Front upright jaw
        [-5.5, 6.2, -2.3, 11, 1.4, 1.1, 'steelD'],
        [-5.5, 1.8, -2.3, 1.4, 4.4, 1.1, 'steelD'],
        [4.1, 1.8, -2.3, 1.4, 4.4, 1.1, 'steelD'],
        [-4.4, 6.1, -1.2, 1.1, 1.0, 2.2, 'spikeTip'],
        [-1.8, 6.1, -1.2, 1.1, 1.0, 2.4, 'spikeTip'],
        [0.8, 6.1, -1.2, 1.1, 1.0, 2.4, 'spikeTip'],
        [3.4, 6.1, -1.2, 1.1, 1.0, 2.2, 'spikeTip'],
        // Back upright jaw
        [-5.5, 6.2, 1.2, 11, 1.4, 1.1, 'steelD'],
        [-5.5, 1.8, 1.2, 1.4, 4.4, 1.1, 'steelD'],
        [4.1, 1.8, 1.2, 1.4, 4.4, 1.1, 'steelD'],
        [-3.2, 5.1, -1.0, 1.1, 1.0, 2.2, 'spikeTip'],
        [-0.5, 5.1, -1.0, 1.1, 1.0, 2.4, 'spikeTip'],
        [2.2, 5.1, -1.0, 1.1, 1.0, 2.2, 'spikeTip'],
      ]
    : [
        [-5.5, 1.3, -6.5, 11, 1.1, 1.4, 'steelD'],
        [-5.5, 1.3, -5.1, 1.4, 1.1, 4.4, 'steelD'],
        [4.1, 1.3, -5.1, 1.4, 1.1, 4.4, 'steelD'],
        [-4.4, 2.4, -6.4, 1.1, 2.2, 1, 'spikeTip'],
        [-1.8, 2.4, -6.4, 1.1, 2.5, 1, 'spikeTip'],
        [0.8, 2.4, -6.4, 1.1, 2.5, 1, 'spikeTip'],
        [3.4, 2.4, -6.4, 1.1, 2.2, 1, 'spikeTip'],
        [-5.4, 2.4, -4.4, 1, 1.8, 1.1, 'spikeTip'],
        [4.4, 2.4, -4.4, 1, 1.8, 1.1, 'spikeTip'],
        [-5.5, 1.3, 5.1, 11, 1.1, 1.4, 'steelD'],
        [-5.5, 1.3, 0.7, 1.4, 1.1, 4.4, 'steelD'],
        [4.1, 1.3, 0.7, 1.4, 1.1, 4.4, 'steelD'],
        [-3.2, 2.4, 5.4, 1.1, 2.4, 1, 'spikeTip'],
        [-0.5, 2.4, 5.4, 1.1, 2.6, 1, 'spikeTip'],
        [2.2, 2.4, 5.4, 1.1, 2.4, 1, 'spikeTip'],
        [-5.4, 2.4, 3.3, 1, 1.8, 1.1, 'spikeTip'],
        [4.4, 2.4, 3.3, 1, 1.8, 1.1, 'spikeTip'],
      ];
  return [
    { name: 'chassis', pivot: [0, 0, 0], cubes: chassis },
    { name: 'jaws', pivot: [0, 2, 0], cubes: jaws },
  ];
}
writeBlockGroup('snare_trap', {
  '': snareTrapBones(false),
  sprung: snareTrapBones(true),
});

// =====================================================================
// 4. Security Cameras (2 variations)
// =====================================================================

// ---------- Classic Box CCTV ----------
function cctvCameraBones(alert) {
  return [
    {
      name: 'wall_bracket',
      pivot: [0, 9, 8],
      cubes: [
        [-2.5, 6.5, 7, 5, 5, 1, 'steelD'],
        [-1, 8.2, 2.5, 2, 1.6, 4.5, 'steel'],
        [-1.2, 8, 1.5, 2.4, 2.2, 1.8, 'charcoal'],
        [-0.4, 6.8, 4.2, 0.8, 1.4, 2.6, 'charcoal'],
      ],
    },
    {
      name: 'cam_head',
      pivot: [0, 9.5, 2],
      rotation: [alert ? -14 : -8, alert ? 12 : 0, 0],
      cubes: [
        [-2.5, 7.8, -3.5, 5, 4.2, 7.2, 'white'],
        [-2.2, 7.4, -2.5, 4.4, 0.5, 5.5, 'whiteS'],
        [-2.8, 12, -5.2, 5.6, 0.8, 9.2, 'white'],
        [-2.8, 10.6, -4.8, 0.6, 1.4, 1.5, 'whiteS'],
        [2.2, 10.6, -4.8, 0.6, 1.4, 1.5, 'whiteS'],
        [-2.1, 8.2, -3.9, 4.2, 3.4, 0.6, 'charcoal'],
        [-1.5, 8.5, -4.8, 3, 2.8, 1, 'steel'],
        [-1.2, 8.8, -5.0, 2.4, 2.2, 0.35, 'glass', 0.3],
        [1.1, 10.9, -4.3, 1.0, 1.0, 0.5, alert ? 'laserHot' : 'redLed', 1],
        ...(alert ? [[-2.0, 10.9, -4.3, 1.0, 1.0, 0.5, 'redLed', 1]] : []),
      ],
    },
  ];
}
writeBlockGroup('cctv_camera', {
  '': cctvCameraBones(false),
  alert: cctvCameraBones(true),
});

// ---------- Pan-Tilt Sentinel ----------
function sentinelCameraBones(alert) {
  return [
    {
      name: 'wall_mount',
      pivot: [0, 9.5, 8],
      cubes: [
        [-3, 6.5, 6.8, 6, 6, 1.2, 'charcoal'],
        [-2, 7.5, 5.4, 4, 4, 1.4, 'steelD'],
        [1.8, 11.5, 6.4, 0.8, 4.2, 0.8, 'steel'],
        [1.6, 15.7, 6.2, 1.2, 0.9, 1.2, alert ? 'redLed' : 'cyan', 1],
      ],
    },
    {
      name: 'yoke',
      pivot: [0, 9.5, 4.5],
      rotation: [0, alert ? -14 : 0, 0],
      cubes: [
        [-3.8, 8.7, 3.8, 7.6, 1.6, 1.6, 'steel'],
        [-3.8, 8.7, 0.2, 1.2, 1.6, 3.6, 'steel'],
        [2.6, 8.7, 0.2, 1.2, 1.6, 3.6, 'steel'],
      ],
    },
    {
      name: 'eye_pod',
      parent: 'yoke',
      pivot: [0, 9.5, 1],
      rotation: [alert ? -16 : -8, 0, 0],
      cubes: [
        [-2.4, 7.2, -1.6, 4.8, 4.6, 5.2, 'charcoal'],
        [-2.1, 11.8, -1.2, 4.2, 0.7, 4.4, 'white'],
        [-2.1, 6.5, -1.2, 4.2, 0.7, 4.4, 'whiteS'],
        [-1.7, 7.8, -2.8, 3.4, 3.4, 1.3, 'steel'],
        [-1.3, 8.2, -3.1, 2.6, 2.6, 0.4, 'glass', 0.3],
        [-2.3, 9.1, -2.0, 0.6, 0.9, 0.5, alert ? 'laserHot' : 'redLed', 1],
        [1.7, 9.1, -2.0, 0.6, 0.9, 0.5, alert ? 'laserHot' : 'redLed', 1],
      ],
    },
  ];
}
writeBlockGroup('sentinel_camera', {
  '': sentinelCameraBones(false),
  alert: sentinelCameraBones(true),
});

// =====================================================================
// 5. Security Monitors / Controllers (3 variations)
// =====================================================================

// ---------- Guard Desk Monitor ----------
function securityMonitorBones(alert) {
  return [
    {
      name: 'console',
      pivot: [0, 0, 0],
      cubes: [
        [-7, 0, -5.5, 14, 2, 12, 'charcoal'],
        [-5.8, 2, -5.2, 11.6, 0.8, 3.8, 'steelD'],
        [-5, 2.7, -4.6, 8, 0.4, 2.4, 'keypad', 0.7],
        [3.6, 2.7, -4.3, 1.6, 0.5, 1.6, alert ? 'laserHot' : 'redLed', 1],
        [-2.2, 2, 1.2, 4.4, 4.2, 3.2, 'steelD'],
        [-6.8, 5.8, -2.5, 13.6, 8.8, 5.8, 'steelD'],
        [-5.6, 6.8, 3.3, 11.2, 6.8, 2.2, 'charcoal'],
        [-7.1, 5.5, -3.1, 14.2, 9.4, 0.8, 'charcoal'],
        [-5.9, 6.7, -3.3, 11.8, 7, 0.3, 'screen', 1],
        [-5.8, 14.9, -2.6, 2.4, 0.5, 0.8, 'greenLed', 1],
        ...(alert
          ? [[3.6, 14.8, -1.9, 1.8, 1.6, 1.8, 'redLed', 1]]
          : [[4.0, 14.8, -1.5, 1.0, 0.7, 1.0, 'amber', 0.8]]),
      ],
    },
  ];
}
writeBlockGroup('security_monitor', {
  '': securityMonitorBones(false),
  alert: securityMonitorBones(true),
});

// ---------- Wall Security Terminal ----------
function securityTerminalBones(disarmed) {
  return [
    {
      name: 'terminal',
      pivot: [0, 8, 8],
      cubes: [
        [-5.6, 1.8, 5, 11.2, 12.6, 3, 'charcoal'],
        [-6, 2.4, 6.4, 12, 11.4, 1.6, 'steelD'],
        [-4.6, 8.2, 4.75, 9.2, 5.2, 0.35, 'screen', 1],
        [-4.6, 2.8, 4.75, 5.4, 4.8, 0.35, 'keypad', 0.85],
        [1.5, 2.8, 4.7, 3.1, 4.8, 0.45, 'steel'],
        [2.8, 3.4, 4.55, 0.6, 3.6, 0.3, 'charcoal'],
        [2.0, 3.4, 4.6, 0.5, 3.6, 0.25, disarmed ? 'amber' : 'cyan', 1],
        [-2.5, 13.8, 4.8, 2.2, 0.5, 0.4, disarmed ? 'amber' : 'greenLed', 1],
        [0.4, 13.8, 4.8, 2.2, 0.5, 0.4, disarmed ? 'steelD' : 'redLed', disarmed ? 0 : 1],
        ...(disarmed ? [[-5.6, 14.4, 5.2, 11.2, 0.6, 1.2, 'amber', 1]] : []),
      ],
    },
  ];
}
writeBlockGroup('security_terminal', {
  '': securityTerminalBones(false),
  disarmed: securityTerminalBones(true),
});

// Write terrain_texture.json for all 10 custom blocks
writeJson('resource_pack/textures/terrain_texture.json', {
  resource_pack_name: 'security',
  texture_name: 'atlas.terrain',
  padding: 8,
  num_mip_levels: 4,
  texture_data: terrainTextures,
});

// =====================================================================
// 6. Held Item Attachable: Handheld Security Tablet
// =====================================================================
{
  const ITEM_OPTS = { emissiveAlpha: true, blockGlow: false, formatVersion: '1.12.0' };
  const rawCubes = [
    [-5.5, 0, -0.8, 11, 7.6, 1.6, 'charcoal'],
    [-5.9, -0.4, -1.0, 1.6, 1.6, 2.0, 'steelD'],
    [4.3, -0.4, -1.0, 1.6, 1.6, 2.0, 'steelD'],
    [-5.9, 6.4, -1.0, 1.6, 1.6, 2.0, 'steelD'],
    [4.3, 6.4, -1.0, 1.6, 1.6, 2.0, 'steelD'],
    [-4.4, 1.0, -1.05, 8.8, 5.5, 0.3, 'screen', 1],
    [-2.8, 0.2, -1.0, 1.3, 0.45, 0.3, 'steel'],
    [-0.6, 0.2, -1.0, 1.3, 0.45, 0.3, 'greenLed', 1],
    [1.6, 0.2, -1.0, 1.3, 0.45, 0.3, 'redLed', 1],
    [-3.6, 1.2, 0.8, 7.2, 5.0, 0.4, 'steelD'],
    [3.8, 7.6, -0.4, 0.8, 3.2, 0.8, 'steel'],
    [3.6, 10.8, -0.6, 1.2, 1.0, 1.2, 'cyan', 1],
  ];
  const bones = [
    { name: 'root', pivot: [0, 0, 0], binding: 'query.item_slot_to_bone_name(context.item_slot)', cubes: [] },
    { name: 'tablet', parent: 'root', pivot: [0, 3.5, 0], cubes: rawCubes },
  ];
  const atlas = atlasFor([bones], ITEM_OPTS);
  const geo = buildGeometry('geometry.steveo_security_tablet', bones, atlas, ITEM_OPTS);
  writeJson('resource_pack/models/entity/security_tablet.geo.json', geo);
  writeFile('resource_pack/textures/entity/security_tablet.png', atlas.png());
  writeJson('resource_pack/animations/security_tablet.animation.json', {
    format_version: '1.8.0',
    animations: {
      'animation.steveo_security_tablet.first_person': {
        loop: true,
        bones: { root: { rotation: [0, 155, -10], position: [4, 2, -2] } },
      },
      'animation.steveo_security_tablet.third_person': {
        loop: true,
        bones: { root: { rotation: [35, 0, 0], position: [-6, 13, -3] } },
      },
    },
  });
  writeJson('resource_pack/attachables/security_tablet.json', {
    format_version: '1.10.0',
    'minecraft:attachable': {
      description: {
        identifier: 'steveo:security_tablet',
        materials: { default: 'entity_emissive_alpha', enchanted: 'entity_alphatest_glint' },
        textures: { default: 'textures/entity/security_tablet', enchanted: 'textures/misc/enchanted_item_glint' },
        geometry: { default: 'geometry.steveo_security_tablet' },
        animations: {
          first_person: 'animation.steveo_security_tablet.first_person',
          third_person: 'animation.steveo_security_tablet.third_person',
        },
        scripts: {
          animate: [{ first_person: 'context.is_first_person' }, { third_person: '!context.is_first_person' }],
        },
        render_controllers: ['controller.render.item_default'],
      },
    },
  });
}

// =====================================================================
// 7. 16x16 Item Icon for Security Tablet + item_texture.json
// =====================================================================
{
  const rows = [
    '................',
    '............c...',
    '............s...',
    '............s...',
    '..DDccccccccDD..',
    '..DCCCCCCCCCCD..',
    '..DCtttttTttCD..',
    '..DCtggttRgtCD..',
    '..DCtTTTTTTTCD..',
    '..DCtggttggtCD..',
    '..DCttttTtttCD..',
    '..DCsGssRssCCD..',
    '..DDccccccccDD..',
    '................',
    '................',
    '................',
  ];
  const palette = {
    D: hex('#495261'),
    C: hex('#262B35'),
    c: hex('#3B4454'),
    s: hex('#9BA5B5'),
    t: hex('#0D2B33'),
    T: hex('#2EDDC0'),
    g: hex('#1C5A58'),
    G: hex('#35F073'),
    R: hex('#FF2942'),
  };
  const buf = Buffer.alloc(16 * 16 * 4);
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const ch = rows[y][x];
      if (ch === '.') continue;
      // Top cyan antenna tip
      const col = y === 1 && x === 12 ? hex('#4CF2FF') : palette[ch];
      const o = (y * 16 + x) * 4;
      buf[o] = col[0]; buf[o + 1] = col[1]; buf[o + 2] = col[2]; buf[o + 3] = 255;
    }
  }
  writeFile('resource_pack/textures/items/security_tablet.png', png(16, 16, buf));
  writeJson('resource_pack/textures/item_texture.json', {
    resource_pack_name: 'security',
    texture_name: 'atlas.items',
    texture_data: {
      steveo_security_tablet: { textures: 'textures/items/security_tablet' },
    },
  });
}

// =====================================================================
// 8. 8x8 Soft Glowing Laser Spark Particle Texture
// =====================================================================
{
  const buf = Buffer.alloc(8 * 8 * 4);
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const r = Math.hypot(x + 0.5 - 4, y + 0.5 - 4) / 4;
      if (r > 1) continue;
      const alpha = r < 0.45 ? 255 : Math.round(255 * Math.max(0, 1 - (r - 0.45) / 0.55));
      const o = (y * 8 + x) * 4;
      buf[o] = 255; buf[o + 1] = 255; buf[o + 2] = 255; buf[o + 3] = alpha;
    }
  }
  writeFile('resource_pack/textures/particle/security_spark.png', png(8, 8, buf));
}

// =====================================================================
// 9. Custom 128x128 Pack Icon (Security Shield + Laser Reticle)
// =====================================================================
{
  const W = 128, H = 128;
  const buf = Buffer.alloc(W * H * 4);
  const set = (x, y, [r, g, b]) => {
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    const o = (y * W + x) * 4;
    buf[o] = r; buf[o + 1] = g; buf[o + 2] = b; buf[o + 3] = 255;
  };
  const rect = (x0, y0, rw, rh, col) => {
    for (let y = y0; y < y0 + rh; y++) for (let x = x0; x < x0 + rw; x++) set(x, y, col);
  };

  // Dark security blueprint background with subtle 16px grid
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const grid = x % 16 === 0 || y % 16 === 0;
      const base = grid ? hex('#1B2638') : hex('#0E1420');
      set(x, y, sh(base, 0.94 + hash(x >> 2, y >> 2, 77) * 0.12));
    }
  }

  // Cyan corner camera viewfinder brackets
  const cyan = hex('#4CF2FF');
  rect(8, 8, 22, 4, cyan); rect(8, 8, 4, 22, cyan);
  rect(98, 8, 22, 4, cyan); rect(116, 8, 4, 22, cyan);
  rect(8, 116, 22, 4, cyan); rect(8, 98, 4, 22, cyan);
  rect(98, 116, 22, 4, cyan); rect(116, 98, 4, 22, cyan);

  // REC dot top-right
  rect(98, 20, 8, 8, hex('#FF2942'));

  // Armored voxel shield silhouette centered at (64, 64)
  for (let y = 24; y <= 104; y++) {
    const t = (y - 24) / 80;
    const halfW = t < 0.55 ? 36 : Math.round(36 * (1 - (t - 0.55) / 0.45));
    for (let x = 64 - halfW; x <= 64 + halfW; x++) {
      const edge = Math.abs(x - 64) >= halfW - 5 || y < 30 || (t >= 0.55 && Math.abs(x - 64) >= halfW - 6);
      const col = edge
        ? sh(hex('#9BA5B5'), 0.9 + hash(x >> 2, y >> 2, 81) * 0.2)
        : sh(hex('#262E3D'), 0.9 + hash(x >> 2, y >> 2, 82) * 0.2);
      set(x, y, col);
    }
  }

  // Glowing crimson targeting reticle & turret lens core inside shield
  const red = hex('#FF2942');
  const hot = hex('#FFB3BC');
  rect(42, 60, 44, 4, red);
  rect(62, 40, 4, 44, red);
  rect(52, 50, 24, 24, hex('#171D28'));
  rect(54, 52, 20, 20, red);
  rect(59, 57, 10, 10, hot);

  // Yellow/black hazard stripe strip along bottom edge
  for (let y = 108; y < 114; y++) {
    for (let x = 36; x < 92; x++) {
      set(x, y, (((x + y) >> 3) & 1) ? hex('#EAB308') : hex('#1D2026'));
    }
  }

  const iconPng = png(W, H, buf);
  writeFile('behavior_pack/pack_icon.png', iconPng);
  writeFile('resource_pack/pack_icon.png', iconPng);
}
