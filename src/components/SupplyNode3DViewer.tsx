import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RotateCcw } from 'lucide-react';
import { isLightTheme } from '../data/themes';
import type { ResolvedThemeId, SupplyModelArchetype, SupplyNode } from '../types';
import { classifySupplyModelArchetype } from '../utils/supplyTree';
import { hapticTap } from '../utils/telegram';

interface SupplyNode3DViewerProps {
  node: SupplyNode;
  theme: ResolvedThemeId;
  unlocked: boolean;
}

const RARITY_HEX: Record<string, number> = {
  Обычный: 0xa1a1aa,
  Необычный: 0x67f835,
  Эпический: 0xd946ef,
  Легендарный: 0xfacc15,
  Экзотический: 0xef4444,
};

const ARCHETYPE_LABEL_RU: Record<SupplyModelArchetype, string> = {
  weapon: '3D-модель · Оружие',
  vehicle: '3D-модель · Транспорт',
  'car-part': '3D-модель · Автотюнинг',
  armor: '3D-модель · Броня',
  bag: '3D-модель · Снаряжение',
  med: '3D-модель · Медицина',
  breach: '3D-модель · Взлом',
  building: '3D-модель · Постройка',
  security: '3D-модель · Защита',
  lab: '3D-модель · Производство',
  storage: '3D-модель · Хранение',
  document: '3D-модель · Документ',
};

function detectSoftwareWebGL(gl: WebGLRenderingContext | WebGL2RenderingContext): boolean {
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererStr = ext
      ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) ?? '')
      : String(gl.getParameter(gl.RENDERER) ?? '');
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render|Mesa OffScreen/i.test(rendererStr);
  } catch {
    return false;
  }
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 60);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.55)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.22)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function disposeObject3D(root: THREE.Object3D) {
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh || obj instanceof THREE.Line || obj instanceof THREE.Points) {
      obj.geometry.dispose();
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (!m) continue;
        for (const key of Object.keys(m)) {
          const val = (m as unknown as Record<string, unknown>)[key];
          if (val instanceof THREE.Texture) {
            val.dispose();
          }
        }
        m.dispose();
      }
    }
  });
}

function addMesh(
  parent: THREE.Group,
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  pos: [number, number, number],
  rot: [number, number, number] = [0, 0, 0],
  castShadow = true
): THREE.Mesh {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(pos[0], pos[1], pos[2]);
  m.rotation.set(rot[0], rot[1], rot[2]);
  m.castShadow = castShadow;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

function buildSupplyModel(
  archetype: SupplyModelArchetype,
  node: SupplyNode,
  accentHex: number,
  isSoftwareGl: boolean
): THREE.Group {
  const group = new THREE.Group();
  const cast = !isSoftwareGl;

  // Distinct PBR material palette (metalness & roughness varied by >= 0.25)
  const darkSteel = new THREE.MeshStandardMaterial({
    color: 0x262932,
    metalness: 0.86,
    roughness: 0.3,
  });
  const brushedAlloy = new THREE.MeshStandardMaterial({
    color: 0x7c8494,
    metalness: 0.88,
    roughness: 0.24,
  });
  const mattePolymer = new THREE.MeshStandardMaterial({
    color: 0x18191e,
    metalness: 0.08,
    roughness: 0.84,
  });
  const warmFabric = new THREE.MeshStandardMaterial({
    color: 0x30333b,
    metalness: 0.05,
    roughness: 0.9,
  });
  const accentMetal = new THREE.MeshStandardMaterial({
    color: accentHex,
    metalness: 0.55,
    roughness: 0.26,
    emissive: new THREE.Color(accentHex),
    emissiveIntensity: 0.28,
  });
  const accentGlow = new THREE.MeshStandardMaterial({
    color: accentHex,
    metalness: 0.15,
    roughness: 0.2,
    emissive: new THREE.Color(accentHex),
    emissiveIntensity: 0.95,
  });
  const smokedGlass = new THREE.MeshStandardMaterial({
    color: 0x162033,
    metalness: 0.35,
    roughness: 0.12,
    transparent: true,
    opacity: 0.78,
  });
  const paperMat = new THREE.MeshStandardMaterial({
    color: 0xe9e4d8,
    metalness: 0.0,
    roughness: 0.86,
  });

  const id = node.id.toLowerCase();

  switch (archetype) {
    case 'weapon': {
      const isPistol = id.includes('dp9') || id.includes('lbr44') || id.includes('vulture') || id.includes('cb45');
      const isShotgun = id.includes('harris') || id.includes('ordr') || id.includes('tag12');
      const isMk2Or3 = id.includes('_m2') || id.includes('_m3');

      if (isPistol) {
        addMesh(group, new THREE.BoxGeometry(0.88, 0.18, 0.14), darkSteel, [0.05, 0.52, 0], [0, 0, 0], cast);
        addMesh(group, new THREE.BoxGeometry(0.84, 0.1, 0.15), mattePolymer, [0.02, 0.39, 0], [0, 0, 0], cast);
        addMesh(group, new THREE.BoxGeometry(0.22, 0.42, 0.13), mattePolymer, [-0.26, 0.21, 0], [0, 0, -0.22], cast);
        addMesh(group, new THREE.CylinderGeometry(0.042, 0.042, 0.44, 16), brushedAlloy, [0.64, 0.52, 0], [0, 0, Math.PI / 2], cast);
        addMesh(group, new THREE.BoxGeometry(0.2, 0.09, 0.1), darkSteel, [-0.02, 0.65, 0], [0, 0, 0], cast);
        addMesh(group, new THREE.BoxGeometry(0.06, 0.05, 0.06), accentGlow, [0.08, 0.65, 0], [0, 0, 0], false);
        addMesh(group, new THREE.BoxGeometry(0.32, 0.025, 0.16), accentMetal, [0.16, 0.54, 0], [0, 0, 0], false);
      } else {
        const bodyLen = isShotgun ? 1.15 : 1.02;
        addMesh(group, new THREE.BoxGeometry(bodyLen, 0.22, 0.16), darkSteel, [0, 0.54, 0], [0, 0, 0], cast);
        addMesh(group, new THREE.BoxGeometry(0.68, 0.16, 0.18), mattePolymer, [0.46, 0.55, 0], [0, 0, 0], cast);
        // Barrel & suppressor/muzzle
        addMesh(group, new THREE.CylinderGeometry(0.036, 0.04, 0.85, 16), brushedAlloy, [0.95, 0.57, 0], [0, 0, Math.PI / 2], cast);
        if (isMk2Or3) {
          addMesh(group, new THREE.CylinderGeometry(0.058, 0.058, 0.36, 18), darkSteel, [1.34, 0.57, 0], [0, 0, Math.PI / 2], cast);
          addMesh(group, new THREE.TorusGeometry(0.059, 0.01, 10, 20), accentGlow, [1.2, 0.57, 0], [0, Math.PI / 2, 0], false);
        } else {
          addMesh(group, new THREE.CylinderGeometry(0.05, 0.042, 0.14, 14), accentMetal, [1.36, 0.57, 0], [0, 0, Math.PI / 2], cast);
        }
        // Buttstock
        addMesh(group, new THREE.BoxGeometry(0.58, 0.16, 0.13), mattePolymer, [-0.74, 0.51, 0], [0, 0, 0.05], cast);
        addMesh(group, new THREE.BoxGeometry(0.14, 0.34, 0.14), warmFabric, [-0.99, 0.45, 0], [0, 0, 0], cast);
        // Grip & Magazine
        addMesh(group, new THREE.BoxGeometry(0.16, 0.34, 0.12), mattePolymer, [-0.28, 0.28, 0], [0, 0, -0.24], cast);
        if (!isShotgun) {
          addMesh(group, new THREE.BoxGeometry(0.16, 0.42, 0.11), darkSteel, [0.16, 0.25, 0], [0, 0, 0.18], cast);
          addMesh(group, new THREE.BoxGeometry(0.17, 0.05, 0.12), accentMetal, [0.21, 0.08, 0], [0, 0, 0.18], false);
        } else {
          addMesh(group, new THREE.CylinderGeometry(0.032, 0.032, 0.72, 14), darkSteel, [0.8, 0.47, 0], [0, 0, Math.PI / 2], cast);
        }
        // Top rail + optic
        addMesh(group, new THREE.BoxGeometry(0.76, 0.04, 0.11), brushedAlloy, [0.06, 0.67, 0], [0, 0, 0], cast);
        addMesh(group, new THREE.CylinderGeometry(0.065, 0.065, 0.34, 16), darkSteel, [0.02, 0.77, 0], [0, 0, Math.PI / 2], cast);
        addMesh(group, new THREE.CylinderGeometry(0.052, 0.052, 0.02, 16), accentGlow, [0.19, 0.77, 0], [0, 0, Math.PI / 2], false);
      }
      break;
    }

    case 'vehicle': {
      // Sleek sports coupe / raid car
      const paintMat = new THREE.MeshPhysicalMaterial({
        color: accentHex,
        metalness: 0.65,
        roughness: 0.22,
        clearcoat: 0.9,
        clearcoatRoughness: 0.12,
      });
      // Lower chassis skirt
      addMesh(group, new THREE.BoxGeometry(1.92, 0.16, 0.88), mattePolymer, [0, 0.26, 0], [0, 0, 0], cast);
      // Main painted body
      addMesh(group, new THREE.BoxGeometry(1.88, 0.24, 0.86), paintMat, [0, 0.42, 0], [0, 0, 0], cast);
      // Sloped hood nose
      addMesh(group, new THREE.BoxGeometry(0.56, 0.14, 0.82), paintMat, [0.68, 0.49, 0], [0, 0, -0.18], cast);
      // Cabin canopy
      addMesh(group, new THREE.BoxGeometry(0.86, 0.26, 0.72), smokedGlass, [-0.08, 0.64, 0], [0, 0, 0], cast);
      addMesh(group, new THREE.BoxGeometry(0.68, 0.05, 0.7), paintMat, [-0.1, 0.78, 0], [0, 0, 0], cast);
      // Rear wing spoiler
      addMesh(group, new THREE.BoxGeometry(0.18, 0.04, 0.88), darkSteel, [-0.88, 0.68, 0], [0, 0, 0.12], cast);
      addMesh(group, new THREE.BoxGeometry(0.05, 0.18, 0.05), darkSteel, [-0.84, 0.58, 0.28], [0, 0, 0], cast);
      addMesh(group, new THREE.BoxGeometry(0.05, 0.18, 0.05), darkSteel, [-0.84, 0.58, -0.28], [0, 0, 0], cast);
      // 4 wheels
      const wheelPositions: [number, number, number][] = [
        [0.58, 0.22, 0.44],
        [0.58, 0.22, -0.44],
        [-0.58, 0.22, 0.44],
        [-0.58, 0.22, -0.44],
      ];
      for (const wp of wheelPositions) {
        addMesh(group, new THREE.CylinderGeometry(0.21, 0.21, 0.14, 20), mattePolymer, wp, [Math.PI / 2, 0, 0], cast);
        addMesh(group, new THREE.CylinderGeometry(0.12, 0.12, 0.155, 16), brushedAlloy, wp, [Math.PI / 2, 0, 0], false);
      }
      // Headlights & tail light bar
      const headMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, emissive: 0xffffff, emissiveIntensity: 1.1, roughness: 0.2 });
      const tailMat = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 1.0, roughness: 0.2 });
      addMesh(group, new THREE.BoxGeometry(0.04, 0.08, 0.2), headMat, [0.95, 0.44, 0.27], [0, 0, 0], false);
      addMesh(group, new THREE.BoxGeometry(0.04, 0.08, 0.2), headMat, [0.95, 0.44, -0.27], [0, 0, 0], false);
      addMesh(group, new THREE.BoxGeometry(0.04, 0.07, 0.72), tailMat, [-0.95, 0.46, 0], [0, 0, 0], false);
      break;
    }

    case 'car-part': {
      // Turbocharger + ECU tuning assembly
      addMesh(group, new THREE.BoxGeometry(1.15, 0.14, 0.85), mattePolymer, [0, 0.08, 0], [0, 0, 0], cast);
      // Snail turbo housing
      addMesh(group, new THREE.TorusGeometry(0.26, 0.12, 16, 28), brushedAlloy, [-0.22, 0.48, 0], [0, 0, 0], cast);
      addMesh(group, new THREE.CylinderGeometry(0.14, 0.14, 0.28, 18), darkSteel, [-0.22, 0.48, 0], [Math.PI / 2, 0, 0], cast);
      addMesh(group, new THREE.CylinderGeometry(0.08, 0.08, 0.31, 14), accentGlow, [-0.22, 0.48, 0], [Math.PI / 2, 0, 0], false);
      // Finned ECU module beside it
      addMesh(group, new THREE.BoxGeometry(0.46, 0.38, 0.42), darkSteel, [0.32, 0.34, 0.06], [0, -0.18, 0], cast);
      for (let i = -2; i <= 2; i++) {
        addMesh(group, new THREE.BoxGeometry(0.48, 0.03, 0.04), accentMetal, [0.32, 0.54, 0.06 + i * 0.07], [0, -0.18, 0], false);
      }
      // Intercooler manifold pipe
      addMesh(group, new THREE.CylinderGeometry(0.055, 0.055, 0.48, 14), brushedAlloy, [0.06, 0.68, -0.05], [0, 0, Math.PI / 2 - 0.3], cast);
      break;
    }

    case 'armor': {
      // Tactical ballistic plate carrier vest
      addMesh(group, new THREE.BoxGeometry(0.84, 0.92, 0.32), warmFabric, [0, 0.52, 0], [0, 0, 0], cast);
      // Front & rear armored ceramic plates
      addMesh(group, new THREE.BoxGeometry(0.62, 0.72, 0.08), darkSteel, [0, 0.54, 0.18], [0, 0, 0], cast);
      addMesh(group, new THREE.BoxGeometry(0.62, 0.72, 0.08), darkSteel, [0, 0.54, -0.18], [0, 0, 0], cast);
      // Shoulder straps
      addMesh(group, new THREE.BoxGeometry(0.18, 0.24, 0.38), mattePolymer, [-0.28, 1.04, 0], [0, 0, -0.12], cast);
      addMesh(group, new THREE.BoxGeometry(0.18, 0.24, 0.38), mattePolymer, [0.28, 1.04, 0], [0, 0, 0.12], cast);
      // MOLLE pouches & rarity status stripe
      for (let i = -1; i <= 1; i++) {
        addMesh(group, new THREE.BoxGeometry(0.17, 0.26, 0.11), mattePolymer, [i * 0.21, 0.32, 0.24], [0, 0, 0], cast);
      }
      addMesh(group, new THREE.BoxGeometry(0.44, 0.06, 0.04), accentGlow, [0, 0.74, 0.23], [0, 0, 0], false);
      addMesh(group, new THREE.BoxGeometry(0.96, 0.26, 0.36), mattePolymer, [0, 0.24, 0], [0, 0, 0], cast);
      break;
    }

    case 'bag': {
      // Tactical raid backpack / duffel
      addMesh(group, new THREE.BoxGeometry(0.86, 0.96, 0.44), warmFabric, [0, 0.52, -0.04], [0, 0, 0], cast);
      // Front pocket compartments
      addMesh(group, new THREE.BoxGeometry(0.66, 0.42, 0.18), mattePolymer, [0, 0.32, 0.24], [0, 0, 0], cast);
      addMesh(group, new THREE.BoxGeometry(0.58, 0.26, 0.14), darkSteel, [0, 0.72, 0.21], [0, 0, 0], cast);
      // Side pouches
      addMesh(group, new THREE.BoxGeometry(0.16, 0.48, 0.28), mattePolymer, [0.49, 0.38, 0], [0, 0, 0], cast);
      addMesh(group, new THREE.BoxGeometry(0.16, 0.48, 0.28), mattePolymer, [-0.49, 0.38, 0], [0, 0, 0], cast);
      // Top carry handle & rarity buckle accents
      addMesh(group, new THREE.TorusGeometry(0.14, 0.032, 10, 18, Math.PI), darkSteel, [0, 1.0, 0], [0, 0, 0], cast);
      addMesh(group, new THREE.BoxGeometry(0.12, 0.09, 0.06), accentGlow, [-0.2, 0.55, 0.32], [0, 0, 0], false);
      addMesh(group, new THREE.BoxGeometry(0.12, 0.09, 0.06), accentGlow, [0.2, 0.55, 0.32], [0, 0, 0], false);
      break;
    }

    case 'med': {
      // Tactical medkit hardcase + stim auto-injector
      addMesh(group, new THREE.BoxGeometry(0.92, 0.62, 0.32), mattePolymer, [-0.14, 0.36, 0], [0, 0.18, 0], cast);
      addMesh(group, new THREE.BoxGeometry(0.96, 0.08, 0.34), darkSteel, [-0.14, 0.67, 0], [0, 0.18, 0], cast);
      // Glowing medical cross
      addMesh(group, new THREE.BoxGeometry(0.32, 0.09, 0.05), accentGlow, [-0.12, 0.38, 0.17], [0, 0.18, 0], false);
      addMesh(group, new THREE.BoxGeometry(0.09, 0.32, 0.05), accentGlow, [-0.12, 0.38, 0.17], [0, 0.18, 0], false);
      // Auto-injector vial standing beside case
      addMesh(group, new THREE.CylinderGeometry(0.11, 0.11, 0.72, 18), brushedAlloy, [0.56, 0.42, 0.12], [0, 0, -0.12], cast);
      addMesh(group, new THREE.CylinderGeometry(0.09, 0.09, 0.36, 18), accentGlow, [0.56, 0.42, 0.12], [0, 0, -0.12], false);
      addMesh(group, new THREE.CylinderGeometry(0.06, 0.08, 0.16, 14), darkSteel, [0.51, 0.84, 0.12], [0, 0, -0.12], cast);
      break;
    }

    case 'breach': {
      // Rugged tactical code-tablet / decryptor console
      addMesh(group, new THREE.BoxGeometry(1.1, 0.14, 0.82), mattePolymer, [0, 0.1, 0], [0, 0, 0], cast);
      // Angled display lid
      addMesh(group, new THREE.BoxGeometry(1.06, 0.68, 0.08), darkSteel, [0, 0.48, -0.26], [-0.34, 0, 0], cast);
      addMesh(group, new THREE.BoxGeometry(0.88, 0.5, 0.03), accentGlow, [0, 0.49, -0.22], [-0.34, 0, 0], false);
      // Antenna & decryptor dongle
      addMesh(group, new THREE.CylinderGeometry(0.022, 0.028, 0.48, 12), brushedAlloy, [0.46, 0.92, -0.38], [0, 0, -0.12], cast);
      addMesh(group, new THREE.SphereGeometry(0.045, 12, 12), accentGlow, [0.49, 1.15, -0.38], [0, 0, 0], false);
      // Keyboard / keypad deck
      addMesh(group, new THREE.BoxGeometry(0.82, 0.04, 0.44), darkSteel, [-0.04, 0.18, 0.12], [0, 0, 0], cast);
      addMesh(group, new THREE.BoxGeometry(0.18, 0.06, 0.32), accentMetal, [0.58, 0.14, 0.16], [0, 0.3, 0], cast);
      break;
    }

    case 'building': {
      // Fortified base structure miniature
      addMesh(group, new THREE.BoxGeometry(1.56, 0.12, 1.24), mattePolymer, [0, 0.06, 0], [0, 0, 0], cast);
      // Concrete/steel main house block
      addMesh(group, new THREE.BoxGeometry(1.12, 0.68, 0.84), brushedAlloy, [-0.08, 0.46, -0.04], [0, 0, 0], cast);
      // Roof overhang & rooftop vent
      addMesh(group, new THREE.BoxGeometry(1.26, 0.1, 0.96), darkSteel, [-0.08, 0.84, -0.04], [0, 0, 0], cast);
      addMesh(group, new THREE.BoxGeometry(0.32, 0.16, 0.28), mattePolymer, [-0.32, 0.96, -0.1], [0, 0, 0], cast);
      // Reinforced door & illuminated windows
      addMesh(group, new THREE.BoxGeometry(0.24, 0.42, 0.06), darkSteel, [0.22, 0.33, 0.39], [0, 0, 0], cast);
      addMesh(group, new THREE.BoxGeometry(0.28, 0.22, 0.05), accentGlow, [-0.32, 0.52, 0.39], [0, 0, 0], false);
      // Perimeter security fence posts + glowing beacon
      addMesh(group, new THREE.BoxGeometry(0.07, 0.56, 0.92), darkSteel, [0.64, 0.38, 0], [0, 0, 0], cast);
      addMesh(group, new THREE.CylinderGeometry(0.05, 0.06, 0.14, 14), accentGlow, [0.64, 0.72, 0.42], [0, 0, 0], false);
      break;
    }

    case 'security': {
      // Defense fuse module / alarm relay box
      addMesh(group, new THREE.BoxGeometry(1.06, 0.86, 0.44), darkSteel, [0, 0.48, 0], [0, 0, 0], cast);
      addMesh(group, new THREE.BoxGeometry(1.12, 0.1, 0.5), mattePolymer, [0, 0.06, 0], [0, 0, 0], cast);
      // 3 glowing power fuse cores
      for (let i = -1; i <= 1; i++) {
        addMesh(group, new THREE.CylinderGeometry(0.095, 0.095, 0.52, 16), accentGlow, [i * 0.28, 0.48, 0.22], [0, 0, 0], false);
        addMesh(group, new THREE.CylinderGeometry(0.11, 0.11, 0.08, 16), brushedAlloy, [i * 0.28, 0.74, 0.22], [0, 0, 0], cast);
        addMesh(group, new THREE.CylinderGeometry(0.11, 0.11, 0.08, 16), brushedAlloy, [i * 0.28, 0.22, 0.22], [0, 0, 0], cast);
      }
      // Top alarm siren dome
      addMesh(group, new THREE.CylinderGeometry(0.16, 0.2, 0.12, 18), mattePolymer, [0, 0.96, 0], [0, 0, 0], cast);
      addMesh(group, new THREE.SphereGeometry(0.14, 18, 14), accentGlow, [0, 1.06, 0], [0, 0, 0], false);
      break;
    }

    case 'lab': {
      // Chemical production reactor / lab workbench
      addMesh(group, new THREE.BoxGeometry(1.42, 0.12, 0.78), darkSteel, [0, 0.42, 0], [0, 0, 0], cast);
      // 4 workbench legs
      const legPts: [number, number][] = [
        [-0.62, -0.3],
        [0.62, -0.3],
        [-0.62, 0.3],
        [0.62, 0.3],
      ];
      for (const [lx, lz] of legPts) {
        addMesh(group, new THREE.BoxGeometry(0.08, 0.42, 0.08), mattePolymer, [lx, 0.21, lz], [0, 0, 0], cast);
      }
      // Distillation reactor tank
      addMesh(group, new THREE.CylinderGeometry(0.24, 0.26, 0.62, 20), brushedAlloy, [-0.34, 0.78, -0.04], [0, 0, 0], cast);
      addMesh(group, new THREE.TorusGeometry(0.25, 0.03, 10, 22), accentMetal, [-0.34, 0.92, -0.04], [Math.PI / 2, 0, 0], false);
      // Glowing glass reagent cylinders
      addMesh(group, new THREE.CylinderGeometry(0.12, 0.14, 0.44, 16), smokedGlass, [0.16, 0.7, 0.08], [0, 0, 0], cast);
      addMesh(group, new THREE.CylinderGeometry(0.095, 0.11, 0.28, 16), accentGlow, [0.16, 0.63, 0.08], [0, 0, 0], false);
      addMesh(group, new THREE.CylinderGeometry(0.1, 0.12, 0.36, 16), smokedGlass, [0.46, 0.66, -0.06], [0, 0, 0], cast);
      addMesh(group, new THREE.CylinderGeometry(0.075, 0.09, 0.22, 16), accentGlow, [0.46, 0.6, -0.06], [0, 0, 0], false);
      // Top condenser bridge pipe
      addMesh(group, new THREE.CylinderGeometry(0.035, 0.035, 0.84, 12), brushedAlloy, [0.06, 1.06, 0], [0, 0, Math.PI / 2], cast);
      break;
    }

    case 'document': {
      // Embossed official deed dossier + golden/rarity medallion seal
      addMesh(group, new THREE.BoxGeometry(1.02, 0.08, 1.24), mattePolymer, [0, 0.12, 0], [0.18, 0.12, 0], cast);
      // Layered crisp parchment sheets
      addMesh(group, new THREE.BoxGeometry(0.86, 0.05, 1.08), paperMat, [0.02, 0.18, -0.02], [0.18, 0.06, 0], cast);
      addMesh(group, new THREE.BoxGeometry(0.84, 0.04, 1.04), paperMat, [0.04, 0.22, -0.03], [0.18, -0.04, 0], cast);
      // Simulated printed lines
      for (let i = 0; i < 4; i++) {
        addMesh(group, new THREE.BoxGeometry(0.56, 0.015, 0.05), darkSteel, [0.03, 0.25 + i * 0.018, -0.32 + i * 0.14], [0.18, -0.04, 0], false);
      }
      // Official crest seal medallion + tactical badge
      addMesh(group, new THREE.CylinderGeometry(0.18, 0.2, 0.06, 20), accentMetal, [0.24, 0.27, 0.26], [0.18, 0, 0], cast);
      addMesh(group, new THREE.CylinderGeometry(0.11, 0.11, 0.075, 16), accentGlow, [0.24, 0.27, 0.26], [0.18, 0, 0], false);
      break;
    }

    case 'storage':
    default: {
      // Heavy armored vault safe
      addMesh(group, new THREE.BoxGeometry(0.96, 1.04, 0.86), darkSteel, [0, 0.54, 0], [0, 0, 0], cast);
      addMesh(group, new THREE.BoxGeometry(0.82, 0.9, 0.08), mattePolymer, [0, 0.54, 0.43], [0, 0, 0], cast);
      // Chrome 3-spoke vault lock wheel
      addMesh(group, new THREE.TorusGeometry(0.2, 0.032, 12, 24), brushedAlloy, [-0.04, 0.52, 0.52], [0, 0, 0], cast);
      addMesh(group, new THREE.CylinderGeometry(0.055, 0.055, 0.1, 14), brushedAlloy, [-0.04, 0.52, 0.49], [Math.PI / 2, 0, 0], cast);
      for (let k = 0; k < 3; k++) {
        const ang = (k * Math.PI * 2) / 3;
        addMesh(
          group,
          new THREE.BoxGeometry(0.36, 0.03, 0.03),
          brushedAlloy,
          [-0.04, 0.52, 0.52],
          [0, 0, ang],
          false
        );
      }
      // Digital security keypad & rarity LED bar
      addMesh(group, new THREE.BoxGeometry(0.18, 0.24, 0.06), darkSteel, [0.26, 0.72, 0.47], [0, 0, 0], cast);
      addMesh(group, new THREE.BoxGeometry(0.13, 0.06, 0.07), accentGlow, [0.26, 0.78, 0.475], [0, 0, 0], false);
      // Hinges
      addMesh(group, new THREE.CylinderGeometry(0.04, 0.04, 0.18, 12), brushedAlloy, [-0.46, 0.82, 0.42], [0, 0, 0], cast);
      addMesh(group, new THREE.CylinderGeometry(0.04, 0.04, 0.18, 12), brushedAlloy, [-0.46, 0.26, 0.42], [0, 0, 0], cast);
      break;
    }
  }

  // Normalize scale and ground bottom-center at y = 0.04 (flush on turntable deck)
  const box = new THREE.Box3().setFromObject(group);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const maxDim = Math.max(size.x, size.y, size.z, 0.001);
  const targetSpan = 1.65;
  const scale = targetSpan / maxDim;
  group.scale.setScalar(scale);

  // Recompute after scaling to center horizontally and rest cleanly on y = 0.06
  group.updateMatrixWorld(true);
  const scaledBox = new THREE.Box3().setFromObject(group);
  const scaledCenter = new THREE.Vector3();
  scaledBox.getCenter(scaledCenter);
  group.position.set(-scaledCenter.x, 0.06 - scaledBox.min.y, -scaledCenter.z);

  return group;
}

export function SupplyNode3DViewer({ node, theme, unlocked }: SupplyNode3DViewerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const stageRootRef = useRef<THREE.Group | null>(null);
  const modelHolderRef = useRef<THREE.Group | null>(null);
  const ringMatRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const rimLightRef = useRef<THREE.DirectionalLight | null>(null);
  const renderNowRef = useRef<(() => void) | null>(null);
  const animProgressRef = useRef<number>(0);
  const isSoftRef = useRef<boolean>(false);
  const [webglReady, setWebglReady] = useState(true);

  const archetype = classifySupplyModelArchetype(node);
  const accentHex = unlocked ? 0x22c55e : (RARITY_HEX[node.rarity] ?? 0xa1a1aa);
  const latestModelPropsRef = useRef({ node, archetype, accentHex });
  latestModelPropsRef.current = { node, archetype, accentHex };

  // Initialize Three.js scene once per mount
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      const probeCanvas = document.createElement('canvas');
      const probeGl =
        probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
      if (!probeGl) {
        setWebglReady(false);
        return;
      }
      const isSoftwareGl = detectSoftwareWebGL(probeGl);
      isSoftRef.current = isSoftwareGl;

      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: false,
        powerPreference: isSoftwareGl ? 'low-power' : 'high-performance',
      });
      renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.08;
      renderer.shadowMap.enabled = !isSoftwareGl;
      if (!isSoftwareGl) {
        renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      }
    } catch {
      setWebglReady(false);
      return;
    }

    const width = Math.max(container.clientWidth, 280);
    const height = Math.max(container.clientHeight, 180);
    renderer.setSize(width, height);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const isLight = isLightTheme(theme);
    // Always use a sleek dark studio stage so metallic silhouettes & rarity accents pop on both themes
    scene.background = new THREE.Color(isLight ? 0x181922 : 0x0d0e13);

    // Studio IBL reflections via RoomEnvironment
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    scene.environmentIntensity = 1.15;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 40);
    camera.position.set(2.5, 1.55, 2.65);
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.enablePan = false;
    controls.minDistance = 1.8;
    controls.maxDistance = 5.0;
    controls.minPolarAngle = 0.35;
    controls.maxPolarAngle = Math.PI / 2 - 0.04;
    controls.target.set(0, 0.52, 0);
    controls.update();
    controlsRef.current = controls;

    // 3-point studio lighting
    const hemi = new THREE.HemisphereLight(0xd8e4ff, 0x1c1e28, 0.85);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff4e6, 2.35);
    keyLight.position.set(3.2, 5.0, 3.4);
    keyLight.castShadow = !isSoftRef.current;
    if (!isSoftRef.current) {
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.near = 1;
      keyLight.shadow.camera.far = 14;
      keyLight.shadow.bias = -0.0006;
    }
    scene.add(keyLight);

    const initialProps = latestModelPropsRef.current;
    const rimLight = new THREE.DirectionalLight(initialProps.accentHex, 1.4);
    rimLight.position.set(-3.0, 2.2, -3.2);
    scene.add(rimLight);
    rimLightRef.current = rimLight;

    // Beveled turntable pedestal + rarity halo ring + contact shadow
    const stageRoot = new THREE.Group();
    scene.add(stageRoot);
    stageRootRef.current = stageRoot;

    const pedestalMat = new THREE.MeshStandardMaterial({
      color: 0x20222b,
      metalness: 0.55,
      roughness: 0.38,
    });
    const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(1.18, 1.3, 0.1, 40), pedestalMat);
    pedestal.position.y = -0.02;
    pedestal.receiveShadow = true;
    stageRoot.add(pedestal);

    const ringMat = new THREE.MeshStandardMaterial({
      color: initialProps.accentHex,
      emissive: new THREE.Color(initialProps.accentHex),
      emissiveIntensity: 0.9,
      metalness: 0.35,
      roughness: 0.25,
    });
    ringMatRef.current = ringMat;
    const haloRing = new THREE.Mesh(new THREE.TorusGeometry(1.22, 0.018, 12, 64), ringMat);
    haloRing.rotation.x = Math.PI / 2;
    haloRing.position.y = 0.035;
    stageRoot.add(haloRing);

    const shadowTex = createContactShadowTexture();
    const shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(1.9, 1.9),
      new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        depthWrite: false,
        opacity: 0.72,
      })
    );
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = 0.036;
    stageRoot.add(shadowPlane);

    const modelHolder = new THREE.Group();
    stageRoot.add(modelHolder);
    modelHolderRef.current = modelHolder;

    // Attach initial model BEFORE the very first frame is drawn
    const initialModel = buildSupplyModel(
      initialProps.archetype,
      initialProps.node,
      initialProps.accentHex,
      isSoftRef.current
    );
    modelHolder.add(initialModel);
    animProgressRef.current = isSoftRef.current ? 1 : 0;

    // ResizeObserver for responsive container sizing
    const ro = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const w = Math.max(Math.round(entry.contentRect.width), 200);
      const h = Math.max(Math.round(entry.contentRect.height), 160);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(container);

    // Paced animation loop (fenceSync + 80ms delay on software WebGL, 60fps rAF on GPU)
    let stopped = false;
    let rafId = 0;
    let timerId = 0;
    let lastTime = performance.now();
    const gl = renderer.getContext();

    const afterDraw = (onReady: () => void) => {
      if (!isSoftRef.current) {
        rafId = requestAnimationFrame(onReady);
        return;
      }
      const gl2 = gl instanceof WebGL2RenderingContext ? gl : null;
      if (gl2) {
        const sync = gl2.fenceSync(gl2.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl2.flush();
        let tries = 0;
        const poll = () => {
          if (stopped) {
            if (sync) gl2.deleteSync(sync);
            return;
          }
          tries++;
          if (!sync || tries >= 4 || gl2.clientWaitSync(sync, 0, 0) !== gl2.TIMEOUT_EXPIRED) {
            if (sync) gl2.deleteSync(sync);
            timerId = window.setTimeout(onReady, 80);
          } else {
            timerId = window.setTimeout(poll, 16);
          }
        };
        poll();
      } else {
        gl.finish();
        timerId = window.setTimeout(onReady, 80);
      }
    };

    const renderNow = () => {
      if (stopped) return;
      controls.update();
      renderer.render(scene, camera);
    };
    renderNowRef.current = renderNow;

    const tick = () => {
      if (stopped) return;
      const now = performance.now();
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;

      // Smooth spring-in entrance animation when node changes
      if (animProgressRef.current < 1) {
        animProgressRef.current = Math.min(1, animProgressRef.current + dt * 2.2);
        const t = animProgressRef.current;
        const ease = 1 - Math.pow(1 - t, 3);
        modelHolder.scale.setScalar(0.55 + 0.45 * ease);
        modelHolder.position.y = (1 - ease) * 0.3;
        modelHolder.rotation.y = (1 - ease) * -1.2 + now * 0.00038;
      } else {
        modelHolder.scale.setScalar(1);
        modelHolder.position.y = Math.sin(now * 0.0018) * 0.022;
        modelHolder.rotation.y += dt * 0.48;
      }

      controls.update();
      renderer.render(scene, camera);
      afterDraw(tick);
    };

    tick();

    return () => {
      stopped = true;
      cancelAnimationFrame(rafId);
      clearTimeout(timerId);
      ro.disconnect();
      controls.dispose();
      disposeObject3D(stageRoot);
      envTarget.dispose();
      renderer.dispose();
      controlsRef.current = null;
      cameraRef.current = null;
      stageRootRef.current = null;
      modelHolderRef.current = null;
      ringMatRef.current = null;
      rimLightRef.current = null;
      renderNowRef.current = null;
    };
  }, [theme]);

  // Swap 3D model cleanly whenever node or unlock state changes
  useEffect(() => {
    const holder = modelHolderRef.current;
    if (!holder) return;

    // Dispose previous model children
    while (holder.children.length > 0) {
      const child = holder.children[0];
      holder.remove(child);
      disposeObject3D(child);
    }

    const built = buildSupplyModel(archetype, node, accentHex, isSoftRef.current);
    holder.add(built);

    if (ringMatRef.current) {
      ringMatRef.current.color.setHex(accentHex);
      ringMatRef.current.emissive.setHex(accentHex);
    }
    if (rimLightRef.current) {
      rimLightRef.current.color.setHex(accentHex);
    }

    // Trigger smooth entrance animation and draw immediately
    animProgressRef.current = isSoftRef.current ? 1 : 0;
    holder.scale.setScalar(isSoftRef.current ? 1 : 0.55);
    renderNowRef.current?.();
  }, [node, archetype, accentHex]);

  const handleResetView = () => {
    hapticTap('light');
    if (cameraRef.current && controlsRef.current) {
      cameraRef.current.position.set(2.5, 1.55, 2.65);
      controlsRef.current.target.set(0, 0.52, 0);
      controlsRef.current.update();
    }
  };

  if (!webglReady) {
    return null;
  }

  return (
    <div className="relative rounded-2xl border border-[var(--border)] overflow-hidden bg-[var(--icon-bg)]">
      <div
        ref={containerRef}
        className="w-full h-[196px] touch-none cursor-grab active:cursor-grabbing"
        aria-label={`Интерактивная 3D-модель: ${node.nameRu}`}
      />

      {/* Crisp solid overlay badges — intentionally no backdrop-blur over WebGL canvas */}
      <div className="pointer-events-none absolute top-2.5 left-2.5 flex items-center gap-1.5">
        <span className="px-2 py-0.5 rounded-lg bg-[var(--bg)]/90 border border-[var(--border)] text-[10px] font-medium text-[var(--ink-secondary)]">
          {ARCHETYPE_LABEL_RU[archetype]}
        </span>
      </div>

      <button
        type="button"
        onClick={handleResetView}
        aria-label="Сбросить ракурс 3D-модели"
        className="absolute top-2.5 right-2.5 h-7 px-2 rounded-lg bg-[var(--bg)]/90 border border-[var(--border)] text-[11px] font-medium text-[var(--ink-secondary)] hover:text-[var(--ink)] hover:border-[var(--accent)] flex items-center gap-1 transition-colors"
      >
        <RotateCcw className="w-3 h-3" />
        Ракурс
      </button>

      <div className="pointer-events-none absolute bottom-2 left-2.5 right-2.5 flex items-center justify-between text-[10px] text-[var(--ink-muted)]">
        <span className="px-2 py-0.5 rounded-md bg-[var(--bg)]/85 border border-[var(--border)]">
          Вращайте пальцем · масштаб щипком
        </span>
        {unlocked && (
          <span className="px-2 py-0.5 rounded-md bg-[var(--success)]/20 border border-[var(--success)]/45 text-[var(--success)] font-semibold">
            Изучено
          </span>
        )}
      </div>
    </div>
  );
}
