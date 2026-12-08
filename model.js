(function (root) {
  'use strict';

  const HALF = 7.5;
  const DT = 0.005;
  const MASS = 80;
  const TAU = 0.5;
  const A = 2000;
  const B = 0.08;
  const K = 120000;
  const FRICTION = 240000;
  const RANGE = 1.6;
  const LIMIT = 240;
  const clamp = (value, lo, hi) => Math.max(lo, Math.min(hi, value));

  function randomSource(seed) {
    return () => {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
  }

  function wall(x1, z1, x2, z2, nx, nz) {
    return { x1, z1, x2, z2, nx, nz };
  }

  class Simulation {
    constructor({ count = 100, width = 1, speed = 1.2, layout = 'single', seed = 407 } = {}) {
      this.config = { count, width, speed, layout, seed };
      this.steps = 0;
      this.exitTimes = [];
      this.doors = (layout === 'double' ? [-3.4, 3.4] : [0])
        .map(z => ({ z, left: z - width / 2, right: z + width / 2 }));
      this.walls = [
        wall(-HALF, -HALF, -HALF, HALF, 1, 0),
        wall(-HALF, -HALF, HALF, -HALF, 0, 1),
        wall(-HALF, HALF, HALF, HALF, 0, -1),
      ];
      let end = -HALF;
      for (const door of this.doors) {
        this.walls.push(wall(HALF, end, HALF, door.left, -1, 0));
        end = door.right;
      }
      this.walls.push(wall(HALF, end, HALF, HALF, -1, 0));
      const random = randomSource(seed);
      const points = [];
      for (let col = 0; col < 16; col++) {
        for (let row = 0; row < 17; row++) {
          points.push({ x: -6.7 + col * .81, z: -6.72 + row * .84 });
        }
      }
      for (let i = points.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [points[i], points[j]] = [points[j], points[i]];
      }
      this.people = points.slice(0, count).map((point, id) => {
        const x = point.x + (random() - .5) * .1;
        const z = point.z + (random() - .5) * .1;
        const target = this.doors.reduce((nearest, door) =>
          Math.abs(door.z - z) < Math.abs(nearest.z - z) ? door : nearest);
        return {
          id, x, z, target, r: .25 + random() * .10, vx: 0, vz: 0,
          fx: 0, fz: 0, load: 0, heading: Math.atan2(target.z - z, HALF - x),
        };
      });
    }

    get time() { return this.steps * DT; }
    get escaped() { return this.exitTimes.length; }
    get complete() { return this.people.length === 0; }
    get ended() { return this.complete || this.time >= LIMIT; }

    step() {
      if (this.ended) return;
      const people = this.people;
      for (const p of people) {
        // Aim at the door center, then keep moving through the threshold.
        const dx = Math.max(.24, HALF - p.x);
        const dz = p.target.z - p.z;
        const speed = this.config.speed / Math.hypot(dx, dz);
        p.fx = MASS / TAU * (speed * dx - p.vx);
        p.fz = MASS / TAU * (speed * dz - p.vz);
        p.load = 0;
        for (const segment of this.walls) this.wallForce(p, segment);
      }

      for (let i = 0; i < people.length; i++) {
        const p = people[i];
        for (let j = i + 1; j < people.length; j++) {
          const q = people[j];
          const dx = p.x - q.x;
          const dz = p.z - q.z;
          const squared = dx * dx + dz * dz;
          if (squared >= RANGE * RANGE) continue;
          const distance = Math.sqrt(squared);
          const nx = distance > 1e-8 ? dx / distance : 1;
          const nz = distance > 1e-8 ? dz / distance : 0;
          const overlap = p.r + q.r - distance;
          const contact = Math.max(0, overlap);
          const normal = A * Math.exp(overlap / B) + K * contact;
          const tangent = FRICTION * contact * ((q.vz - p.vz) * nx - (q.vx - p.vx) * nz);
          const fx = normal * nx - tangent * nz;
          const fz = normal * nz + tangent * nx;
          p.fx += fx;
          p.fz += fz;
          q.fx -= fx;
          q.fz -= fz;
          p.load += K * contact;
          q.load += K * contact;
        }
      }

      this.steps++;
      // Semi-implicit Euler. The center stays inside solid boundaries as a numerical safeguard.
      for (let i = people.length - 1; i >= 0; i--) {
        const p = people[i];
        p.vx += p.fx / MASS * DT;
        p.vz += p.fz / MASS * DT;
        const x = p.x + p.vx * DT;
        const z = p.z + p.vz * DT;
        if (x >= HALF) {
          const fraction = (HALF - p.x) / (x - p.x);
          const crossing = p.z + (z - p.z) * fraction;
          if (this.doors.some(door => crossing > door.left && crossing < door.right)) {
            this.exitTimes.push((this.steps - 1 + fraction) * DT);
            people.splice(i, 1);
            continue;
          }
        }
        p.x = clamp(x, -HALF + 1e-6, HALF - 1e-6);
        p.z = clamp(z, -HALF + 1e-6, HALF - 1e-6);
        if (p.x !== x) p.vx = 0;
        if (p.z !== z) p.vz = 0;
        if (Math.hypot(p.vx, p.vz) > .08) {
          p.heading = Math.atan2(p.vz, p.vx);
        }
      }
    }

    wallForce(p, segment) {
      const nearX = clamp(p.x, segment.x1, segment.x2);
      const nearZ = clamp(p.z, segment.z1, segment.z2);
      const dx = p.x - nearX;
      const dz = p.z - nearZ;
      const distance = Math.hypot(dx, dz);
      if (distance >= RANGE) return;
      const nx = distance > 1e-8 ? dx / distance : segment.nx;
      const nz = distance > 1e-8 ? dz / distance : segment.nz;
      const overlap = p.r - distance;
      const contact = Math.max(0, overlap);
      const normal = A * Math.exp(overlap / B) + K * contact;
      const tangent = -FRICTION * contact * (p.vz * nx - p.vx * nz);
      p.fx += normal * nx - tangent * nz;
      p.fz += normal * nz + tangent * nx;
      p.load += K * contact;
    }
  }

  const api = { Simulation, HALF, DT, LIMIT, clamp };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.CrowdModel = api;
})(globalThis);
