import { requestJson } from "./client";

/**
 * Expected backend Note shape (informal):
 * { id, title, content, createdAt, updatedAt, tags?: string[], favorite?: boolean }
 */

/**
 * PUBLIC_INTERFACE
 * Fetch all notes.
 * @returns {Promise<Array<any>>}
 */
export async function listNotes() {
  return requestJson("/notes", { method: "GET" });
}

/**
 * PUBLIC_INTERFACE
 * Search notes by query string.
 * @param {string} q
 * @returns {Promise<Array<any>>}
 */
export async function searchNotes(q) {
  const params = new URLSearchParams();
  if (q) params.set("q", q);
  return requestJson(`/notes/search?${params.toString()}`, { method: "GET" });
}

/**
 * PUBLIC_INTERFACE
 * Fetch one note by id.
 * @param {string|number} id
 * @returns {Promise<any>}
 */
export async function getNote(id) {
  return requestJson(`/notes/${encodeURIComponent(String(id))}`, { method: "GET" });
}

/**
 * PUBLIC_INTERFACE
 * Create a note.
 * @param {{ title: string, content: string, tags?: string[], favorite?: boolean }} data
 * @returns {Promise<any>}
 */
export async function createNote(data) {
  return requestJson("/notes", { method: "POST", body: JSON.stringify(data) });
}

/**
 * PUBLIC_INTERFACE
 * Update a note by id.
 * @param {string|number} id
 * @param {{ title?: string, content?: string, tags?: string[], favorite?: boolean }} data
 * @returns {Promise<any>}
 */
export async function updateNote(id, data) {
  return requestJson(`/notes/${encodeURIComponent(String(id))}`, {
    method: "PUT",
    body: JSON.stringify(data),
  });
}

/**
 * PUBLIC_INTERFACE
 * Delete a note by id.
 * @param {string|number} id
 * @returns {Promise<any>}
 */
export async function deleteNote(id) {
  return requestJson(`/notes/${encodeURIComponent(String(id))}`, { method: "DELETE" });
}
