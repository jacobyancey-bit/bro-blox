// Game-feel metrics from window.__bot.recordStop() samples (see docs/GAME_FEEL_MATH.md).
// Row: [t, x, y, z, avatarYaw, camX, camY, camZ, camYaw, camPitch, fov]. Units: ft, s, rad.
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const rms = (a) => (a.length ? Math.sqrt(a.reduce((s, v) => s + v * v, 0) / a.length) : 0);
const max = (a) => (a.length ? Math.max(...a) : 0);
const r3 = (v) => Math.round(v * 1000) / 1000;

/** Finite-difference derivative of a series (values v at times t), central where possible. */
function deriv(t, v) {
  const d = [];
  for (let i = 1; i < v.length - 1; i++) {
    const dt = t[i + 1] - t[i - 1];
    d.push(dt > 1e-6 ? (v[i + 1] - v[i - 1]) / dt : 0);
  }
  return { t: t.slice(1, -1), v: d };
}
const derivAngle = (t, a) => deriv(t, a.reduce((acc, x, i) => (acc.push(i ? acc[i - 1] + wrap(x - a[i - 1]) : x), acc), []));

export function feelMetrics(rows) {
  const s = rows.filter((r, i) => i === 0 || r[0] > rows[i - 1][0]); // drop duplicate frames
  if (s.length < 8) return { frames: s.length, error: 'too few frames' };
  const t = s.map((r) => r[0]);
  const vx = deriv(t, s.map((r) => r[1])), vz = deriv(t, s.map((r) => r[3]));
  const speed = vx.v.map((v, i) => Math.hypot(v, vz.v[i]));
  const ax = deriv(vx.t, vx.v), az = deriv(vz.t, vz.v);
  const accel = ax.v.map((v, i) => Math.hypot(v, az.v[i]));
  const jx = deriv(ax.t, ax.v), jz = deriv(az.t, az.v);
  const jerk = jx.v.map((v, i) => Math.hypot(v, jz.v[i]));
  const vmax = max(speed);
  const i10 = speed.findIndex((v) => v > 0.1 * vmax), i90 = speed.findIndex((v) => v >= 0.9 * vmax);
  const yawRate = derivAngle(t, s.map((r) => r[4])).v.map(Math.abs);
  const camYawRate = derivAngle(t, s.map((r) => r[8]));
  const camPitchRate = derivAngle(t, s.map((r) => r[9]));
  const camAng = camYawRate.v.map((v, i) => Math.hypot(v, camPitchRate.v[i] ?? 0));
  const camAngAcc = deriv(camYawRate.t, camAng), camAngJerk = deriv(camAngAcc.t, camAngAcc.v);
  const camDist = s.map((r) => Math.hypot(r[5] - r[1], r[6] - r[2], r[7] - r[3]));
  const mean = camDist.reduce((a, b) => a + b, 0) / camDist.length;
  const fps = (s.length - 1) / (t[t.length - 1] - t[0]);
  return {
    frames: s.length, fps: r3(fps), duration_s: r3(t[t.length - 1] - t[0]),
    move: {
      speed_max: r3(vmax), accel_peak: r3(max(accel)), jerk_rms: r3(rms(jerk)),
      t90_s: i10 >= 0 && i90 >= 0 ? r3(vx.t[i90] - vx.t[i10]) : null,
      turn_rate_peak_dps: r3(max(yawRate) * 180 / Math.PI),
    },
    camera: {
      ang_vel_peak_dps: r3(max(camAng) * 180 / Math.PI),
      ang_jerk_rms: r3(rms(camAngJerk.v)),
      dist_mean: r3(mean), dist_std: r3(Math.sqrt(camDist.reduce((a, d) => a + (d - mean) ** 2, 0) / camDist.length)),
      fov_range: r3(max(s.map((r) => r[10])) - Math.min(...s.map((r) => r[10]))),
    },
  };
}
