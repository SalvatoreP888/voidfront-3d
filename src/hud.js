import { SHIP_CLASSES, TEAM_NAMES, formatTime } from './sim.js';

const esc = (text) => String(text).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

export class Hud {
  constructor(handlers) {
    this.handlers = handlers;
    this.clock = document.getElementById('clock');
    this.sectorTag = document.getElementById('sectorTag');
    this.seedTag = document.getElementById('seedTag');
    this.playerCount = document.getElementById('playerCount');
    this.enemyCount = document.getElementById('enemyCount');
    this.playerBar = document.getElementById('playerBar');
    this.enemyBar = document.getElementById('enemyBar');
    this.playerHull = document.getElementById('playerHull');
    this.enemyHull = document.getElementById('enemyHull');
    this.selectionCard = document.getElementById('selectionCard');
    this.pauseBtn = document.getElementById('pauseBtn');
    this.speedBtn = document.getElementById('speedBtn');
    this.restartBtn = document.getElementById('restartBtn');
    this.allBtn = document.getElementById('allBtn');
    this.toast = document.getElementById('toast');
    this.outcome = document.getElementById('outcome');
    this.outcomeEyebrow = document.getElementById('outcomeEyebrow');
    this.outcomeTitle = document.getElementById('outcomeTitle');
    this.outcomeSub = document.getElementById('outcomeSub');
    this.statTime = document.getElementById('statTime');
    this.statLost = document.getElementById('statLost');
    this.statKills = document.getElementById('statKills');
    this.statDamage = document.getElementById('statDamage');
    this.againBtn = document.getElementById('againBtn');
    this.warMapBtn = document.getElementById('warMapBtn');
    this.mapBtn = document.getElementById('mapBtn');
    this.outcomeWar = document.getElementById('outcomeWar');

    this.pauseBtn.addEventListener('click', () => this.handlers.onPause());
    this.speedBtn.addEventListener('click', () => this.handlers.onSpeed());
    this.restartBtn.addEventListener('click', () => this.handlers.onRestart());
    this.allBtn.addEventListener('click', () => this.handlers.onSelectAll());
    this.againBtn.addEventListener('click', () => this.handlers.onRestart());
    this.warMapBtn.addEventListener('click', () => this.handlers.onWarMap());
    this.mapBtn.addEventListener('click', () => this.handlers.onWarMap());
    this._last = {};
    this.toastTimer = null;
  }

  dismissToast() {
    if (this.toast) this.toast.classList.add('gone');
    if (this.toastTimer) {
      clearTimeout(this.toastTimer);
      this.toastTimer = null;
    }
  }

  notify(label, detail) {
    if (!this.toast) return;
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toast.innerHTML = `<span class="toast-key">${esc(label)}</span> ${esc(detail)}`;
    this.toast.classList.remove('gone');
    this.toastTimer = setTimeout(() => {
      this.toast.classList.add('gone');
      this.toastTimer = null;
    }, 1900);
  }

  setText(el, key, value) {
    if (!el) return;
    if (this._last[key] === value) return;
    this._last[key] = value;
    el.textContent = value;
  }

  setBar(el, key, pct) {
    const value = `${Math.max(0, Math.min(100, pct)).toFixed(1)}%`;
    if (this._last[key] === value) return;
    this._last[key] = value;
    el.style.width = value;
  }

  update(sim, { selectedIds, inspectedId, paused, speed, system = null }) {
    this.setText(this.clock, 'clock', formatTime(sim.time));
    const warping = sim.ships.some((s) => s.alive && s.warp > 0);
    const initialWarping = sim.ships.some((s) => s.alive && s.warp > 0 && !s.reinforcement);
    const sector = system
      ? `${system.name} · ${initialWarping ? 'WARPING IN' : warping ? 'REINFORCEMENTS INBOUND' : 'FLEET ENGAGEMENT'}`
      : `OPEN SPACE · RUN ${sim.seed}`;
    this.setText(this.sectorTag, 'sector', sector);

    const totals = [0, 0, 0, 0];
    const counts = [0, 0];
    for (const ship of sim.ships) {
      totals[ship.team] += ship.hp;
      totals[ship.team + 2] += ship.maxHp;
      if (ship.alive) counts[ship.team]++;
    }
    const playerPct = totals[2] ? (totals[0] / totals[2]) * 100 : 0;
    const enemyPct = totals[3] ? (totals[1] / totals[3]) * 100 : 0;
    this.setText(this.playerCount, 'pCount', `${counts[0]} / ${sim.stats.initial[0]}`);
    this.setText(this.enemyCount, 'eCount', `${counts[1]} / ${sim.stats.initial[1]}`);
    this.setBar(this.playerBar, 'pBar', playerPct);
    this.setBar(this.enemyBar, 'eBar', enemyPct);
    this.setText(this.playerHull, 'pHull', `${Math.round(playerPct)}%`);
    this.setText(this.enemyHull, 'eHull', `${Math.round(enemyPct)}%`);

    let selectedCount = 0;
    for (const ship of sim.ships) if (ship.alive && selectedIds.has(ship.id)) selectedCount++;

    if (this._last.pauseLabel !== (paused ? 'RESUME' : 'PAUSE')) {
      this._last.pauseLabel = paused ? 'RESUME' : 'PAUSE';
      this.pauseBtn.textContent = this._last.pauseLabel;
    }
    this.pauseBtn.classList.toggle('active', paused);
    if (this._last.speedLabel !== speed) {
      this._last.speedLabel = speed;
      this.speedBtn.innerHTML = `SPEED <span>${speed}×</span>`;
    }
    const allLabel = `SELECT ALL <span>${counts[0]}</span>`;
    if (this._last.allLabel !== allLabel) {
      this._last.allLabel = allLabel;
      this.allBtn.innerHTML = allLabel;
    }
    this.allBtn.disabled = counts[0] === 0;
    this.allBtn.classList.toggle('active', counts[0] > 0 && selectedCount === counts[0] && !inspectedId);
    this.updateSelection(sim, selectedIds, inspectedId);
  }

  updateSelection(sim, selectedIds, inspectedId) {
    const selected = [];
    for (const id of selectedIds) {
      const ship = sim.shipById(id);
      if (ship && ship.alive) selected.push(ship);
    }
    const inspected = inspectedId ? sim.shipById(inspectedId) : null;
    const hpKey = (ship) => `${ship.id}:${ship.hp.toFixed(1)}`;
    const key = `${selected.map(hpKey).join(',')}|${inspected && inspected.alive ? hpKey(inspected) : ''}`;
    if (key === this._last.selectionKey) return;
    this._last.selectionKey = key;
    this.selectionCard.classList.remove('enemy');

    if (selected.length === 0 && (!inspected || !inspected.alive)) {
      this.selectionCard.innerHTML = `
        <div class="sel-empty">
          <strong>NO SHIPS SELECTED</strong>
          <p>Left-click a friendly ship to inspect it and its orders. Shift-click to build a task group, then right-click open space to move or right-click an enemy to focus fire. Reserve waves warp in when the line thins.</p>
        </div>`;
      return;
    }

    if (selected.length === 1) {
      const ship = selected[0];
      const cls = SHIP_CLASSES[ship.classKey];
      const ratio = Math.max(0, Math.min(1, ship.hp / ship.maxHp));
      const accent = '#62e9ff';
      this.selectionCard.innerHTML = `
        <div class="sel-eyebrow">
          <span class="sel-class" style="color:${accent}">${esc(cls.role)} · ${TEAM_NAMES[ship.team]}</span>
        </div>
        <div class="sel-name">${esc(ship.name)}</div>
        <div class="sel-hp-row">
          <div class="sel-hp-bar"><i style="width:${(ratio * 100).toFixed(1)}%"></i></div>
          <span class="sel-hp-val">${Math.ceil(ship.hp)} / ${ship.maxHp}</span>
        </div>
        <div class="sel-stats">
          <div><span>RANGE</span><strong>${cls.range}</strong></div>
          <div><span>DAMAGE</span><strong>${cls.damage}</strong></div>
          <div><span>SPEED</span><strong>${cls.speed}</strong></div>
        </div>
        <div class="sel-weapon">${esc(cls.weapon)} <span>· ${ship.kills} kill${ship.kills === 1 ? '' : 's'}</span></div>`;
      return;
    }

    if (selected.length > 1) {
      const classes = new Map();
      let hp = 0;
      let maxHp = 0;
      for (const ship of selected) {
        classes.set(ship.classKey, (classes.get(ship.classKey) || 0) + 1);
        hp += ship.hp;
        maxHp += ship.maxHp;
      }
      const ratio = maxHp ? hp / maxHp : 0;
      const chips = [...classes.entries()]
        .map(([key, count]) => `<span class="sel-chip">${count}× ${esc(SHIP_CLASSES[key].name.toUpperCase())}</span>`)
        .join('');
      this.selectionCard.innerHTML = `
        <div class="sel-eyebrow"><span class="sel-class">TASK GROUP · AEGIS</span></div>
        <div class="sel-name">${selected.length} SHIPS SELECTED</div>
        <div class="sel-hp-row">
          <div class="sel-hp-bar"><i style="width:${(ratio * 100).toFixed(1)}%"></i></div>
          <span class="sel-hp-val">${Math.ceil(hp)} / ${maxHp}</span>
        </div>
        <div class="sel-group-list">${chips}</div>
        <div class="sel-weapon">Right-click open space to move · right-click an enemy to focus fire</div>`;
      return;
    }

    // Inspected only (usually an enemy).
    const ship = inspected;
    const cls = SHIP_CLASSES[ship.classKey];
    const ratio = Math.max(0, Math.min(1, ship.hp / ship.maxHp));
    const hostile = ship.team === 1;
    if (hostile) this.selectionCard.classList.add('enemy');
    this.selectionCard.innerHTML = `
      <div class="sel-eyebrow">
        <span class="sel-class">${esc(cls.role)} · ${TEAM_NAMES[ship.team]} ${hostile ? '· HOSTILE' : ''}</span>
      </div>
      <div class="sel-name">${esc(ship.name)}</div>
      <div class="sel-hp-row">
        <div class="sel-hp-bar"><i style="width:${(ratio * 100).toFixed(1)}%"></i></div>
        <span class="sel-hp-val">${Math.ceil(ship.hp)} / ${ship.maxHp}</span>
      </div>
      <div class="sel-stats">
        <div><span>RANGE</span><strong>${cls.range}</strong></div>
        <div><span>DAMAGE</span><strong>${cls.damage}</strong></div>
        <div><span>SPEED</span><strong>${cls.speed}</strong></div>
      </div>
      <div class="sel-weapon">${esc(cls.weapon)}</div>`;
  }

  showOutcome(sim, campaign = null) {
    const outcome = sim.outcome;
    if (!outcome) return;
    const victory = outcome.result === 'victory';
    const draw = outcome.result === 'draw';
    const summary = campaign?.summary;
    this.outcome.classList.remove('hidden');
    this.outcome.classList.toggle('defeat', !victory);
    if (summary?.status === 'victory') this.outcomeEyebrow.textContent = 'THREE-SYSTEM WAR · THEATER SECURED';
    else if (summary?.status === 'defeat') this.outcomeEyebrow.textContent = 'THREE-SYSTEM WAR · THEATER LOST';
    else this.outcomeEyebrow.textContent = 'AFTER-ACTION REPORT';
    this.outcomeTitle.textContent = victory ? 'FLEET VICTORY' : draw ? 'MUTUAL ATTRITION' : 'FLEET LOST';
    const name = campaign?.systemName || 'This system';
    this.outcomeSub.textContent = victory
      ? `Crimson line broken. ${name} is secured.`
      : draw
        ? `Both fleets broke off. Control of ${name} is unchanged.`
        : `Aegis signal lost. ${name} falls to Crimson.`;
    if (this.outcomeWar) {
      if (campaign && summary) {
        let second;
        if (summary.status === 'victory') second = 'THEATER SECURED — AEGIS HOLDS ALL THREE SYSTEMS';
        else if (summary.status === 'defeat') second = 'THEATER LOST — CRIMSON HOLDS ALL THREE SYSTEMS';
        else if (campaign.nextFrontName) second = `NEXT FRONT: ${campaign.nextFrontName}`;
        else second = '';
        const verb = victory ? 'SECURED' : draw ? 'STALEMATE' : 'LOST';
        this.outcomeWar.innerHTML = `<span class="ow-main"><b>${esc(name)}</b> ${verb} · AEGIS CONTROLS <b>${summary.aegis}/${summary.total}</b> SYSTEMS</span>${second ? `<span class="ow-sub">${esc(second)}</span>` : ''}`;
        this.outcomeWar.style.display = '';
      } else {
        this.outcomeWar.style.display = 'none';
      }
    }
    this.statTime.textContent = formatTime(outcome.time);
    this.statLost.textContent = String(sim.stats.losses[0]);
    this.statKills.textContent = String(sim.stats.kills[0]);
    this.statDamage.textContent = Math.round(sim.stats.damage[0]).toLocaleString();
    this.dismissToast();
    setTimeout(() => this.warMapBtn.focus({ preventScroll: true }), 80);
  }

  hideOutcome() {
    this.outcome.classList.add('hidden');
    this.againBtn.blur();
    if (this.warMapBtn) this.warMapBtn.blur();
  }
}
