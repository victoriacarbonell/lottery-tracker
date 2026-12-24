/** The photos of a ticket in the form. Nothing is saved until the ticket is. */
import { $, escapeHtml as esc, newId } from '../shared/utils.js';
import { compressImage } from '../shared/photos.js';
import { toast } from '../shared/dialogs.js';

export class PhotoPicker {
  #onOpenPhoto;
  #draft = []; // { id, dataUrl, isNew }
  #removedIds = [];

  /** @param {{ onOpenPhoto: (src: string) => void }} deps */
  constructor({ onOpenPhoto }) {
    this.#onOpenPhoto = onOpenPhoto;
    $('#ePhotos').addEventListener('click', (event) => this.#pressed(event.target));
    $('#ePhotos').addEventListener('change', (event) => this.#add(event.target.files));
  }

  /** @param {{ id: string, dataUrl: string }[]} saved  The ones the ticket already has. */
  open(saved) {
    this.#draft = saved.map((photo) => ({ ...photo, isNew: false }));
    this.#removedIds = [];
    this.#render();
  }

  changes() {
    return { added: this.#draft.filter((p) => p.isNew), removedIds: this.#removedIds };
  }

  #render() {
    const thumb = ({ dataUrl }, i) => `
      <div class="ph">
        <button type="button" data-open="${i}"><img src="${esc(dataUrl)}" alt="Foto del billete"></button>
        <button type="button" class="x" data-remove="${i}" aria-label="Quitar foto">✕</button>
      </div>`;
    $('#ePhotos').innerHTML = `${this.#draft.map(thumb).join('')}
      <label class="pick">📷<br>Añadir foto<input type="file" accept="image/*" multiple id="eFile"></label>`;
  }

  #pressed(target) {
    const thumb = target.closest('[data-open]');
    const remove = target.closest('[data-remove]');
    if (thumb) this.#onOpenPhoto(this.#draft[thumb.dataset.open].dataUrl);
    if (remove) {
      const [photo] = this.#draft.splice(Number(remove.dataset.remove), 1);
      if (!photo.isNew) this.#removedIds.push(photo.id);
      this.#render();
    }
  }

  async #add(files) {
    for (const file of files) {
      try {
        this.#draft.push({ id: newId(), dataUrl: await compressImage(file), isNew: true });
      } catch {
        toast('No se ha podido leer la foto');
      }
    }
    this.#render();
  }
}
