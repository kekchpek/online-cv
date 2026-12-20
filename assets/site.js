// Bookmarks from the previous split between games and work experience.
if (document.getElementById('unlucky-mummy')) {
  const previousSections = new Map([
    ['#homescapes', '../experience/#playrix'],
    ['#mighty-match', '../experience/#finespace'],
    ['#commercial', '../experience/#playrix'],
    ['#personal', '#unlucky-mummy']
  ]);
  function followOldBookmark() {
    const destination = previousSections.get(location.hash);
    if (destination) location.replace(destination);
  }
  followOldBookmark();
  window.addEventListener('hashchange', followOldBookmark);
}

const menu = document.querySelector('.menu-button');
const nav = document.querySelector('#navigation');
const contact = document.querySelector('#contact');
const copy = document.querySelector('#copy-email');
const copyStatus = document.querySelector('#copy-status');

function toggleMenu(open) {
  menu.setAttribute('aria-expanded', String(open));
  nav.classList.toggle('is-open', open);
}

menu.addEventListener('click', event => {
  const opening = !nav.classList.contains('is-open');
  toggleMenu(opening);
  if (opening && event.detail === 0) nav.querySelector('a').focus();
});
document.addEventListener('click', event => {
  if (!menu.contains(event.target)) toggleMenu(false);
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && nav.classList.contains('is-open')) {
    toggleMenu(false);
    menu.focus();
  }
});

for (const link of document.querySelectorAll('[data-contact]')) {
  link.addEventListener('click', event => {
    if (!contact.showModal) return;
    event.preventDefault();
    copyStatus.textContent = '';
    contact.showModal();
  });
}
contact.addEventListener('click', event => {
  if (event.target === contact) contact.close();
});
copy.addEventListener('click', async () => {
  const email = document.querySelector('#email').textContent.trim();
  try {
    await navigator.clipboard.writeText(email);
    copyStatus.textContent = 'Email copied';
  } catch {
    copyStatus.textContent = 'Select the email address to copy it.';
  }
});
