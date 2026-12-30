const salt = (label, kind, amount, graph = 'cloud') => ({ label, set: { 'ions.kind': kind, 'ions.salt': amount, 'view.graph': graph } });

export default {
  id: 'salt',
  label: 'Screening',
  scene: { system: { kind: 'salt', amount: 192 }, ions: { salt: 0.1 }, view: { graph: 'cloud', right: 'average' } },
  guide: {
    intro: 'In a salt solution, every ion is surrounded by a cloud with the opposite charge. From far away one sees the ion and its cloud together, and that is nothing.',
    controls: ['salt', 'right'],
    sections: [
      {
        title: 'Sit on one ion',
        body: [
          'Both pictures move with one positive ion, the red ball in the middle. The right one is put together from many moments and from many ions. It is a thin slice, so that you can see what is close to the middle.',
          'Near the middle there is more blue than red. The difference is small, but it is always there. Look at it in numbers: very close to the ion, negative ions are more frequent than on average, and positive ones are rare.',
        ],
        tries: [salt('Who is near?', '1:1', 0.1, 'neighbours'), { label: 'One moment', set: { 'view.right': 'ions' } }, { label: 'Many moments', set: { 'view.right': 'average' } }],
        after: ['With the tool <b>Choose an ion</b> (key I) you can sit on another one.'],
      },
      {
        title: 'How far the charge can be felt',
        body: [
          'Draw a ball around the ion and add up all the charge in it. The graph shows the result. At first it is the charge of the ion. In a larger ball there is more of the cloud, and in the end nothing is left. The cloud has exactly the opposite charge.',
          'The <b>Debye length</b> λ<sub>D</sub> says how thick the cloud is. It is the orange ring. For 0.1 mol/l it is 0.96 nm. Half of the charge is hidden at about 1.7 nm.',
        ],
        equation: 'λ<sub>D</sub> = 1 / √(8πℓ<sub>B</sub><i>c</i>)',
        more: ['Here <i>c</i> is the number of pairs of ions in each nm³, for a salt with charges +1 and −1. A hundred times more salt makes the cloud ten times thinner: 3.0 nm for 0.01 mol/l, and 0.30 nm for 1 mol/l.'],
        tries: [salt('0.01 mol/l', '1:1', 0.01), salt('0.1 mol/l', '1:1', 0.1), salt('1 mol/l', '1:1', 1)],
      },
      {
        title: 'The theory of Debye and Hückel',
        body: ['The dashed green line is the theory of Debye and Hückel from 1923. It treats the ions as a smooth cloud, and it takes the energies as small compared with <i>kT</i>. For 0.1 mol/l the points of the ions follow it closely.'],
      },
      {
        title: 'Where it stops',
        body: [
          'Now take ions with charges +2 and −2. When two of them touch, their energy is −7.2 <i>kT</i>. That is not small. They stick together in pairs, and the charge is hidden much sooner: half of it at 0.62 nm. The smooth cloud says 0.80 nm.',
          'With much salt it goes wrong as well. At 1 mol/l the ions are so close to each other that their size matters. Half is hidden at 0.65 nm, and the cloud says 0.72 nm.',
        ],
        tries: [salt('Charges 2 and 2', '2:2', 0.1), salt('Charges 1 and 1, 1 mol/l', '1:1', 1), { label: 'See the pairs', set: { 'ions.kind': '2:2', 'ions.salt': 0.1, 'view.graph': 'cloud', 'view.right': 'ions' } }],
        after: ['Here the ions are balls with a diameter of 0.4 nm. Without a size, a positive and a negative one would fall onto each other, and the energy would have no lower limit.'],
      },
    ],
    references: ['debye1923', 'levin2002', 'gutierrez2011'],
  },
};
