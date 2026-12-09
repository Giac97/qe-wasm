import scf from './l1-scf.jsx';
import cutoff from './l2-cutoff.jsx';
import kpoints from './l3-kpoints.jsx';
import eos from './l4-eos.jsx';
import bands from './l5-bands.jsx';
import relax from './l6-relax.jsx';
import sandbox from './l7-sandbox.jsx';
import magnetism from './l8-magnetism.jsx';
import md from './l9-md.jsx';
import vibrations from './l10-vibrations.jsx';
import twod from './l11-2d.jsx';
import xc from './l12-xc.jsx';
import pseudo from './l13-pseudo.jsx';
import ir from './l14-ir.jsx';
import scfloop from './l15-scfloop.jsx';
import elf from './l16-elf.jsx';
import ppgen from '../tools/ppgen.jsx';
import '../systems/extra.js';

import { combinations } from '../systems/index.js';

// Course order; the sidebar shows the lessons in these groups (numbering follows this order).
export const GROUPS = [
  { title: 'Foundations', ids: ['scf', 'cutoff', 'kpoints', 'elf'] },
  { title: 'Solids', ids: ['eos', 'xc', 'bands', 'twod', 'magnetism'] },
  { title: 'Molecules & motion', ids: ['relax', 'vibrations', 'ir', 'md'] },
  { title: 'Under the hood', ids: ['scfloop', 'pseudo'] },
  { title: 'Tools', ids: ['ppgen'] },
  { title: 'Free play', ids: ['sandbox'] },
];
export const lessons = GROUPS.flatMap((g) => g.ids).map((id) => [scf, cutoff, kpoints, elf, eos, xc, bands, relax, magnetism, md, vibrations, ir, twod, scfloop, pseudo, ppgen, sandbox].find((l) => l.id === id));
export const groupOf = (id) => GROUPS.find((g) => g.ids.includes(id));

// lessons with several pickers (e.g. one insulator + one metal) use composite system ids "Si+Al"
for (const l of lessons) if (l.pickers) l.systems = combinations(l.pickers);
