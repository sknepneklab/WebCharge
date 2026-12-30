const gap = (label, valence, distance = 0.5) => ({ label, set: { 'medium.solvent': 'water', 'ions.valence': valence, 'system.free': false, 'system.distance': distance, 'view.graph': 'pressure', 'view.right': 'ions' } });
const free = (label, valence) => ({ label, set: { 'medium.solvent': 'water', 'ions.valence': valence, 'system.distance': 0.5, 'system.free': true, 'view.graph': 'apart', 'view.right': 'ions' } });
const above = (label, valence) => ({ label, set: { 'medium.solvent': 'water', 'ions.valence': valence, 'system.free': false, 'system.distance': 0.3, 'view.graph': 'pressure', 'view.right': 'ions' }, run: (app) => app.viewer.lookFrom('top') });
const level = (label) => ({ label, set: {}, run: (app) => app.viewer.lookFrom('level'), start: null });

export default {
  id: 'plates',
  label: 'Two equal plates',
  scene: { system: { kind: 'plates', distance: 0.5, amount: 120 }, ions: { valence: 1 }, view: { graph: 'pressure' } },
  guide: {
    intro: 'Two plates with the <b>same</b> charge, and between them the ions that belong to them. Equal charges push each other apart. So the plates have to push apart. Or do they?',
    controls: ['valence', 'distance', 'free', 'solvent'],
    sections: [
      {
        title: 'What the cloud says',
        body: [
          'Each plate has 0.94 negative charges for each nm². The plates are 0.5 nm apart. Look at the arrows, and at the titles for the pressure.',
          'In the smooth cloud the plates push apart, always. There is a simple reason. Halfway between the plates the electric field is zero, because both sides are the same. So nothing electric pulls there. What is left is the pressure of the ions, as in a gas. And a gas can only push.',
        ],
        equation: 'pressure = <i>kT</i> × concentration in the middle',
        tries: [gap('z = 1', 1)],
        after: ['With <i>z</i> = 1 the ions say nearly the same. Both plates push apart: 11 MPa in the cloud, 7.4 MPa for the ions. (The pressure of the air is 0.1 MPa.)'],
      },
      {
        title: 'Now two charges on each ion',
        body: ['Change nothing but the ions. Press <b>z = 2</b> and wait for a moment. On the left the arrows point outwards. On the right they point <b>inwards</b>. The ions pull two equal plates together: −2.6 MPa, where the cloud says +4.4. With <i>z</i> = 3 the pull is −6.4 MPa.'],
        tries: [gap('z = 2', 2), gap('z = 3', 3)],
      },
      {
        title: 'Let them go',
        body: ['Now the plates can move. In both pictures they start 0.5 nm apart. With <i>z</i> = 1 both pairs move apart, up to the limit of 6 nm that the page sets. With <i>z</i> = 3 the left pair moves apart, and the right one <b>closes</b>. It stays at a distance of about 0.18 nm.'],
        tries: [free('z = 1, let go', 1), free('z = 2, let go', 2), free('z = 3, let go', 3)],
      },
      {
        title: 'See the reason',
        body: [
          'Look from above. The upper plate is only a frame now. With <i>z</i> = 1 the ions are spread unevenly. Some are close together, and there are gaps.',
          'With <i>z</i> = 3 they <b>keep away from each other</b>. Each ion has its own patch of the plates. The dots of the cloud on the left know nothing about this. They are spread by chance in both cases.',
        ],
        more: ['One can count this. Give each ion a square of the same size. How many ions have a neighbour that is closer than half the side of this square? By chance it would be 54%. With <i>z</i> = 1 it is 25%, and with <i>z</i> = 3 only 2%.'],
        tries: [above('z = 1 from above', 1), above('z = 3 from above', 3), level('From the side')],
      },
      {
        title: 'One patch, step by step',
        list: [
          'Take one ion and its patch. The other ions are in other patches, far away.',
          'The patch has a piece of the upper plate and a piece of the lower one. The ion balances both together.',
          'The ion sits between two negative pieces, and it pulls at both. This holds the plates together, like a drop of glue.',
          'The two pieces push each other, but only half as strongly as the ion pulls. So what remains is a <b>pull</b>, 2πℓ<sub>B</sub>σ². It does not depend on the distance.',
          'The ion is also a small gas of one particle in a gap of width <i>d</i>. Heat makes it push with <i>kT</i>/<i>d</i>. This wins only if the gap is narrow.',
        ],
        body: ['Where does the pull come from?'],
        after: ['Pull and push together give the dashed green line in the graph <b>Pressure and distance</b>:', '<i>P</i> = 2πℓ<sub>B</sub>σ² (−1 + 2μ/<i>d</i>)', 'They are in balance at <i>d</i> = 2μ, which is 0.16 nm for <i>z</i> = 3. The ions come close to this at small distances. When the gap is wider than the patches, the picture of one ion in one patch is no longer right, and the pull gets weaker.'],
      },
      {
        title: 'It is the coupling that counts',
        body: [
          'The number behind this is again Ξ = 2π<i>z</i>³ℓ<sub>B</sub>²σ. For our plates it is 3, 24 and 82 for <i>z</i> = 1, 2 and 3. The pull begins at about Ξ = 12.',
          'So one can also get there with single charges, if ℓ<sub>B</sub> is larger. In <b>ethanol</b>, <i>z</i> = 1 gives Ξ = 31. And indeed: the ions pull the plates together, with −7.5 MPa, and the cloud still says that they push apart.',
        ],
        tries: [{ label: 'Ethanol, z = 1', set: { 'medium.solvent': 'ethanol', 'ions.valence': 1, 'system.free': false, 'system.distance': 0.5, 'view.graph': 'pressure', 'view.right': 'ions' } }, gap('Water, z = 1', 1)],
      },
      {
        title: 'What this means',
        body: [
          'The cloud is wrong here in its <b>sign</b>, not only by some per cent. It is proven that two equal bodies never attract each other in the Poisson–Boltzmann theory. A better solution of the equation does not help. What is missing are the correlations: ions know where the other ions are.',
          'The same pull is seen as the main reason why cement holds together: its grains carry a strong negative charge, and calcium ions with +2 sit between them. It also helps to pack DNA, as in example 9.',
        ],
      },
    ],
    references: ['guldbrand1984', 'neu1999', 'sader1999', 'trizac1999', 'moreira2001', 'netz2001', 'naji2005', 'jonsson2005'],
  },
};
