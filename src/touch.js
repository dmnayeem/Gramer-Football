// Phone / tablet controls: floating joystick on the left half, buttons on the right.
// Just two buttons, like the keyboard's S and D: পাস (pass / in defence: switch + press) and শট (shoot / tackle).
// The pass type (ground, through, lob) is picked by the game; pushing the stick to the edge sprints.
export const isTouch = matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0 && !matchMedia('(pointer: fine)').matches;

const BTN = [
  // key, attack label, defence label, css slot
  ['d', 'শট', 'ধরো', 'b-shoot'],
  ['s', 'পাস', 'বদল', 'b-pass'],
  ['a', 'স্লাইড', 'স্লাইড', 'b-slide'],   // always shown: slide tackle in defence, sliding cut with the ball
];

export function setupTouch({ keys, pressed, onAny }) {
  const dir = { x: 0, z: 0 };
  if (!isTouch) return { dir, update() {} };
  document.body.classList.add('touch');

  const root = document.createElement('div');
  root.id = 'touch';
  root.innerHTML = `
    <div id="stickzone"><div id="stick"><i></i></div></div>
    <div id="tbtns">${BTN.map(([k, a, , c]) => `<button class="tb ${c}" data-k="${k === ' ' ? 'space' : k}"><span>${a}</span></button>`).join('')}</div>
    <button id="tpause">❚❚</button>
    <button id="tfull">⛶</button>`;
  document.body.appendChild(root);
  const rot = document.createElement('div');
  rot.id = 'rotate';
  rot.innerHTML = '<div><div class="phone">📱</div><b>ফোনটা আড়াআড়ি ঘোরাও</b><small>পাশাপাশি (landscape) ধরলে খেলা শুরু হবে</small></div>';
  document.body.appendChild(rot);

  // no page zoom / scroll / long-press menu while playing
  for (const ev of ['touchmove', 'gesturestart', 'dblclick', 'contextmenu'])
    addEventListener(ev, (e) => { if (!e.target.closest('.card')) e.preventDefault(); }, { passive: false });

  // full screen + landscape lock on the first touch (Android Chrome; iPhone ignores the lock)
  const goFull = async () => {
    try {
      const el = document.documentElement;
      if (!fsEl()) {
        if (el.requestFullscreen) await el.requestFullscreen({ navigationUI: 'hide' });
        else if (el.webkitRequestFullscreen) el.webkitRequestFullscreen();
      }
      await screen.orientation?.lock?.('landscape');
    } catch (e) { /* not allowed here: the rotate notice covers it */ }
  };
  // Chrome only grants full screen on a finger LIFT (pointerup / click), not on the press
  const fsEl = () => document.fullscreenElement || document.webkitFullscreenElement;
  for (const ev of ['pointerup', 'touchend', 'click']) addEventListener(ev, () => { if (!fsEl()) goFull(); }, { capture: true });
  // iPhone Safari has no full-screen API for pages: there the only way without the address bar is the home-screen app
  const standalone = matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches || navigator.standalone;
  const canFs = !!(document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen);
  if (!canFs && !standalone) {
    const tip = document.createElement('div');
    tip.id = 'a2hs';
    tip.innerHTML = '<b>পুরো স্ক্রিনে খেলতে:</b> Safari-র <span>Share ⬆︎</span> চাপো → <span>Add to Home Screen</span> → হোম স্ক্রিনের আইকন থেকে খোলো। <button>ঠিক আছে</button>';
    tip.querySelector('button').addEventListener('click', () => tip.remove());
    document.body.appendChild(tip);
  }
  root.querySelector('#tfull').addEventListener('click', (e) => { e.stopPropagation(); goFull(); });
  root.querySelector('#tpause').addEventListener('pointerdown', (e) => { e.stopPropagation(); pressed.add('Escape'); });

  // ---- joystick: appears where the left thumb lands, follows if the thumb drags past the edge
  const zone = root.querySelector('#stickzone'), stick = root.querySelector('#stick'), knob = stick.querySelector('i');
  const R = 56;
  let sid = null, cx = 0, cy = 0;
  const place = () => { stick.style.left = cx + 'px'; stick.style.top = cy + 'px'; };
  zone.addEventListener('pointerdown', (e) => {
    if (sid !== null) return;
    sid = e.pointerId; try { zone.setPointerCapture(sid); } catch (_) {}
    cx = e.clientX; cy = e.clientY; place();
    stick.classList.add('on'); knob.style.transform = '';
    onAny();
  });
  zone.addEventListener('pointermove', (e) => {
    if (e.pointerId !== sid) return;
    let dx = e.clientX - cx, dy = e.clientY - cy;
    const d = Math.hypot(dx, dy);
    if (d > R) { cx += dx * (1 - R / d); cy += dy * (1 - R / d); place(); dx = e.clientX - cx; dy = e.clientY - cy; }
    const m = Math.min(1, Math.hypot(dx, dy) / R);
    const dead = 0.18, s = m < dead ? 0 : (m - dead) / (1 - dead) / Math.max(m, 1e-6);
    dir.x = dx / R * s; dir.z = dy / R * s;
    keys[' '] = m > 0.93;   // stick pushed to the edge = sprint
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
  });
  const endStick = (e) => {
    if (e.pointerId !== sid) return;
    sid = null; dir.x = dir.z = 0; keys[' '] = false;
    stick.classList.remove('on'); knob.style.transform = '';
  };
  zone.addEventListener('pointerup', endStick);
  zone.addEventListener('pointercancel', endStick);

  // ---- buttons: hold = key held (shot power, hard pass, sprint), several at once
  const btns = [...root.querySelectorAll('.tb')];
  btns.forEach((b) => {
    const k = b.dataset.k === 'space' ? ' ' : b.dataset.k;
    const down = (e) => {
      e.preventDefault(); e.stopPropagation();
      try { b.setPointerCapture(e.pointerId); } catch (_) {}
      const key = b.dataset.alt || k;
      b.dataset.held = key;
      if (!keys[key]) pressed.add(key);
      keys[key] = true; b.classList.add('on');
      navigator.vibrate?.(8);
      onAny();
    };
    const up = () => { const key = b.dataset.held; if (key) keys[key] = false; b.dataset.held = ''; b.classList.remove('on'); };
    b.addEventListener('pointerdown', down);
    b.addEventListener('pointerup', up);
    b.addEventListener('pointercancel', up);
    b.addEventListener('lostpointercapture', up);
  });

  // replay / goal banner: a tap anywhere skips (same as Enter)
  addEventListener('pointerdown', (e) => {
    if (document.body.classList.contains('cine') && !e.target.closest('#touch .tb')) pressed.add('Enter');
  });

  let lastMode = '';
  return {
    dir,
    // attack: the human's team has the ball (or nobody has it); defence otherwise
    update(state, attack) {
      const playing = state === 'play' || state === 'kickoff';
      root.classList.toggle('hide', !playing);
      const mode = attack ? 'att' : 'def';
      if (mode === lastMode) return;
      lastMode = mode;
      btns.forEach((b, i) => {
        const [k, a, d] = BTN[i];
        b.querySelector('span').textContent = attack ? a : d;
        b.classList.toggle('gone', attack && !a);

      });
    },
  };
}
