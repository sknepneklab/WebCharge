const two = (left, right) => [{ points: [-2, 0], radius: 1, value: left }, { points: [2, -1, 2, 1], radius: 0.6, value: right }];
const put = (label, shapes, more = {}) => ({ label, set: { 'system.hold': 'charge', 'ions.valence': 1, 'ions.salt': 0, shapes, ...more } });

export default {
  id: 'free',
  label: 'Free exploration',
  scene: { system: { kind: 'drawn', cell: 10, amount: 120 }, shapes: two(-0.5, -0.5), view: { field: true, graph: 'none' } },
  guide: {
    intro: 'Draw your own charged shapes. The page solves the Poisson–Boltzmann equation around them, and puts in single ions next to it.',
    controls: ['valence', 'salt'],
    sections: [
      {
        title: 'Draw',
        body: ['The tools are at the right edge of the pictures.'],
        list: ['<b>Draw</b> (key D): press and drag. A click makes a round shape.', '<b>Move</b> (key M): take a shape and put it somewhere else.', '<b>Charge</b> (key C): give a shape the charge that is set in the panel <b>System</b>.', '<b>Erase</b> (key E): take a shape away.'],
        after: ['You see everything from above. The shapes go on without end towards you and away from you, so a round one is a long rod. The colour is the potential, and the arrows are the forces that the shapes feel. Both belong to the cloud, so they are in the left picture.'],
      },
      {
        title: 'Some things to try',
        body: ['Bring two shapes with the same charge close together. In the cloud they always push. Change <i>z</i> to 3, and look at the right picture: the ions sit much closer to the shapes. (The page does not measure the force of single ions on drawn shapes. For two rods it does, in example 9.) Put a small shape inside a large ring. Add salt and see how the colours retreat to the shapes.'],
        tries: [
          put('Two shapes', two(-0.5, -0.5)),
          put('Opposite charges', two(-0.5, 0.5)),
          put('With salt', two(-0.5, -0.5), { 'ions.salt': 0.1 }),
          put('A ring', [{ points: Array.from({ length: 21 }, (_, i) => [2.8 * Math.cos((Math.PI * (i - 10)) / 12), 2.8 * Math.sin((Math.PI * (i - 10)) / 12)]).flat(), radius: 0.4, value: -0.5 }, { points: [0, 0], radius: 0.6, value: -0.8 }]),
        ],
      },
      {
        title: 'Charge or potential',
        body: ['In the panel <b>System</b> you can give each shape a potential in place of a charge, as for a metal that is joined to a battery. Then the shape takes as much charge as it needs. The page shows only the cloud for this. Single ions would need charges that move inside the metal, and this page does not have them.'],
        tries: [{ label: 'Two metals', set: { 'system.hold': 'potential', 'ions.salt': 0.1, 'ions.valence': 1, shapes: two(-2, 2) } }],
      },
      {
        title: 'All the other systems',
        body: ['In the panel <b>System</b> you can also choose one of the nine other systems, and change every number in them.'],
      },
    ],
    references: ['levin2002'],
  },
};
