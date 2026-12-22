import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import type { SupplyNode } from '../types';
import {
  SUPPLY_BRANCHES,
  buildBranchGraphLayout,
  calculateUnlockPath,
  classifySupplyModelArchetype,
  getAncestors,
  getDescendants,
} from './supplyTree';

const rawSupply = JSON.parse(
  fs.readFileSync(path.resolve(process.cwd(), 'src/data/supply-tree.json'), 'utf8')
) as { nodes: SupplyNode[] };

const ALL_NODES = rawSupply.nodes;
const BY_ID: Record<string, SupplyNode> = Object.fromEntries(
  ALL_NODES.map((n) => [n.id, n])
);

test('supply-tree.json loads all 173 nodes with valid internal prerequisites and 0 cross-branch edges', () => {
  assert.equal(ALL_NODES.length, 173);
  for (const n of ALL_NODES) {
    assert.ok(n.id.length > 0);
    assert.ok(n.nameRu.length > 0);
    assert.ok(n.iconId.length > 0);
    for (const req of n.requires) {
      assert.ok(BY_ID[req], `Missing prerequisite ${req} for ${n.id}`);
      assert.equal(
        BY_ID[req].branchId,
        n.branchId,
        `Cross-branch edge ${req} (${BY_ID[req].branchId}) -> ${n.id} (${n.branchId})`
      );
    }
  }
});

test('getAncestors and calculateUnlockPath compute accurate multi-step research cost', () => {
  // Buletti Soltempra chain: fukurou_tensa -> royal_e -> longhorn_wild -> buletti_soltempra
  const ancestors = getAncestors('buletti_soltempra', BY_ID);
  assert.deepEqual(ancestors, ['fukurou_tensa', 'royal_e', 'longhorn_wild']);

  const fullPath = calculateUnlockPath('buletti_soltempra', BY_ID, new Set());
  assert.equal(fullPath.pathNodeIds.length, 4);
  assert.equal(fullPath.missingNodeIds.length, 4);
  const expectedSum =
    BY_ID['fukurou_tensa'].researchCost +
    BY_ID['royal_e'].researchCost +
    BY_ID['longhorn_wild'].researchCost +
    BY_ID['buletti_soltempra'].researchCost;
  assert.equal(fullPath.totalResearchCost, expectedSum);
  assert.equal(fullPath.maxRequiredTier, 3);

  // If first two nodes are already unlocked, cost drops accordingly
  const partialPath = calculateUnlockPath(
    'buletti_soltempra',
    BY_ID,
    new Set(['fukurou_tensa', 'royal_e'])
  );
  assert.equal(partialPath.alreadyUnlockedCount, 2);
  assert.deepEqual(partialPath.missingNodeIds, ['longhorn_wild', 'buletti_soltempra']);
  assert.equal(
    partialPath.totalResearchCost,
    BY_ID['longhorn_wild'].researchCost + BY_ID['buletti_soltempra'].researchCost
  );
});

test('getAncestors and getDescendants are safe against synthetic cycles', () => {
  const cyclic: Record<string, SupplyNode> = {
    a: {
      ...ALL_NODES[0],
      id: 'a',
      requires: ['b'],
      children: ['b'],
    },
    b: {
      ...ALL_NODES[0],
      id: 'b',
      requires: ['a'],
      children: ['a'],
    },
  };
  assert.deepEqual(getAncestors('a', cyclic), ['b']);
  assert.deepEqual(getDescendants('a', cyclic), ['b']);
});

test('buildBranchGraphLayout produces zero overlapping node boxes across all 8 branches', () => {
  for (const branch of SUPPLY_BRANCHES) {
    const branchNodes = ALL_NODES.filter((n) => n.branchId === branch.id);
    assert.ok(branchNodes.length > 0, `Branch ${branch.id} should not be empty`);

    const layout = buildBranchGraphLayout(branchNodes);
    assert.equal(layout.nodes.length, branchNodes.length);
    assert.ok(layout.width > 0 && layout.height > 0);

    // Check every pair of nodes for bounding-box overlap
    for (let i = 0; i < layout.nodes.length; i++) {
      const a = layout.nodes[i];
      for (let j = i + 1; j < layout.nodes.length; j++) {
        const b = layout.nodes[j];
        const overlapsX = a.x < b.x + b.width && a.x + a.width > b.x;
        const overlapsY = a.y < b.y + b.height && a.y + a.height > b.y;
        assert.equal(
          overlapsX && overlapsY,
          false,
          `Overlap in branch ${branch.id} between ${a.node.id} (${a.x},${a.y}) and ${b.node.id} (${b.x},${b.y})`
        );
      }
    }
  }
});

test('classifySupplyModelArchetype maps representative nodes to accurate 3D archetypes', () => {
  assert.equal(classifySupplyModelArchetype(BY_ID['srreaper_m1']), 'weapon');
  assert.equal(classifySupplyModelArchetype(BY_ID['buletti_soltempra']), 'vehicle');
  assert.equal(classifySupplyModelArchetype(BY_ID['car_turbocharger_1']), 'car-part');
  assert.equal(classifySupplyModelArchetype(BY_ID['vest4_m1']), 'armor');
  assert.equal(classifySupplyModelArchetype(BY_ID['backpack_4']), 'bag');
  assert.equal(classifySupplyModelArchetype(BY_ID['home_2']), 'building');
  assert.equal(classifySupplyModelArchetype(BY_ID['defense_module_3']), 'security');
  assert.equal(classifySupplyModelArchetype(BY_ID['meth_lab_1']), 'lab');
  assert.equal(classifySupplyModelArchetype(BY_ID['usb_1_cumulative']), 'breach');
  assert.equal(classifySupplyModelArchetype(BY_ID['plot_sale_3']), 'document');
  assert.equal(classifySupplyModelArchetype(BY_ID['cargo_workbench_1']), 'storage');
});
