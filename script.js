/**
 * Ajuste Fino: Estação NR-17
 * Simulador educativo de ergonomia industrial (sem dependências externas).
 */

// --- Áudio via Web Audio API ---
const AudioFX = (() => {
  let ctx = null;
  let muted = false;

  function getCtx() {
    if (muted) return null;
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) ctx = new AC();
    }
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function tone(freq, dur, type, vol, delay = 0) {
    const c = getCtx();
    if (!c) return;
    try {
      const t = c.currentTime + delay;
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(vol, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(gain);
      gain.connect(c.destination);
      osc.start(t);
      osc.stop(t + dur + 0.02);
    } catch (_) {}
  }

  return {
    tick: () => tone(640, 0.035, 'sine', 0.04),
    ok: () => {
      tone(587.33, 0.1, 'triangle', 0.12, 0);
      tone(880, 0.18, 'triangle', 0.12, 0.09);
    },
    warn: () => {
      tone(250, 0.14, 'sawtooth', 0.08, 0);
      tone(190, 0.18, 'sawtooth', 0.08, 0.1);
    },
    fanfare: () => {
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(f, 0.16, 'triangle', 0.11, i * 0.08));
    },
    toggle: () => { muted = !muted; return muted; }
  };
})();

// --- Definição das 5 Fases ---
const STAGES = [
  {
    name: 'Montagem Eletrônica',
    desc: 'Calibre a estação para solda e encaixe de componentes SMD com alta precisão.',
    targets: { chair: 52, monitor: 55, input: 50, footrest: 58, bench: 54 },
    tolerance: 10,
    nr: 'Em bancadas de montagem fina, o apoio estável dos pés e a altura da superfície evitam micro-oscilações dos ombros e reduzem fadiga visual.'
  },
  {
    name: 'Controle de Qualidade',
    desc: 'Alinhe o campo visual e a iluminação para inspeção sem inclinar o pescoço.',
    targets: { chair: 48, monitor: 64, input: 46, footrest: 50, bench: 52 },
    tolerance: 9,
    nr: 'A borda superior do monitor próxima à linha dos olhos e a iluminação difusa sem reflexos previnem tensão cervical e astenopia.'
  },
  {
    name: 'Empacotamento',
    desc: 'Ajuste o alcance de caixas e o apoio lombar para ritmo contínuo de embalagem.',
    targets: { chair: 56, monitor: 46, input: 60, footrest: 62, bench: 44 },
    tolerance: 9,
    nr: 'Evitar flexão excessiva do tronco e manter o alcance dentro da zona de conforto reduzem sobrecarga nos discos lombares.'
  },
  {
    name: 'CAD / Escritório Técnico',
    desc: 'Configure punhos neutros, assento e tela para longas horas de projeto.',
    targets: { chair: 50, monitor: 58, input: 52, footrest: 54, bench: 56 },
    tolerance: 8,
    nr: 'A NR-17 recomenda teclado e mouse no mesmo plano, próximos ao cotovelo, mantendo os punhos em posição neutra.'
  },
  {
    name: 'Inspeção Pesada',
    desc: 'Desafio final: equilíbrio rigoroso para peças robustas e turno de alta exigência.',
    targets: { chair: 45, monitor: 50, input: 55, footrest: 66, bench: 48 },
    tolerance: 7,
    nr: 'Em inspeções exigentes, a combinação de apoio plantar firme, postura ereta e pausas regulares sustenta atenção e segurança.'
  }
];

const CONTROLS = [
  { key: 'chair', label: 'Altura da Cadeira', unit: '%', hint: 'Joelhos próximos de 90°' },
  { key: 'monitor', label: 'Altura / Ângulo do Monitor', unit: '%', hint: 'Linha do olhar confortável' },
  { key: 'input', label: 'Teclado & Mouse', unit: '%', hint: 'Punhos neutros sem esticar' },
  { key: 'footrest', label: 'Apoio de Pés', unit: '%', hint: 'Planta do pé bem apoiada' },
  { key: 'bench', label: 'Bancada & Iluminação', unit: '%', hint: 'Alcance e luz equilibrados' }
];

// --- Estado ---
const state = {
  screen: 'intro',
  stageIndex: 0,
  score: 0,
  combo: 0,
  maxCombo: 0,
  hintsUsed: 0,
  values: { chair: 20, monitor: 80, input: 25, footrest: 15, bench: 85 },
  stageResults: [],
  pendingSummary: false
};

// --- DOM ---
const el = {
  intro: document.getElementById('screen-intro'),
  game: document.getElementById('screen-game'),
  summary: document.getElementById('screen-summary'),
  modal: document.getElementById('stage-modal'),
  toast: document.getElementById('toast'),
  hudStage: document.getElementById('hud-stage'),
  hudScore: document.getElementById('hud-score'),
  hudCombo: document.getElementById('hud-combo'),
  stageKicker: document.getElementById('stage-kicker'),
  stageTitle: document.getElementById('stage-title'),
  stageDesc: document.getElementById('stage-desc'),
  conformChip: document.getElementById('conform-chip'),
  accuracyPct: document.getElementById('accuracy-pct'),
  accuracyFill: document.getElementById('accuracy-fill'),
  controlsList: document.getElementById('controls-list'),
  btnValidate: document.getElementById('btn-validate')
};

let toastTimer = null;
function showToast(msg) {
  el.toast.textContent = msg;
  el.toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.toast.classList.remove('show'), 2200);
}

function computeConformity() {
  const st = STAGES[state.stageIndex];
  let sum = 0;
  let allReady = true;
  const perKey = {};

  for (const c of CONTROLS) {
    const diff = Math.abs(state.values[c.key] - st.targets[c.key]);
    const score = Math.max(0, Math.round(100 - (diff / 50) * 100));
    perKey[c.key] = { diff, score, ok: diff <= st.tolerance };
    sum += score;
    if (diff > st.tolerance) allReady = false;
  }

  const avg = Math.round(sum / CONTROLS.length);
  return { avg, allReady, perKey };
}

function updateHUD() {
  el.hudStage.textContent = `${state.screen === 'game' ? state.stageIndex + 1 : state.stageResults.length}/5`;
  el.hudScore.textContent = state.score;
  el.hudCombo.textContent = `${state.combo}x`;
}

function renderControls() {
  const st = STAGES[state.stageIndex];
  const { perKey } = computeConformity();

  el.controlsList.innerHTML = CONTROLS.map((c, idx) => {
    const val = state.values[c.key];
    const info = perKey[c.key];
    const cls = info.ok ? 'st-ok' : info.diff <= st.tolerance * 2 ? 'st-mid' : 'st-bad';
    const txt = info.ok ? 'IDEAL ✓' : info.diff <= st.tolerance * 2 ? 'PERTO' : 'AJUSTAR';

    return `
      <div class="control-item ${info.ok ? 'is-ok' : ''}">
        <div class="control-top">
          <label for="slider-${c.key}">${idx + 1}. ${c.label}: <span style="color:var(--mint);">${val}${c.unit}</span></label>
          <span class="control-status ${cls}">${txt}</span>
        </div>
        <input
          id="slider-${c.key}"
          data-key="${c.key}"
          class="ergo-slider"
          type="range"
          min="0"
          max="100"
          value="${val}"
        />
        <div class="control-hint">${c.hint}</div>
      </div>
    `;
  }).join('');

  el.controlsList.querySelectorAll('input[type="range"]').forEach((inp) => {
    inp.addEventListener('input', (e) => {
      const k = e.target.dataset.key;
      state.values[k] = Number(e.target.value);
      AudioFX.tick();
      syncVisualsAndChips();
    });
  });
}

function syncVisualsAndChips() {
  const st = STAGES[state.stageIndex];
  const { avg, allReady, perKey } = computeConformity();

  // Atualiza chips e barra de precisão
  el.accuracyPct.textContent = `${avg}%`;
  el.accuracyFill.style.width = `${avg}%`;
  el.conformChip.textContent = `Conformidade: ${avg}%`;

  el.conformChip.className = 'score-chip ' + (avg >= 85 ? 'ok' : avg >= 60 ? 'mid' : 'bad');
  el.accuracyFill.style.backgroundColor = avg >= 85 ? '#A3FFE0' : avg >= 60 ? '#FFC8A8' : '#8C1916';

  // Atualiza status de cada slider sem destruir o foco do toque
  for (const c of CONTROLS) {
    const inp = document.getElementById(`slider-${c.key}`);
    if (!inp) continue;
    const wrap = inp.closest('.control-item');
    const lblSpan = wrap.querySelector('.control-top label span');
    const badge = wrap.querySelector('.control-status');
    const info = perKey[c.key];

    lblSpan.textContent = `${state.values[c.key]}%`;
    wrap.classList.toggle('is-ok', info.ok);
    badge.className = 'control-status ' + (info.ok ? 'st-ok' : info.diff <= st.tolerance * 2 ? 'st-mid' : 'st-bad');
    badge.textContent = info.ok ? 'IDEAL ✓' : info.diff <= st.tolerance * 2 ? 'PERTO' : 'AJUSTAR';
  }

  // Botão validar
  const canValidate = avg >= 85 || allReady;
  el.btnValidate.classList.toggle('ready', canValidate);
  el.btnValidate.textContent = canValidate
    ? 'Validar Postura Ideal ✓'
    : `Ajuste até ≥ 85% para Validar (atual ${avg}%)`;

  // Articulações do SVG em tempo real
  const chair = state.values.chair;
  const mon = state.values.monitor;
  const inpV = state.values.input;
  const foot = state.values.footrest;
  const bench = state.values.bench;

  const seatY = 266 - chair * 0.42;
  const benchY = 242 - bench * 0.45;
  const monY = 148 - mon * 0.72;
  const footY = 314 - foot * 0.24;
  const kbX = 290 + inpV * 0.85;

  const hipY = seatY - 10;
  const shoulderY = hipY - 76 - (100 - Math.abs(chair - 52)) * 0.06;
  const headY = shoulderY - 30 - (mon - 50) * 0.14;

  document.getElementById('svg-chair-seat').setAttribute('y', seatY);
  document.getElementById('svg-chair-back').setAttribute('y', seatY - 106);
  document.getElementById('svg-desk').setAttribute('y', benchY);
  document.getElementById('svg-desk-leg').setAttribute('y', benchY + 16);
  document.getElementById('svg-desk-leg').setAttribute('height', Math.max(20, 318 - (benchY + 16)));

  document.getElementById('svg-monitor-group').setAttribute('transform', `translate(0, ${monY - 102})`);
  document.getElementById('svg-keyboard').setAttribute('x', kbX);
  document.getElementById('svg-keyboard').setAttribute('y', benchY - 15);

  document.getElementById('svg-footrest').setAttribute('y', footY);
  document.getElementById('svg-light-cone').setAttribute('points', `358,28 280,${benchY} 505,${benchY}`);

  document.getElementById('svg-thigh').setAttribute('y1', hipY);
  document.getElementById('svg-thigh').setAttribute('y2', hipY + 12);
  document.getElementById('svg-shin').setAttribute('y1', hipY + 12);
  document.getElementById('svg-shin').setAttribute('y2', footY);

  document.getElementById('svg-torso').setAttribute('y1', hipY);
  document.getElementById('svg-torso').setAttribute('y2', shoulderY);

  const elbowX = 248;
  const elbowY = shoulderY + 34;
  document.getElementById('svg-upper-arm').setAttribute('y1', shoulderY + 10);
  document.getElementById('svg-upper-arm').setAttribute('x2', elbowX);
  document.getElementById('svg-upper-arm').setAttribute('y2', elbowY);

  document.getElementById('svg-forearm').setAttribute('x1', elbowX);
  document.getElementById('svg-forearm').setAttribute('y1', elbowY);
  document.getElementById('svg-forearm').setAttribute('x2', kbX + 34);
  document.getElementById('svg-forearm').setAttribute('y2', benchY - 8);

  document.getElementById('svg-head').setAttribute('cy', headY);

  const gazeColor = avg >= 85 ? '#A3FFE0' : avg >= 60 ? '#FFC8A8' : '#8C1916';
  const gazeLine = document.getElementById('svg-gaze-line');
  gazeLine.setAttribute('y1', headY - 2);
  gazeLine.setAttribute('y2', monY + 24);
  gazeLine.setAttribute('stroke', gazeColor);

  const barH = Math.max(12, Math.round((avg / 100) * 274));
  const statusBar = document.getElementById('svg-status-bar');
  statusBar.setAttribute('y', 300 - barH);
  statusBar.setAttribute('height', barH);
  statusBar.setAttribute('fill', gazeColor);

  document.getElementById('svg-angle-text').textContent = `${avg}%`;
}

function startStage(idx) {
  state.stageIndex = idx;
  state.screen = 'game';
  const st = STAGES[idx];

  // Valores iniciais desalinhados para o jogador calibrar
  state.values = {
    chair: 18 + ((idx * 17) % 55),
    monitor: 82 - ((idx * 13) % 50),
    input: 22 + ((idx * 19) % 52),
    footrest: 14 + ((idx * 23) % 48),
    bench: 84 - ((idx * 11) % 46)
  };

  el.intro.classList.add('hidden');
  el.summary.classList.add('hidden');
  el.game.classList.remove('hidden');

  el.stageKicker.textContent = `Fase ${idx + 1} de ${STAGES.length}`;
  el.stageTitle.textContent = st.name;
  el.stageDesc.textContent = st.desc;

  renderControls();
  syncVisualsAndChips();
  updateHUD();
}

function finishStage() {
  const st = STAGES[state.stageIndex];
  const { avg } = computeConformity();

  state.combo += 1;
  state.maxCombo = Math.max(state.maxCombo, state.combo);
  const earned = 140 + Math.round((avg - 80) * 4) + (state.combo - 1) * 30;
  AudioFX.ok();

  state.score += earned;
  state.stageResults[state.stageIndex] = {
    name: st.name,
    avg,
    earned,
    ok: true
  };
  updateHUD();

  document.getElementById('modal-badge').textContent = '✓ Postura Validada';
  document.getElementById('modal-xp').textContent = `+${earned} pts`;
  document.getElementById('modal-title').textContent = `${st.name} (${avg}%)`;
  document.getElementById('modal-msg').textContent =
    `Excelente calibração! Combo atual: ${state.combo}x.`;
  document.getElementById('modal-nr').textContent = st.nr;

  state.pendingSummary = state.stageIndex + 1 >= STAGES.length;
  document.getElementById('modal-next').textContent =
    state.pendingSummary ? 'Ver Resumo Final 🏆' : 'Próxima Fase →';

  el.modal.classList.add('open');
}

function renderSummary() {
  state.screen = 'summary';
  el.game.classList.add('hidden');
  el.summary.classList.remove('hidden');
  updateHUD();
  AudioFX.fanfare();

  const totalAvg = Math.round(
    state.stageResults.reduce((acc, r) => acc + (r ? r.avg : 0), 0) / STAGES.length
  );

  let medal = '🥉';
  let title = 'Técnico em Formação';
  if (state.score >= 1150 && totalAvg >= 92) { medal = '🏆'; title = 'Mestre da NR-17'; }
  else if (state.score >= 920) { medal = '🏅'; title = 'Especialista Ergonômico'; }
  else if (state.score >= 700) { medal = '🥈'; title = 'Inspetor Atento'; }

  document.getElementById('summary-medal').textContent = medal;
  document.getElementById('summary-title').textContent = title;
  document.getElementById('summary-sub').textContent =
    `Você concluiu as 5 estações industriais com ${state.stageResults.filter((r) => r && r.ok).length}/5 validações ideais.`;

  document.getElementById('sum-score').textContent = state.score;
  document.getElementById('sum-combo').textContent = `${state.maxCombo}x`;
  document.getElementById('sum-avg').textContent = `${totalAvg}%`;
  document.getElementById('sum-hints').textContent = state.hintsUsed;

  document.getElementById('summary-breakdown').innerHTML = state.stageResults.map((r, i) => `
    <div class="breakdown-row">
      <span>${i + 1}. ${r.name} ✅</span>
      <span style="color:var(--mint);">${r.avg}% • +${r.earned} pts</span>
    </div>
  `).join('');
}

function resetAll() {
  state.screen = 'intro';
  state.stageIndex = 0;
  state.score = 0;
  state.combo = 0;
  state.maxCombo = 0;
  state.hintsUsed = 0;
  state.stageResults = [];
  state.pendingSummary = false;
  el.modal.classList.remove('open');
  el.game.classList.add('hidden');
  el.summary.classList.add('hidden');
  el.intro.classList.remove('hidden');
  updateHUD();
}

// --- Eventos ---
document.getElementById('btn-start').addEventListener('click', () => {
  AudioFX.ok();
  state.score = 0;
  state.combo = 0;
  state.maxCombo = 0;
  state.hintsUsed = 0;
  state.stageResults = [];
  startStage(0);
});

el.btnValidate.addEventListener('click', () => {
  if (state.screen !== 'game') return;
  const { avg, allReady } = computeConformity();
  if (avg >= 85 || allReady) {
    finishStage();
  } else {
    AudioFX.warn();
    showToast('Ainda abaixo de 85%! Continue calibrando.');
    el.game.classList.remove('anim-shake');
    void el.game.offsetWidth;
    el.game.classList.add('anim-shake');
  }
});

document.getElementById('btn-auto-hint').addEventListener('click', () => {
  if (state.screen !== 'game') return;
  const st = STAGES[state.stageIndex];
  let worstKey = CONTROLS[0].key;
  let maxDiff = -1;
  for (const c of CONTROLS) {
    const d = Math.abs(state.values[c.key] - st.targets[c.key]);
    if (d > maxDiff) { maxDiff = d; worstKey = c.key; }
  }
  state.values[worstKey] = st.targets[worstKey];
  state.hintsUsed += 1;
  state.score = Math.max(0, state.score - 25);
  AudioFX.ok();
  showToast('Dica aplicada: controle mais crítico ajustado (-25 pts).');
  syncVisualsAndChips();
  updateHUD();
});

document.getElementById('modal-next').addEventListener('click', () => {
  el.modal.classList.remove('open');
  if (state.pendingSummary) {
    renderSummary();
  } else {
    startStage(state.stageIndex + 1);
  }
});

document.getElementById('btn-play-again').addEventListener('click', resetAll);
document.getElementById('btn-restart').addEventListener('click', resetAll);

document.getElementById('btn-mute').addEventListener('click', (e) => {
  const m = AudioFX.toggle();
  e.currentTarget.textContent = m ? '🔇' : '🔊';
  showToast(m ? 'Som desativado' : 'Som ativado');
});

// Atalhos de teclado opcionais (1-5 seleciona slider, setas ajustam, Enter valida)
let activeSliderIdx = 0;
window.addEventListener('keydown', (e) => {
  if (state.screen !== 'game') return;
  if (['1', '2', '3', '4', '5'].includes(e.key)) {
    activeSliderIdx = Number(e.key) - 1;
    const inp = document.getElementById(`slider-${CONTROLS[activeSliderIdx].key}`);
    if (inp) inp.focus();
  } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    const key = CONTROLS[activeSliderIdx].key;
    const delta = e.key === 'ArrowRight' ? 4 : -4;
    state.values[key] = Math.max(0, Math.min(100, state.values[key] + delta));
    AudioFX.tick();
    syncVisualsAndChips();
  } else if (e.key === 'Enter') {
    el.btnValidate.click();
  }
});

updateHUD();
