import { SYSTEMS, ownerInfo, warSummary } from './war.js';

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
    const front = summary.front;
    const frontLabel = front > 0 ? `AEGIS +${front}` : front < 0 ? `CRIMSON +${-front}` : 'DEADLOCK';
    this.eyebrow.textContent = 'THREE-SYSTEM THEATER · THE CONSTANT BATTLEFIELD';
    this.title.textContent = 'THE WAR FOR ALPHA CENTAURI';
    this.sub.textContent = 'Sol and Nidus are homeworlds. The middle system never stops burning — armadas from both warp corridors pour into Alpha Centauri and fight until a line breaks.';

    this.tally.innerHTML = `
      <div class="tally-side aegis"><span>AEGIS MOMENTUM</span><strong>${summary.aegisShare}%</strong></div>
      <div class="front-meter" aria-label="Alpha Centauri front line">
        <div class="front-bar"><i class="front-aegis" style="width:${summary.aegisShare}%"></i><i class="front-crimson" style="width:${summary.crimsonShare}%"></i></div>
        <span class="front-label">ALPHA FRONT · ${esc(frontLabel)}</span>
      </div>
      <div class="tally-side crimson"><span>CRIMSON MOMENTUM</span><strong>${summary.crimsonShare}%</strong></div>`;

    this.score.textContent = `ENGAGEMENTS ${summary.battles} · AEGIS WINS ${summary.wins} · CRIMSON WINS ${summary.losses}`;
    this.resetBtn.classList.toggle('active', summary.battles > 0);

    this.grid.innerHTML = SYSTEMS.map((system) => {
      const owner = system.startOwner;
      const info = ownerInfo(owner);
      const battlefield = system.id === 'alpha';
      const holds = system.strongholds.map((name) => `<span class="hold-chip">${esc(name)}</span>`).join('');
      const isLeft = system.id === 'sol';
      let action;
      if (battlefield) {
        action = `
          <div class="battle-ledger">ENGAGEMENTS ${summary.battles} · AEGIS ${summary.wins} · CRIMSON ${summary.losses}</div>
          <button class="deploy-btn battlefield-btn" type="button" data-deploy="alpha"><span>WARP INTO ALPHA CENTAURI</span><b>→</b></button>`;
      } else {
        action = `<div class="flow-tag">${isLeft ? 'STREAMS → ALPHA CENTAURI' : 'CONVOYS → ALPHA CENTAURI'}</div>`;
      }
      return `
        <article class="system-card owner-${owner}${battlefield ? ' front battlefield' : ' home-card'}" style="--sys-accent:${info.color}" data-system="${system.id}">
          <div class="sys-top">
            <span class="sys-num">SYSTEM 0${system.number}${battlefield ? ' · <b>THE CONSTANT BATTLEFIELD</b>' : ''}</span>
            <span class="owner-badge">${esc(battlefield ? 'PERPETUAL WAR' : info.label)}</span>
          </div>
          <h2>${esc(system.name)}</h2>
          <div class="sys-tag">${esc(system.tagline)}</div>
          <p class="sys-blurb">${esc(system.blurb)}</p>
          <div class="sys-holds">
            <span class="sys-holds-label">STRONGHOLDS · ${system.strongholds.length}</span>
            <div class="hold-chips">${holds}</div>
          </div>
          <div class="sys-route">${esc(system.route)}</div>
          ${action}
        </article>`;
    }).join('');
  }
}
