const ions = (label, valence) => ({ label, set: { 'ions.valence': valence, 'ions.salt': 0, 'view.graph': 'profile' } });

export default {
  id: 'wall',
  label: 'One charged wall',
  scene: { system: { kind: 'wall', cell: 5, amount: 120 }, view: { graph: 'profile', near: 'nanometre' } },
  guide: {
    intro: 'A wall with a negative charge, and the positive ions that belong to it. The wall pulls them in. Heat wants them everywhere. So they make a layer. How thick is it, and does it matter that ions are single particles?',
    controls: ['valence', 'salt', 'right'],
    sections: [
      {
        title: 'The thickness of the layer',
        body: ['The wall has 0.94 charges for each nm², as much as the surface of DNA. Lift one ion away from the bare wall. The height at which this has cost 1 <i>kT</i> is the <b>Gouy–Chapman length</b> μ.'],
        equation: 'μ = 1 / (2π<i>z</i>ℓ<sub>B</sub>σ)',
        more: ['Here <i>z</i> is the charge of an ion and σ the charge of the wall for each nm². With <i>z</i> = 1, μ is 0.24 nm. That is less than the size of a water molecule. In the smooth cloud, half of all ions are closer to the wall than μ.'],
      },
      {
        title: 'Compare the two pictures',
        body: [
          'The ions below the orange frame are within 1 nm of the wall. They are red, and the others are orange. The titles say how many there are: 82% in the cloud, 84% for the ions themselves. The points in the graph lie almost on the blue line.',
          'So for ions with one charge, the <b>Poisson–Boltzmann equation</b> is good. In it, each ion feels only the mean field of all others.',
        ],
      },
      {
        title: 'Ions with three charges',
        body: [
          'Now press <b>z = 3</b>. The cloud still has a long tail, and 7% of the ions are farther away than 1 nm. The real ions do not: fewer than 1 in 100 is. They lie flat on the wall. The points leave the blue line and go to the dashed green one.',
          'Why? The ions on the wall push each other strongly, so they keep apart. Above each one there is a hole in the layer, with no other ion in it. When an ion goes up, its neighbours do not hide the wall from it. It feels the whole wall, as if it were <b>alone</b>. For one ion alone, the concentration falls as exp(−<i>x</i>/μ). This is the green line.',
        ],
        tries: [ions('z = 1', 1), ions('z = 2', 2), ions('z = 3', 3), { label: 'Look from above', set: {}, run: (app) => app.viewer.lookFrom('top'), start: null }, { label: 'From the side', set: {}, run: (app) => app.viewer.lookFrom('level'), start: null }],
      },
      {
        title: 'One number decides',
        body: ['Two lengths matter: μ, and the distance at which two ions feel each other with 1 <i>kT</i>, which is <i>z</i>²ℓ<sub>B</sub>. Their ratio is the <b>coupling</b> Ξ.'],
        equation: 'Ξ = <i>z</i>²ℓ<sub>B</sub> / μ = 2π<i>z</i>³ℓ<sub>B</sub>²σ',
        more: ['If Ξ is small, the ions are a cloud. If it is large, they are single particles that avoid each other. Here Ξ is 3, 24 and 82 for <i>z</i> = 1, 2 and 3. The valence comes in with its third power, so it matters more than anything else. For point ions without salt, nothing but Ξ matters: with lengths in units of μ, two walls with the same Ξ look the same.'],
      },
      {
        title: 'What always stays the same',
        body: ['Look at the left end of the graph while you change <i>z</i>. The points and both lines begin at the same height, 6.6 mol/l. This is exact, at any coupling: 2πℓ<sub>B</sub>σ² ions for each nm³ at the wall. The ions there have to push the wall as hard as its own field pulls it.'],
      },
      {
        title: 'Add salt',
        body: ['With salt there are ions of both signs. Far from the wall both have the same concentration. The wall is hidden behind about one Debye length, 0.96 nm for 0.1 mol/l. Red is positive and blue is negative.'],
        tries: [{ label: '0.1 mol/l of salt', set: { 'ions.valence': 1, 'ions.kind': '1:1', 'ions.salt': 0.1, 'view.graph': 'profile' } }, ions('No salt', 1)],
      },
    ],
    references: ['gouy1910', 'chapman1913', 'henderson1979', 'moreira2000', 'netz2001', 'naji2005'],
  },
};
