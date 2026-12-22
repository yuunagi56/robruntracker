import rawSupply from './supply-tree.json';
import type { SupplyBranchId, SupplyNode } from '../types';
import { buildSupplyLookupByItemId } from '../utils/supplyTree';

export const SUPPLY_META = (rawSupply as {
  meta: { gameVersion: string; source: string; totalNodes: number };
}).meta;

export const SUPPLY_NODES: SupplyNode[] = (rawSupply as { nodes: SupplyNode[] }).nodes;

export const SUPPLY_NODE_IDS: string[] = SUPPLY_NODES.map((n) => n.id);

export const SUPPLY_NODES_BY_ID: Record<string, SupplyNode> = Object.fromEntries(
  SUPPLY_NODES.map((n) => [n.id, n])
);

export const SUPPLY_BY_ITEM_ID: Record<string, SupplyNode> =
  buildSupplyLookupByItemId(SUPPLY_NODES);

export const SUPPLY_NODES_BY_BRANCH: Record<SupplyBranchId, SupplyNode[]> = {
  weapons: [],
  gear: [],
  gadgets: [],
  vehicles: [],
  buildings: [],
  furniture: [],
  production: [],
  documents: [],
};

for (const node of SUPPLY_NODES) {
  SUPPLY_NODES_BY_BRANCH[node.branchId].push(node);
}
