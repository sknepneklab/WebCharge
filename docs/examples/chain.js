const bath = (label, valence, kind = '1:1', amount = 0) => ({ label, set: { 'ions.valence': valence, 'ions.kind': kind, 'ions.salt': amount, 'view.graph': 'size' } });

export default {
  id: 'chain',
  label: 'Polyelectrolyte chain',
  scene: { system: { kind: 'chain', beads: 36, cell: 7 }, ions: { size: 0.3, valence: 1 }, view: { graph: 'size' } },
  guide: {
    intro: 'A flexible chain of 36 beads, each with one negative charge, and the ions that belong to it. Its own charges push it apart. The ions decide how far.',
    controls: ['valence', 'salt'],
    sections: [
      {
        title: 'The two pictures',
        body: [
          'On the <b>right</b> is the chain with all its ions. On the <b>left</b> is the same chain without any ions. There the charges of the chain push each other with a force that is weakened by the salt, as in the theory of Debye and Hückel. This is what one often does to save time.',
          'The size in the titles is the typical distance of the beads from the centre of the chain (the radius of gyration). It changes all the time, so look at the graph for a while.',
        ],
      },
      {
        title: 'Salt makes it shorter',
        body: ['Without salt the chain is stretched. Its mean size is 2.1 nm, and 2.7 nm without ions. With 0.1 mol/l of salt, charges that are more than about 1 nm apart hardly feel each other, and the chain can bend. The sizes are 1.8 and 2.3 nm.'],
        tries: [bath('No salt', 1), bath('0.1 mol/l', 1, '1:1', 0.1), { label: 'Size against salt', set: { 'ions.valence': 1, 'ions.kind': '1:1', 'ions.salt': 0.1, 'view.graph': 'sizes' } }],
        after: ['The right chain is always smaller than the left one. Some ions sit on the chain and hide its charge. This is the condensation of example 5, for a rod that can bend.'],
      },
      {
        title: 'Ions with three charges',
        body: [
          'Now give the chain 12 ions with charge +3 in place of 36 with +1. The charge is the same. The chain <b>collapses</b>, to 1.0 nm. Each ion holds several beads at once and ties the chain into a ball. With +2 the size is 1.3 nm.',
          'The left picture knows only that the forces are screened. It keeps the chain stretched, at 2.5 nm.',
        ],
        tries: [bath('z = 1', 1), bath('z = 2', 2), bath('z = 3', 3)],
      },
      {
        title: 'What to keep in mind',
        body: [
          'Beads and ions are balls with a diameter of 0.3 nm. When a bead and an ion with +3 touch, their energy is −7.2 <i>kT</i>. So they come apart only rarely, and the page has to use special moves to get around: it turns whole pieces of the chain together with the ions on them. A collapsed chain still changes slowly. Give it time.',
          'The chain is short, and the ball around it has a radius of 7 nm. It is a model of a flexible chain like polystyrene sulfonate. DNA is much stiffer.',
        ],
      },
    ],
    references: ['stevens1995', 'winkler1998', 'hsiao2006', 'gordon1995'],
  },
};
