const byId = id => document.getElementById(id);
const canvas = byId('circuit');
const ctx = canvas.getContext('2d');
const diagram = canvas.parentElement;
const nodes = [...diagram.querySelectorAll('[data-node]')];
const selectors = [...document.querySelectorAll('[name="scenario"]')];
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const narrow = matchMedia('(max-width: 720px)');
const scrub = byId('scrub');
const play = byId('play');
const example = 'theorem zero_left (n : Nat) : 0 + n = n := by\n  exact Nat.zero_add n';

const steps = {
  goal: {
    title: 'State the theorem',
    detail: 'For every natural number n, adding zero on the left returns n. Lean needs one proof that works for every n.',
    file: 'Lean goal',
    code: 'n : Nat\n⊢ 0 + n = n',
  },
  skill: {
    title: 'Select the proof skill',
    detail: 'The prove phase bundles the goal, its source and the instructions for lean-proof-patterns. The specialist receives only this assignment.',
    file: 'Specialist packet',
    code: 'Phase     prove\nSkill     lean-proof-patterns\nSource    RelayDemo.lean',
  },
  m365: {
    title: 'Ask M365 Copilot',
    detail: 'Deep Think checks the live catalog before dispatching one request. The specialist can reuse a lemma already in Lean’s library.',
    file: 'M365 · proposed tactic',
    code: 'exact Nat.zero_add n',
  },
  native: {
    title: 'Use the native agent',
    detail: 'The host sends the packet to a fresh agent and binds its ID to this task. The agent can solve the goal using the same Lean lemma.',
    file: 'Native agent · proposed tactic',
    code: 'exact Nat.zero_add n',
  },
  fallback: {
    title: 'Fall back before sending',
    detail: 'M365 is unavailable during discovery. The host can hand the packet to a native agent. Once a launch starts, the original request stays bound to its backend.',
    file: 'Route decision',
    code: 'Discovery     M365 unavailable\nHandoff       Native agent\nCandidate     exact Nat.zero_add n',
  },
  receipt: {
    title: 'Check the delivery',
    detail: 'The coordinator matches the packet hash, source files and worker identity. It verifies that the specialist read every input with intact context.',
    file: 'Delivery checks',
    code: 'Packet hash     Matched\nSources         Current\nContext         Complete',
  },
  changed: {
    title: 'Stop on a stale source',
    detail: 'RelayDemo.lean changed after dispatch. The answer describes an older file, so the coordinator needs a fresh review of the current source.',
    file: 'Delivery checks',
    code: 'Packet hash     Matched\nSources         Changed\nLocal check     Blocked',
  },
  lean: {
    title: 'Replay the proof in Lean',
    detail: 'Lean checks the proof term against the declaration. Kernel replay passes for this example, and the axiom report lists no dependencies.',
    file: 'RelayDemo.lean',
    code: example,
  },
};

const params = new URLSearchParams(location.search);
let scenario = selectors.some(el => el.value === params.get('scenario')) ? params.get('scenario') : 'm365';
let step = 0;
let frame;
let hover = '';
let playing = false;
let animationId;
let startTime = 0;
let elapsed = 0;
const stepDuration = 3100;

function route() {
  return scenario === 'fallback' || scenario === 'native' ? 'native' : 'm365';
}

function sequence() {
  const chain = ['goal', 'skill', route(), 'receipt'];
  if (scenario !== 'changed') chain.push('lean');
  return chain;
}

function draw() {
  const progress = reducedMotion.matches || elapsed === 0 ? null : elapsed / stepDuration;
  ctx.setTransform(canvas.width / frame.width, 0, 0, canvas.height / frame.height, 0, 0);
  Circuit.draw(ctx, frame, {
    stage: step, route: route(), hover, progress,
    stale: scenario === 'changed', blocked: scenario === 'changed' && step === 3,
  });
}

function resize() {
  frame = Circuit.layout(narrow.matches);
  const scale = Math.min(devicePixelRatio || 1, 2.5);
  canvas.width = Math.round(diagram.clientWidth * scale);
  canvas.height = Math.round(diagram.clientHeight * scale);
  for (const button of nodes) {
    const [x, y] = frame.points[button.dataset.node];
    button.style.left = x / frame.width * 100 + '%';
    button.style.top = (y - frame.size * 0.64) / frame.height * 100 + '%';
    button.style.height = 'calc(' + (frame.size * 1.59 / frame.height * 100) + '% + 19px)';
  }
  draw();
}

function showCode(code) {
  const target = byId('snippet');
  const highlights = {
    theorem: 'kw', by: 'kw', exact: 'kw', Nat: 'fn', zero_left: 'fn', 'Nat.zero_add': 'fn',
    Matched: 'pass', Current: 'pass', Complete: 'pass', Changed: 'fail', Blocked: 'fail',
    'lean-proof-patterns': 'pass', '0': 'pass',
  };
  target.replaceChildren();
  for (const part of code.split(/([\w.-]+)/g)) {
    const style = highlights[part];
    if (style) {
      const span = document.createElement('span');
      span.className = style;
      span.textContent = part;
      target.append(span);
    } else {
      target.append(part);
    }
  }
}

function update() {
  const chain = sequence();
  const key = chain[step];
  const last = step === chain.length - 1;
  const blocked = scenario === 'changed' && last;
  const isFallback = step === 2 && scenario === 'fallback';
  const content = blocked ? steps.changed : steps[isFallback ? 'fallback' : key];
  const tone = blocked ? Circuit.colors.error : Circuit.colors[key];

  for (const button of nodes) {
    const name = button.dataset.node;
    const active = name === key;
    button.classList.toggle('dim', !chain.includes(name));
    button.disabled = name === 'lean' && scenario === 'changed';
    if (active) button.setAttribute('aria-current', 'step');
    else button.removeAttribute('aria-current');
    button.style.setProperty('--tone', active ? tone : Circuit.colors[name]);
    if (name === 'm365') button.textContent = scenario === 'fallback' ? 'M365 offline' : 'M365 Copilot';
    if (name === 'receipt') button.textContent = blocked ? 'Stale source' : 'Receipt';
  }

  const tag = byId('phase');
  tag.textContent = 'Step ' + (step + 1) + ' / ' + chain.length + (blocked ? ' · Review needed' : last ? ' · Verified' : '');
  tag.style.setProperty('--tone', tone);
  byId('headline').textContent = content.title;
  byId('explain').textContent = content.detail;
  byId('file-name').textContent = content.file;
  showCode(content.code);

  scrub.max = chain.length;
  scrub.value = step + 1;
  scrub.setAttribute('aria-valuetext', content.title);
  scrub.style.setProperty('--progress', step / (chain.length - 1) * 100 + '%');
  byId('prev').disabled = step === 0;
  byId('next').disabled = last;
  byId('step-count').textContent = (step + 1) + ' / ' + chain.length;
  play.classList.toggle('playing', playing);
  const idleLabel = step || elapsed ? 'Continue' : 'Play demo';
  byId('play-label').textContent = playing ? 'Pause' : last ? 'Replay' : idleLabel;
  draw();
}

// Advance only after a visitor presses Play. Reduced motion keeps discrete steps.
function tick(now) {
  if (!playing) return;
  elapsed = Math.max(0, now - startTime);
  if (elapsed >= stepDuration) {
    step += 1;
    startTime = now;
    elapsed = 0;
    if (step === sequence().length - 1) playing = false;
    update();
  } else if (!reducedMotion.matches) {
    draw();
  }
  if (playing) animationId = requestAnimationFrame(tick);
}

function pauseAt(index, offset = 0) {
  cancelAnimationFrame(animationId);
  playing = false;
  step = index;
  elapsed = offset;
  update();
}

function selectScenario(value, targetStep) {
  scenario = value;
  for (const selector of selectors) selector.checked = scenario === selector.value;
  pauseAt(targetStep);
}

play.addEventListener('click', () => {
  if (playing) return pauseAt(step, elapsed);
  if (step === sequence().length - 1) step = 0;
  playing = true;
  startTime = performance.now() - elapsed;
  update();
  animationId = requestAnimationFrame(tick);
});
byId('prev').addEventListener('click', () => pauseAt(step - 1));
byId('next').addEventListener('click', () => pauseAt(step + 1));
byId('reset').addEventListener('click', () => pauseAt(0));
scrub.addEventListener('input', () => pauseAt(Number(scrub.value) - 1));
document.addEventListener('visibilitychange', () => {
  if (document.hidden && playing) pauseAt(step, elapsed);
});

for (const selector of selectors) {
  selector.addEventListener('change', () => selectScenario(selector.value, selector.value === 'changed' ? 3 : 2));
}
for (const button of nodes) {
  const name = button.dataset.node;
  button.addEventListener('click', () => {
    const index = sequence().indexOf(name);
    if (index < 0) selectScenario(name, 2);
    else pauseAt(index);
  });
  button.addEventListener('pointerenter', () => {
    if (reducedMotion.matches || button.disabled) return;
    hover = name;
    draw();
  });
  button.addEventListener('pointerleave', () => { hover = ''; draw(); });
}

const picker = byId('specialist');
picker.addEventListener('change', () => {
  byId('skill-name').textContent = picker.selectedOptions[0].dataset.skill;
  byId('lookup').textContent = 'python scripts/relay.py plan ' + picker.value;
});
for (const button of document.querySelectorAll('[data-copy]')) {
  let delay;
  button.addEventListener('click', async () => {
    const source = byId(button.dataset.copy);
    try {
      await navigator.clipboard.writeText(source.textContent);
      button.textContent = 'Copied';
      byId('notice').textContent = 'Copied to the clipboard.';
    } catch {
      const range = document.createRange();
      range.selectNodeContents(source);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      button.textContent = 'Selected';
      byId('notice').textContent = 'Text selected. Use the copy command on your device.';
    }
    clearTimeout(delay);
    delay = setTimeout(() => { button.textContent = 'Copy'; }, 1900);
  });
}

resize();
selectScenario(scenario, 0);
new ResizeObserver(resize).observe(diagram);
narrow.addEventListener('change', resize);
