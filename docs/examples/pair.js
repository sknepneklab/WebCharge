const liquid = (label, set) => ({ label, set: { 'view.graph': 'law', ...set } });

export default {
  id: 'pair',
  label: 'Bjerrum length',
  scene: { system: { kind: 'pair', radius: 0.3, cell: 4 }, view: { graph: 'law' } },
  guide: {
    intro: 'Two opposite charges pull at each other. Heat kicks them about. Which of the two wins? One length gives the answer.',
    controls: ['solvent', 'temperature', 'valence'],
    sections: [
      {
        title: 'The length',
        body: [
          'The energy of two charges falls as 1/<i>r</i>. The energy of heat is <i>kT</i>, where <i>T</i> is the temperature. At one distance the two are equal. This is the <b>Bjerrum length</b> ℓ<sub>B</sub>.',
          'Look at the graph. The blue line is the energy in units of <i>kT</i>. It crosses 1 at 0.716 nm. This is for water at 25 °C.',
        ],
        equation: 'energy / <i>kT</i> = ℓ<sub>B</sub> / <i>r</i><br>ℓ<sub>B</sub> = <i>e</i>² / (4πε<sub>0</sub>ε<i>kT</i>)',
        more: ['Closer than ℓ<sub>B</sub>, two charges feel each other strongly. Farther away, heat wins.'],
      },
      {
        title: 'Look at the pictures',
        body: [
          'A negative charge sits in the middle of a ball with a radius of 4 nm. The red ones are 36 possible partners. They do not feel each other, so this is the same experiment 36 times. The orange ring is the Bjerrum length.',
          'In <b>water</b> only 2% of the partners are inside the ring. They do come close, but they do not stay. In <b>ethanol</b> the ring is larger, 2.31 nm, and half of the partners are inside. In <b>oil</b> ℓ<sub>B</sub> is 28 nm, larger than the whole ball, and all partners stick.',
        ],
        tries: [liquid('Water', { 'medium.solvent': 'water', 'medium.temperature': 25, 'ions.valence': 1 }), liquid('Ethanol', { 'medium.solvent': 'ethanol', 'ions.valence': 1 }), liquid('Oil', { 'medium.solvent': 'oil', 'ions.valence': 1 })],
        after: ['This is why salt dissolves in water and not in oil. When the two touch, at 0.3 nm, their energy is 2.4 <i>kT</i> in water, 7.7 <i>kT</i> in ethanol and 93 <i>kT</i> in oil.'],
      },
      {
        title: 'Two charges in place of one',
        body: ['Take both charges twice as large, as for calcium and sulphate. The energy has their product in it, so it is <b>four</b> times as large. Even in water, half of the partners are now inside the ring. Remember this. Most of what follows on this page comes from ions with two or three charges.'],
        tries: [liquid('Charge 2, in water', { 'medium.solvent': 'water', 'medium.temperature': 25, 'ions.valence': 2 })],
      },
      {
        title: 'A surprise: hot water',
        body: [
          'Warm the water. More heat, so the pull should matter less, and ℓ<sub>B</sub> should fall. That is the dashed line. But the blue line goes <b>up</b>: from 0.697 nm at 0 °C to 0.804 nm at 100 °C.',
          'The reason is the water. Its molecules turn towards a charge and hide most of it. This is the number ε in the equation. In hot water they are less ordered, and hide less of it. From 0 °C to 100 °C, ε falls from 88 to 56.',
        ],
        tries: [{ label: 'Water at 0 °C', set: { 'view.graph': 'water', 'medium.solvent': 'water', 'medium.temperature': 0, 'ions.valence': 1 } }, { label: 'Water at 100 °C', set: { 'view.graph': 'water', 'medium.solvent': 'water', 'medium.temperature': 100, 'ions.valence': 1 } }],
      },
    ],
    references: ['bjerrum1926', 'malmberg1956'],
  },
};
