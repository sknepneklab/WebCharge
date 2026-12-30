const held = (label, valence, distance = 2.4) => ({ label, set: { 'ions.valence': valence, 'system.free': false, 'system.distance': distance, 'view.graph': 'force' } });
const free = (label, valence) => ({ label, set: { 'ions.valence': valence, 'system.distance': 3, 'system.free': true, 'view.graph': 'apart' } });

export default {
  id: 'rods',
  label: 'Two rods',
  scene: { system: { kind: 'rods', radius: 1, distance: 2.4, cell: 6, amount: 144 }, ions: { valence: 3 }, view: { graph: 'force' } },
  guide: {
    intro: 'A virus packs a very long DNA into a very small space, although all of it has the same charge. Ions with several charges help with this. Here are two rods with the charge of DNA.',
    controls: ['valence', 'distance', 'free'],
    sections: [
      {
        title: 'The force',
        body: [
          'The rods have a radius of 1 nm and their axes are 2.4 nm apart. So there is a gap of 0.4 nm between them. The arrows show the force for each nm of length.',
          'With <i>z</i> = 1 both pictures agree that the rods push apart: 19 pN/nm in the cloud, 14 pN/nm for the ions. With <i>z</i> = 3 the cloud still says +4 pN/nm. The ions say −11 pN/nm: they <b>pull the rods together</b>.',
        ],
        tries: [held('z = 1', 1), held('z = 2', 2), held('z = 3', 3)],
      },
      {
        title: 'Where are the ions?',
        body: ['Look at the gap with <i>z</i> = 3. Some ions sit in the narrow space between the rods, where they are close to both. The others sit on the outside and keep their distance. It is the same reason as for two plates: an ion with a neighbourhood of its own pulls at both rods.', 'The pull is short. At 3 nm it is already weaker, −1.7 pN/nm. The graph shows it for all distances.'],
        tries: [held('At 2.4 nm', 3), held('At 3 nm', 3, 3)],
      },
      {
        title: 'Let them go',
        body: ['Both pairs start at 3 nm. With <i>z</i> = 1 both move apart, as far as the page lets them, 5.4 nm. With <i>z</i> = 3 the right pair comes together and stays, at about 2.13 nm. The page does not let them come closer than 2.1 nm. With <i>z</i> = 2 the pull is weak. The rods come together, and sometimes they get away again.'],
        tries: [free('z = 1, let go', 1), free('z = 2, let go', 2), free('z = 3, let go', 3)],
      },
      {
        title: 'And real DNA?',
        body: ['In water, DNA normally needs ions with a charge of +3 or more before it packs into bundles. Ions with +2, such as magnesium, are normally not enough. Our rods already pull a little with +2. This is a warning: the model has smooth rods and ions without a size. Real DNA has grooves and single charges on two strands, real ions have a size and hold on to water, and water itself makes forces at such short distances.'],
      },
    ],
    references: ['bloomfield1997', 'gronbech1997', 'deserno2003', 'levin2002'],
  },
};
