const menu = document.querySelector('.menu');
const nav = document.querySelector('#nav');
function setMenu(open) {
  nav.classList.toggle('open', open);
  menu.setAttribute('aria-expanded', String(open));
  menu.textContent = open ? 'Close menu' : 'Menu';
}
menu.addEventListener('click', () => setMenu(!nav.classList.contains('open')));
nav.addEventListener('click', (event) => {
  if (event.target.closest('a,button')) setMenu(false);
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && nav.classList.contains('open')) {
    setMenu(false);
    menu.focus();
  }
});
document.querySelectorAll('[data-open]').forEach(button => {
  const dialog = document.getElementById(button.dataset.open);
  button.setAttribute('aria-haspopup','dialog');
  button.addEventListener('click', () => {
    dialog.showModal();
    dialog.addEventListener('close', () => {
      if (button.getClientRects().length) button.focus();
      else menu.focus();
    }, {once:true});
  });
});
