const with_ = (label, valence, kind, amount = 0.05) => ({ label, set: { 'system.radius': 2, 'system.charge': 60, 'system.cell': 7, 'medium.solvent': 'water', 'ions.valence': valence, 'ions.kind': kind, 'ions.salt': amount, 'view.graph': 'inside' } });
const twelve = (label, solvent) => ({ label, set: { 'system.radius': 1, 'system.charge': 36, 'system.cell': 3, 'medium.solvent': solvent, 'ions.valence': 3, 'ions.salt': 0, 'view.graph': 'none' } });

export default {
  id: 'sphere',
  label: 'Overcharging',
  scene: { system: { kind: 'sphere', radius: 2, charge: 60, cell: 7 }, ions: { valence: 3, salt: 0.05, kind: '3:1' }, view: { graph: 'inside' } },
  guide: {
    intro: 'A sphere with 60 negative charges in a salt with ions of charge +3. Twenty of them would make it neutral. It takes more. From the outside, the negative sphere looks <b>positive</b>.',
    controls: ['salt', 'right'],
    sections: [
      {
        title: 'Read the graph',
        body: [
          'Draw a ball around the sphere and count the charge of all ions in it. At 1, on the dashed line, the sphere is balanced.',
          'The blue line is the cloud. It climbs to 1 and stops there. It can never go above. The points are the ions. They <b>go over the line</b>, to about 1.14, only 0.4 nm from the surface. So the sphere has collected 114% of what it needs. Farther out, the negative ions of the salt take this back. (The small rise at the right end comes from the outer wall of the cell.)',
        ],
      },
      {
        title: 'Why does an ion go to a neutral sphere?',
        body: [
          'Think of the sphere when it is just balanced. One more ion comes along. In the smooth cloud it feels nothing, and has no reason to stay.',
          'But the ions on the surface can move. They make room for the new one, and it sits in a gap between them. In the gap it is close to the negative surface and far from the other positive ions. So its energy is lower than outside. This goes on until the extra charge pushes the next ion away.',
        ],
      },
      {
        title: 'It needs charge on each ion',
        body: ['With single charges nothing goes over the line. With +2 it just reaches the line within 2 nm, and hardly more. With +3 it is clear. More salt with +3 brings more ions onto the sphere: about 120% at 0.1 mol/l.'],
        tries: [with_('Ions +1', 1, '1:1'), with_('Ions +2', 2, '2:1'), with_('Ions +3', 3, '3:1'), with_('+3, more salt', 3, '3:1', 0.1)],
      },
      {
        title: 'Thomson’s problem',
        body: [
          'How do the ions sit on the sphere? They want to be as far from each other as they can. In 1904, J. J. Thomson asked for the best places of <i>N</i> charges on a sphere. For 12 they are the corners of an icosahedron, each with five neighbours.',
          'Take a small sphere without salt, and exactly 12 ions with charge +3. Turn the picture. In water, heat moves them all the time, so there is no fixed order. But they keep apart. Seen from the centre, the nearest neighbour is at an angle of about 47°. By chance it would be 30°, and for the icosahedron it is 63°.',
          'In <b>oil</b> the forces are 39 times stronger, and heat hardly matters. Now each ion has its five neighbours, all the time. So at strong coupling one gets back Thomson’s problem. The page <b>Thomson Explorer</b> finds the best places without any heat.',
        ],
        tries: [twelve('Twelve ions, in water', 'water'), twelve('Twelve ions, in oil', 'oil')],
        after: ['See <a href="https://sknepneklab.github.io/WebThomson/" target="_blank" rel="noopener">Thomson Explorer</a>.'],
      },
    ],
    references: ['messina2001', 'grosberg2002', 'levin2002', 'wales2006'],
  },
};
