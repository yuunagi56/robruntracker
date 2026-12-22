import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Box, ChevronDown, ChevronUp, Maximize2, Minimize2, RotateCcw } from 'lucide-react';
import {
  BAG_OPTIONS,
  ITEMS_BY_ID,
  LOADOUT_ITEM_IDS,
  WEAPONS_BY_ID,
  getRarityOrder,
} from '../data/catalog';
import { hapticTap } from '../utils/telegram';

type CameraPresetKey = 'overview' | 'weapon' | 'top';
type WeaponClass = 'rifle' | 'pistol' | 'shotgun' | 'sniper';

interface Loadout3DShowcaseProps {
  items: Record<string, number>;
  bagId: string;
  title?: string;
  subtitle?: string;
  compact?: boolean;
  collapsible?: boolean;
  defaultCollapsed?: boolean;
  autoExpandWhenNonEmpty?: boolean;
  hideOverlayBadges?: boolean;
  className?: string;
}

interface ParsedLoadoutVisuals {
  isEmpty: boolean;
  weaponClass: WeaponClass | null;
  weaponRarityHex: number;
  weaponCount: number;
  hasArmor: boolean;
  armorRarityHex: number;
  hasMeds: boolean;
  hasAmmo: boolean;
  hasGrenades: boolean;
  decoderTier: 1 | 2 | 3 | null;
  bagTier: 0 | 1 | 2 | 3;
  accentHex: number;
  summaryBadges: string[];
}

const RARITY_HEX_MAP: Record<string, number> = {
  Обычный: 0xa1a1aa,
  Необычный: 0x67f835,
  Эпический: 0xe375ff,
  Легендарный: 0xffd500,
  Экзотический: 0xff4d4d,
};

const CAMERA_PRESETS: Record<
  CameraPresetKey,
  { pos: [number, number, number]; target: [number, number, number]; label: string }
> = {
  overview: { pos: [3.2, 2.35, 3.65], target: [0, 0.45, 0], label: 'Обзор' },
  weapon: { pos: [0.35, 1.35, 2.7], target: [0, 0.85, -0.35], label: 'Ствол' },
  top: { pos: [0.05, 4.7, 1.35], target: [0, 0.2, 0.05], label: 'Сверху' },
};

// Module-scope reusable math objects (zero GC in render loop)
const _targetPos = new THREE.Vector3();
const _targetLook = new THREE.Vector3();

const ARMOR_SET = new Set(LOADOUT_ITEM_IDS.armor);
const MEDS_SET = new Set(LOADOUT_ITEM_IDS.meds);
const AMMO_SET = new Set(LOADOUT_ITEM_IDS.ammo);
const GRENADE_SET = new Set(LOADOUT_ITEM_IDS.grenades);

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function classifyWeapon(nameRu: string, nameEn: string): WeaponClass {
  const s = `${nameRu} ${nameEn}`.toLowerCase();
  if (/(пистолет|pistol|glock|deagle|revolver|beretta|usp|m9|colt|makarov|pm|tt)/i.test(s)) {
    return 'pistol';
  }
  if (/(дробовик|shotgun|spas|saiga|mossberg|benelli|remington|m870|aa12|m1014|toz)/i.test(s)) {
    return 'shotgun';
  }
  if (/(снайп|винт|sniper|awp|svd|vss|barrett|kar98|m24|mosin|dmr|scar-h|mk14)/i.test(s)) {
    return 'sniper';
  }
  return 'rifle';
}

function parseLoadoutVisuals(items: Record<string, number>, bagId: string): ParsedLoadoutVisuals {
  let totalCount = 0;
  let weaponClass: WeaponClass | null = null;
  let weaponRarityHex = 0xd4d4d8;
  let bestWeaponOrder = -1;
  let weaponCount = 0;

  let hasArmor = false;
  let armorRarityHex = 0x71717a;
  let bestArmorOrder = -1;

  let hasMeds = false;
  let hasAmmo = false;
  let hasGrenades = false;
  let decoderTier: 1 | 2 | 3 | null = null;

  let bestOverallOrder = -1;
  let accentHex = 0xe4e4e7;

  for (const [id, qty] of Object.entries(items)) {
    if (qty <= 0) continue;
    totalCount += qty;
    const w = WEAPONS_BY_ID[id];
    const item = ITEMS_BY_ID[id];
    const src = w ?? item;
    if (!src) continue;

    const rOrder = getRarityOrder(src.rarity);
    const rHex = RARITY_HEX_MAP[src.rarity] ?? 0xe4e4e7;
    if (rOrder > bestOverallOrder) {
      bestOverallOrder = rOrder;
      accentHex = rHex;
    }

    if (w) {
      weaponCount += qty;
      if (rOrder >= bestWeaponOrder) {
        bestWeaponOrder = rOrder;
        weaponRarityHex = rHex;
        weaponClass = classifyWeapon(w.nameRu, w.nameEn);
      }
    } else if (item) {
      if (ARMOR_SET.has(id)) {
        hasArmor = true;
        if (rOrder >= bestArmorOrder) {
          bestArmorOrder = rOrder;
          armorRarityHex = rHex;
        }
      }
      if (MEDS_SET.has(id)) hasMeds = true;
      if (AMMO_SET.has(id)) hasAmmo = true;
      if (GRENADE_SET.has(id)) hasGrenades = true;
      if (id === 'decoder_3') decoderTier = 3;
      else if (id === 'decoder_2' && decoderTier !== 3) decoderTier = 2;
      else if (id === 'decoder_1' && !decoderTier) decoderTier = 1;
    }
  }

  const bagIdx = Math.max(
    0,
    BAG_OPTIONS.findIndex((b) => b.id === bagId)
  ) as 0 | 1 | 2 | 3;

  const badges: string[] = [];
  if (weaponCount > 0) badges.push(`Оружие ×${weaponCount}`);
  if (hasArmor) badges.push('Броня');
  if (decoderTier) badges.push(`Декодер ${'I'.repeat(decoderTier)}`);
  if (hasMeds) badges.push('Медицина');
  if (hasAmmo) badges.push('Патроны');
  if (hasGrenades) badges.push('Гранаты');

  return {
    isEmpty: totalCount === 0,
    weaponClass,
    weaponRarityHex,
    weaponCount,
    hasArmor,
    armorRarityHex,
    hasMeds,
    hasAmmo,
    hasGrenades,
    decoderTier,
    bagTier: bagIdx,
    accentHex,
    summaryBadges: badges,
  };
}

// --- PROCEDURAL CANVAS TEXTURES (zero external 404 assets) ---
function createPlinthGridTexture(accentHex: number, maxAnisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#14151b';
  ctx.fillRect(0, 0, size, size);

  // Brushed radial gradient
  const grad = ctx.createRadialGradient(size / 2, size / 2, 20, size / 2, size / 2, size / 2);
  grad.addColorStop(0, '#20222b');
  grad.addColorStop(0.7, '#14161c');
  grad.addColorStop(1, '#0d0e13');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Subtle tactical grid
  ctx.strokeStyle = 'rgba(255,255,255,0.055)';
  ctx.lineWidth = 1;
  const step = 32;
  for (let i = 0; i <= size; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();
  }

  // Concentric technical rings
  const hexStr = `#${accentHex.toString(16).padStart(6, '0')}`;
  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.lineWidth = 1.5;
  [120, 196, 234].forEach((r) => {
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, r, 0, Math.PI * 2);
    ctx.stroke();
  });

  // Rarity accent tick marks around outer circle
  ctx.strokeStyle = hexStr;
  ctx.globalAlpha = 0.7;
  ctx.lineWidth = 2.5;
  for (let a = 0; a < 24; a++) {
    const ang = (a / 24) * Math.PI * 2;
    const r0 = a % 6 === 0 ? 216 : 226;
    const r1 = 238;
    ctx.beginPath();
    ctx.moveTo(size / 2 + Math.cos(ang) * r0, size / 2 + Math.sin(ang) * r0);
    ctx.lineTo(size / 2 + Math.cos(ang) * r1, size / 2 + Math.sin(ang) * r1);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // Crosshair markings
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(size / 2 - 22, size / 2);
  ctx.lineTo(size / 2 + 22, size / 2);
  ctx.moveTo(size / 2, size / 2 - 22);
  ctx.lineTo(size / 2, size / 2 + 22);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 16, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(0,0,0,0.62)');
  grad.addColorStop(0.55, 'rgba(0,0,0,0.28)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createMedCrossTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#991b1b';
  ctx.fillRect(0, 0, size, size);
  ctx.strokeStyle = '#ef4444';
  ctx.lineWidth = 6;
  ctx.strokeRect(8, 8, size - 16, size - 16);
  ctx.fillStyle = '#fafafa';
  ctx.fillRect(48, 26, 32, 76);
  ctx.fillRect(26, 48, 76, 32);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createDecoderScreenTexture(
  tier: 1 | 2 | 3,
  colorHex: number,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 160;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const hex = `#${colorHex.toString(16).padStart(6, '0')}`;

  ctx.fillStyle = '#070a0d';
  ctx.fillRect(0, 0, 160, 128);
  ctx.strokeStyle = hex;
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, 152, 120);

  ctx.fillStyle = hex;
  ctx.font = 'bold 26px monospace';
  ctx.fillText(`DEC-${'I'.repeat(tier)}`, 18, 42);

  // Signal bars
  for (let i = 0; i < 6; i++) {
    ctx.globalAlpha = i < tier * 2 ? 0.95 : 0.22;
    ctx.fillRect(18 + i * 20, 62, 13, 24);
  }
  ctx.globalAlpha = 0.75;
  ctx.font = '14px monospace';
  ctx.fillText('BREACH READY', 18, 108);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createAmmoStencilTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#2d3428';
  ctx.fillRect(0, 0, 256, 128);
  ctx.strokeStyle = '#3f4a37';
  ctx.lineWidth = 6;
  ctx.strokeRect(6, 6, 244, 116);
  ctx.fillStyle = '#eab308';
  ctx.font = 'bold 34px monospace';
  ctx.fillText('5.56 NATO', 26, 64);
  ctx.font = 'bold 18px monospace';
  ctx.fillText('AP · ROB RUN', 26, 98);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

// --- COMPOSITE 3–12 PART PROCEDURAL 3D MODELS ---

function enableShadows(group: THREE.Object3D, cast: boolean) {
  group.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      obj.castShadow = cast;
      obj.receiveShadow = true;
    }
  });
}

function buildWeaponModel(
  weaponClass: WeaponClass,
  rarityHex: number,
  isSoftwareGl: boolean
): THREE.Group {
  const root = new THREE.Group();

  const gunmetal = new THREE.MeshStandardMaterial({
    color: 0x262932,
    metalness: 0.88,
    roughness: 0.24,
  });
  const brushedSteel = new THREE.MeshStandardMaterial({
    color: 0x525866,
    metalness: 0.94,
    roughness: 0.16,
  });
  const mattePolymer = new THREE.MeshStandardMaterial({
    color: 0x16181d,
    metalness: 0.15,
    roughness: 0.76,
  });
  const gripRubber = new THREE.MeshStandardMaterial({
    color: 0x111216,
    metalness: 0.05,
    roughness: 0.92,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: rarityHex,
    metalness: 0.72,
    roughness: 0.25,
    emissive: rarityHex,
    emissiveIntensity: 0.28,
  });
  const lensMat = new THREE.MeshPhysicalMaterial({
    color: 0x38bdf8,
    metalness: 0.1,
    roughness: 0.08,
    clearcoat: 1.0,
    transparent: true,
    opacity: isSoftwareGl ? 0.55 : 0.72,
  });

  // Low-profile brushed steel display stand grounded at y = 0
  const standGroup = new THREE.Group();
  const baseBar = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.05, 0.34), mattePolymer);
  baseBar.position.set(0, 0.025, 0);
  standGroup.add(baseBar);

  [-0.5, 0.45].forEach((xPos, idx) => {
    const pillarH = idx === 0 ? 0.42 : 0.52;
    const pillar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.028, 0.036, pillarH, 12),
      brushedSteel
    );
    pillar.position.set(xPos, 0.05 + pillarH / 2, 0);
    standGroup.add(pillar);

    const cradle = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.045, 0.14), gunmetal);
    cradle.position.set(xPos, 0.05 + pillarH, 0);
    standGroup.add(cradle);
  });
  root.add(standGroup);

  // Weapon assembly mounted slightly pitched up on stand
  const gun = new THREE.Group();
  gun.position.set(0, 0.58, 0);
  gun.rotation.z = 0.08;

  const isPistol = weaponClass === 'pistol';
  const isShotgun = weaponClass === 'shotgun';
  const isSniper = weaponClass === 'sniper';

  // 1. Beveled Receiver Body (ExtrudeGeometry)
  const recShape = new THREE.Shape();
  const recLen = isPistol ? 0.58 : isSniper ? 0.96 : 0.82;
  const recH = isPistol ? 0.15 : 0.2;
  recShape.moveTo(-recLen / 2, -recH / 2);
  recShape.lineTo(recLen / 2, -recH / 2);
  recShape.lineTo(recLen / 2, recH / 2);
  recShape.lineTo(-recLen / 2 + 0.06, recH / 2);
  recShape.lineTo(-recLen / 2, recH / 2 - 0.05);
  recShape.closePath();

  const recGeo = new THREE.ExtrudeGeometry(recShape, {
    depth: 0.11,
    bevelEnabled: true,
    bevelThickness: 0.015,
    bevelSize: 0.014,
    bevelSegments: 2,
  });
  recGeo.center();
  const receiver = new THREE.Mesh(recGeo, gunmetal);
  gun.add(receiver);

  // 2. Top Picatinny Rail + Rarity Accent Trim
  const railLen = isPistol ? 0.42 : isSniper ? 0.88 : 0.98;
  const topRail = new THREE.Mesh(new THREE.BoxGeometry(railLen, 0.032, 0.068), brushedSteel);
  topRail.position.set(isPistol ? 0.02 : 0.14, recH / 2 + 0.022, 0);
  gun.add(topRail);

  const accentStripe = new THREE.Mesh(
    new THREE.BoxGeometry(recLen * 0.72, 0.022, 0.146),
    accentMat
  );
  accentStripe.position.set(0.02, 0.03, 0);
  gun.add(accentStripe);

  // 3. Handguard / Forend (non-pistol)
  if (!isPistol) {
    const hgLen = isSniper ? 0.78 : isShotgun ? 0.62 : 0.68;
    const handguard = new THREE.Mesh(
      new THREE.BoxGeometry(hgLen, 0.15, 0.125),
      mattePolymer
    );
    handguard.position.set(recLen / 2 + hgLen / 2 - 0.04, 0.015, 0);
    gun.add(handguard);

    // Ventilation / M-LOK ribs
    for (let i = 0; i < 4; i++) {
      const rib = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.038, 0.136), gunmetal);
      rib.position.set(recLen / 2 + 0.1 + i * 0.14, 0.015, 0);
      gun.add(rib);
    }
  }

  // 4. Barrel + Muzzle Brake / Suppressor
  const barrelLen = isPistol ? 0.28 : isSniper ? 1.15 : isShotgun ? 0.82 : 0.72;
  const barrel = new THREE.Mesh(
    new THREE.CylinderGeometry(isShotgun ? 0.042 : 0.026, isShotgun ? 0.042 : 0.03, barrelLen, 16),
    brushedSteel
  );
  barrel.rotation.z = Math.PI / 2;
  barrel.position.set(recLen / 2 + barrelLen / 2 + (isPistol ? -0.06 : 0.22), 0.032, 0);
  gun.add(barrel);

  const muzzle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.042, 0.038, isSniper ? 0.28 : 0.14, 16),
    gunmetal
  );
  muzzle.rotation.z = Math.PI / 2;
  muzzle.position.set(barrel.position.x + barrelLen / 2 + 0.05, 0.032, 0);
  gun.add(muzzle);

  // Under-barrel tube for shotgun
  if (isShotgun) {
    const magTube = new THREE.Mesh(
      new THREE.CylinderGeometry(0.032, 0.032, 0.72, 14),
      gunmetal
    );
    magTube.rotation.z = Math.PI / 2;
    magTube.position.set(recLen / 2 + 0.42, -0.045, 0);
    gun.add(magTube);
  }

  // 5. Ergonomic Pistol Grip
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.34, 0.092), gripRubber);
  grip.position.set(-recLen / 2 + (isPistol ? 0.14 : 0.18), -0.22, 0);
  grip.rotation.z = -0.26;
  gun.add(grip);

  // 6. Magazine (Curved extruded mag for rifle/sniper, vertical for pistol)
  if (!isShotgun) {
    const magShape = new THREE.Shape();
    if (isPistol) {
      magShape.moveTo(-0.045, 0);
      magShape.lineTo(0.045, 0);
      magShape.lineTo(0.045, -0.1);
      magShape.lineTo(-0.045, -0.1);
    } else {
      magShape.moveTo(-0.06, 0);
      magShape.lineTo(0.07, 0);
      magShape.lineTo(0.13, -0.38);
      magShape.lineTo(-0.01, -0.4);
    }
    magShape.closePath();
    const magGeo = new THREE.ExtrudeGeometry(magShape, {
      depth: 0.075,
      bevelEnabled: true,
      bevelThickness: 0.008,
      bevelSize: 0.008,
      bevelSegments: 2,
    });
    magGeo.translate(0, 0, -0.0375);
    const mag = new THREE.Mesh(magGeo, mattePolymer);
    mag.position.set(isPistol ? -0.18 : 0.14, -recH / 2 + 0.02, 0);
    gun.add(mag);
  }

  // 7. Tactical Buttstock (non-pistol)
  if (!isPistol) {
    const bufferTube = new THREE.Mesh(
      new THREE.CylinderGeometry(0.036, 0.036, 0.54, 14),
      brushedSteel
    );
    bufferTube.rotation.z = Math.PI / 2;
    bufferTube.position.set(-recLen / 2 - 0.25, 0.035, 0);
    gun.add(bufferTube);

    const stockShape = new THREE.Shape();
    stockShape.moveTo(0, 0.08);
    stockShape.lineTo(-0.46, 0.1);
    stockShape.lineTo(-0.48, -0.24);
    stockShape.lineTo(-0.34, -0.22);
    stockShape.lineTo(-0.06, -0.06);
    stockShape.closePath();
    const stockGeo = new THREE.ExtrudeGeometry(stockShape, {
      depth: 0.09,
      bevelEnabled: true,
      bevelThickness: 0.012,
      bevelSize: 0.012,
      bevelSegments: 2,
    });
    stockGeo.translate(0, 0, -0.045);
    const stock = new THREE.Mesh(stockGeo, mattePolymer);
    stock.position.set(-recLen / 2 - 0.06, 0.02, 0);
    gun.add(stock);
  }

  // 8. Optic / Scope with Physical Lens
  if (isSniper) {
    const scopeTube = new THREE.Mesh(
      new THREE.CylinderGeometry(0.052, 0.045, 0.56, 18),
      gunmetal
    );
    scopeTube.rotation.z = Math.PI / 2;
    scopeTube.position.set(0.08, recH / 2 + 0.14, 0);
    gun.add(scopeTube);

    const scopeLens = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.046, 0.02, 18), lensMat);
    scopeLens.rotation.z = Math.PI / 2;
    scopeLens.position.set(0.36, recH / 2 + 0.14, 0);
    gun.add(scopeLens);
  } else if (!isPistol) {
    const opticBody = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.13, 0.11), gunmetal);
    opticBody.position.set(0.04, recH / 2 + 0.1, 0);
    gun.add(opticBody);

    const opticLens = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.09, 0.085), lensMat);
    opticLens.position.set(0.155, recH / 2 + 0.1, 0);
    gun.add(opticLens);
  }

  // Center weapon scale nicely
  gun.scale.setScalar(isPistol ? 1.15 : isSniper ? 0.88 : 0.98);
  root.add(gun);

  enableShadows(root, !isSoftwareGl);
  return root;
}

function buildArmorVestModel(rarityHex: number, isSoftwareGl: boolean): THREE.Group {
  const root = new THREE.Group();

  const corduraMat = new THREE.MeshStandardMaterial({
    color: 0x24272f,
    metalness: 0.08,
    roughness: 0.88,
  });
  const plateMat = new THREE.MeshStandardMaterial({
    color: 0x1a1c22,
    metalness: 0.22,
    roughness: 0.62,
  });
  const metalBuckle = new THREE.MeshStandardMaterial({
    color: 0x71717a,
    metalness: 0.9,
    roughness: 0.22,
  });
  const patchMat = new THREE.MeshStandardMaterial({
    color: rarityHex,
    metalness: 0.45,
    roughness: 0.35,
    emissive: rarityHex,
    emissiveIntensity: 0.22,
  });

  // Grounded low tactical stand base
  const standBase = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.045, 20), plateMat);
  standBase.position.y = 0.0225;
  root.add(standBase);

  const standPost = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.038, 0.28, 12), metalBuckle);
  standPost.position.y = 0.16;
  root.add(standPost);

  // Beveled Plate Carrier Front & Back
  const plateShape = new THREE.Shape();
  plateShape.moveTo(-0.28, -0.34);
  plateShape.lineTo(0.28, -0.34);
  plateShape.lineTo(0.28, 0.16);
  plateShape.lineTo(0.17, 0.36);
  plateShape.lineTo(-0.17, 0.36);
  plateShape.lineTo(-0.28, 0.16);
  plateShape.closePath();

  const plateGeo = new THREE.ExtrudeGeometry(plateShape, {
    depth: 0.22,
    bevelEnabled: true,
    bevelThickness: 0.03,
    bevelSize: 0.025,
    bevelSegments: 2,
  });
  plateGeo.center();
  const carrier = new THREE.Mesh(plateGeo, corduraMat);
  carrier.position.y = 0.62;
  root.add(carrier);

  // Shoulder Straps + Buckles
  [-0.17, 0.17].forEach((x) => {
    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.16, 0.28), plateMat);
    strap.position.set(x, 0.98, 0);
    root.add(strap);

    const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.045, 0.04), metalBuckle);
    buckle.position.set(x, 0.9, 0.14);
    root.add(buckle);
  });

  // Side Cummerbund Bands
  [-0.31, 0.31].forEach((x) => {
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.22, 0.26), plateMat);
    band.position.set(x, 0.44, 0);
    root.add(band);
  });

  // 3 Front MOLLE Mag Pouches
  [-0.16, 0, 0.16].forEach((x) => {
    const pouch = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.24, 0.09), plateMat);
    pouch.position.set(x, 0.46, 0.16);
    root.add(pouch);
  });

  // Rarity ID Velcro Patch on Upper Chest
  const patch = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.075, 0.025), patchMat);
  patch.position.set(0, 0.77, 0.145);
  root.add(patch);

  enableShadows(root, !isSoftwareGl);
  return root;
}

function buildDuffelBagModel(bagTier: 0 | 1 | 2 | 3, isSoftwareGl: boolean): THREE.Group {
  const root = new THREE.Group();
  const tierScale = bagTier === 0 ? 0.78 : bagTier === 1 ? 0.9 : bagTier === 2 ? 1.02 : 1.15;

  const canvasMat = new THREE.MeshStandardMaterial({
    color: bagTier >= 3 ? 0x1c2128 : 0x262930,
    metalness: 0.06,
    roughness: 0.88,
  });
  const strapMat = new THREE.MeshStandardMaterial({
    color: 0x111216,
    metalness: 0.12,
    roughness: 0.72,
  });
  const zipperMat = new THREE.MeshStandardMaterial({
    color: 0xa1a1aa,
    metalness: 0.92,
    roughness: 0.2,
  });

  // Reinforced bottom skid base (grounded at y = 0)
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.06, 0.46), strapMat);
  base.position.y = 0.03;
  root.add(base);

  // Main rounded duffel cylinder + side caps
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.23, 0.82, 20), canvasMat);
  body.rotation.z = Math.PI / 2;
  body.scale.set(1, 1, 0.96);
  body.position.y = 0.27;
  root.add(body);

  // Front utility zip pocket
  const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.22, 0.08), canvasMat);
  pocket.position.set(0, 0.22, 0.23);
  root.add(pocket);

  // Top brushed-metal zipper track
  const zip = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.025, 0.032), zipperMat);
  zip.position.set(0, 0.495, 0);
  root.add(zip);

  // Twin compression straps + metallic buckles
  [-0.24, 0.24].forEach((x) => {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.236, 0.018, 10, 24), strapMat);
    ring.rotation.y = Math.PI / 2;
    ring.position.set(x, 0.27, 0);
    root.add(ring);

    const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.04), zipperMat);
    buckle.position.set(x, 0.34, 0.225);
    root.add(buckle);
  });

  // Curved carry handle (TubeGeometry)
  const handleCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.18, 0.46, 0.09),
    new THREE.Vector3(-0.08, 0.62, 0.09),
    new THREE.Vector3(0.08, 0.62, 0.09),
    new THREE.Vector3(0.18, 0.46, 0.09),
  ]);
  const handle = new THREE.Mesh(new THREE.TubeGeometry(handleCurve, 14, 0.018, 8, false), strapMat);
  root.add(handle);

  root.scale.setScalar(tierScale);
  enableShadows(root, !isSoftwareGl);
  return root;
}

function buildDecoderModel(
  tier: 1 | 2 | 3,
  maxAnisotropy: number,
  isSoftwareGl: boolean
): { group: THREE.Group; textures: THREE.Texture[] } {
  const root = new THREE.Group();
  const tierHex = tier === 3 ? 0xffd500 : tier === 2 ? 0xe375ff : 0x67f835;

  const caseMat = new THREE.MeshStandardMaterial({
    color: 0x1c1e26,
    metalness: 0.42,
    roughness: 0.46,
  });
  const bumperMat = new THREE.MeshStandardMaterial({
    color: 0x101116,
    metalness: 0.08,
    roughness: 0.9,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: tierHex,
    metalness: 0.65,
    roughness: 0.25,
    emissive: tierHex,
    emissiveIntensity: 0.45,
  });
  const screenTex = createDecoderScreenTexture(tier, tierHex, maxAnisotropy);
  const screenMat = new THREE.MeshStandardMaterial({
    map: screenTex,
    emissiveMap: screenTex,
    emissive: 0xffffff,
    emissiveIntensity: 0.65,
    roughness: 0.15,
    metalness: 0.1,
  });

  // Main angled housing resting on bottom rubber base
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.44, 0.12), caseMat);
  chassis.position.set(0, 0.24, 0);
  chassis.rotation.x = -0.22;
  root.add(chassis);

  // Rubber side bumpers
  [-0.185, 0.185].forEach((x) => {
    const bumper = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.46, 0.145), bumperMat);
    bumper.position.set(x, 0.24, 0);
    bumper.rotation.x = -0.22;
    root.add(bumper);
  });

  // Glowing LCD Screen
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 0.21), screenMat);
  screen.position.set(0, 0.31, 0.056);
  screen.rotation.x = -0.22;
  root.add(screen);

  // Glowing status bar + keypad buttons
  const statusLed = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.022, 0.02), accentMat);
  statusLed.position.set(0, 0.175, 0.088);
  statusLed.rotation.x = -0.22;
  root.add(statusLed);

  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 3; col++) {
      const btn = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.035, 0.025), bumperMat);
      btn.position.set((col - 1) * 0.088, 0.115 - row * 0.05, 0.095 + row * 0.011);
      btn.rotation.x = -0.22;
      root.add(btn);
    }
  }

  // RF Antenna rod
  const antenna = new THREE.Mesh(
    new THREE.CylinderGeometry(0.01, 0.014, 0.34, 10),
    new THREE.MeshStandardMaterial({ color: 0x71717a, metalness: 0.9, roughness: 0.2 })
  );
  antenna.position.set(0.13, 0.56, -0.04);
  root.add(antenna);

  // Base support foot grounded at y = 0
  const foot = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.04, 0.2), bumperMat);
  foot.position.set(0, 0.02, 0.02);
  root.add(foot);

  enableShadows(root, !isSoftwareGl);
  return { group: root, textures: [screenTex] };
}

function buildMedkitModel(
  maxAnisotropy: number,
  isSoftwareGl: boolean
): { group: THREE.Group; textures: THREE.Texture[] } {
  const root = new THREE.Group();
  const caseMat = new THREE.MeshStandardMaterial({
    color: 0x2b1518,
    metalness: 0.12,
    roughness: 0.55,
  });
  const latchMat = new THREE.MeshStandardMaterial({
    color: 0xd4d4d8,
    metalness: 0.9,
    roughness: 0.22,
  });
  const crossTex = createMedCrossTexture(maxAnisotropy);
  const badgeMat = new THREE.MeshStandardMaterial({
    map: crossTex,
    roughness: 0.35,
    metalness: 0.05,
  });

  const body = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.22, 0.34), caseMat);
  body.position.y = 0.11;
  root.add(body);

  const lid = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.055, 0.36), caseMat);
  lid.position.y = 0.235;
  root.add(lid);

  const emblem = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.012, 0.18), badgeMat);
  emblem.position.set(0, 0.266, 0);
  root.add(emblem);

  [-0.13, 0.13].forEach((x) => {
    const latch = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.09, 0.03), latchMat);
    latch.position.set(x, 0.21, 0.18);
    root.add(latch);
  });

  const handle = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.032, 0.04), latchMat);
  handle.position.set(0, 0.12, 0.195);
  root.add(handle);

  enableShadows(root, !isSoftwareGl);
  return { group: root, textures: [crossTex] };
}

function buildAmmoAndGrenadeModel(
  hasAmmo: boolean,
  hasGrenades: boolean,
  maxAnisotropy: number,
  isSoftwareGl: boolean
): { group: THREE.Group; textures: THREE.Texture[] } {
  const root = new THREE.Group();
  const textures: THREE.Texture[] = [];

  if (hasAmmo) {
    const oliveSteel = new THREE.MeshStandardMaterial({
      color: 0x333c2e,
      metalness: 0.62,
      roughness: 0.42,
    });
    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xd4a343,
      metalness: 0.9,
      roughness: 0.24,
    });
    const stencilTex = createAmmoStencilTexture(maxAnisotropy);
    textures.push(stencilTex);
    const frontMat = new THREE.MeshStandardMaterial({
      map: stencilTex,
      metalness: 0.4,
      roughness: 0.48,
    });

    const box = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.3, 0.28), oliveSteel);
    box.position.set(hasGrenades ? -0.14 : 0, 0.15, 0);
    root.add(box);

    const stencilPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.24), frontMat);
    stencilPlate.position.set(box.position.x, 0.15, 0.142);
    root.add(stencilPlate);

    const lid = new THREE.Mesh(new THREE.BoxGeometry(0.59, 0.055, 0.31), oliveSteel);
    lid.position.set(box.position.x, 0.315, 0);
    root.add(lid);

    const clasp = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.12, 0.05), brassMat);
    clasp.position.set(box.position.x + 0.295, 0.23, 0);
    root.add(clasp);
  }

  if (hasGrenades) {
    const gGroup = new THREE.Group();
    const gMat = new THREE.MeshStandardMaterial({
      color: 0x364133,
      metalness: 0.35,
      roughness: 0.58,
    });
    const steelMat = new THREE.MeshStandardMaterial({
      color: 0xa1a1aa,
      metalness: 0.92,
      roughness: 0.2,
    });

    const pts = [
      new THREE.Vector2(0.01, 0),
      new THREE.Vector2(0.075, 0.02),
      new THREE.Vector2(0.115, 0.1),
      new THREE.Vector2(0.118, 0.17),
      new THREE.Vector2(0.08, 0.24),
      new THREE.Vector2(0.045, 0.26),
    ];
    const body = new THREE.Mesh(new THREE.LatheGeometry(pts, 14), gMat);
    gGroup.add(body);

    const fuse = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.042, 0.07, 12), steelMat);
    fuse.position.y = 0.29;
    gGroup.add(fuse);

    const pinRing = new THREE.Mesh(new THREE.TorusGeometry(0.034, 0.007, 8, 16), steelMat);
    pinRing.position.set(0.055, 0.3, 0);
    gGroup.add(pinRing);

    const spoon = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.19, 0.025), gMat);
    spoon.position.set(-0.11, 0.19, 0);
    spoon.rotation.z = 0.25;
    gGroup.add(spoon);

    gGroup.position.set(hasAmmo ? 0.32 : 0, 0, hasAmmo ? 0.04 : 0);
    root.add(gGroup);
  }

  enableShadows(root, !isSoftwareGl);
  return { group: root, textures };
}

function disposeObject3D(obj: THREE.Object3D) {
  obj.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    if (mesh.material) {
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      mats.forEach((m) => {
        const std = m as THREE.MeshStandardMaterial;
        std.map?.dispose();
        std.emissiveMap?.dispose();
        m.dispose();
      });
    }
  });
}

export function Loadout3DShowcase({
  items,
  bagId,
  title,
  subtitle,
  compact = false,
  collapsible = false,
  defaultCollapsed = false,
  autoExpandWhenNonEmpty = false,
  hideOverlayBadges = false,
  className = '',
}: Loadout3DShowcaseProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [cameraPreset, setCameraPreset] = useState<CameraPresetKey>('overview');
  const [expanded, setExpanded] = useState(false);

  const visuals = useMemo(() => parseLoadoutVisuals(items, bagId), [items, bagId]);
  const [collapsed, setCollapsed] = useState(() =>
    autoExpandWhenNonEmpty ? visuals.isEmpty : defaultCollapsed
  );
  const prevEmptyRef = useRef(visuals.isEmpty);
  const visualsRef = useRef(visuals);
  visualsRef.current = visuals;

  useEffect(() => {
    if (autoExpandWhenNonEmpty && prevEmptyRef.current && !visuals.isEmpty) {
      setCollapsed(false);
    }
    prevEmptyRef.current = visuals.isEmpty;
  }, [autoExpandWhenNonEmpty, visuals.isEmpty]);

  const sceneApiRef = useRef<{
    rebuildLoadout: (v: ParsedLoadoutVisuals) => void;
    flyToPreset: (preset: CameraPresetKey) => void;
    resize: () => void;
  } | null>(null);

  useEffect(() => {
    if (collapsed) return;
    const mount = mountRef.current;
    if (!mount) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const width = Math.max(240, mount.clientWidth || 340);
    const height = Math.max(120, mount.clientHeight || 146);

    const scene = new THREE.Scene();
    const bgHex = 0x0c0d12;
    scene.background = new THREE.Color(bgHex);
    scene.fog = new THREE.FogExp2(bgHex, 0.075);

    const camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 40);
    camera.position.set(...CAMERA_PRESETS.overview.pos);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    mount.appendChild(renderer.domElement);

    const maxAnisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());

    // Studio RoomEnvironment IBL
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envRT.texture;
    pmrem.dispose();

    // Balanced 3-point warm/cool studio rig
    const hemi = new THREE.HemisphereLight(0xb8d4ff, 0x1a1c24, 0.85);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff1de, 2.35);
    keyLight.position.set(4.5, 6.2, 4.2);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.near = 1;
      keyLight.shadow.camera.far = 18;
      const d = 3.2;
      keyLight.shadow.camera.left = -d;
      keyLight.shadow.camera.right = d;
      keyLight.shadow.camera.top = d;
      keyLight.shadow.camera.bottom = -d;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x93c5fd, 1.15);
    rimLight.position.set(-4.2, 3.6, -3.5);
    scene.add(rimLight);

    // Contact shadow plane below plinth
    const shadowTex = createContactShadowTexture();
    const shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(5.6, 5.6),
      new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        depthWrite: false,
        opacity: 0.55,
      })
    );
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = -0.175;
    scene.add(shadowPlane);

    // Dynamic showcase root (plinth + loadout items)
    const stageGroup = new THREE.Group();
    scene.add(stageGroup);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(...CAMERA_PRESETS.overview.target);
    controls.enablePan = false;
    controls.minDistance = 2.1;
    controls.maxDistance = 6.8;
    controls.minPolarAngle = 0.25;
    controls.maxPolarAngle = Math.PI / 2 - 0.08;
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.07;
    controls.autoRotate = !isSoftwareGl;
    controls.autoRotateSpeed = 0.85;
    controls.update();

    let flyingPreset: CameraPresetKey | null = null;
    let disposed = false;
    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;
    let lastFrameTime = performance.now();

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function rebuildLoadout(v: ParsedLoadoutVisuals) {
      while (stageGroup.children.length > 0) {
        const child = stageGroup.children[0];
        stageGroup.remove(child);
        disposeObject3D(child);
      }

      // 1. Tactical Showcase Plinth (top sits cleanly at y = 0)
      const plinthTex = createPlinthGridTexture(v.accentHex, maxAnisotropy);
      const plinthBodyMat = new THREE.MeshStandardMaterial({
        color: 0x161820,
        metalness: 0.75,
        roughness: 0.34,
      });
      const plinthTopMat = new THREE.MeshStandardMaterial({
        map: plinthTex,
        metalness: 0.48,
        roughness: 0.42,
      });
      const accentRingMat = new THREE.MeshStandardMaterial({
        color: v.accentHex,
        metalness: 0.6,
        roughness: 0.25,
        emissive: v.accentHex,
        emissiveIntensity: 0.55,
      });

      const plinthBase = new THREE.Mesh(
        new THREE.CylinderGeometry(1.78, 1.9, 0.16, 48),
        plinthBodyMat
      );
      plinthBase.position.y = -0.09;
      plinthBase.receiveShadow = true;
      stageGroup.add(plinthBase);

      const plinthTop = new THREE.Mesh(new THREE.CylinderGeometry(1.72, 1.72, 0.02, 48), plinthTopMat);
      plinthTop.position.y = -0.01;
      plinthTop.receiveShadow = true;
      stageGroup.add(plinthTop);

      const glowRing = new THREE.Mesh(new THREE.TorusGeometry(1.77, 0.018, 12, 64), accentRingMat);
      glowRing.rotation.x = Math.PI / 2;
      glowRing.position.y = -0.015;
      stageGroup.add(glowRing);

      // 2. Populate 3D Models based on actual Loadout contents (or sleek default preview when empty)
      const showWeapon = v.isEmpty ? 'rifle' : v.weaponClass;
      const showArmor = v.isEmpty ? true : v.hasArmor;
      const showBag = v.isEmpty ? true : v.bagTier > 0;

      if (showWeapon) {
        const weapon = buildWeaponModel(
          showWeapon,
          v.isEmpty ? 0xe4e4e7 : v.weaponRarityHex,
          isSoftwareGl
        );
        weapon.position.set(0.05, 0, -0.45);
        weapon.rotation.y = -0.14;
        stageGroup.add(weapon);
      }

      if (showArmor) {
        const vest = buildArmorVestModel(
          v.isEmpty ? 0xa1a1aa : v.armorRarityHex,
          isSoftwareGl
        );
        vest.position.set(-0.96, 0, 0.34);
        vest.rotation.y = 0.52;
        stageGroup.add(vest);
      }

      if (showBag) {
        const duffel = buildDuffelBagModel(v.isEmpty ? 2 : v.bagTier, isSoftwareGl);
        duffel.position.set(0.86, 0, 0.44);
        duffel.rotation.y = -0.58;
        stageGroup.add(duffel);
      }

      if (v.decoderTier) {
        const { group: dec } = buildDecoderModel(v.decoderTier, maxAnisotropy, isSoftwareGl);
        dec.position.set(-0.08, 0, 0.88);
        dec.rotation.y = 0.16;
        stageGroup.add(dec);
      }

      if (v.hasMeds) {
        const { group: med } = buildMedkitModel(maxAnisotropy, isSoftwareGl);
        med.position.set(-0.56, 0, 0.96);
        med.rotation.y = 0.35;
        stageGroup.add(med);
      }

      if (v.hasAmmo || v.hasGrenades) {
        const { group: ammo } = buildAmmoAndGrenadeModel(
          v.hasAmmo,
          v.hasGrenades,
          maxAnisotropy,
          isSoftwareGl
        );
        ammo.position.set(0.36, 0, 0.96);
        ammo.rotation.y = -0.25;
        stageGroup.add(ammo);
      }
    }

    rebuildLoadout(visualsRef.current);
    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    function stepFrame() {
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0, (now - lastFrameTime) / 1000));
      lastFrameTime = now;
      let stillAnimating = false;

      if (flyingPreset) {
        const spec = CAMERA_PRESETS[flyingPreset];
        _targetPos.set(...spec.pos);
        _targetLook.set(...spec.target);
        if (isSoftwareGl) {
          camera.position.copy(_targetPos);
          controls.target.copy(_targetLook);
          flyingPreset = null;
        } else {
          camera.position.x = THREE.MathUtils.damp(camera.position.x, _targetPos.x, 7, dt);
          camera.position.y = THREE.MathUtils.damp(camera.position.y, _targetPos.y, 7, dt);
          camera.position.z = THREE.MathUtils.damp(camera.position.z, _targetPos.z, 7, dt);
          controls.target.x = THREE.MathUtils.damp(controls.target.x, _targetLook.x, 7, dt);
          controls.target.y = THREE.MathUtils.damp(controls.target.y, _targetLook.y, 7, dt);
          controls.target.z = THREE.MathUtils.damp(controls.target.z, _targetLook.z, 7, dt);
          if (
            camera.position.distanceToSquared(_targetPos) < 0.0008 &&
            controls.target.distanceToSquared(_targetLook) < 0.0008
          ) {
            camera.position.copy(_targetPos);
            controls.target.copy(_targetLook);
            flyingPreset = null;
          } else {
            stillAnimating = true;
          }
        }
      }

      controls.update();
      renderer.render(scene, camera);
      return stillAnimating;
    }

    function requestRender() {
      if (disposed) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame(() => {
        if (disposed) return;
        renderDirty = false;
        const more = stepFrame();
        const done = () => {
          renderBusy = false;
          if (!disposed && (renderDirty || more)) {
            requestRender();
          }
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    }

    function tickContinuous() {
      if (disposed) return;
      stepFrame();
      frameId = requestAnimationFrame(tickContinuous);
    }

    const onControlStart = () => {
      flyingPreset = null;
    };
    const onControlChange = () => {
      if (isSoftwareGl) requestRender();
    };
    controls.addEventListener('start', onControlStart);
    controls.addEventListener('change', onControlChange);

    const handleResize = () => {
      if (disposed || !mount) return;
      const w = Math.max(200, mount.clientWidth);
      const h = Math.max(120, mount.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
      if (isSoftwareGl) requestRender();
    };

    const ro = new ResizeObserver(handleResize);
    ro.observe(mount);

    sceneApiRef.current = {
      rebuildLoadout: (v) => {
        rebuildLoadout(v);
        if (isSoftwareGl) requestRender();
      },
      flyToPreset: (preset) => {
        flyingPreset = preset;
        if (isSoftwareGl) requestRender();
      },
      resize: handleResize,
    };

    if (isSoftwareGl) {
      requestRender();
    } else {
      tickContinuous();
    }

    return () => {
      disposed = true;
      sceneApiRef.current = null;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      ro.disconnect();
      controls.removeEventListener('start', onControlStart);
      controls.removeEventListener('change', onControlChange);
      controls.dispose();
      disposeObject3D(stageGroup);
      disposeObject3D(shadowPlane);
      shadowTex.dispose();
      envRT.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) {
        mount.removeChild(renderer.domElement);
      }
    };
  }, [collapsed]);

  // Update 3D models live whenever loadout items or bag change without tearing down WebGL
  useEffect(() => {
    if (!collapsed) {
      sceneApiRef.current?.rebuildLoadout(visuals);
    }
  }, [visuals, collapsed]);

  // Resize canvas smoothly when expanded state toggles
  useEffect(() => {
    if (collapsed) return;
    const t = window.setTimeout(() => sceneApiRef.current?.resize(), 30);
    return () => clearTimeout(t);
  }, [expanded, collapsed]);

  const handleSelectPreset = (key: CameraPresetKey) => {
    hapticTap('light');
    setCameraPreset(key);
    sceneApiRef.current?.flyToPreset(key);
  };

  return (
    <div
      className={`relative rounded-2xl border border-[var(--border)] overflow-hidden bg-[#0c0d12] select-none ${className}`}
    >
      {/* Collapsible Compact Header Bar */}
      {collapsible &&
        (collapsed ? (
          <button
            type="button"
            data-testid="loadout-3d-toggle"
            aria-expanded={false}
            onClick={() => {
              hapticTap('light');
              setCollapsed(false);
            }}
            className="w-full min-h-[36px] px-3 py-1.5 flex items-center justify-between gap-2 bg-[var(--surface)] hover:bg-[var(--surface-elevated)] text-left transition-colors"
          >
            <span className="flex items-center gap-1.5 min-w-0 text-xs font-semibold text-[var(--ink-secondary)]">
              <Box className="w-3.5 h-3.5 text-[var(--ink-muted)] shrink-0" />
              <span className="truncate">3D-стенд сборки</span>
            </span>
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--ink)] whitespace-nowrap shrink-0">
              <span>Развернуть</span>
              <ChevronDown className="w-3.5 h-3.5 shrink-0" />
            </span>
          </button>
        ) : (
          <div className="px-3 py-1.5 flex items-center justify-between gap-2 bg-[#12141c] border-b border-white/10">
            <div className="flex items-center gap-1.5 min-w-0 text-xs font-semibold text-zinc-100">
              <Box className="w-3.5 h-3.5 text-zinc-300 shrink-0" />
              <span className="truncate">3D-стенд сборки</span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                aria-label={expanded ? 'Уменьшить высоту 3D' : 'Увеличить высоту 3D'}
                onClick={() => {
                  hapticTap('light');
                  setExpanded((v) => !v);
                }}
                className="w-7 h-7 rounded-lg bg-white/8 border border-white/10 text-zinc-200 hover:text-white flex items-center justify-center"
              >
                {expanded ? (
                  <Minimize2 className="w-3.5 h-3.5" />
                ) : (
                  <Maximize2 className="w-3.5 h-3.5" />
                )}
              </button>
              <button
                type="button"
                data-testid="loadout-3d-toggle"
                aria-expanded={true}
                onClick={() => {
                  hapticTap('light');
                  setCollapsed(true);
                }}
                className="min-h-[28px] px-2.5 rounded-lg bg-white/8 border border-white/10 text-[11px] font-semibold text-zinc-100 hover:bg-white/14 inline-flex items-center gap-1 whitespace-nowrap"
              >
                <span>Свернуть</span>
                <ChevronUp className="w-3.5 h-3.5 shrink-0" />
              </button>
            </div>
          </div>
        ))}

      {!collapsed && (
        <div className="relative">
          {/* Isolated WebGL mount container: 146px on mobile < 800px height, 192px on taller screens */}
          <div
            ref={mountRef}
            data-testid="loadout-3d-canvas-wrap"
            className={`w-full transition-[height] duration-200 ${
              expanded
                ? 'h-[280px]'
                : compact
                ? 'h-[146px]'
                : 'h-[146px] [@media(min-height:800px)]:h-[192px]'
            }`}
            style={{ touchAction: 'none' }}
          />

          {/* Optional Top-Left Badges (disabled when hideOverlayBadges=true to avoid duplicates) */}
          {!hideOverlayBadges && (title || subtitle) && (
            <div className="absolute top-2.5 left-2.5 right-12 pointer-events-none flex flex-wrap items-center gap-1.5">
              {title && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#14161e]/90 border border-white/10 text-[11px] font-semibold text-zinc-100">
                  <Box className="w-3.5 h-3.5 text-zinc-300 shrink-0" />
                  <span className="truncate">{title}</span>
                </span>
              )}
              {subtitle && (
                <span className="px-2 py-1 rounded-lg bg-[#14161e]/85 border border-white/10 font-mono-num text-[11px] font-semibold text-zinc-300 whitespace-nowrap">
                  {subtitle}
                </span>
              )}
            </div>
          )}

          {/* Expand / Collapse Height Toggle (only shown inside canvas when not collapsible header) */}
          {!collapsible && (
            <button
              type="button"
              aria-label={expanded ? 'Уменьшить 3D-вид' : 'Увеличить 3D-вид'}
              onClick={() => {
                hapticTap('light');
                setExpanded((v) => !v);
              }}
              className="absolute top-2.5 right-2.5 w-8 h-8 rounded-lg bg-[#14161e]/90 border border-white/12 text-zinc-200 hover:text-white flex items-center justify-center"
            >
              {expanded ? (
                <Minimize2 className="w-3.5 h-3.5" />
              ) : (
                <Maximize2 className="w-3.5 h-3.5" />
              )}
            </button>
          )}

          {/* Compact Bottom Camera Dock (no backdrop-filter, zero viewport occlusion) */}
          <div className="absolute bottom-2 left-2.5 right-2.5 flex items-center justify-between gap-2 pointer-events-none">
            <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#14161e]/92 border border-white/10 pointer-events-auto">
              {(Object.keys(CAMERA_PRESETS) as CameraPresetKey[]).map((key) => {
                const active = cameraPreset === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => handleSelectPreset(key)}
                    className={`min-h-[26px] px-2.5 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap ${
                      active ? 'bg-white text-zinc-950' : 'text-zinc-300 hover:text-white'
                    }`}
                  >
                    {CAMERA_PRESETS[key].label}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              aria-label="Сбросить ракурс 3D"
              onClick={() => handleSelectPreset('overview')}
              className="pointer-events-auto w-8 h-8 rounded-xl bg-[#14161e]/92 border border-white/10 text-zinc-300 hover:text-white flex items-center justify-center shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
