const CLOSE_PX = 96;
const CLOSE_SPEED = 0.5; // px per ms

/** Lets the bottom sheet follow a finger on its header, and closes it when flicked or pulled down. */
export function dragToClose(sheet: HTMLElement, enabled: () => boolean, close: () => void): void {
  let id = -1;
  let y0 = 0;
  let t0 = 0;
  sheet.addEventListener('pointerdown', (e) => {
    const t = e.target as Element;
    if (!enabled() || !t.closest('.sheet__head') || t.closest('button')) return;
    id = e.pointerId;
    y0 = e.clientY;
    t0 = e.timeStamp;
    sheet.setPointerCapture(id);
    sheet.style.transition = 'none';
  });
  sheet.addEventListener('pointermove', (e) => {
    if (e.pointerId === id) sheet.style.transform = `translateY(${Math.max(0, e.clientY - y0)}px)`;
  });
  const end = (e: PointerEvent) => {
    if (e.pointerId !== id) return;
    id = -1;
    const dy = e.clientY - y0;
    // Clearing the inline styles hands the sheet back to its CSS, which glides from here.
    sheet.style.transition = '';
    void sheet.offsetHeight;
    sheet.style.transform = '';
    const speed = dy / Math.max(1, e.timeStamp - t0);
    if (e.type === 'pointerup' && (dy > CLOSE_PX || (dy > 24 && speed > CLOSE_SPEED))) close();
  };
  sheet.addEventListener('pointerup', end);
  sheet.addEventListener('pointercancel', end);
}
