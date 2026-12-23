/** The photos of a ticket in the form. Nothing is saved until the ticket is. */
import { $, escapeHtml as esc, newId } from './utils.js';
import { compressImage } from './photos.js';
import { toast } from './dialogs.js';

/** @param {{ onOpenPhoto: (src: string) => void }} deps */
export function createPhotoPicker({ onOpenPhoto }) {
  let draft = []; // { id, dataUrl, isNew }
  let removedIds = [];

  function render() {
    const thumbs = draft
      .map(
        (photo, i) => `
        <div class="ph">
          <button type="button" data-open="${i}"><img src="${esc(photo.dataUrl)}" alt="Foto del billete"></button>
          <button type="button" class="x" data-remove="${i}" aria-label="Quitar foto">✕</button>
        </div>`,
      )
      .join('');
    $('#ePhotos').innerHTML = `${thumbs}<label class="pick">📷<br>Añadir foto<input type="file" accept="image/*" multiple id="eFile"></label>`;
  }

  $('#ePhotos').addEventListener('click', (event) => {
    const thumb = event.target.closest('[data-open]');
    const remove = event.target.closest('[data-remove]');
    if (thumb) onOpenPhoto(draft[thumb.dataset.open].dataUrl);
    if (remove) {
      const [photo] = draft.splice(Number(remove.dataset.remove), 1);
      if (!photo.isNew) removedIds.push(photo.id);
      render();
    }
  });

  $('#ePhotos').addEventListener('change', async (event) => {
    if (event.target.id !== 'eFile') return;
    for (const file of event.target.files) {
      try {
        draft.push({ id: newId(), dataUrl: await compressImage(file), isNew: true });
      } catch {
        toast('No se ha podido leer la foto');
      }
    }
    render();
  });

  return {
    /** @param {{ id: string, dataUrl: string }[]} saved  The ones the ticket already has. */
    open(saved) {
      draft = saved.map((photo) => ({ ...photo, isNew: false }));
      removedIds = [];
      render();
    },
    changes: () => ({ added: draft.filter((p) => p.isNew), removedIds }),
  };
}
