'use strict';
// Reset buttons for lesson widgets: <button type="button" data-reset>Reset</button> inside a <section>. Clicking it
// puts every form control in that section back to the value it had when the page finished loading (the lesson's
// default example; for markup controls, the markup default) and fires input and change events, so the lesson
// redraws through its own listeners. Selects are restored first, since changing one may rebuild other controls.
(() => {
  const initial = new WeakMap();
  const controls = scope => [...scope.querySelectorAll('input, select, textarea')];
  const isCheck = c => c.type === 'checkbox' || c.type === 'radio';
  const read = c => (isCheck(c) ? c.checked : c.value);
  const write = (c, v) => { if (isCheck(c)) c.checked = v; else c.value = v; };
  const markup = c => (isCheck(c) ? c.defaultChecked : c.tagName === 'SELECT'
    ? ([...c.options].find(o => o.defaultSelected) ?? c.options[0])?.value ?? '' : c.defaultValue);
  const fire = c => { c.dispatchEvent(new Event('input', { bubbles: true })); c.dispatchEvent(new Event('change', { bubbles: true })); };
  window.addEventListener('load', () => { for (const c of controls(document)) initial.set(c, read(c)); });
  document.addEventListener('click', event => {
    const button = event.target.closest('button[data-reset]');
    if (!button) return;
    const scope = button.closest('section') ?? document.body;
    const target = c => (initial.has(c) ? initial.get(c) : markup(c));
    for (const c of controls(scope).filter(c => c.tagName === 'SELECT')) if (read(c) !== target(c)) { write(c, target(c)); fire(c); }
    for (const c of controls(scope)) { write(c, target(c)); fire(c); }
  });
})();
