import { esc } from './ui.mjs';

const trigger = '.plan-picker,select:not([multiple],[size],:disabled)';
const normalize = text => text.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();

// Build from the current options each time. Forms can replace their options without remounting.
function createList(field) {
  const list = document.createElement('div');
  list.className = 'picker-options';
  list.id = 'field-options';
  list.popover = 'auto';
  list.setAttribute('role','listbox');
  const label = field.getAttribute('aria-label') || field.labels?.[0]?.firstChild?.textContent?.trim();
  list.setAttribute('aria-label', label ? 'Opções de ' + label : 'Opções');
  list.innerHTML = [...field.options].map((option,i) => option.hidden ? '' : `
    <div role="option" id="field-option-${i}" data-index="${i}" aria-selected="${option.selected}" aria-disabled="${option.matches(':disabled')}">
      <span>${esc(option.label)}</span>
      <svg class="plan-check" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 4 4 10-10"/></svg>
    </div>`).join('');
  (field.closest('dialog') || document.body).append(list);
  field.setAttribute('aria-controls',list.id);
  return list;
}

function position(field,list) {
  const rect = field.getBoundingClientRect();
  if (!rect.width || rect.bottom <= 0 || rect.top >= innerHeight) return list.hidePopover();
  const below = innerHeight - rect.bottom - 16;
  const above = rect.top - 16;
  const up = below < Math.min(360,list.scrollHeight + 2) && above > below;
  if (field instanceof HTMLSelectElement) list.style.minWidth = Math.min(innerWidth - 16,rect.width) + 'px';
  list.style.maxHeight = Math.min(360, Math.max(0, up ? above : below)) + 'px';
  list.style.left = Math.max(8, Math.min(rect.left, innerWidth - list.offsetWidth - 8)) + 'px';
  list.style.top = (up ? rect.top - list.offsetHeight - 8 : rect.bottom + 8) + 'px';
}

export function installPickers() {
  if (!HTMLElement.prototype.showPopover) return;
  let active, closing;

  function open(field) {
    active?.list.hidePopover();
    field.focus({preventScroll:true});
    const native = field instanceof HTMLSelectElement;
    if (native && !field.options.length) return;
    const list = native ? createList(field) : document.getElementById(field.getAttribute('aria-controls'));
    const options = [...list.querySelectorAll('[role=option]:not([aria-disabled=true])')];
    let index = options.findIndex(item => item.matches('[aria-selected=true]'));
    let query = '', lastKey = 0, searchLabels;
    const controller = new AbortController();
    const {signal} = controller;
    const update = () => position(field,list);
    const observer = new ResizeObserver(update);

    function highlight(next) {
      if (!options.length) return;
      options[index]?.classList.remove('highlight');
      index = Math.max(0,Math.min(options.length - 1,next));
      const item = options[index];
      item.classList.add('highlight');
      field.setAttribute('aria-activedescendant',item.id);
      if (item.offsetTop < list.scrollTop + 6) list.scrollTop = item.offsetTop - 6;
      else if (item.offsetTop + item.offsetHeight > list.scrollTop + list.clientHeight - 6)
        list.scrollTop = item.offsetTop + item.offsetHeight - list.clientHeight + 6;
    }

    function choose(item) {
      if (!item || item.matches('[aria-disabled=true]')) return;
      list.hidePopover();
      field.focus({preventScroll:true});
      if (native) {
        const next = Number(item.dataset.index);
        if (field.selectedIndex === next) return;
        field.selectedIndex = next;
        field.dispatchEvent(new Event('input',{bubbles:true}));
      } else {
        if (item.dataset.value === field.value) return;
        field.value = item.dataset.value;
      }
      field.dispatchEvent(new Event('change',{bubbles:true}));
    }

    function navigate(key) {
      list.classList.add('keyboard');
      if (key === 'Enter' || key === ' ') return choose(options[index]);
      if (key === 'Home') return highlight(0);
      if (key === 'End') return highlight(options.length - 1);
      if (key === 'ArrowDown' || key === 'ArrowUp') return highlight(index + (key === 'ArrowDown' ? 1 : -1));
      const now = performance.now();
      query = (now - lastKey < 800 ? query : '') + normalize(key);
      lastKey = now;
      searchLabels ??= options.map(item => normalize(item.textContent.trim()));
      const match = searchLabels.findIndex(text => text.startsWith(query));
      if (match >= 0) highlight(match);
    }

    list.addEventListener('beforetoggle',event => {
      if (event.newState !== 'closed') return;
      active = null;
      observer.disconnect();
      controller.abort();
      field.setAttribute('aria-expanded','false');
      field.removeAttribute('aria-activedescendant');
      list.classList.remove('keyboard');
      options[index]?.classList.remove('highlight');
      if (native) {
        field.removeAttribute('aria-controls');
        queueMicrotask(() => list.remove());
      }
    },{signal});
    list.addEventListener('pointermove',() => list.classList.remove('keyboard'),{signal});
    list.addEventListener('mousedown',event => event.preventDefault(),{signal});
    list.addEventListener('click',event => choose(event.target.closest('[role=option]')),{signal});
    window.addEventListener('resize',update,{signal});
    document.addEventListener('scroll',event => {
      if (event.target !== list) update();
    },{signal,capture:true});
    field.closest('dialog')?.addEventListener('close',() => list.hidePopover(),{signal});
    active = {field,list,navigate};
    field.setAttribute('aria-expanded','true');
    list.showPopover();
    update();
    if (!active) return;
    observer.observe(field);
    highlight(index);
  }

  // Light dismissal runs before click, including when clicking the same trigger again.
  document.addEventListener('pointerdown',event => {
    closing = event.target.closest(trigger) === active?.field ? active.field : null;
  });
  document.addEventListener('mousedown',event => {
    if (event.button === 0 && event.target.closest(trigger)) event.preventDefault();
  });
  document.addEventListener('click',event => {
    const field = event.target.closest(trigger);
    if (!field) return;
    event.preventDefault();
    if (active?.field === field) active.list.hidePopover();
    else if (!event.detail || closing !== field) open(field);
    closing = null;
  });
  document.addEventListener('keydown',event => {
    const field = event.target.closest(trigger);
    if (!field) return;
    const key = event.key;
    if (active?.field === field && ['Tab','Escape'].includes(key)) {
      if (key === 'Escape') event.preventDefault();
      return active.list.hidePopover();
    }
    const typing = key.length === 1 && key !== ' ' && !event.ctrlKey && !event.metaKey && !event.altKey;
    if (!typing && !['ArrowUp','ArrowDown','Home','End',' ','Enter','F4'].includes(key)) return;
    event.preventDefault();
    if (active?.field !== field) {
      open(field);
      if (!typing && !['Home','End'].includes(key)) return;
    }
    if (key !== 'F4') active?.navigate(key);
  });
}
