// Start page: what Plane-Wave Lab is, the SCF loop running live (real data), where to begin, the course at a glance.
import { lessons, GROUPS } from '../lessons/index.js';
import { Icon } from '../components/Icon.jsx';
import { ScfHero } from './ScfHero.jsx';
import { SOURCE_URL, canReport, issueUrl } from '../report.js';

const THEME_LABEL = { auto: 'Theme: follows the system', light: 'Theme: light', dark: 'Theme: dark' };

function EnginePill({ engineState }) {
  const s = engineState.status;
  return (
    <span class="engine-pill" title="pw.x, compiled to WebAssembly, loads in the background while you read">
      <span class={'engine-dot ' + s} />
      {s === 'loading' && 'pw.x is loading…'}
      {s === 'error' && 'pw.x failed to load'}
      {(s === 'ready' || s === 'running') && <>pw.x ready · <span class="engine-sub">{engineState.size ? `${(engineState.size / 1048576).toFixed(1)} MB, ` : ''}compiled in {(engineState.loadMs / 1000).toFixed(1)} s</span></>}
    </span>
  );
}

export function Landing({ engineState, themePref, cycleTheme, last }) {
  const course = lessons.filter((l) => !l.sandbox && !l.tool);
  const lastLesson = last && lessons.find((l) => l.id === last.split('/')[0]);
  const num = (l) => course.indexOf(l) + 1;
  return (
    <div class="landing">
      <header class="landing-nav">
        <a class="brand" href="#" aria-label="Plane-Wave Lab">
          <div class="logo" aria-hidden="true"><span /><span /><span /></div>
          <div class="brand-name">Plane-Wave Lab</div>
        </a>
        <nav>
          <a href="#scf">Course</a>
          <a href="#sandbox">Sandbox</a>
          <a href="#ppgen">Pseudopotentials</a>
          {SOURCE_URL && <a href={SOURCE_URL} target="_blank" rel="noreferrer"><Icon name="code" size={14} /> Source</a>}
          <button class="icon-btn theme-btn" onClick={cycleTheme} title={THEME_LABEL[themePref] + ' (click to change)'} aria-label={THEME_LABEL[themePref]}>
            <Icon name={themePref === 'auto' ? 'auto' : themePref === 'light' ? 'sun' : 'moon'} size={16} />
          </button>
        </nav>
      </header>

      <section class="hero">
        <div class="hero-text">
          <div class="eyebrow">Quantum ESPRESSO · WebAssembly</div>
          <h1>Density-functional theory, <span class="hero-accent">running in your browser</span></h1>
          <p class="hero-sub">
            Plane-Wave Lab runs <b>pw.x</b>, the plane-wave DFT code of Quantum ESPRESSO, compiled to WebAssembly.
            Fifteen guided lessons take you from your first self-consistent calculation to band structures, phonons and
            infrared spectra. Nothing to install, nothing sent to a server.
          </p>
          <div class="hero-cta">
            <a class="btn primary" href="#scf"><Icon name="play" size={15} /> Start the course</a>
            {lastLesson && lastLesson.id !== 'scf' && <a class="btn soft" href={'#' + last}>Continue: {lastLesson.title}</a>}
            <a class="btn soft" href="#sandbox"><Icon name="infinity" size={15} /> Open the sandbox</a>
          </div>
          <EnginePill engineState={engineState} />
        </div>
        <figure class="hero-figure">
          <ScfHero />
          <figcaption>
            A real pw.x run on silicon, iteration by iteration: the density goes in, the potential is built, the Kohn–Sham
            equations are solved, a new density comes out and is mixed with the old one, until the two agree.
            {' '}<a href="#scfloop/Si">Step through it yourself →</a>
          </figcaption>
        </figure>
      </section>

      <section class="landing-features" aria-labelledby="what-it-is">
        <h2 id="what-it-is" class="sr-only">What it is</h2>
        <div class="feature"><Icon name="cpu" size={20} /><h3>The real code</h3>
          <p>pw.x 7.5, compiled to WebAssembly. Every single-step input of the QE test suite that runs natively (211 of 229)
            gives the same energies, forces and pressures as native QE.</p></div>
        <div class="feature"><Icon name="wifi" size={20} /><h3>Runs here, offline too</h3>
          <p>Every calculation runs in this tab. After a first visit it also works without network; a classroom can save everything at once.</p></div>
        <div class="feature"><Icon name="code" size={20} /><h3>Every input is yours</h3>
          <p>See and edit each pw.x input, step by step. Download any calculation as a .zip that reruns with native Quantum ESPRESSO.</p></div>
        <div class="feature"><Icon name="sparkle" size={20} /><h3>Look inside</h3>
          <p>Watch the SCF loop iteration by iteration, see where electrons pair up, build and test your own pseudopotential.</p></div>
      </section>

      <section class="landing-course" aria-label="The course">
        <h2>The course</h2>
        <div class="course-groups">
          {GROUPS.filter((g) => g.ids.some((id) => course.some((l) => l.id === id))).map((g) => (
            <div class="course-group">
              <h3>{g.title}</h3>
              <ol>
                {g.ids.map((id) => lessons.find((l) => l.id === id)).filter((l) => course.includes(l)).map((l) => (
                  <li><a href={'#' + l.id}><span class="lesson-num">{num(l)}</span><span><b>{l.title}</b><small>{l.short}</small></span></a></li>
                ))}
              </ol>
            </div>
          ))}
        </div>
        <p class="course-more">Plus a <a href="#sandbox">sandbox</a> for any crystal or molecule (guided or expert), and a{' '}
          <a href="#ppgen">pseudopotential generator</a> for every element from H to Pu.</p>
      </section>

      <section class="landing-who" aria-labelledby="who-for">
        <h2 id="who-for" class="sr-only">Who it is for</h2>
        <div><h3>For students</h3><p>Change one parameter, run, and see what happens: convergence, bonding, bands, vibrations. Every lesson ends with questions to think about.</p></div>
        <div><h3>For teachers</h3><p>No accounts, no installation, no cluster time. Results are reproducible, and each run downloads as a native QE job for the next step.</p></div>
      </section>

      <footer class="landing-footer">
        <span>Built on <a href="https://www.quantum-espresso.org" target="_blank" rel="noreferrer">Quantum ESPRESSO</a> ·
          free software, <a href="https://www.gnu.org/licenses/gpl-3.0.html" target="_blank" rel="noreferrer">GPL-3.0-or-later</a></span>
        <span>
          <a href="about.html">About</a>
          {SOURCE_URL && <> · <a href={SOURCE_URL} target="_blank" rel="noreferrer">Source code</a></>}
          {canReport && <> · <a href={issueUrl({})} target="_blank" rel="noreferrer">Report a problem</a></>}
        </span>
      </footer>
    </div>
  );
}
