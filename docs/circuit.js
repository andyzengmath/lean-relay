/* Original artwork for the Lean Relay workflow. Coordinates are in diagram units. */
const Circuit = (() => {
  const colors = {
    goal: '#d6ff95',
    skill: '#76e7dc',
    m365: '#7dcaff',
    native: '#c8adff',
    receipt: '#8beac2',
    lean: '#c2fc75',
    error: '#ffa48c',
    dim: '#92a4b1',
  };

  function layout(narrow) {
    if (narrow) {
      return {
        width: 360, height: 406, size: 42,
        points: {
          goal: [83, 47], skill: [277, 47], m365: [83, 181],
          native: [277, 181], receipt: [83, 315], lean: [277, 315],
        },
      };
    }
    return {
      width: 1200, height: 344, size: 66,
      points: {
        goal: [116, 151], skill: [352, 151], m365: [600, 68],
        native: [600, 230], receipt: [848, 151], lean: [1084, 151],
      },
    };
  }

  function alpha(color, strength) {
    return color + Math.round(Math.min(1, strength) * 255).toString(16).padStart(2, '0');
  }

  function glow(ctx, x, y, w, h, color, strength) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(w, h);
    const aura = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    aura.addColorStop(0, alpha(color, strength));
    aura.addColorStop(1, alpha(color, 0));
    ctx.fillStyle = aura;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
  }

  function backdrop(ctx, width, height, pitch = 18) {
    ctx.fillStyle = '#0c1218';
    ctx.fillRect(0, 0, width, height);
    glow(ctx, width * 0.48, 0, width * 0.7, height, '#547397', 0.09);
    ctx.fillStyle = '#28343d';
    for (let x = width / 2 % pitch; x < width; x += pitch) {
      for (let y = height / 2 % pitch; y < height; y += pitch) {
        ctx.fillRect(x, y, 1.25, 1.25);
      }
    }
    ctx.fillStyle = '#40505b';
    for (const x of [19, width - 19]) {
      for (const y of [19, height - 19]) {
        ctx.fillRect(x - 3.5, y, 8, 1);
        ctx.fillRect(x, y - 3.5, 1, 8);
      }
    }
  }

  function diamond(radius, offset = 0) {
    const path = new Path2D();
    const h = radius * 0.53;
    const r = radius * 0.16;
    path.moveTo(-r, offset - h + r * 0.53);
    path.quadraticCurveTo(0, offset - h, r, offset - h + r * 0.53);
    path.lineTo(radius - r, offset - r * 0.53);
    path.quadraticCurveTo(radius, offset, radius - r, offset + r * 0.53);
    path.lineTo(r, offset + h - r * 0.53);
    path.quadraticCurveTo(0, offset + h, -r, offset + h - r * 0.53);
    path.lineTo(-radius + r, offset + r * 0.53);
    path.quadraticCurveTo(-radius, offset, -radius + r, offset - r * 0.53);
    path.closePath();
    return path;
  }

  function plate(ctx, radius, y, depth, tone, bright) {
    const side = ctx.createLinearGradient(-radius, y, radius, y);
    side.addColorStop(0, '#19252e');
    side.addColorStop(0.48, '#263440');
    side.addColorStop(0.53, '#0c161e');
    side.addColorStop(1, '#142029');
    ctx.lineWidth = 1;
    ctx.fillStyle = side;
    ctx.strokeStyle = alpha(tone, bright ? 0.82 : 0.42);
    ctx.fill(diamond(radius, y + depth));
    ctx.stroke(diamond(radius, y + depth));
    ctx.fillRect(-radius * 0.917, y, radius * 1.834, depth);
    const face = diamond(radius, y);
    const top = ctx.createLinearGradient(0, y - radius * 0.53, 0, y + radius * 0.53);
    top.addColorStop(0, bright ? '#334048' : '#26333e');
    top.addColorStop(1, '#101920');
    ctx.fillStyle = top;
    ctx.fill(face);
    ctx.fillStyle = alpha(tone, bright ? 0.15 : 0.04);
    ctx.fill(face);
    ctx.strokeStyle = alpha(tone, bright ? 1 : 0.72);
    ctx.lineWidth = bright ? 1.65 : 1.15;
    ctx.stroke(face);
  }

  // The symbols share one perspective and stroke system with the chip faces.
  function icon(ctx, kind, tone) {
    ctx.save();
    ctx.scale(1, 0.76);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.strokeStyle = tone;
    ctx.fillStyle = tone;
    const paths = {
      goal: 'M-14 -18 V18 M-14 0 H17',
      native: 'M-19 -13 L-5 0 L-19 13 M0 13 H18',
      skill: 'M-21 -8 L0 -19 L21 -8 L0 3 Z M-20 1 L0 12 L20 1 M-20 10 L0 21 L20 10',
      m365: 'M-14 14 A11 11 0 0 1 -13 -8 A14 14 0 0 1 14 -6 A10 10 0 0 1 14 14 Z',
      receipt: 'M-14 -19 H6 L14 -11 V19 H-14 Z M5 -18 V-9 H13 M-7 -2 H6 M-7 6 H4',
      lean: 'M-18 -1 L-5 13 L19 -14',
      error: 'M-12 -12 L12 12 M12 -12 L-12 12',
    };
    const stroke = { goal: 6, native: 4.5, skill: 3.5, receipt: 3.4, lean: 7, error: 5 };
    if (kind === 'm365') {
      ctx.fill(new Path2D(paths[kind]));
    } else {
      ctx.lineWidth = stroke[kind];
      ctx.stroke(new Path2D(paths[kind]));
    }
    ctx.restore();
  }

  function chip(ctx, point, size, kind, state = {}) {
    const { selected, dimmed, complete, lit, lift = 0 } = state;
    const tone = dimmed ? colors.dim : colors[kind];
    ctx.save();
    ctx.translate(...point);
    ctx.scale(size / 66, size / 66);
    if (dimmed) ctx.globalAlpha = 0.59;
    glow(ctx, 0, 13, 120, 65, '#020507', 0.88);
    glow(ctx, 0, 14, 125, 68, tone, selected ? 0.3 : 0.11);
    ctx.lineWidth = 1;
    ctx.strokeStyle = alpha(tone, selected ? 0.55 : 0.22);
    ctx.stroke(diamond(78, 17));
    if (selected) {
      ctx.strokeStyle = alpha(tone, 0.2);
      ctx.stroke(diamond(86, 17));
    }
    plate(ctx, 66, 12, 6, tone, false);
    ctx.translate(0, -lift);
    ctx.save();
    ctx.shadowBlur = (selected || complete) ? 14 : 5;
    ctx.shadowColor = tone;
    ctx.strokeStyle = alpha(tone, selected || complete ? 1 : 0.55);
    ctx.lineWidth = 2;
    ctx.stroke(diamond(63, 9));
    ctx.restore();
    plate(ctx, 66, 0, 6, tone, selected || complete);
    if (lit) {
      const gloss = ctx.createLinearGradient(-20, -32, 20, 32);
      gloss.addColorStop(0, '#f0ffcb');
      gloss.addColorStop(0.45, tone);
      gloss.addColorStop(1, '#93d444');
      ctx.fillStyle = gloss;
      ctx.fill(diamond(65));
    }
    ctx.strokeStyle = alpha(lit ? '#ffffff' : tone, 0.29);
    ctx.lineWidth = 0.8;
    ctx.stroke(diamond(58));
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = tone;
      ctx.fillRect(-45 + 4 * i, 11 + 2.12 * i, 2, 1.6);
    }
    ctx.save();
    if (!lit) {
      ctx.shadowColor = alpha(tone, 0.46);
      ctx.shadowBlur = 8;
    }
    icon(ctx, kind, lit ? '#192e1d' : tone);
    ctx.restore();
    ctx.restore();
  }

  // The moving packet and its trail follow the same cubic as the copper traces.
  function at(curve, t) {
    const u = 1 - t;
    return [0, 1].map(i =>
      u ** 3 * curve[0][i] + 3 * u * u * t * curve[1][i] +
      3 * u * t * t * curve[2][i] + t ** 3 * curve[3][i]
    );
  }

  function wire(ctx, curve, color, phase, options = {}) {
    const { dim = false, wide = false, lit = false } = options;
    const paths = wide ? 5 : 2;
    ctx.save();
    for (let lane = -paths; lane <= paths; lane++) {
      const offset = lane * (wide ? 5 : 3.5);
      ctx.beginPath();
      ctx.moveTo(curve[0][0], curve[0][1] + offset);
      ctx.bezierCurveTo(curve[1][0], curve[1][1] + offset * 1.55,
        curve[2][0], curve[2][1] + offset * 1.55, curve[3][0], curve[3][1] + offset);
      ctx.lineWidth = lane === 0 ? 1.65 : 0.85;
      ctx.strokeStyle = alpha(color, dim ? 0.21 : lane === 0 ? 0.89 : lit ? 0.44 : 0.25);
      ctx.stroke();
    }
    if (!dim) {
      for (const t of [0.32, 0.68]) {
        const [x, y] = at(curve, t);
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(x, y, 2.1, 0, 2 * Math.PI);
        ctx.fill();
      }
      if (phase !== null) {
        for (let i = 18; i > 0; i--) {
          const t = phase - i * 0.012;
          if (t < 0) continue;
          ctx.beginPath();
          ctx.moveTo(...at(curve, t));
          ctx.lineTo(...at(curve, t + 0.013));
          ctx.strokeStyle = alpha(color, 1 - i / 19);
          ctx.lineWidth = 3.7;
          ctx.stroke();
        }
        const [x, y] = at(curve, phase);
        glow(ctx, x, y, 28, 24, color, 0.64);
        ctx.fillStyle = '#f5ffeb';
        ctx.beginPath();
        ctx.arc(x, y, wide ? 4 : 3.1, 0, 2 * Math.PI);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  function connect(points, from, to, narrow) {
    const [x, y] = points[from], [endX, endY] = points[to];
    const d = narrow ? 6 : 9;
    if (narrow && endY !== y) {
      if (x !== endX) {
        return [[x, y + d], [x - 99, y + 17], [endX, endY - 64], [endX, endY + d]];
      }
      const bend = x < 150 ? -88 : 88;
      return [[x, y + d], [x + bend, y + 50], [endX + bend, endY - 52], [endX, endY + d]];
    }
    return [[x, y + d], [x + 134, y + d], [endX - 134, endY + d], [endX, endY + d]];
  }

  function draw(ctx, frame, options) {
    const { points, width, height, size } = frame;
    const { route, stage, hover, progress = null, stale = false, blocked = false } = options;
    const narrow = width < 600;
    const sequence = ['goal', 'skill', route, 'receipt', 'lean'];
    backdrop(ctx, width, height, narrow ? 14 : 18);
    const tracks = [
      ['goal', 'skill'], ['skill', 'm365'], ['skill', 'native'],
      ['m365', 'receipt'], ['native', 'receipt'], ['receipt', 'lean'],
    ];
    for (const [from, to] of tracks) {
      const target = sequence.indexOf(to);
      const inactive = !sequence.includes(from) || target < 0 || (stale && to === 'lean');
      let tone = colors[from === 'skill' ? to : from];
      if (to === 'lean') tone = colors.lean;
      if (to === 'receipt' && blocked) tone = colors.error;
      const phase = stage + 1 === target ? progress : null;
      wire(ctx, connect(points, from, to, narrow), inactive ? colors.dim : tone, phase,
        { dim: inactive, lit: target <= stage });
    }
    for (const [key, point] of Object.entries(points)) {
      const index = sequence.indexOf(key);
      const dimmed = index < 0 || (key === 'lean' && stale);
      const selected = index === stage;
      const symbol = key === 'receipt' && blocked ? 'error' : key;
      chip(ctx, point, size, symbol, {
        selected: selected || hover === key,
        complete: index < stage && !dimmed,
        dimmed: dimmed && hover !== key,
        lit: key === 'lean' && !stale,
        lift: hover === key ? 6 : selected ? 3 : 0,
      });
    }
  }

  return { layout, draw, colors, backdrop, glow, chip, plate, diamond, wire, icon };
})();
