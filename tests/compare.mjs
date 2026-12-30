// Runs a system with the engine of the page and writes it to a file, for tests/compare.py to do the same with NumPy.
//
//   node tests/compare.mjs folder group

import { mkdirSync, writeFileSync } from 'node:fs';
import { numbersForPython } from '../docs/js/python.js';
import { ranOf } from './common.mjs';

const kind = (name, set = {}) => ({ 'system.kind': name, ...set });
const SHAPES = [{ points: [-2, 0], radius: 1, value: -0.5 }, { points: [2, -1, 2, 1], radius: 0.6, value: -0.4 }];
// [settings, sweeps on the page, sweeps with NumPy]
export const GROUPS = {
  pair: [kind('pair'), 40000, 4000],
  salt: [kind('salt', { 'system.amount': 72 }), 20000, 300],
  salt_2: [kind('salt', { 'system.amount': 48, 'ions.kind': '2:2' }), 20000, 500],
  wall: [kind('wall', { 'system.amount': 36 }), 40000, 1500],
  wall_3: [kind('wall', { 'system.amount': 60, 'ions.valence': 3 }), 40000, 3000],
  wall_salt: [kind('wall', { 'system.amount': 24, 'ions.salt': 0.1, 'system.cell': 4 }), 20000, 700],
  wall_alone: [kind('wall', { 'system.amount': 36, 'ions.alone': true }), 40000, 1500],
  plates: [kind('plates', { 'system.amount': 48, 'system.distance': 1 }), 40000, 1200],
  plates_2: [kind('plates', { 'system.amount': 48, 'system.distance': 0.6, 'ions.valence': 2 }), 40000, 3000],
  rod: [kind('rod', { 'system.amount': 36 }), 40000, 3000],
  rod_2: [kind('rod', { 'system.amount': 48, 'ions.valence': 2, 'system.cell': 30 }), 40000, 4000],
  sphere: [kind('sphere', { 'system.charge': 36, 'system.radius': 1.5 }), 40000, 3000],
  sphere_salt: [kind('sphere', { 'system.charge': 30, 'system.cell': 5, 'ions.valence': 3, 'ions.kind': '3:1', 'ions.salt': 0.03 }), 40000, 3000],
  chain: [kind('chain', { 'system.beads': 12, 'system.cell': 4 }), 60000, 5000],
  rods: [kind('rods', { 'system.amount': 48, 'system.distance': 2.6 }), 40000, 1500],
  rods_3: [kind('rods', { 'system.amount': 72, 'system.distance': 2.4, 'ions.valence': 3 }), 40000, 4000],
  drawn: [{ 'system.amount': 48, shapes: SHAPES }, 20000, 60],
};

const [, , folder, name] = process.argv, [set, sweeps, script] = GROUPS[name], system = ranOf(set, sweeps), { sim, plan, scene, status, cloud } = system;
mkdirSync(folder, { recursive: true });
writeFileSync(`${folder}/${name}.json`, JSON.stringify({ ...numbersForPython({ plan, setup: plan.setup, scene, status, averages: status.averages, profile: system.profile(), places: [...sim.places()], cloud }), script_sweeps: script }));
