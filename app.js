'use strict';

const { Simulation, DT, LIMIT, clamp } = CrowdModel;
const { SceneView, drawChart } = CrowdView;
const byId = id => document.getElementById(id);
const count = byId('count');
const speed = byId('speed');
const width = byId('width');
const layout = byId('layout');
const canvas = byId('scene-canvas');
const chart = byId('chart');
const toggle = byId('toggle');
const status = byId('status');
const dialog = byId('model-dialog');
const scene = new SceneView(canvas, document.querySelector('.scale span'));
const rates = [...document.querySelectorAll('#rates button')];
let simulation;
let running = false;
let rate = 1;
let previous = 0;
let carry = 0;
let scheduled = 0;
let lastMetricUpdate = -Infinity;
let dragging = null;

function schedule() {
  if (!scheduled) scheduled = requestAnimationFrame(frame);
}

function frame(now) {
  scheduled = 0;
  if (running) {
    carry += clamp((now - previous) / 1000, 0, .10) * rate;
    previous = now;
    while (carry >= DT && !simulation.ended) {
      simulation.step();
      carry -= DT;
    }
    if (simulation.ended) {
      running = false;
      syncStatus();
    }
  }
  scene.draw(simulation);
  if (!running || now - lastMetricUpdate >= 100) {
    lastMetricUpdate = now;
    updateMetrics();
  }
  if (running) schedule();
}

function updateMetrics() {
  const { time, exitTimes, escaped, config } = simulation;
  byId('time').textContent = time.toFixed(1);
  byId('escaped').textContent = escaped;
  byId('total').textContent = `/ ${config.count} 人`;
  const recent = exitTimes.filter(t => t > time - 5).length;
  byId('flow').textContent = time >= 5 ? (recent / 5).toFixed(1) : '—';
  chart.setAttribute('aria-label', `累计撤离人数折线图，${time.toFixed(1)} 秒时 ${escaped} 人已撤离`);
  drawChart(chart, simulation);
}

function syncStatus() {
  let state = 'ready';
  let statusText = '准备就绪';
  let action = '开始模拟';
  if (running) {
    state = 'running';
    statusText = '模拟进行中';
    action = '暂停模拟';
  } else if (simulation.complete) {
    state = 'complete';
    statusText = '全部撤离';
    action = '重新模拟';
  } else if (simulation.ended) {
    state = 'limit';
    statusText = `达到 ${LIMIT} s 时限`;
    action = '重新模拟';
  } else if (simulation.steps > 0) {
    state = 'paused';
    statusText = '模拟已暂停';
    action = '继续模拟';
  }
  status.dataset.state = state;
  status.querySelector('span').textContent = statusText;
  toggle.dataset.running = String(running);
  byId('toggle-label').textContent = action;
}

function restart() {
  running = false;
  carry = 0;
  const config = { count: +count.value, speed: +speed.value, width: +width.value, layout: layout.value };
  simulation = new Simulation(config);
  const labels = [
    [count, `${config.count} 人`],
    [speed, `${config.speed.toFixed(1)} m/s`],
    [width, `${config.width.toFixed(1)} m`],
  ];
  for (const [input, label] of labels) {
    const fill = (input.value - input.min) / (input.max - input.min) * 100;
    input.style.setProperty('--fill', `${fill}%`);
    input.setAttribute('aria-valuetext', label);
    byId(`${input.id}-value`).textContent = label;
  }
  byId('scene-description').textContent = `15 × 15 m · ${config.layout === 'double' ? '双' : '单'}出口房间`;
  syncStatus();
  schedule();
}

toggle.addEventListener('click', () => {
  if (simulation.ended) restart();
  running = !running;
  previous = performance.now();
  syncStatus();
  schedule();
});
byId('reset').addEventListener('click', restart);
for (const input of [count, speed, width]) input.addEventListener('input', restart);
layout.addEventListener('change', restart);
for (const button of rates) {
  button.addEventListener('click', () => {
    rate = +button.dataset.rate;
    for (const option of rates) option.setAttribute('aria-pressed', String(option === button));
  });
}

function setView(mode) {
  scene.mode = mode;
  byId('orbit').setAttribute('aria-pressed', String(mode === 'orbit'));
  byId('top').setAttribute('aria-pressed', String(mode === 'top'));
  byId('view-hint').textContent = mode === 'orbit' ? '拖动旋转 · 滚轮缩放' : '滚轮缩放';
  canvas.style.cursor = mode === 'top' ? 'default' : '';
  schedule();
}

byId('orbit').addEventListener('click', () => setView('orbit'));
byId('top').addEventListener('click', () => setView('top'));
byId('reset-view').addEventListener('click', () => {
  scene.reset();
  setView(scene.mode);
});
canvas.addEventListener('pointerdown', event => {
  if (scene.mode !== 'orbit' || event.button !== 0) return;
  dragging = { id: event.pointerId, x: event.clientX, y: event.clientY };
  canvas.setPointerCapture(event.pointerId);
  canvas.classList.add('dragging');
});
canvas.addEventListener('pointermove', event => {
  if (!dragging || dragging.id !== event.pointerId) return;
  scene.yaw -= (event.clientX - dragging.x) * .009;
  scene.pitch = clamp(scene.pitch + (event.clientY - dragging.y) * .006, .34, 1.42);
  dragging.x = event.clientX;
  dragging.y = event.clientY;
  schedule();
});
canvas.addEventListener('lostpointercapture', () => {
  dragging = null;
  canvas.classList.remove('dragging');
});
canvas.addEventListener('wheel', event => {
  event.preventDefault();
  scene.zoom = clamp(scene.zoom * Math.exp(-Math.sign(event.deltaY) * .10), .63, 2.1);
  schedule();
}, { passive: false });

byId('open-model').addEventListener('click', () => dialog.showModal());
restart();
const observer = new ResizeObserver(schedule);
observer.observe(canvas);
observer.observe(chart);
