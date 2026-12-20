import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

interface RawItem {
  id: string;
  nameRu: string;
  categoryRu: string;
  rarity: string;
  fenceMin: number | null;
  fenceMax: number | null;
  buyPrice: number | null;
  descriptionRu?: string;
}

interface RawWeapon {
  id: string;
  nameRu: string;
  rarity: string;
  fenceMin: number | null;
  fenceMax: number | null;
}

const raw = JSON.parse(fs.readFileSync('src/data/robrun-data.json', 'utf8')) as {
  items: RawItem[];
  weapons: RawWeapon[];
};
const itemsById = new Map(raw.items.map((i) => [i.id, i]));
const weaponsById = new Map(raw.weapons.map((w) => [w.id, w]));

test('grenade_launcher_shell_1 has corrected Wiki fence price 200 000 – 300 000 $', () => {
  const shell = itemsById.get('grenade_launcher_shell_1');
  assert.ok(shell);
  assert.equal(shell.fenceMin, 200000);
  assert.equal(shell.fenceMax, 300000);
});

test('all 32 previously-null audited items now have exact Wiki fenceMin / fenceMax and rarity', () => {
  const expected: [string, number, number][] = [
    ['tag12_m1', 44000, 66000],
    ['weapon_tag12_mk2', 44000, 66000],
    ['weapon_tag12_mk3', 44000, 66000],
    ['weapon_trinket_9', 3970, 5955],
    ['bolt_cutter_1', 8000, 12000],
    ['idcard_key_1', 7200, 10800],
    ['car_parts_parts_8', 29760, 44640],
    ['car_parts_parts_1', 17076, 25614],
    ['car_parts_parts_5', 5360, 8040],
    ['car_parts_parts_7', 4960, 7440],
    ['car_parts_parts_3', 4750, 7125],
    ['car_parts_parts_2', 330, 495],
    ['car_parts_parts_6', 280, 420],
    ['car_parts_parts_4', 246, 369],
    ['package', 240, 360],
    ['figurine', 80, 120],
    ['wallet', 40, 60],
    ['cargo_exchange_workbench_additional_slot', 160000, 240000],
    ['lab_quality_3', 120000, 180000],
    ['cargo_open_workbench_slot_1', 100000, 150000],
    ['lab_speed_2', 100000, 150000],
    ['lab_quality_2', 48000, 72000],
    ['lab_speed_1', 40000, 60000],
    ['cargo_open_workbench_plasma_cutter_1', 33200, 49800],
    ['cargo_open_workbench_circular_saw_1', 16400, 24600],
    ['table_cargo_production_workbench_1', 16000, 24000],
    ['table_cargo_production_workbench_3', 280000, 420000],
    ['item_cargo_production_workbench_upgrade_engine_1', 8000, 12000],
    ['cargo_open_workbench_lab_table_1', 6000, 9000],
    ['cargo_open_workbench_toolbox_1', 6000, 9000],
    ['lab_slot_1', 6000, 9000],
    ['skill_cargo_open_workbench_0', 6000, 9000],
    ['watchtower_1', 4000, 6000],
  ];

  for (const [id, min, max] of expected) {
    const item = itemsById.get(id);
    assert.ok(item, `missing item ${id}`);
    assert.equal(item.fenceMin, min, `${id} fenceMin`);
    assert.equal(item.fenceMax, max, `${id} fenceMax`);
    assert.ok(item.rarity.length > 0, `${id} should have non-empty rarity`);
  }

  // Weapons table must stay in sync for TAG-12K Mk1/Mk2/Mk3
  for (const wid of ['tag12_m1', 'weapon_tag12_mk2', 'weapon_tag12_mk3']) {
    const w = weaponsById.get(wid);
    assert.ok(w, `missing weapon ${wid}`);
    assert.equal(w.fenceMin, 44000);
    assert.equal(w.fenceMax, 66000);
  }
});

test('notable newly imported Wiki items exist with accurate prices', () => {
  const expectedNew: [string, number, number][] = [
    ['lottery_ticket_jackpot_1', 1000000, 1500000],
    ['lottery_ticket_high_1', 250000, 375000],
    ['settlement_sale_2', 800000, 1200000],
    ['settlement_sale_3', 2400000, 3600000],
    ['defense_module_3', 100000, 150000],
    ['defense_module_4', 400000, 600000],
    ['barbed_wire_1', 20000, 30000],
    ['barbed_wire_electric_1', 40000, 60000],
    ['backpack_4', 16000, 24000],
    ['doll_4', 15000, 22500],
  ];

  for (const [id, min, max] of expectedNew) {
    const item = itemsById.get(id);
    assert.ok(item, `missing new item ${id}`);
    assert.equal(item.fenceMin, min, `${id} fenceMin`);
    assert.equal(item.fenceMax, max, `${id} fenceMax`);
  }
});

test('no unresolved format placeholders like {0} remain in item descriptions or names, and IDs are unique', () => {
  assert.equal(itemsById.size, raw.items.length, 'duplicate item IDs detected');
  for (const item of raw.items) {
    assert.equal(/\{\d+\}/.test(item.nameRu), false, `placeholder in nameRu for ${item.id}`);
    assert.equal(
      /\{\d+\}/.test(item.descriptionRu ?? ''),
      false,
      `placeholder in descriptionRu for ${item.id}`
    );
  }
  const cam = itemsById.get('action_camera_1_cumulative');
  assert.ok(cam?.descriptionRu?.includes('При нужном уровне известности'));
});
