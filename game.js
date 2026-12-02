/* ==========================================================================
   Cobrinha Neon — jogo em JavaScript puro (sem dependências)
   ========================================================================== */

(() => {
  'use strict';

  // -------------------------------------------------------------------------
  // Configuração
  // -------------------------------------------------------------------------
  const COLS = 20;
  const ROWS = 20;
  const CELL = 30;
  const BOARD_W = COLS * CELL; // 600
  const BOARD_H = ROWS * CELL; // 600

  const START_TICK = 150;  // ms por passo no início
  const MIN_TICK = 70;     // velocidade máxima
  const TICK_STEP = 6;     // aceleração por fruta comida
  const FOOD_POINTS = 10;

  const STORAGE_BEST = 'cobrinha-neon:best';
  const STORAGE_MUTED = 'cobrinha-neon:muted';

  const SWIPE_MIN = 24; // px mínimos para reconhecer um deslize

  // -------------------------------------------------------------------------
  // Elementos
  // -------------------------------------------------------------------------
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');

  const scoreEl = document.getElementById('score');
  const bestEl = document.getElementById('best');
  const liveEl = document.getElementById('live');

  const overlay = document.getElementById('overlay');
  const panels = {
    ready: document.getElementById('panel-ready'),
    paused: document.getElementById('panel-paused'),
    over: document.getElementById('panel-over'),
  };

  const overEyebrowEl = document.getElementById('over-eyebrow');
  const overTitleEl = document.getElementById('over-title');
  const finalScoreEl = document.getElementById('final-score');
  const finalBestEl = document.getElementById('final-best');
  const newRecordEl = document.getElementById('new-record');

  const startBtn = document.getElementById('start-btn');
  const resumeBtn = document.getElementById('resume-btn');
  const restartBtn = document.getElementById('restart-btn');

  const pauseBtn = document.getElementById('pause-btn');
  const soundBtn = document.getElementById('sound-btn');
  const dpad = document.getElementById('dpad');

  // -------------------------------------------------------------------------
  // Estado
  // -------------------------------------------------------------------------
  let state = 'ready'; // ready | playing | paused | over
  let snake = [];
  let dir = { x: 1, y: 0 };
  let dirQueue = [];
  let food = null;
  let score = 0;
  let best = readNumber(STORAGE_BEST);
  let foodEaten = 0;
  let tickMs = START_TICK;
  let acc = 0;
  let particles = [];
  let lastFrame = performance.now();
  let muted = readFlag(STORAGE_MUTED);
  let audioCtx = null;

  const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  let motionOK = !motionQuery.matches;

  // -------------------------------------------------------------------------
  // Canvas em alta densidade
  // -------------------------------------------------------------------------
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(BOARD_W * dpr);
  canvas.height = Math.round(BOARD_H * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  // -------------------------------------------------------------------------
  // Persistência
  // -------------------------------------------------------------------------
  function readNumber(key) {
    try {
      const value = Number.parseInt(window.localStorage.getItem(key) || '0', 10);
      return Number.isFinite(value) && value > 0 ? value : 0;
    } catch {
      return 0;
    }
  }

  function readFlag(key) {
    try {
      return window.localStorage.getItem(key) === '1';
    } catch {
      return false;
    }
  }

  function save(key, value) {
    try {
      window.localStorage.setItem(key, value);
    } catch {
      /* armazenamento indisponível (modo privado etc.) */
    }
  }

  // -------------------------------------------------------------------------
  // Áudio (WebAudio, sem arquivos)
  // -------------------------------------------------------------------------
  function ensureAudio() {
    if (audioCtx) {
      if (audioCtx.state === 'suspended') {
        audioCtx.resume().catch(() => {});
      }
      return;
    }
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return;
    try {
      audioCtx = new Ctor();
      if (audioCtx.state === 'suspended') {
        audioCtx.resume().catch(() => {});
      }
    } catch {
      audioCtx = null;
    }
  }

  function tone(from, to, duration, type, volume, delay = 0) {
    if (muted || !audioCtx) return;
    const start = audioCtx.currentTime + delay;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(from, start);
    if (to !== from) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(1, to), start + duration);
    }

    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(start);
    osc.stop(start + duration + 0.02);
  }

  const sfx = {
    start() {
      tone(392, 587, 0.12, 'triangle', 0.05);
    },
    eat() {
      tone(560, 880, 0.08, 'square', 0.035);
      tone(880, 1174, 0.06, 'triangle', 0.02, 0.06);
    },
    over() {
      tone(240, 70, 0.42, 'sawtooth', 0.05);
    },
    pause() {
      tone(330, 262, 0.09, 'sine', 0.04);
    },
  };

  // -------------------------------------------------------------------------
  // HUD e interface
  // -------------------------------------------------------------------------
  function updateHud() {
    scoreEl.textContent = String(score);
    bestEl.textContent = String(Math.max(best, score));
  }

  function updatePauseButton() {
    const active = state === 'playing' || state === 'paused';
    pauseBtn.disabled = !active;
    pauseBtn.dataset.paused = String(state === 'paused');
    pauseBtn.setAttribute('aria-label', state === 'paused' ? 'Continuar' : 'Pausar');
    pauseBtn.title = state === 'paused' ? 'Continuar' : 'Pausar';
  }

  function updateSoundButton() {
    soundBtn.dataset.muted = String(muted);
    soundBtn.setAttribute('aria-pressed', String(!muted));
    soundBtn.setAttribute('aria-label', muted ? 'Ativar som' : 'Desativar som');
    soundBtn.title = muted ? 'Ativar som' : 'Desativar som';
  }

  function showOverlay(kind, { focus = true } = {}) {
    overlay.hidden = false;
    overlay.dataset.state = kind;

    for (const [key, panel] of Object.entries(panels)) {
      panel.hidden = key !== kind;
    }

    if (!focus) return;

    const target = kind === 'ready' ? startBtn : kind === 'paused' ? resumeBtn : restartBtn;
    window.requestAnimationFrame(() => target.focus({ preventScroll: true }));
  }

  function hideOverlay() {
    overlay.hidden = true;
  }

  // -------------------------------------------------------------------------
  // Fluxo do jogo
  // -------------------------------------------------------------------------
  function reset() {
    snake = [
      { x: 10, y: 10 },
      { x: 9, y: 10 },
      { x: 8, y: 10 },
    ];
    dir = { x: 1, y: 0 };
    dirQueue = [];
    score = 0;
    foodEaten = 0;
    tickMs = START_TICK;
    acc = 0;
    particles = [];
    food = findFood();
    state = 'ready';
    updateHud();
    updatePauseButton();
  }

  function startGame() {
    reset();
    state = 'playing';
    ensureAudio();
    sfx.start();
    hideOverlay();
    updatePauseButton();
    updateHud();
    lastFrame = performance.now();
    canvas.focus({ preventScroll: true });
    liveEl.textContent = 'Partida iniciada.';
  }

  function togglePause(auto = false) {
    if (state === 'playing') {
      state = 'paused';
      acc = 0;
      updatePauseButton();
      showOverlay('paused', { focus: !auto });
      if (!auto) sfx.pause();
    } else if (state === 'paused') {
      resumeGame();
    }
  }

  function resumeGame() {
    if (state !== 'paused') return;
    state = 'playing';
    acc = 0;
    lastFrame = performance.now();
    hideOverlay();
    updatePauseButton();
    canvas.focus({ preventScroll: true });
  }

  function gameOver(win = false) {
    state = 'over';

    const isRecord = score > best;
    if (isRecord) {
      best = score;
      save(STORAGE_BEST, String(best));
    }

    overEyebrowEl.textContent = win ? 'Vitória' : 'Fim de jogo';
    overTitleEl.textContent = win ? 'Tabuleiro completo!' : 'Não foi dessa vez';
    finalScoreEl.textContent = String(score);
    finalBestEl.textContent = String(Math.max(best, score));
    newRecordEl.hidden = !isRecord || score === 0;

    updateHud();
    updatePauseButton();
    showOverlay('over');
    sfx.over();
    liveEl.textContent = `Fim de jogo. ${score} pontos.${isRecord ? ' Novo recorde!' : ''}`;
  }

  function findFood() {
    const occupied = new Set(snake.map((seg) => seg.y * COLS + seg.x));
    const free = [];

    for (let y = 0; y < ROWS; y += 1) {
      for (let x = 0; x < COLS; x += 1) {
        if (!occupied.has(y * COLS + x)) free.push({ x, y });
      }
    }

    if (free.length === 0) return null;
    return free[Math.floor(Math.random() * free.length)];
  }

  function queueDirection(x, y) {
    if (state === 'ready') startGame();
    if (state !== 'playing') return;

    const reference = dirQueue.length > 0 ? dirQueue[dirQueue.length - 1] : dir;
    const isReverse = x === -reference.x && y === -reference.y;
    const isSame = x === reference.x && y === reference.y;

    if (isReverse || isSame) return;
    if (dirQueue.length < 2) dirQueue.push({ x, y });
  }

  function step() {
    if (dirQueue.length > 0) dir = dirQueue.shift();

    const head = snake[0];
    const nextX = head.x + dir.x;
    const nextY = head.y + dir.y;
    const eating = food !== null && nextX === food.x && nextY === food.y;

    // Parede
    if (nextX < 0 || nextX >= COLS || nextY < 0 || nextY >= ROWS) {
      gameOver();
      return;
    }

    // Corpo (a cauda sai do lugar, então pode ser ocupada)
    const body = eating ? snake : snake.slice(0, -1);
    if (body.some((seg) => seg.x === nextX && seg.y === nextY)) {
      gameOver();
      return;
    }

    snake.unshift({ x: nextX, y: nextY });

    if (eating) {
      score += FOOD_POINTS;
      foodEaten += 1;
      tickMs = Math.max(MIN_TICK, START_TICK - foodEaten * TICK_STEP);
      burst(food.x, food.y);
      sfx.eat();
      food = findFood();
      updateHud();

      if (food === null) {
        gameOver(true);
        return;
      }
    } else {
      snake.pop();
    }
  }

  // -------------------------------------------------------------------------
  // Partículas
  // -------------------------------------------------------------------------
  function burst(cellX, cellY) {
    if (!motionOK) return;

    const x = (cellX + 0.5) * CELL;
    const y = (cellY + 0.5) * CELL;

    for (let i = 0; i < 14; i += 1) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 0.08 + Math.random() * 0.22;
      const life = 350 + Math.random() * 300;

      particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life,
        maxLife: life,
        size: 1.8 + Math.random() * 2.4,
      });
    }
  }

  function updateParticles(dt) {
    for (const particle of particles) {
      particle.life -= dt;
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
      particle.vx *= 0.985;
      particle.vy *= 0.985;
    }
    particles = particles.filter((particle) => particle.life > 0);
  }

  // -------------------------------------------------------------------------
  // Desenho
  // -------------------------------------------------------------------------
  function roundRectPath(x, y, width, height, radius) {
    const r = Math.min(radius, width / 2, height / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + width, y, x + width, y + height, r);
    ctx.arcTo(x + width, y + height, x, y + height, r);
    ctx.arcTo(x, y + height, x, y, r);
    ctx.arcTo(x, y, x + width, y, r);
    ctx.closePath();
  }

  function drawBoard() {
    ctx.fillStyle = '#0a1120';
    ctx.fillRect(0, 0, BOARD_W, BOARD_H);

    // Xadrez sutil
    ctx.fillStyle = 'rgba(148, 163, 184, 0.025)';
    for (let y = 0; y < ROWS; y += 1) {
      for (let x = 0; x < COLS; x += 1) {
        if ((x + y) % 2 === 0) ctx.fillRect(x * CELL, y * CELL, CELL, CELL);
      }
    }

    // Grade
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.055)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 1; x < COLS; x += 1) {
      const px = x * CELL + 0.5;
      ctx.moveTo(px, 0);
      ctx.lineTo(px, BOARD_H);
    }
    for (let y = 1; y < ROWS; y += 1) {
      const py = y * CELL + 0.5;
      ctx.moveTo(0, py);
      ctx.lineTo(BOARD_W, py);
    }
    ctx.stroke();
  }

  function drawFood(now) {
    if (!food) return;

    const cx = (food.x + 0.5) * CELL;
    const cy = (food.y + 0.5) * CELL;
    const pulse = motionOK ? 1 + Math.sin(now / 170) * 0.06 : 1;
    const radius = CELL * 0.3 * pulse;

    // Halo
    const halo = ctx.createRadialGradient(cx, cy, CELL * 0.2, cx, cy, CELL * 0.95);
    halo.addColorStop(0, 'rgba(251, 113, 133, 0.35)');
    halo.addColorStop(1, 'rgba(251, 113, 133, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(cx, cy, CELL * 0.95, 0, Math.PI * 2);
    ctx.fill();

    // Corpo da fruta
    ctx.save();
    ctx.translate(cx, cy);
    const body = ctx.createRadialGradient(-radius * 0.35, -radius * 0.4, radius * 0.15, 0, 0, radius);
    body.addColorStop(0, '#fecdd3');
    body.addColorStop(0.45, '#fb7185');
    body.addColorStop(1, '#be123c');
    ctx.fillStyle = body;
    if (motionOK) {
      ctx.shadowColor = 'rgba(251, 113, 133, 0.75)';
      ctx.shadowBlur = 14;
    }
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Brilho
    ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.beginPath();
    ctx.arc(cx - radius * 0.35, cy - radius * 0.4, radius * 0.18, 0, Math.PI * 2);
    ctx.fill();

    // Folha
    ctx.save();
    ctx.translate(cx + radius * 0.15, cy - radius * 0.95);
    ctx.rotate(-0.5);
    ctx.fillStyle = '#4ade80';
    ctx.beginPath();
    ctx.ellipse(0, 0, radius * 0.42, radius * 0.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawSnake() {
    const last = snake.length - 1;

    for (let i = last; i >= 0; i -= 1) {
      const seg = snake[i];
      const x = seg.x * CELL + 2;
      const y = seg.y * CELL + 2;
      const size = CELL - 4;
      const t = last === 0 ? 0 : i / last;

      if (i === 0) {
        ctx.save();
        ctx.shadowColor = 'rgba(74, 222, 128, 0.85)';
        ctx.shadowBlur = 14;
        ctx.fillStyle = '#4ade80';
        roundRectPath(x, y, size, size, 9);
        ctx.fill();
        ctx.restore();
      } else {
        ctx.fillStyle = `hsl(152 66% ${Math.max(38, 54 - t * 14)}%)`;
        roundRectPath(x, y, size, size, 8);
        ctx.fill();
      }
    }

    // Olhos da cabeça, virados para a direção atual
    const head = snake[0];
    if (!head) return;

    const cx = head.x * CELL + CELL / 2;
    const cy = head.y * CELL + CELL / 2;
    const sideX = -dir.y;
    const sideY = dir.x;

    for (const side of [-1, 1]) {
      const ex = cx + dir.x * 5 + sideX * 6 * side;
      const ey = cy + dir.y * 5 + sideY * 6 * side;

      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.arc(ex, ey, 3.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#0b1220';
      ctx.beginPath();
      ctx.arc(ex + dir.x * 1.4, ey + dir.y * 1.4, 1.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawParticles() {
    for (const particle of particles) {
      const alpha = Math.max(0, particle.life / particle.maxLife);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = '#fb7185';
      ctx.beginPath();
      ctx.arc(particle.x, particle.y, particle.size * alpha, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function render(now) {
    ctx.clearRect(0, 0, BOARD_W, BOARD_H);
    drawBoard();
    drawFood(now);
    drawSnake();
    drawParticles();
  }

  // -------------------------------------------------------------------------
  // Loop principal
  // -------------------------------------------------------------------------
  function loop(now) {
    const dt = Math.min(now - lastFrame, 100);
    lastFrame = now;

    if (state === 'playing') {
      acc += dt;
      while (acc >= tickMs && state === 'playing') {
        acc -= tickMs;
        step();
      }
    }

    if (state !== 'paused' && particles.length > 0) {
      updateParticles(dt);
    }

    render(now);
    window.requestAnimationFrame(loop);
  }

  // -------------------------------------------------------------------------
  // Entradas
  // -------------------------------------------------------------------------
  const DIR_KEYS = {
    ArrowUp: { x: 0, y: -1 },
    ArrowDown: { x: 0, y: 1 },
    ArrowLeft: { x: -1, y: 0 },
    ArrowRight: { x: 1, y: 0 },
    KeyW: { x: 0, y: -1 },
    KeyS: { x: 0, y: 1 },
    KeyA: { x: -1, y: 0 },
    KeyD: { x: 1, y: 0 },
  };

  window.addEventListener('keydown', (event) => {
    const target = event.target;
    const isFormField =
      target instanceof HTMLElement &&
      (/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) || target.isContentEditable);
    const isButton = target instanceof HTMLElement && target.tagName === 'BUTTON';

    if (event.code === 'Space' || event.key === ' ' || event.key === 'Spacebar') {
      if (isFormField || isButton) return;
      event.preventDefault();
      if (state === 'ready' || state === 'over') startGame();
      else togglePause();
      return;
    }

    if (event.key === 'Enter') {
      if (isFormField || isButton) return;
      if (state === 'ready' || state === 'over') {
        event.preventDefault();
        startGame();
      }
      return;
    }

    if (event.code === 'KeyR' || event.key === 'r' || event.key === 'R') {
      if (isFormField) return;
      event.preventDefault();
      startGame();
      return;
    }

    if (event.code === 'KeyP' || event.key === 'p' || event.key === 'P') {
      if (isFormField) return;
      if (state === 'playing' || state === 'paused') {
        event.preventDefault();
        togglePause();
      }
      return;
    }

    if (event.key === 'Escape' && state === 'playing') {
      togglePause();
      return;
    }

    const direction = DIR_KEYS[event.code] || DIR_KEYS[event.key];
    if (direction) {
      event.preventDefault();
      if (state === 'ready') startGame();
      if (state === 'playing') queueDirection(direction.x, direction.y);
    }
  }, { passive: false });

  startBtn.addEventListener('click', startGame);
  resumeBtn.addEventListener('click', resumeGame);
  restartBtn.addEventListener('click', startGame);

  pauseBtn.addEventListener('click', () => togglePause());

  soundBtn.addEventListener('click', (event) => {
    muted = !muted;
    save(STORAGE_MUTED, muted ? '1' : '0');
    updateSoundButton();
    if (!muted) {
      ensureAudio();
      tone(660, 880, 0.08, 'sine', 0.04);
    }
    if (event.detail > 0 && state === 'playing') {
      canvas.focus({ preventScroll: true });
    }
  });

  dpad.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-dir]');
    if (!button) return;

    const map = {
      up: [0, -1],
      down: [0, 1],
      left: [-1, 0],
      right: [1, 0],
    };
    const direction = map[button.dataset.dir];
    if (direction) queueDirection(direction[0], direction[1]);
  });

  // Deslize no tabuleiro
  let swipeStart = null;

  canvas.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'mouse') return;
    swipeStart = { x: event.clientX, y: event.clientY, id: event.pointerId };
    try {
      canvas.setPointerCapture(event.pointerId);
    } catch {
      /* ignore */
    }
  });

  canvas.addEventListener('pointerup', (event) => {
    if (!swipeStart || swipeStart.id !== event.pointerId) return;

    const dx = event.clientX - swipeStart.x;
    const dy = event.clientY - swipeStart.y;
    swipeStart = null;

    if (Math.hypot(dx, dy) < SWIPE_MIN) return;

    if (Math.abs(dx) > Math.abs(dy)) {
      queueDirection(Math.sign(dx), 0);
    } else {
      queueDirection(0, Math.sign(dy));
    }
  });

  canvas.addEventListener('pointercancel', () => {
    swipeStart = null;
  });

  // Pausa automática ao trocar de aba
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && state === 'playing') togglePause(true);
  });

  motionQuery.addEventListener?.('change', (event) => {
    motionOK = !event.matches;
  });

  // -------------------------------------------------------------------------
  // Início
  // -------------------------------------------------------------------------
  reset();
  updateSoundButton();
  showOverlay('ready', { focus: false });
  window.requestAnimationFrame(loop);
})();
