import * as THREE from 'three';
import { createScene } from './scene.js';
import { createWorld } from './physics.js';
import { createTable, TABLE } from './table.js';
import { Dice } from './dice.js';
import { BONUS_LINE_X } from './textures.js';

const canvas = document.getElementById('game');
const rollBtn = document.getElementById('rollBtn');
const balanceEl = document.getElementById('balance');
const resultMsgEl = document.getElementById('resultMsg');
const historyListEl = document.getElementById('historyList');
const betButtons = document.querySelectorAll('.bet-btn');
const MAX_HISTORY = 10;
const history = [];

const { scene, camera, renderer } = createScene(canvas);
const { world, diceMat, tableMat, wallMat } = createWorld();

createTable(scene, world, tableMat, wallMat);

const dice = [
  new Dice(scene, world, diceMat),
  new Dice(scene, world, diceMat),
  new Dice(scene, world, diceMat),
];

let pendingResult = false;
let restFrames = 0;

// --- Gambling state ---
let balance = 1000;
let stake = 100;

function updateBalance() {
  balanceEl.textContent = balance;
}

betButtons.forEach(btn => {
  btn.addEventListener('click', () => {
    if (pendingResult) return;
    betButtons.forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    stake = Number(btn.dataset.bet);
  });
});

/**
 * Pay table.
 *
 * Base payout (always paid) — player's preferred formula:
 *   stake 10  → payout = sum
 *   stake 100 → payout = sum × 10
 *   General:    base = sum × (stake / 10)
 *
 * Probabilities (3d6, 216 outcomes):
 *   3-of-a-kind: 2.78 %    → bonus +stake × 2
 *   Straight:   11.11 %    → bonus +stake × 0.5
 *   Same parity:22.22 %    → bonus +stake × 0.2
 *   Nothing:    63.89 %    → only base
 *
 * × 2 bonus zone (all dice past gold line): doubles the final payout.
 *
 * NOTE: with this base, the average payout exceeds 100 % of the stake — the
 * game is player-favorable. If you want a house edge, lower the base
 * coefficient or shrink the specials.
 */
function classify(values) {
  const [a, b, c] = values;
  const set = new Set(values);
  const sorted = [...values].sort((x, y) => x - y);
  if (set.size === 1) return 'three';
  // Straight: 3 consecutive distinct numbers
  if (set.size === 3 && sorted[2] - sorted[0] === 2 && sorted[1] - sorted[0] === 1) {
    return 'straight';
  }
  const allEven = values.every(v => v % 2 === 0);
  const allOdd  = values.every(v => v % 2 === 1);
  if (allEven || allOdd) return 'parity';
  return 'none';
}

function computePayout(values, inBonusZone) {
  const sum = values.reduce((a, b) => a + b, 0);
  const base = (sum * stake) / 10;        // user's base: stake 10 → sum, stake 100 → sum × 10

  let bonus = 0;
  let label = '';
  switch (classify(values)) {
    case 'three':    bonus = stake * 2;   label = 'TŘI STEJNÉ!';   break;
    case 'straight': bonus = stake * 0.5; label = 'POSTUPKA!';     break;
    case 'parity':   bonus = stake * 0.2; label = 'STEJNÁ PARITA'; break;
  }

  let total = base + bonus;
  if (inBonusZone) {
    total *= 2;
    label = (label ? label + ' + ' : '') + '× 2 BONUS ZONE!';
  }

  return { total: Math.round(total), label, sum };
}

function showResult(values, payout) {
  const diceStr = values.join('  ');
  const sumStr = `(${payout.sum})`;
  resultMsgEl.textContent = payout.label
    ? `${diceStr} ${sumStr} — ${payout.label}`
    : `${diceStr} ${sumStr}`;
  resultMsgEl.classList.add('show');
  setTimeout(() => resultMsgEl.classList.remove('show'), 3500);

  // Push to history (newest first)
  history.unshift({
    values,
    payout: payout.total,
    stake,
    label: payout.label,
  });
  if (history.length > MAX_HISTORY) history.pop();
  renderHistory();
}

function renderHistory() {
  historyListEl.innerHTML = '';
  for (const h of history) {
    const li = document.createElement('li');
    const net = h.payout - h.stake;
    li.className = 'hist-item' + (net < 0 ? ' loss' : '');
    const diceSpan = document.createElement('span');
    diceSpan.className = 'dice-vals';
    diceSpan.textContent = h.values.join(' ');
    const amountSpan = document.createElement('span');
    amountSpan.className = 'amount';
    amountSpan.textContent = (net >= 0 ? '+' : '') + net;
    li.appendChild(diceSpan);
    li.appendChild(amountSpan);
    historyListEl.appendChild(li);
  }
}

// Fixed starting positions on the left side: top, middle, bottom.
const SPAWN_POSITIONS = [
  { x: -32, z: -14 },
  { x: -32, z:   0 },
  { x: -32, z:  14 },
];

function roll() {
  if (balance < stake) {
    resultMsgEl.textContent = 'Nedostatečný zůstatek';
    resultMsgEl.classList.add('show');
    setTimeout(() => resultMsgEl.classList.remove('show'), 2000);
    return;
  }
  balance -= stake;
  updateBalance();

  const throwStrength = 0.55 + Math.random() * 0.4;
  const centerAngle = (Math.random() - 0.5) * 0.2;

  dice.forEach((d, i) => {
    const { x: sx, z: sz } = SPAWN_POSITIONS[i];

    const dieAngle = centerAngle + (Math.random() - 0.5) * 0.25;
    const dirX = Math.cos(dieAngle);
    const dirZ = Math.sin(dieAngle);

    const power = Math.max(0.35, Math.min(1, throwStrength + (Math.random() - 0.5) * 0.25));

    const delay = i * (40 + Math.random() * 60);
    setTimeout(() => d.throw(sx, sz, dirX, dirZ, power), delay);
  });

  rollBtn.disabled = true;
  pendingResult = true;
  restFrames = 0;
}

function settle() {
  const values = dice.map(d => d.getTopFace());
  const inBonusZone = dice.every(d => d.body.position.x >= BONUS_LINE_X);
  const payout = computePayout(values, inBonusZone);
  balance += payout.total;
  updateBalance();
  showResult(values, payout);
}

rollBtn.addEventListener('click', roll);
window.addEventListener('keydown', (e) => {
  if (e.code === 'Space') { e.preventDefault(); if (!rollBtn.disabled) roll(); }
});

// Initial idle pose — same as the throw starting positions
dice[0].reset(SPAWN_POSITIONS[0].x, SPAWN_POSITIONS[0].z);
dice[1].reset(SPAWN_POSITIONS[1].x, SPAWN_POSITIONS[1].z);
dice[2].reset(SPAWN_POSITIONS[2].x, SPAWN_POSITIONS[2].z);

updateBalance();

const clock = new THREE.Clock();
const fixedDt = 1 / 60;

function animate() {
  const dt = Math.min(clock.getDelta(), 0.1);
  world.step(fixedDt, dt, 3);

  for (const d of dice) d.sync();

  if (pendingResult) {
    if (dice.every(d => d.isResting())) {
      restFrames++;
      if (restFrames > 20) {
        const cocked = dice.filter(d => d.topAlignment() < 0.92);
        if (cocked.length > 0) {
          cocked.forEach(d => d.nudge());
          restFrames = 0;
        } else {
          pendingResult = false;
          rollBtn.disabled = false;
          settle();
        }
      }
    } else {
      restFrames = 0;
    }
  }

  renderer.render(scene, camera);
  requestAnimationFrame(animate);
}

animate();
