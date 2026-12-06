// Reference sheet: the print button. Nothing is stored or sent.
const button = typeof document !== 'undefined' ? document.getElementById('ref-print') : null;
if (button) button.addEventListener('click', () => window.print());
