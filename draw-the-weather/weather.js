const TAU = 2 * Math.PI;
const wrap = (number, period) => ((number % period) + period) % period;

function noise(n) {
  return wrap(Math.sin(n * 127.1 + 73.7) * 43758.5453, 1);
}

const particles = Array.from({ length: 155 }, (_, i) => ({
  x: noise(i * 3),
  y: noise(i * 3 + 1),
  size: noise(i * 3 + 2),
  phase: noise(i * 3 + 4)
}));

const colors = {
  fair: ["#fffaf0", "#f0f3f5", "#b9d1e4", "#eff6fc"],
  cloud: ["#fcfbf7", "#dce3ec", "#a7b5ca", "#e7edf5"],
  rain: ["#bec9d9", "#8d9eb7", "#576c89", "#a1afc5"],
  snow: ["#fafcff", "#dce8f3", "#a9bed3", "#ebf2fa"],
  storm: ["#918ba9", "#676580", "#3e3d59", "#777792"]
};

function cloudSprite(skin, variation) {
  const surface = document.createElement("canvas");
  surface.width = 360;
  surface.height = 156;
  const ctx = surface.getContext("2d");
  const [light, middle, shade, mist] = colors[skin];
  const grad = ctx.createLinearGradient(0, 15, 0, 145);
  grad.addColorStop(0, light);
  grad.addColorStop(.55, middle);
  grad.addColorStop(1, shade);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(32, 127);
  ctx.bezierCurveTo(0, 123, 13, 83, 49, 80);
  ctx.bezierCurveTo(49, 53, 88, 42, 104, 49);
  ctx.bezierCurveTo(110, 17 + variation, 151, 3, 176, 21);
  ctx.bezierCurveTo(194, 4, 226, 19, 238, 50 - variation);
  ctx.bezierCurveTo(258, 37, 287, 46, 291, 75);
  ctx.bezierCurveTo(329, 66, 356, 98, 349, 117);
  ctx.bezierCurveTo(349, 151, 263, 140, 221, 143);
  ctx.bezierCurveTo(160, 148, 77, 146, 32, 127);
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.globalAlpha = .23;
  ctx.strokeStyle = mist;
  ctx.lineWidth = 2;
  for (let i = 0; i < 17; i++) {
    const x = 25 + noise(i + 150) * 310;
    const y = 52 + noise(i + 250) * 80;
    const width = 8 + noise(i + 350) * 40;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + width * .4, y - 5, x + width, y);
    ctx.stroke();
  }
  ctx.globalAlpha = .13;
  for (let i = 0; i < 3700; i++) {
    ctx.fillStyle = i % 3 ? light : shade;
    ctx.fillRect(noise(i + 900) * 360, noise(i + 5700) * 150, 1.3, .7);
  }
  ctx.restore();
  return surface;
}

function paintSun(ctx, x, y, radius, time) {
  ctx.save();
  ctx.translate(x, y);
  const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, radius * 2.45);
  glow.addColorStop(0, "#fff5abdf");
  glow.addColorStop(.38, "#fff5ab8c");
  glow.addColorStop(1, "#fff5ab00");
  ctx.fillStyle = glow;
  ctx.fillRect(-radius * 2.45, -radius * 2.45, radius * 4.9, radius * 4.9);
  ctx.lineWidth = Math.max(2, radius * .092);
  ctx.lineCap = "round";
  ctx.strokeStyle = "#ffcf63";
  ctx.beginPath();
  for (let i = 0; i < 12; i++) {
    const angle = i * TAU / 12 + time * .105;
    const length = i % 2 ? 1.32 : 1.54;
    ctx.moveTo(Math.cos(angle) * radius * 1.13, Math.sin(angle) * radius * 1.13);
    ctx.lineTo(Math.cos(angle) * radius * length, Math.sin(angle) * radius * length);
  }
  ctx.stroke();
  const face = ctx.createLinearGradient(-radius, -radius, radius, radius);
  face.addColorStop(0, "#ffef9f");
  face.addColorStop(1, "#f7ad3e");
  ctx.fillStyle = face;
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, TAU);
  ctx.fill();
  ctx.clip();
  ctx.globalAlpha = .22;
  for (let i = 0; i < 250; i++) {
    ctx.fillStyle = i % 3 ? "#fff6cb" : "#c9812f";
    ctx.fillRect((noise(i + 171) * 2 - 1) * radius, (noise(i + 572) * 2 - 1) * radius, 1.4, .9);
  }
  ctx.restore();
}

function paintWind(ctx, w, h, time) {
  const unit = Math.min(w, h * 1.65);
  const gusts = [[.1, .32, .92], [.46, .22, .76], [.65, .64, .62], [.21, .71, .5]];
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  gusts.forEach(([start, y, length], i) => {
    const x = wrap(start + time * (.21 + i * .02), 1.64) - .38;
    const s = unit * length;
    ctx.save();
    ctx.translate(x * w, y * h);
    ctx.scale(s, s);
    ctx.globalAlpha = Math.min(1, .36 + .42 * (1 + Math.sin(time * 2 + i)) / 2);
    ctx.strokeStyle = "#fffdf1";
    ctx.lineWidth = .0052;
    ctx.beginPath();
    ctx.moveTo(0, .04);
    ctx.bezierCurveTo(.12, -.025, .24, .08, .39, .027);
    ctx.bezierCurveTo(.48, -.004, .44, -.081, .398, -.059);
    ctx.bezierCurveTo(.37, -.049, .384, -.024, .402, -.03);
    ctx.moveTo(.085, .08);
    ctx.bezierCurveTo(.17, .053, .28, .106, .36, .088);
    ctx.stroke();
    ctx.restore();
  });

  for (let i = 0; i < 16; i++) {
    const p = particles[i];
    const x = wrap(p.x + time * (.18 + p.size * .11), 1.12) - .06;
    const y = .2 + p.y * .64 + Math.sin(time * (2 + p.phase) + i) * .045;
    const size = unit * (.01 + p.size * .013);
    ctx.save();
    ctx.translate(x * w, y * h);
    ctx.rotate(time * (1.3 + p.phase) + i);
    ctx.fillStyle = ["#d48634", "#ffcb62", "#94a455", "#e7a54a"][i % 4];
    ctx.beginPath();
    ctx.moveTo(-size, 0);
    ctx.quadraticCurveTo(0, -size, size, -size * .14);
    ctx.quadraticCurveTo(0, size * .82, -size, 0);
    ctx.fill();
    ctx.strokeStyle = "#805126a0";
    ctx.lineWidth = .65;
    ctx.beginPath();
    ctx.moveTo(-size * 1.1, .1);
    ctx.quadraticCurveTo(0, -size * .14, size * .82, -size * .12);
    ctx.stroke();
    ctx.restore();
  }
}

function paintRain(ctx, w, h, time, storm) {
  const amount = Math.round(Math.min(w, 860) * (storm ? .18 : .128));
  const wind = storm ? .43 : .23;
  ctx.lineCap = "round";
  for (let i = 0; i < amount; i++) {
    const p = particles[i];
    const speed = .64 + p.size * (storm ? 1.12 : .74);
    const y = wrap(p.y + time * speed, 1.2) - .12;
    const x = wrap(p.x - time * speed * wind * h / w, 1.18) - .09;
    const length = 8 + h * p.size * (storm ? .056 : .034);
    ctx.strokeStyle = storm ? "#d9dffd" : "#e4f6ff";
    ctx.globalAlpha = .22 + p.phase * .44;
    ctx.lineWidth = .8 + p.size * 1.45;
    ctx.beginPath();
    ctx.moveTo(x * w, y * h);
    ctx.lineTo(x * w - length * wind, y * h + length);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  for (let i = 0; i < 7; i++) {
    const phase = wrap(time * 1.5 + particles[i].phase, 1);
    const x = (.11 + particles[i].x * .79) * w;
    const y = (.82 + particles[i].y * .16) * h;
    ctx.strokeStyle = storm ? "#a8a6c8" : "#d3ebf9";
    ctx.globalAlpha = .48 * (1 - phase);
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.ellipse(x, y, 1 + phase * 12, 1 + phase * 3, 0, 0, TAU);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

function paintSnow(ctx, w, h, time) {
  const amount = Math.round(Math.min(w, 860) * .115);
  for (let i = 0; i < amount; i++) {
    const p = particles[i];
    const y = wrap(p.y + time * (.068 + p.size * .153), 1.13) - .065;
    const x = wrap(p.x + Math.sin(time * 1.2 + i) * .035 + time * .033, 1.12) - .06;
    const radius = 1.05 + p.size * Math.min(w, 850) * .005;
    ctx.fillStyle = "#fcfdff";
    ctx.globalAlpha = .59 + p.phase * .4;
    ctx.beginPath();
    ctx.arc(x * w, y * h, radius, 0, TAU);
    ctx.fill();
    if (p.size > .97) {
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = .8;
      ctx.beginPath();
      for (let j = 0; j < 3; j++) {
        const angle = j * TAU / 6 + time * .23;
        const dx = Math.cos(angle) * radius * 1.7;
        const dy = Math.sin(angle) * radius * 1.7;
        ctx.moveTo(x * w - dx, y * h - dy);
        ctx.lineTo(x * w + dx, y * h + dy);
      }
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
}

function paintLightning(ctx, w, h, time, reduced) {
  const phase = wrap(time + 4.15, 4.8);
  if (!reduced && phase > .85) return;
  const strength = reduced ? .84 : Math.sin(Math.PI * phase / .85);
  ctx.save();
  ctx.globalAlpha = strength;
  ctx.translate(w * .79, h * .27);
  const size = Math.min(w * .19, h * .35);
  ctx.scale(size, size);
  ctx.shadowColor = "#e9cffa";
  ctx.shadowBlur = 17;
  ctx.fillStyle = "#fff0bc";
  ctx.beginPath();
  ctx.moveTo(.18, -.03);
  ctx.lineTo(-.23, .42);
  ctx.lineTo(.018, .46);
  ctx.lineTo(-.11, .83);
  ctx.lineTo(.38, .32);
  ctx.lineTo(.14, .3);
  ctx.lineTo(.35, -.03);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

export function createWeatherAnimation(canvas) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return { show() {} };

  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const sprites = new Map();
  let condition = "sunny";
  let width = 0;
  let height = 0;
  let started = performance.now();
  let frame = 0;
  let lastFrame = -1;

  function clouds(skin, time, layout) {
    const unit = Math.min(width, height * 2.05);
    layout.forEach(([x, y, scale], i) => {
      const key = skin + i % 3;
      if (!sprites.has(key)) sprites.set(key, cloudSprite(skin, i % 3 * 7 - 7));
      const size = unit * scale;
      const drift = Math.sin(time * .27 + i * 1.5) * width * .024;
      ctx.drawImage(sprites.get(key), x * width + drift - size / 2, y * height - size * .2, size, size * 156 / 360);
    });
  }

  function paint(time) {
    ctx.clearRect(0, 0, width, height);
    switch (condition) {
      case "sunny":
        paintSun(ctx, width * .18, height * .205, Math.min(width * .066, height * .092), time);
        clouds("fair", time, [[.81, .18, .18], [.93, .26, .12]]);
        break;
      case "windy":
        clouds("fair", time * 2.7, [[.26, .15, .16], [.73, .13, .22]]);
        paintWind(ctx, width, height, time);
        break;
      case "cloudy":
        clouds("cloud", time, [[.31, .12, .39], [.74, .11, .35], [.13, .24, .34], [.86, .28, .43], [.49, .24, .28]]);
        break;
      case "raining":
        clouds("rain", time, [[.24, .09, .54], [.71, .07, .49], [.48, .17, .48], [.93, .17, .35], [.05, .18, .34]]);
        paintRain(ctx, width, height, time, false);
        break;
      case "snowing":
        clouds("snow", time, [[.14, .14, .43], [.71, .10, .39], [.94, .17, .31], [.36, .12, .29]]);
        paintSnow(ctx, width, height, time);
        break;
      case "stormy":
        paintRain(ctx, width, height, time, true);
        clouds("storm", time, [[.21, .055, .57], [.78, .065, .60], [.46, .06, .48], [.02, .17, .30], [.98, .15, .38]]);
        paintLightning(ctx, width, height, time, motion.matches);
        break;
    }
  }

  function tick(now) {
    const seconds = (now - started) / 1000;
    const step = Math.floor(seconds * 18);
    if (step !== lastFrame) {
      paint(step / 18);
      lastFrame = step;
    }
    frame = requestAnimationFrame(tick);
  }

  function restart() {
    cancelAnimationFrame(frame);
    started = performance.now();
    lastFrame = -1;
    paint(motion.matches && condition === "windy" ? .65 : 0);
    if (!motion.matches) frame = requestAnimationFrame(tick);
  }

  new ResizeObserver(() => {
    const box = canvas.getBoundingClientRect();
    const scale = Math.min(devicePixelRatio || 1, 2);
    width = box.width;
    height = box.height;
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    restart();
  }).observe(canvas);

  motion.addEventListener("change", restart);

  return {
    show(next) {
      condition = next;
      restart();
    }
  };
}
