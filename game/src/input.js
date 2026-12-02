// BOOM BLOOM — input.js
// Keyboard + mouse. The main loop polls this object once per fixed step;
// edge-triggered events (clicks, key presses) sit in queues that main.js
// drains, so no input is lost between frames and nothing fires twice.
// Hang Time reads the live Shift state directly (keys Set), not the queue.

export function createInput(canvas) {
  const input = {
    mouseX: 640,
    mouseY: 300,
    mouseDown: false,
    // Live key state by KeyboardEvent.code ('KeyA', 'ArrowLeft', 'ShiftLeft', ...)
    keys: new Set(),
    // Edge queues, drained by main.js each step: [{x, y, button}], ['KeyR', ...]
    clicks: [],
    keyPresses: [],
    // Set once when the pointer first moves / any key is pressed; main.js
    // uses it to dismiss the title screen.
    anyActivity: false,
  };

  function toLocal(e) {
    const rect = canvas.getBoundingClientRect();
    const sx = canvas.width / rect.width;
    const sy = canvas.height / rect.height;
    return { x: (e.clientX - rect.left) * sx, y: (e.clientY - rect.top) * sy };
  }

  canvas.addEventListener('mousemove', (e) => {
    const p = toLocal(e);
    input.mouseX = p.x;
    input.mouseY = p.y;
    input.anyActivity = true;
  });
  canvas.addEventListener('mousedown', (e) => {
    const p = toLocal(e);
    input.mouseX = p.x;
    input.mouseY = p.y;
    input.mouseDown = true;
    input.anyActivity = true;
    if (e.button === 0) input.clicks.push({ x: p.x, y: p.y, button: 0 });
  });
  window.addEventListener('mouseup', () => {
    input.mouseDown = false;
  });
  window.addEventListener('keydown', (e) => {
    // Avoid scrolling the page with game keys; ignore repeats for the queue.
    if (['Space', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault();
    if (!e.repeat) input.keyPresses.push(e.code);
    input.keys.add(e.code);
    input.anyActivity = true;
  });
  window.addEventListener('keyup', (e) => {
    input.keys.delete(e.code);
  });
  // Keep focus behaviour simple: losing the window releases held keys.
  window.addEventListener('blur', () => {
    input.keys.clear();
    input.mouseDown = false;
  });

  return input;
}

// Helpers main.js uses (kept here so key names live in one place).
export function moveLeft(input) {
  return input.keys.has('KeyA') || input.keys.has('ArrowLeft');
}
export function moveRight(input) {
  return input.keys.has('KeyD') || input.keys.has('ArrowRight');
}
export function hangHeld(input) {
  return input.keys.has('ShiftLeft') || input.keys.has('ShiftRight');
}
export function drainClicks(input) {
  const out = input.clicks.splice(0, input.clicks.length);
  return out;
}
export function drainKeyPresses(input) {
  const out = input.keyPresses.splice(0, input.keyPresses.length);
  return out;
}
