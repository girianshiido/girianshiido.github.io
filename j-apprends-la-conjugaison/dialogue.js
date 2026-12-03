const dialog = document.querySelector('#dialog');

export function ask({title, description, accept, cancel = true}) {
  dialog.querySelector('#dialog-title').textContent = title;
  dialog.querySelector('#dialog-description').textContent = description;
  dialog.querySelector('#dialog-confirm').textContent = accept;
  dialog.querySelector('#dialog-cancel').hidden = !cancel;
  dialog.returnValue = 'cancel';
  dialog.showModal();
  return new Promise(resolve => {
    dialog.addEventListener('close', () => resolve(dialog.returnValue === 'confirm'), {once: true});
  });
}
