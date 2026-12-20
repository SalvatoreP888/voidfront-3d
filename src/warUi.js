import { SYSTEMS, ownerInfo, ownerOf, warSummary, frontLine } from './war.js';

const esc = (text) => String(text).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

export class WarMapUI {
  constructor({ onDeploy, onReset }) {
    this.root = document.getElementById('warMap');
    this.eyebrow = document.getElementById('warEyebrow');
    this.title = document.getElementById('warTitle');
    this.sub = document.getElementById('warSub');
    this.tally = document.getElementById('warTally');
    this.grid = document.getElementById('systemGrid');
    this.score = document.getElementById('warScore');
    this.resetBtn = document.getElementById('warResetBtn');
    this.onDeploy = onDeploy;
    this.grid.addEventListener('click', (event) => {
      const button = event.target.closest('[data-deploy]');
      if (!button || button.disabled) return;
      this.onDeploy(button.dataset.deploy);
    });
    this.resetBtn.addEventListener('click', () => onReset());
  }

  render(war) {
    const summary = warSummary(war);
    const front = frontLine(war);
    const ended = summary.status !== 'ongoing';
    if (summary.status === 'victory') {
      this.eyebrow.textContent = 'THREE-SYSTEM THEATER · WAR WON';
      this.title.textContent = 'AEGIS HOLDS THE FRONTIER';
      this.sub.textContent = 'Sol, Alpha Centauri and the Nidus Expanse are under Aegis control. Reset the war to fight it again.';
    } else if (summary.status === 'defeat') {
      this.eyebrow.textContent = 'THREE-SYSTEM THEATER · WAR LOST';
      this.title.textContent = 'CRIMSON OWNS THE THEATER';
      this.sub.textContent = 'All three systems have fallen. Reset the war and take the frontier back.';
    } else {
      this.eyebrow.textContent = 'THREE-SYSTEM THEATER · AEGIS vs CRIMSON';
      this.title.textContent = 'THE WAR FOR THE FRONTIER';
      this.sub.textContent = 'Both fleets warp in — 24 capitals and 12 reserve ships a side. Capture a system to plant your flag; lose a battle and Crimson takes it.';
    }

    this.tally.innerHTML = `
      <div class="tally-side aegis"><span>AEGIS SYSTEMS</span><strong>${summary.aegis} / ${summary.total}</strong></div>
      <span class="tally-vs">VS</span>
      <div class="tally-side crimson"><span>CRIMSON SYSTEMS</span><strong>${summary.crimson} / ${summary.total}</strong></div>
      <div class="tally-side neutral"><span>CONTESTED</span><strong>${summary.neutral}</strong></div>`;

    this.score.textContent = `ENGAGEMENTS ${war.battles} · AEGIS WINS ${war.wins} · CRIMSON WINS ${war.losses}`;
    this.resetBtn.textContent = ended ? 'RESET WAR' : 'RESET WAR';
    this.resetBtn.classList.toggle('active', ended);

    this.grid.innerHTML = SYSTEMS.map((system) => {
      const owner = ownerOf(war, system.id);
      const info = ownerInfo(owner);
      const isFront = !ended && front === system.id;
      const holds = system.strongholds.map((name) => `<span class="hold-chip">${esc(name)}</span>`).join('');
      return `
        <article class="system-card owner-${owner}${isFront ? ' front' : ''}" style="--sys-accent:${info.color}" data-system="${system.id}">
          <div class="sys-top">
            <span class="sys-num">SYSTEM 0${system.number}${isFront ? ' · <b>FRONT LINE</b>' : ''}</span>
            <span class="owner-badge">${esc(info.label)}</span>
          </div>
          <h2>${esc(system.name)}</h2>
          <div class="sys-tag">${esc(system.tagline)}</div>
          <p class="sys-blurb">${esc(system.blurb)}</p>
          <div class="sys-holds">
            <span class="sys-holds-label">STRONGHOLDS · ${system.strongholds.length}</span>
            <div class="hold-chips">${holds}</div>
          </div>
          <div class="sys-route">${esc(system.route)}</div>
          <button class="deploy-btn" type="button" data-deploy="${system.id}" ${ended ? 'disabled' : ''}>
            <span>${ended ? 'THEATER SETTLED' : `WARP FLEET TO ${system.name}`}</span><b>→</b>
          </button>
        </article>`;
    }).join('');
  }
}
