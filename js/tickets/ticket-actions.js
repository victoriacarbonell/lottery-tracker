/** Saving and deleting tickets, with their photos. */
import { state, commit } from '../core/store.js';
import { toast, undo } from '../shared/dialogs.js';
import { photosOf } from '../shared/views.js';

export function saveTicket(id, ticket, { added, removedIds }) {
  commit((s) => {
    s.tickets[id] = ticket;
    for (const photo of added) s.photos[photo.id] = { ticketId: id, dataUrl: photo.dataUrl, createdAt: Date.now() };
    for (const photoId of removedIds) delete s.photos[photoId];
  });
  toast('Guardado 🍀');
}

export function deleteTicket(id) {
  const ticket = state.tickets[id];
  const photos = photosOf(state, id);
  commit((s) => {
    delete s.tickets[id];
    for (const [photoId] of photos) delete s.photos[photoId];
  });
  toast(
    'Borrado',
    undo(() =>
      commit((s) => {
        s.tickets[id] = ticket;
        for (const [photoId, photo] of photos) s.photos[photoId] = photo;
      }),
    ),
  );
}
