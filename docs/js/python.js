// The system as plain numbers that do not depend on how this page calculates, for docs/assets/charges.py.

export function numbersForPython({ plan, setup, scene, status, averages, profile, places, cloud }) {
  if (!setup) throw new Error('There are no ions in this picture. Give the shapes a fixed charge.');
  const { kind } = plan;
  return {
    format: 'webcharge-python', kind, bjerrum_length: plan.l, ion_size: setup.size, alone: !!setup.alone, ions: plan.ions, charge: setup.charge ?? 0, radius: setup.radius ?? 0, cell: kind === 'plates' && scene.system.free ? status.distance : setup.cell ?? 0, length: plan.length ?? 0,
    gap: kind === 'rods' ? status.distance : 0, beads: setup.beads ?? 0, bond: setup.bond ?? 0, spring: setup.spring ?? 0, shapes: kind === 'drawn' ? scene.shapes : [], box: kind === 'drawn' ? plan.cell : 0,
    places, energy: status.energy, averages, profile: profile && { edges: [...profile.edges], ions: [...profile.counts], pb: profile.cloud ? [...profile.cloud] : [], samples: profile.samples }, pb_pressure: cloud?.pressure ?? null, pb_force: cloud?.across ?? null,
  };
}
