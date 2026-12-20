// The page stays inert while the dialog is open. Move the document, never a form control.
export function spotlight(dialog: HTMLDialogElement, panel: HTMLElement, ring: HTMLElement, anchor: HTMLElement) {
  function place() {
    const { clientWidth: width, clientHeight: height } = dialog;
    const rect = anchor.getBoundingClientRect();
    const header = document.querySelector('body > header, header.sticky');
    const top = Math.max(12, Math.ceil(header?.getBoundingClientRect().bottom ?? 0) + 10);
    const gap = 18;
    const padding = 6;
    const band = Math.max(32, Math.min(rect.height + padding * 2, height - top - 160));
    const maxHeight = Math.max(96, height - top - band - gap - 12);
    panel.style.maxHeight = maxHeight + 'px';
    const panelHeight = panel.offsetHeight;
    const want = top + Math.max(0, Math.floor((height - top - band - gap - panelHeight) / 2));
    const delta = Math.round(rect.top - padding - want);
    if (delta) window.scrollBy({ top: delta, behavior: 'instant' });

    const current = anchor.getBoundingClientRect();
    const y = Math.max(4, Math.floor(current.top - padding));
    const x = Math.max(4, Math.floor(current.left - padding));
    const right = Math.min(width - 4, Math.ceil(current.right + padding));
    Object.assign(ring.style, {
      left: x + 'px', top: y + 'px', width: right - x + 'px', height: band + 'px',
    });
    const center = (x + right) / 2;
    const left = Math.max(12, Math.min(width - panel.offsetWidth - 12, Math.round(center - panel.offsetWidth / 2)));
    const below = y + band + gap;
    const above = y - gap - panelHeight;
    const flip = below + panelHeight > height - 8 && above >= 8;
    panel.style.left = left + 'px';
    panel.style.top = (flip ? above : below) + 'px';
    if (!flip && below + panelHeight > height - 8) panel.style.maxHeight = Math.max(64, height - below - 8) + 'px';
    panel.dataset.side = flip ? 'above' : 'below';
    panel.style.setProperty('--pointer', Math.min(panel.offsetWidth - 24, Math.max(24, center - left)) + 'px');
  }

  place();
  const observer = new ResizeObserver(place);
  observer.observe(dialog);
  observer.observe(anchor);
  observer.observe(panel.firstElementChild!);
  observer.observe(document.body);
  window.addEventListener('resize', place);
  return () => {
    observer.disconnect();
    window.removeEventListener('resize', place);
  };
}
