// Complementa a validação nativa sem alterar as regras nem o envio do formulário.
let sequence = 0;
const messages = new WeakMap();
function message(field) {
  const v = field.validity;
  if (v.customError) return field.validationMessage;
  if (v.badInput) return field.type === 'number' ? 'Introduz um número válido.' : 'Verifica o formato do valor.';
  if (v.valueMissing) {
    if (field.tagName === 'SELECT') return 'Escolhe uma opção.';
    if (field.type === 'file') return 'Escolhe um ficheiro.';
    if (field.type === 'checkbox') return 'Assinala esta opção para continuar.';
    return 'Preenche este campo.';
  }
  if (v.typeMismatch && field.type === 'email') return 'Indica um endereço de email válido, como nome@empresa.pt.';
  if (v.rangeUnderflow) return 'Valor mínimo permitido: ' + field.min + '.';
  if (v.rangeOverflow) return 'Valor máximo permitido: ' + field.max + '.';
  if (v.tooShort) return 'Usa pelo menos ' + field.minLength + ' caracteres.';
  if (v.stepMismatch && field.step) return 'Usa incrementos de ' + field.step + '.';
  if (v.patternMismatch && field.inputMode === 'decimal') return 'Usa um número com vírgula ou ponto decimal, sem espaços.';
  if (v.patternMismatch && field.name === 'codigo') return 'Usa letras de A a Z, algarismos, pontos, hífenes ou traços inferiores.';
  return field.title || 'Verifica o formato deste campo.';
}

function clear(field) {
  const note = messages.get(field);
  if (!note) return;
  const ids = field.getAttribute('aria-describedby')?.split(/\s+/).filter(id => id !== note.id);
  if (ids?.length) field.setAttribute('aria-describedby', ids.join(' '));
  else field.removeAttribute('aria-describedby');
  field.removeAttribute('aria-invalid');
  note.remove();
  messages.delete(field);
}

document.addEventListener('invalid', ({target:field}) => {
  if (!field.matches('input,textarea,select') || !field.getClientRects().length) return;
  let note = messages.get(field);
  if (!note) {
    note = document.createElement('small');
    note.className = 'validation-note';
    note.id = 'validation-' + (++sequence);
    (field.closest('label') || field).after(note);
    messages.set(field, note);
    field.setAttribute('aria-describedby', [field.getAttribute('aria-describedby'), note.id].filter(Boolean).join(' '));
  }
  field.setAttribute('aria-invalid', 'true');
  note.textContent = message(field);
}, true);

for (const type of ['input','change']) {
  document.addEventListener(type, ({target:field}) => {
    const note = messages.get(field);
    if (!note) return;
    if (field.validity.valid) clear(field);
    else note.textContent = message(field);
  });
}
document.addEventListener('reset', ({target:form}) => Array.from(form.elements).forEach(clear));
