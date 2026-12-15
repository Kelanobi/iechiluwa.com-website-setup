const input = document.querySelector('#catalog-query');
const clear = document.querySelector('#clear-query');
const statusLine = document.querySelector('#search-count');
const groups = [...document.querySelectorAll('#books, .chapter:has(.citations)')];
const jump = document.querySelector('.jump');
function normalize(text) {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}
const entries = groups.map(group => ({
  group,
  records: [...group.querySelectorAll('[data-citation]')].map(record => ({
    record,
    terms: normalize([group.querySelector('h2').textContent, record.dataset.citation, record.textContent].join(' '))
  }))
}));
const filters = [...document.querySelectorAll('[data-filter]')];
function selectedTheme() {
  const value = new URL(location.href).searchParams.get('theme');
  return filters.some(button => button.dataset.filter === value) ? value : '';
}
filters.forEach(button => button.addEventListener('click', () => {
  const url = new URL(location.href);
  if (button.dataset.filter) url.searchParams.set('theme', button.dataset.filter);
  else url.searchParams.delete('theme');
  history.pushState(null, '', url);
  filterPublications();
}));
window.addEventListener('popstate', filterPublications);
function filterPublications() {
  const theme = selectedTheme();
  filters.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.filter === theme)));
  const words = normalize(input.value).split(' ').filter(Boolean);
  let count = 0;
  for (const {group, records} of entries) {
    let visible = 0;
    for (const {record, terms} of records) {
      record.hidden = (theme !== '' && record.dataset.theme !== theme) || !words.every(word => terms.includes(word));
      if (!record.hidden) visible++;
    }
    group.hidden = visible === 0;
    count += visible;
  }
  clear.hidden = !input.value;
  jump.hidden = Boolean(theme || words.length);
  statusLine.textContent = !theme && !words.length ? '' : count ? count + (count === 1 ? ' publication found' : ' publications found') : 'No publications found. Try another title, author or topic.';
}
input.addEventListener('input', filterPublications);
clear.addEventListener('click', () => { input.value = ''; filterPublications(); input.focus(); });
window.addEventListener('pageshow', filterPublications);
document.addEventListener('click', async event => {
  const button = event.target.closest('.copy-citation');
  if (!button) return;
  const citation = button.closest('[data-citation]').dataset.citation;
  try {
    await navigator.clipboard.writeText(citation);
    button.textContent = 'Citation copied';
    setTimeout(() => {button.textContent = 'Copy citation';}, 2000);
  } catch {
    const dialog = document.createElement('dialog');
    dialog.className = 'citation-fallback';
    dialog.setAttribute('aria-label', 'Copy citation');
    dialog.innerHTML = '<div class="panel"><form method="dialog"><button class="close">Close ×</button></form><label>Copy this citation<textarea readonly rows="6"></textarea></label></div>';
    const field = dialog.querySelector('textarea');
    field.value = citation;
    document.body.append(dialog);
    dialog.addEventListener('close', () => {dialog.remove();button.focus();}, {once:true});
    dialog.showModal(); field.focus(); field.select();
  }
});
