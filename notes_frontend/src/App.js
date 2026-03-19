import React, { useEffect, useMemo, useRef, useState } from "react";
import "./App.css";

import * as notesApi from "./api/notes";
import { useDebouncedValue } from "./utils/hooks";
import { formatDateTime } from "./utils/format";

/**
 * App behavior notes:
 * - Sidebar lists notes; search uses /notes/search when query non-empty, else /notes
 * - Selecting a note loads it via GET /notes/:id (keeps it correct even if list is partial)
 * - Editing is in-place in the main panel; autosave is NOT enabled (explicit Save/Cancel)
 * - Create note: optimistic add to list while server call in-flight
 * - Delete: confirmation dialog (window.confirm) + optimistic removal with rollback on failure
 */

// PUBLIC_INTERFACE
function App() {
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search, 250);

  const [notes, setNotes] = useState([]);
  const [selectedId, setSelectedId] = useState(null);

  const [listLoading, setListLoading] = useState(false);
  const [listError, setListError] = useState(null);

  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState(null);
  const [note, setNote] = useState(null);

  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState({ title: "", content: "" });

  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);

  // Optional controls (frontend-only for now; backend endpoints to be implemented later)
  const [showMeta, setShowMeta] = useState(true);

  const selectedFromList = useMemo(
    () => notes.find((n) => String(n.id) === String(selectedId)) || null,
    [notes, selectedId]
  );

  const isMobile = useMemo(() => {
    // Cheap client-side heuristic; CSS still drives layout.
    return typeof window !== "undefined" ? window.matchMedia("(max-width: 860px)").matches : false;
  }, []);

  const lastLoadedIdRef = useRef(null);

  // Load list (all or search)
  useEffect(() => {
    let alive = true;
    setListLoading(true);
    setListError(null);

    (async () => {
      try {
        const data = debouncedSearch
          ? await notesApi.searchNotes(debouncedSearch)
          : await notesApi.listNotes();

        if (!alive) return;
        const normalized = Array.isArray(data) ? data : data?.notes || [];
        setNotes(normalized);

        // Keep selection reasonable
        if (normalized.length > 0) {
          const stillExists =
            selectedId != null && normalized.some((n) => String(n.id) === String(selectedId));
          if (!stillExists) setSelectedId(normalized[0].id);
        } else {
          setSelectedId(null);
          setNote(null);
          setIsEditing(false);
        }
      } catch (e) {
        if (!alive) return;
        setListError(e);
      } finally {
        if (!alive) return;
        setListLoading(false);
      }
    })();

    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch]);

  // Load note details when selection changes
  useEffect(() => {
    let alive = true;

    if (selectedId == null) {
      setNote(null);
      setIsEditing(false);
      setDraft({ title: "", content: "" });
      return () => {
        alive = false;
      };
    }

    // Avoid reloading the same id repeatedly when state updates
    if (String(lastLoadedIdRef.current) === String(selectedId) && note) {
      return () => {
        alive = false;
      };
    }

    setDetailLoading(true);
    setDetailError(null);

    (async () => {
      try {
        const data = await notesApi.getNote(selectedId);
        if (!alive) return;

        lastLoadedIdRef.current = selectedId;
        setNote(data);
        setIsEditing(false);
        setDraft({ title: data?.title || "", content: data?.content || "" });
      } catch (e) {
        if (!alive) return;
        setDetailError(e);
      } finally {
        if (!alive) return;
        setDetailLoading(false);
      }
    })();

    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId]);

  const canEdit = !!note && !detailLoading && !deleting;

  // PUBLIC_INTERFACE
  const onCreateNote = async () => {
    // Optimistic add with a temporary id
    const tempId = `temp-${Date.now()}`;
    const now = new Date().toISOString();

    const optimistic = {
      id: tempId,
      title: "Untitled",
      content: "",
      createdAt: now,
      updatedAt: now,
      tags: [],
      favorite: false,
      _optimistic: true,
    };

    setNotes((prev) => [optimistic, ...prev]);
    setSelectedId(tempId);
    setNote(optimistic);
    setIsEditing(true);
    setDraft({ title: optimistic.title, content: optimistic.content });

    try {
      setSaving(true);
      const created = await notesApi.createNote({
        title: optimistic.title,
        content: optimistic.content,
      });

      // Replace temp note in list and selection
      setNotes((prev) => prev.map((n) => (String(n.id) === String(tempId) ? created : n)));
      setSelectedId(created.id);
      setNote(created);
      lastLoadedIdRef.current = created.id;
    } catch (e) {
      // Rollback optimistic add
      setNotes((prev) => prev.filter((n) => String(n.id) !== String(tempId)));
      setSelectedId(null);
      setNote(null);
      setIsEditing(false);
      setDraft({ title: "", content: "" });
      setDetailError(e);
    } finally {
      setSaving(false);
    }
  };

  // PUBLIC_INTERFACE
  const onSelectNote = (id) => {
    if (saving || deleting) return;
    setSelectedId(id);
  };

  // PUBLIC_INTERFACE
  const startEditing = () => {
    if (!canEdit) return;
    setIsEditing(true);
    setDraft({ title: note?.title || "", content: note?.content || "" });
  };

  // PUBLIC_INTERFACE
  const cancelEditing = () => {
    setIsEditing(false);
    setDraft({ title: note?.title || "", content: note?.content || "" });
  };

  // PUBLIC_INTERFACE
  const saveEdits = async () => {
    if (!note) return;

    const title = (draft.title || "").trim();
    if (!title) {
      setDetailError({ message: "Title is required." });
      return;
    }

    const id = note.id;

    setSaving(true);
    setDetailError(null);

    // Optimistic update for snappy UX
    const previous = note;
    const optimistic = { ...note, title, content: draft.content, updatedAt: new Date().toISOString() };
    setNote(optimistic);
    setNotes((prev) => prev.map((n) => (String(n.id) === String(id) ? { ...n, ...optimistic } : n)));

    try {
      const updated = await notesApi.updateNote(id, { title, content: draft.content });

      setNote(updated);
      setNotes((prev) => prev.map((n) => (String(n.id) === String(id) ? updated : n)));
      lastLoadedIdRef.current = id;
      setIsEditing(false);
    } catch (e) {
      // rollback
      setNote(previous);
      setNotes((prev) => prev.map((n) => (String(n.id) === String(id) ? previous : n)));
      setDetailError(e);
    } finally {
      setSaving(false);
    }
  };

  // PUBLIC_INTERFACE
  const onDeleteNote = async () => {
    if (!note) return;
    const id = note.id;

    const ok = window.confirm("Delete this note? This cannot be undone.");
    if (!ok) return;

    setDeleting(true);
    setDetailError(null);

    // Optimistic removal from list
    const previousNotes = notes;
    const previousSelected = selectedId;
    const remaining = notes.filter((n) => String(n.id) !== String(id));

    setNotes(remaining);

    // Select another note (or none)
    if (remaining.length > 0) setSelectedId(remaining[0].id);
    else setSelectedId(null);

    try {
      await notesApi.deleteNote(id);
      if (String(previousSelected) === String(id)) {
        setNote(null);
        setIsEditing(false);
      }
    } catch (e) {
      // rollback
      setNotes(previousNotes);
      setSelectedId(previousSelected);
      setDetailError(e);
    } finally {
      setDeleting(false);
    }
  };

  const sidebarHeaderSubtitle = useMemo(() => {
    if (listLoading) return "Loading…";
    if (listError) return "Offline?";
    return `${notes.length} note${notes.length === 1 ? "" : "s"}`;
  }, [listLoading, listError, notes.length]);

  const emptyState = (
    <div className="panel empty">
      <div className="retro-card">
        <div className="retro-badge">WELCOME</div>
        <h2 className="retro-title">Retro Notes</h2>
        <p className="retro-text">
          Create your first note to get started. This app is designed like an old-school organizer
          with a neon glow.
        </p>
        <button className="btn btn-primary" onClick={onCreateNote} disabled={saving || deleting}>
          + New Note
        </button>
        <p className="retro-hint">
          Tip: Set <code>REACT_APP_API_BASE_URL</code> if your backend isn’t on{" "}
          <code>http://localhost:3001</code>.
        </p>
      </div>
    </div>
  );

  return (
    <div className="notesApp" data-retro>
      <header className="topbar">
        <div className="brand">
          <span className="brandMark" aria-hidden="true">
            ▣
          </span>
          <div className="brandText">
            <div className="brandTitle">Retro Notes</div>
            <div className="brandSubtitle">Write. Search. Remix.</div>
          </div>
        </div>

        <div className="topbarActions">
          <label className="toggle">
            <input
              type="checkbox"
              checked={showMeta}
              onChange={(e) => setShowMeta(e.target.checked)}
            />
            <span>Meta</span>
          </label>

          <button className="btn btn-primary" onClick={onCreateNote} disabled={saving || deleting}>
            + New
          </button>
        </div>
      </header>

      <main className="layout" aria-label="Notes layout">
        <aside className="sidebar" aria-label="Notes sidebar">
          <div className="sidebarHeader">
            <div className="sidebarHeaderLeft">
              <div className="sidebarTitle">Notes</div>
              <div className="sidebarSub">{sidebarHeaderSubtitle}</div>
            </div>
          </div>

          <div className="searchBox">
            <input
              className="input"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search notes…"
              aria-label="Search notes"
            />
            {search ? (
              <button className="iconBtn" onClick={() => setSearch("")} aria-label="Clear search">
                ×
              </button>
            ) : (
              <span className="searchIcon" aria-hidden="true">
                ⌕
              </span>
            )}
          </div>

          {listError ? (
            <div className="alert alert-error" role="alert">
              <div className="alertTitle">Couldn’t load notes</div>
              <div className="alertText">{listError?.message || "Unknown error"}</div>
            </div>
          ) : null}

          <div className="noteList" role="list">
            {listLoading ? (
              <div className="skeletonList" aria-label="Loading notes">
                {Array.from({ length: 7 }).map((_, idx) => (
                  <div className="skeletonRow" key={idx} />
                ))}
              </div>
            ) : notes.length === 0 ? (
              <div className="noteListEmpty">No notes found.</div>
            ) : (
              notes.map((n) => {
                const active = String(n.id) === String(selectedId);
                const title = (n.title || "Untitled").trim() || "Untitled";
                const contentPreview = (n.content || "").replace(/\s+/g, " ").trim();
                const preview = contentPreview ? contentPreview.slice(0, 80) : "…";

                return (
                  <button
                    key={n.id}
                    className={`noteRow ${active ? "active" : ""}`}
                    onClick={() => onSelectNote(n.id)}
                    role="listitem"
                    aria-current={active ? "true" : "false"}
                    disabled={saving || deleting}
                  >
                    <div className="noteRowTop">
                      <div className="noteRowTitle">
                        {title}
                        {n._optimistic ? <span className="pill">sync</span> : null}
                        {n.favorite ? <span className="pill pillFav">★</span> : null}
                      </div>
                      {showMeta ? (
                        <div className="noteRowTime">{formatDateTime(n.updatedAt || n.createdAt)}</div>
                      ) : null}
                    </div>
                    <div className="noteRowPreview">{preview}</div>
                  </button>
                );
              })
            )}
          </div>

          <div className="sidebarFooter">
            <div className="kbdHint">
              <span className="kbd">Enter</span> open • <span className="kbd">Ctrl</span>+
              <span className="kbd">S</span> save (editor)
            </div>
          </div>
        </aside>

        <section className="panel" aria-label="Note details">
          {selectedId == null ? (
            emptyState
          ) : (
            <div className="panelInner">
              <div className="panelHeader">
                <div className="panelHeaderLeft">
                  <div className="panelTitle">
                    {isEditing ? "Editing" : "Details"}
                    {saving ? <span className="pill">saving…</span> : null}
                    {deleting ? <span className="pill pillDanger">deleting…</span> : null}
                  </div>
                  {showMeta && note ? (
                    <div className="panelMeta">
                      <span>Created {formatDateTime(note.createdAt)}</span>
                      <span className="dot" aria-hidden="true">
                        •
                      </span>
                      <span>Updated {formatDateTime(note.updatedAt || note.createdAt)}</span>
                    </div>
                  ) : null}
                </div>

                <div className="panelHeaderRight">
                  {!isEditing ? (
                    <>
                      <button className="btn" onClick={startEditing} disabled={!canEdit}>
                        Edit
                      </button>
                      <button
                        className="btn btn-danger"
                        onClick={onDeleteNote}
                        disabled={!note || detailLoading || deleting || saving}
                      >
                        Delete
                      </button>
                    </>
                  ) : (
                    <>
                      <button className="btn" onClick={cancelEditing} disabled={saving || deleting}>
                        Cancel
                      </button>
                      <button
                        className="btn btn-primary"
                        onClick={saveEdits}
                        disabled={saving || deleting}
                        title="Save changes"
                      >
                        Save
                      </button>
                    </>
                  )}
                </div>
              </div>

              {detailError ? (
                <div className="alert alert-error" role="alert">
                  <div className="alertTitle">Something went wrong</div>
                  <div className="alertText">{detailError?.message || "Unknown error"}</div>
                </div>
              ) : null}

              {detailLoading ? (
                <div className="skeletonDetail" aria-label="Loading note details">
                  <div className="skeletonBlock" />
                  <div className="skeletonBlock tall" />
                </div>
              ) : !note ? (
                <div className="noteMissing">Select a note from the list.</div>
              ) : (
                <div className="editor">
                  <div className="field">
                    <label className="label" htmlFor="title">
                      Title
                    </label>
                    <input
                      id="title"
                      className="input inputTitle"
                      value={isEditing ? draft.title : note.title || ""}
                      onChange={(e) => setDraft((d) => ({ ...d, title: e.target.value }))}
                      readOnly={!isEditing}
                      placeholder="Untitled"
                    />
                  </div>

                  <div className="field">
                    <label className="label" htmlFor="content">
                      Content
                    </label>
                    <textarea
                      id="content"
                      className="textarea"
                      value={isEditing ? draft.content : note.content || ""}
                      onChange={(e) => setDraft((d) => ({ ...d, content: e.target.value }))}
                      readOnly={!isEditing}
                      placeholder="Write something…"
                      rows={isMobile ? 10 : 14}
                    />
                  </div>

                  <div className="metaRow">
                    <div className="metaLeft">
                      {/* Optional UI controls for tags/favorites (backend endpoints later).
                          For now these are display-only hints to preserve UX direction. */}
                      <span className="chip">Tags (coming soon)</span>
                      <span className="chip">Favorites (coming soon)</span>
                    </div>
                    <div className="metaRight">
                      {isEditing ? (
                        <span className="hint">
                          Use <span className="kbd">Save</span> to persist changes.
                        </span>
                      ) : (
                        <span className="hint">Click <span className="kbd">Edit</span> to modify.</span>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      </main>

      <footer className="footer">
        <span>Retro Notes UI</span>
        <span className="dot" aria-hidden="true">
          •
        </span>
        <span>Responsive sidebar + editor</span>
      </footer>
    </div>
  );
}

export default App;
