(function (root) {
  'use strict';

  const { HALF, clamp } = root.CrowdModel;
  const TAU = Math.PI * 2;
  const colors = {
    floor: '#1b3652', grid: '#31506d', minor: '#27435e',
    slab: ['#112139', '#0c1a2e', '#264664'],
    nearWall: ['#345576', '#294765', '#6484a4'],
    farWall: ['#305579', '#224565', '#597d9d'],
    gate: ['#2c9e8d', '#227d76', '#8af4dc'],
  };

  function surface(canvas) {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (!width || !height) return null;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const pixelWidth = Math.round(width * dpr);
    const pixelHeight = Math.round(height * dpr);
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(pixelWidth / width, 0, 0, pixelHeight / height, 0, 0);
    ctx.clearRect(0, 0, width, height);
    return { ctx, width, height };
  }

  function polygon(ctx, points, color, stroke) {
    ctx.beginPath();
    ctx.moveTo(...points[0]);
    for (let i = 1; i < points.length; i++) ctx.lineTo(...points[i]);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }

  function line(ctx, start, end, color, width = 1) {
    ctx.beginPath();
    ctx.moveTo(...start);
    ctx.lineTo(...end);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  }

  class SceneView {
    constructor(canvas, scaleBar) {
      this.canvas = canvas;
      this.scaleBar = scaleBar;
      this.reset();
    }

    reset() {
      this.yaw = .54;
      this.pitch = .59;
      this.zoom = 1;
      this.mode = 'orbit';
    }

    draw(simulation) {
      const frame = surface(this.canvas);
      if (!frame) return;
      const { ctx, width, height } = frame;
      const top = this.mode === 'top';
      const c = top ? 1 : Math.cos(this.yaw);
      const s = top ? 0 : Math.sin(this.yaw);
      const sp = top ? 1 : Math.sin(this.pitch);
      const cp = top ? 0 : Math.cos(this.pitch);
      const unit = Math.min(width * .83 / 23, height / (top ? 19 : 17)) * this.zoom;
      const cx = width * .49;
      const cy = height * (top ? .50 : .51);
      const project = (x, y, z) => [cx + (x * c - z * s) * unit, cy + ((x * s + z * c) * sp - y * cp) * unit];
      const depth = (x, z) => x * s + z * c;
      this.scaleBar.style.width = `${unit * 2}px`;
      const floorQuad = (x0, z0, x1, z1, y, color, stroke) =>
        polygon(ctx, [project(x0, y, z0), project(x1, y, z0), project(x1, y, z1), project(x0, y, z1)], color, stroke);

      function box(x0, x1, low, tall, z0, z1, shades) {
        if (!top) {
          const nearX = s > 0 ? x1 : x0;
          const nearZ = c > 0 ? z1 : z0;
          polygon(ctx, [project(nearX, low, z0), project(nearX, low, z1),
            project(nearX, tall, z1), project(nearX, tall, z0)], shades[0]);
          polygon(ctx, [project(x0, low, nearZ), project(x1, low, nearZ),
            project(x1, tall, nearZ), project(x0, tall, nearZ)], shades[1]);
        }
        floorQuad(x0, z0, x1, z1, tall, shades[2]);
      }

      for (let i = -15; i <= 15; i++) {
        const gridColor = i % 5 === 0 ? '#274059' : '#1c324a';
        line(ctx, project(i, -1, -15), project(i, -1, 15), gridColor);
        line(ctx, project(-15, -1, i), project(15, -1, i), gridColor);
      }

      const h = HALF;
      box(-h - .37, h + .37, -.64, 0, -h - .37, h + .37, colors.slab);
      floorQuad(-h - .02, -h - .02, h + .02, h + .02, 0, colors.floor);
      for (let i = -7; i <= 7; i++) {
        line(ctx, project(i, 0, -h), project(i, 0, h), i % 5 === 0 ? colors.grid : colors.minor);
        line(ctx, project(-h, 0, i), project(h, 0, i), i % 5 === 0 ? colors.grid : colors.minor);
      }

      for (const door of simulation.doors) {
        floorQuad(h - .65, door.left, h + 1.45, door.right, .015, '#225c63', '#3e958e');
        const z = door.z;
        line(ctx, project(h - .36, .025, z), project(h + .93, .025, z), '#91f0d8', 1.8);
        line(ctx, project(h + .93, .025, z), project(h + .61, .025, z - .17), '#91f0d8', 1.8);
        line(ctx, project(h + .93, .025, z), project(h + .61, .025, z + .17), '#91f0d8', 1.8);
      }

      const nearWalls = [];
      for (const wall of simulation.walls) {
        const { x1, x2, z1, z2, nx, nz } = wall;
        const near = nx * s + nz * c < 0;
        const thickness = .27;
        const draw = () => box(
          Math.min(x1, x1 - nx * thickness), Math.max(x2, x2 - nx * thickness),
          0, near ? .55 : 1.55,
          Math.min(z1, z1 - nz * thickness), Math.max(z2, z2 - nz * thickness),
          near ? colors.nearWall : colors.farWall,
        );
        if (near) nearWalls.push({ depth: depth((x1 + x2) / 2, (z1 + z2) / 2), draw });
        else draw();
      }

      const people = [...simulation.people].sort((a, b) => depth(a.x, a.z) - depth(b.x, b.z));
      for (const p of people) this.person(ctx, p, project, unit, sp, simulation.time, top);
      nearWalls.sort((a, b) => a.depth - b.depth).forEach(wall => wall.draw());

      for (const [index, door] of simulation.doors.entries()) {
        const halfPost = .09;
        for (const z of [door.left - halfPost, door.right + halfPost]) {
          box(h, h + .24, 0, 1.5, z - halfPost, z + halfPost, colors.gate);
        }
        if (!top) box(h, h + .24, 1.41, 1.54, door.left - .18, door.right + .18, colors.gate);
        const [x, y] = project(h + 1.88, top ? 0 : 1.22, door.z);
        const label = simulation.doors.length > 1 ? `出口 ${index + 1}` : '出口';
        ctx.font = '600 11px "Microsoft YaHei UI", sans-serif';
        const badge = ctx.measureText(label).width + 15;
        const left = clamp(x - badge / 2, 4, width - badge - 4);
        const upper = clamp(y - 11, 4, height - 26);
        ctx.fillStyle = '#0b282b';
        ctx.strokeStyle = '#367872';
        ctx.beginPath();
        ctx.roundRect(left, upper, badge, 22, 5);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#a0f5df';
        ctx.textBaseline = 'middle';
        ctx.textAlign = 'center';
        ctx.fillText(label, left + badge / 2, upper + 11);
      }
    }

    person(ctx, p, project, unit, sp, time, top) {
      const [gx, gy] = project(p.x, 0, p.z);
      const [hx, hy] = project(p.x, 1.49, p.z);
      const tone = clamp(p.load / 1150, 0, 1);
      const cool = p.id % 4 === 0 ? [110, 166, 233] : [149, 199, 249];
      const warm = [255, 142, 93];
      const rgb = cool.map((value, i) => Math.round(value + (warm[i] - value) * tone));
      const color = `rgb(${rgb.join(',')})`;
      ctx.beginPath();
      ctx.ellipse(gx, gy + .35, p.r * unit * 1.13, p.r * unit * sp * .82, 0, 0, TAU);
      ctx.fillStyle = '#070f1f8c';
      ctx.fill();

      if (top) {
        ctx.beginPath();
        ctx.arc(gx, gy, p.r * unit * .87, 0, TAU);
        ctx.fillStyle = color;
        ctx.fill();
        line(ctx, [gx, gy], project(p.x + Math.cos(p.heading) * p.r, 0, p.z + Math.sin(p.heading) * p.r), '#152c46', 1.5);
        return;
      }

      const stride = Math.min(.16, Math.hypot(p.vx, p.vz) * .095) * Math.sin(time * 10 + p.id * 2);
      const dx = Math.cos(p.heading);
      const dz = Math.sin(p.heading);
      const pelvis = project(p.x, .71, p.z);
      for (const side of [-1, 1]) {
        const foot = project(p.x + (dx * stride - dz * .095) * side, .07, p.z + (dz * stride + dx * .095) * side);
        line(ctx, pelvis, foot, '#416b9a', p.r * unit * .39);
      }
      const shoulder = project(p.x, 1.19, p.z);
      const halfBody = p.r * unit * .69;
      polygon(ctx, [[shoulder[0] - halfBody, shoulder[1]], [shoulder[0] + halfBody, shoulder[1]],
        [pelvis[0] + halfBody * .76, pelvis[1]], [pelvis[0] - halfBody * .76, pelvis[1]]], color);
      ctx.beginPath();
      ctx.arc(hx, hy, p.r * unit * .49, 0, TAU);
      ctx.fillStyle = tone > .30 ? '#ffd1b3' : '#d9eaff';
      ctx.fill();
    }
  }

  function drawChart(canvas, simulation) {
    const frame = surface(canvas);
    if (!frame) return;
    const { ctx, width, height } = frame;
    const total = simulation.config.count;
    const time = simulation.time;
    const horizon = Math.max(20, Math.ceil(time / 20) * 20);
    const left = 32, right = width - 12, upper = 12, lower = height - 19;
    const x = t => left + t / horizon * (right - left);
    const y = n => lower - n / total * (lower - upper);
    ctx.font = '10px "Instrument Sans", Arial, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#a3b9d1';
    ctx.textAlign = 'right';
    for (const n of [0, total / 2, total]) {
      ctx.fillText(n, left - 7, y(n));
      line(ctx, [left, y(n)], [right, y(n)], '#2c4259');
    }
    ctx.textAlign = 'center';
    for (let tick = 0; tick <= 4; tick++) {
      const t = horizon * tick / 4;
      ctx.fillText(tick === 4 ? `${t}s` : t, x(t), height - 7);
    }

    const series = [...simulation.exitTimes].sort((a, b) => a - b);
    const points = [[x(0), y(0)]];
    series.forEach((t, i) => points.push([x(t), y(i)], [x(t), y(i + 1)]));
    points.push([x(time), y(series.length)]);
    polygon(ctx, [...points, [x(time), lower]], '#28756955');
    ctx.beginPath();
    ctx.moveTo(...points[0]);
    for (const point of points.slice(1)) ctx.lineTo(...point);
    ctx.strokeStyle = '#71e6c9';
    ctx.lineWidth = 1.7;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x(time), y(series.length), 3, 0, TAU);
    ctx.fillStyle = '#93f4dd';
    ctx.fill();
  }

  root.CrowdView = { SceneView, drawChart };
})(globalThis);
