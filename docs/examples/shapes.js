const plane = { 'system.kind': 'wall', 'system.sigma': 0.94, 'system.amount': 120 };
const rod = { 'system.kind': 'rod', 'system.radius': 1, 'system.spacing': 0.17, 'system.amount': 60 };
const ball = { 'system.kind': 'sphere', 'system.radius': 1, 'system.charge': 12 };
const room = (shape) => (shape === plane ? 0 : 1);
const show = (label, shape, size, alone, graph) => ({ label, set: { ...shape, 'system.cell': size + room(shape), 'ions.valence': 1, 'ions.salt': 0, 'ions.alone': alone, 'view.near': 'nanometre', 'view.graph': graph } });
const count = (label, shape, size) => show(label, shape, size, true, 'cost');

export default {
  id: 'shapes',
  label: 'Plane, rod, sphere',
  scene: { system: { kind: 'rod', radius: 1, cell: 10, amount: 60 }, ions: { alone: true }, view: { graph: 'cost', near: 'nanometre' } },
  guide: {
    intro: 'Something charged floats in a cell, together with its own ions. Make the cell larger and larger. Do the ions stay, or do they get away? It depends only on the <b>shape</b>, and one short count explains all three cases.',
    controls: ['cell'],
    sections: [
      {
        title: 'One ion wants two things',
        body: [
          'Take a single ion. It can stay at the surface, where its <b>energy</b> is low. Or it can go away, where there is more <b>room</b>. More room means more entropy.',
          'So count both for an ion that goes to the distance <i>r</i>. What does it pay in energy? What does it win in entropy? The entropy is the logarithm of the room that it can find there.',
        ],
      },
      {
        title: 'The count',
        list: [
          '<b>Plane.</b> The pull is the same at any distance, so the energy grows like <i>r</i>. The room grows like <i>r</i>, so the entropy grows like ln <i>r</i>. The energy grows faster. <b>The ion stays.</b>',
          '<b>Sphere.</b> The pull dies out as 1/<i>r</i>², so the energy has an upper limit. The room grows like <i>r</i>³, so the entropy grows like 3 ln <i>r</i>, without limit. <b>The ion leaves.</b>',
          '<b>Rod.</b> The pull falls as 1/<i>r</i>, so the energy grows like ln <i>r</i>. The room grows like <i>r</i>², so the entropy grows like 2 ln <i>r</i>. <b>Both are logarithms.</b> Neither wins by itself. The numbers in front of them decide.',
        ],
        after: ['Now look at the graph. It shows energy minus entropy for each shape. Where a line goes up, the ion is held back. Where it goes down, the ion gets away. The plane goes up more and more steeply. The sphere goes up at first, turns around and falls. The rod is a straight line. Its slope can be up or down.'],
      },
      {
        title: 'For a rod',
        body: ['Let the rod have one charge for each length <i>b</i>. Then the two logarithms are:'],
        equation: 'energy = 2ξ ln(<i>r</i>/<i>a</i>), with ξ = <i>z</i>ℓ<sub>B</sub>/<i>b</i><br>entropy = 2 ln(<i>r</i>/<i>a</i>)<br><b>energy − <i>T</i> × entropy = 2(ξ − 1) ln(<i>r</i>/<i>a</i>)</b>',
        more: ['Everything is in the sign of ξ − 1. For ξ above 1 the line goes up and the ion stays. For ξ below 1 it goes down and the ion leaves. There is nothing in between. Energies are in units of <i>kT</i>, and <i>a</i> is the radius of the rod.'],
      },
      {
        title: 'See it',
        body: [
          'In the pictures the ions do not feel each other for now. So each of them is the single ion of the count. Red ions are within 1 nm of the surface. Press the buttons in pairs, first a small cell and then a large one, and look at the percentage in the titles.',
          'The <b>strong rod</b> has ξ = 4.2: 99% are close, in both cells. The <b>weak rod</b> has ξ = 0.48: 10% are close in the small cell and 3% in the large one. The <b>sphere</b>: 46%, and then 7%. The <b>plane</b>: nearly all, in both.',
        ],
        tries: [
          count('Strong rod, 9 nm', rod, 9), count('Strong rod, 30 nm', rod, 30),
          count('Weak rod, 9 nm', { ...rod, 'system.spacing': 1.5 }, 9), count('Weak rod, 30 nm', { ...rod, 'system.spacing': 1.5 }, 30),
          count('Sphere, 9 nm', ball, 9), count('Sphere, 30 nm', ball, 30),
          count('Plane, 9 nm', plane, 9), count('Plane, 30 nm', plane, 30),
        ],
      },
      {
        title: 'Now with all forces',
        body: [
          'Let the ions push each other again. Those that are close hide a part of the charge, and the others are held less. The numbers change, but the three answers stay.',
          'The graph shows cells of up to 250 nm, all with the same charge for each nm². The lines are the cloud and the points are the ions. The plane becomes flat at 81%. The sphere goes to 0. The rod goes down very slowly, and it does not go to 0. Where it ends is the subject of the next example.',
        ],
        tries: [show('Plane', plane, 9, false, 'freedom'), show('Rod', rod, 9, false, 'freedom'), show('Sphere', ball, 9, false, 'freedom')],
      },
    ],
    references: ['manning1969', 'naji2005', 'najinetz2005'],
  },
};
