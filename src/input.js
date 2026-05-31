// Drag-to-throw input. Translates 2D screen drags into a horizontal throw vector
// in world XZ space (since camera looks down).
export function attachInput(canvas, onThrow, onAutoThrow) {
  let dragging = false;
  let startX = 0, startY = 0;
  let startT = 0;

  function down(e) {
    dragging = true;
    startX = e.clientX;
    startY = e.clientY;
    startT = performance.now();
    canvas.setPointerCapture?.(e.pointerId);
  }

  function up(e) {
    if (!dragging) return;
    dragging = false;
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;
    const dt = Math.max(performance.now() - startT, 16);
    const distPx = Math.hypot(dx, dy);
    if (distPx < 18) return; // click, not a drag

    // Map screen drag to XZ direction. Screen Y down ↔ world +Z (away from camera tilt).
    const len = Math.hypot(dx, dy);
    const dirX = dx / len;
    const dirZ = dy / len;

    // Power: speed of drag (px/ms), clamped 0..1
    const speed = distPx / dt;        // px/ms
    const power = Math.min(1, speed / 2.5);
    onThrow(dirX, dirZ, Math.max(0.2, power));
  }

  function cancel() { dragging = false; }

  canvas.addEventListener('pointerdown', down);
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', cancel);
  canvas.addEventListener('pointerleave', cancel);

  window.addEventListener('keydown', (e) => {
    if (e.code === 'Space') {
      e.preventDefault();
      onAutoThrow();
    }
  });
}
