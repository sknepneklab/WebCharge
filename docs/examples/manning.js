const dna = (label, valence, cell = 10) => ({ label, set: { 'ions.valence': valence, 'system.spacing': 0.17, 'system.cell': cell, 'view.graph': 'inside', 'view.near': 'manning' } });

export default {
  id: 'manning',
  label: 'Manning condensation',
  scene: { system: { kind: 'rod', radius: 1, cell: 10, amount: 60 }, view: { graph: 'inside', near: 'manning' } },
  guide: {
    intro: 'DNA is a thin rod with two charges for each 0.34 nm. That is too much. Its own ions fall back onto it, until the rest is just bearable. How many fall back does not depend on the details.',
    controls: ['valence', 'cell', 'right'],
    sections: [
      {
        title: 'Step 1: one ion at a rod',
        body: ['The last example had this count. An ion that goes away pays energy, 2ξ ln <i>r</i>, and it wins entropy, 2 ln <i>r</i>. Here ξ = <i>z</i>ℓ<sub>B</sub>/<i>b</i>, and <i>b</i> is the length of rod for each charge. If ξ is <b>above 1</b>, energy wins and the ion cannot get away.', 'For DNA <i>b</i> = 0.17 nm, so ξ = 4.2 already for ions with one charge.'],
      },
      {
        title: 'Step 2: how many stay',
        body: ['Every ion that stays hides a part of the charge. If a part <i>f</i> of the charge is hidden, the next ion feels a weaker rod, with (1 − <i>f</i>)ξ in place of ξ. This goes on until the rod that is left has the value 1. Then the next ion is free.'],
        equation: '(1 − <i>f</i>) ξ = 1<br><b><i>f</i> = 1 − 1/ξ</b>',
        more: ['This is the <b>condensation</b> of Manning. For DNA it gives 76% with <i>z</i> = 1, 88% with <i>z</i> = 2 and 92% with <i>z</i> = 3. The radius of the rod does not matter.'],
        tries: [dna('z = 1', 1), dna('z = 2', 2), dna('z = 3', 3)],
      },
      {
        title: 'Step 3: count them',
        body: [
          'Which ions are condensed? They are not glued to the rod, and nature does not draw a border. So one needs a rule. Look at the graph, with the distance on a logarithmic scale. The curve rises steeply at the rod, becomes flatter, and gets steeper again at the end of the cell. The border is where it is <b>flattest</b>.',
          'This rule is a good one. In the cloud, the part inside this border is exactly 1 − 1/ξ, for any size of the cell. It is the dashed line in the graph and the orange circle in the pictures. Ions inside are red.',
          'The ions themselves do a little more: 78% are inside the same border with <i>z</i> = 1, 93% with <i>z</i> = 2 and 99% with <i>z</i> = 3. They avoid each other, and so more of them have a place.',
        ],
      },
      {
        title: 'Step 4: a rod below the threshold',
        body: ['Take a rod with fewer charges, one for each 1.5 nm. Now ξ is 0.48. No ion has to stay, the curve has no flat part, and there is no border. The ions fill the cell.'],
        tries: [{ label: 'Weak rod', set: { 'system.spacing': 1.5, 'ions.valence': 1, 'system.cell': 10 } }, dna('DNA', 1)],
      },
      {
        title: 'Step 5: a very large cell',
        body: [
          'The count is for a single rod in endless water. How close is our cell to that? The part inside the border is right in any cell. But the border itself moves: it is at 4.1 nm for a cell of 10 nm, and at 44 nm for a cell of 1000 nm. So the condensed ions are not all close to the rod.',
          'Count only those within 1 nm of the surface. There are 59% in the cell of 10 nm, 54% in the cell of 1000 nm, and 53% in the limit. A cell that is a hundred times larger changes little, because everything here goes with the <b>logarithm</b> of the size. Real solutions are never at the limit.',
        ],
        tries: [dna('Cell of 10 nm', 1), dna('Cell of 30 nm', 1, 30), dna('Cell of 100 nm', 1, 100)],
      },
      {
        title: 'You may know this count',
        body: ['Energy and entropy are both logarithms, so one number decides. The same count is behind the transition of <b>Kosterlitz and Thouless</b>, where a pair of defects comes apart in a film. There the energy of a defect is a logarithm because it is a point in a plane. A long rod, seen from its end, is a point in a plane too. See <a href="https://sknepneklab.github.io/WebDefects/" target="_blank" rel="noopener">Defect Explorer</a>, example “Kosterlitz and Thouless”.'],
      },
      {
        title: 'Real DNA',
        body: ['Real DNA is not a smooth rod. Its charges are single phosphate groups on two strands, ions go into its grooves, and water close to it is not the same as water far away. The smooth rod explains why ions stay, and roughly how many. It does not say where on the DNA they are.'],
      },
    ],
    references: ['manning1969', 'fuoss1951', 'alfrey1951', 'deserno2000', 'najinetz2005', 'kosterlitz1973'],
  },
};
