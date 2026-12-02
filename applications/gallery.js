const gallery = document.querySelector('.gallery-dialog');
const image = gallery.querySelector('img');
const caption = gallery.querySelector('figcaption');

document.addEventListener('click', (event) => {
  const button = event.target.closest('.portfolio-gallery button');
  if (!button) return;
  const figure = button.closest('figure');
  image.src = button.querySelector('img').src;
  caption.textContent = figure.querySelector('figcaption').textContent;
  gallery.showModal();
});

gallery.addEventListener('click', (event) => {
  if (event.target === gallery) gallery.close();
});

gallery.addEventListener('close', () => image.removeAttribute('src'));
