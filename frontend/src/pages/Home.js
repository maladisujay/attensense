import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, extractError } from "../api";
import { useToast } from "../toast";

function ClassroomIllustration() {
  return (
    <svg
      width="120"
      height="120"
      viewBox="0 0 120 120"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <rect
        x="14"
        y="22"
        width="92"
        height="64"
        rx="6"
        stroke="#111111"
        strokeWidth="2"
        fill="#ffffff"
      />
      <rect
        x="22"
        y="32"
        width="76"
        height="34"
        rx="2"
        fill="#f2f2f2"
        stroke="#dddddd"
      />
      <line x1="22" y1="46" x2="98" y2="46" stroke="#dddddd" />
      <line x1="22" y1="56" x2="78" y2="56" stroke="#dddddd" />
      <rect x="42" y="86" width="36" height="4" rx="2" fill="#111111" />
      <circle cx="40" cy="100" r="6" fill="#111111" />
      <circle cx="60" cy="100" r="6" fill="#1a7a3f" />
      <circle cx="80" cy="100" r="6" fill="#555555" />
    </svg>
  );
}

function CreateClassModal({ onClose, onCreate, submitting }) {
  const [name, setName] = useState("");

  const handleSubmit = (e) => {
    e.preventDefault();
    const value = name.trim();
    if (!value) return;
    onCreate(value);
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h2>New Class</h2>
        <form onSubmit={handleSubmit}>
          <div className="field">
            <label className="label" htmlFor="class-name">
              Class name
            </label>
            <input
              id="class-name"
              className="input"
              type="text"
              autoFocus
              placeholder="e.g. CS101 — Intro to Programming"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={120}
            />
          </div>
          <div className="modal-actions">
            <button
              type="button"
              className="btn-link"
              onClick={onClose}
              disabled={submitting}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="btn"
              disabled={submitting || !name.trim()}
            >
              {submitting ? "Creating…" : "Create"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function Home() {
  const [classes, setClasses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const toast = useToast();
  const navigate = useNavigate();

  const load = async () => {
    try {
      setLoading(true);
      const data = await api.listClasses();
      setClasses(data);
    } catch (err) {
      toast.push(extractError(err, "Could not load classes."), "error");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleCreate = async (name) => {
    try {
      setSubmitting(true);
      const created = await api.createClass(name);
      setClasses((prev) => [created, ...prev]);
      toast.push(`Class "${created.name}" created.`, "success");
      setModalOpen(false);
    } catch (err) {
      toast.push(extractError(err, "Could not create class."), "error");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (cls) => {
    const ok = window.confirm(
      `Delete class "${cls.name}"? This permanently removes all students, sessions, and attendance records for this class.`
    );
    if (!ok) return;
    try {
      await api.deleteClass(cls.id);
      setClasses((prev) => prev.filter((c) => c.id !== cls.id));
      toast.push(`Class "${cls.name}" deleted.`, "success");
    } catch (err) {
      toast.push(extractError(err, "Could not delete class."), "error");
    }
  };

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1>Your Classes</h1>
          <div className="subtitle">
            Create a class to register students and start taking attendance.
          </div>
        </div>
        <button className="btn" onClick={() => setModalOpen(true)}>
          + New Class
        </button>
      </div>

      {loading ? (
        <div className="empty-state">
          <span className="spinner" /> &nbsp; Loading classes…
        </div>
      ) : classes.length === 0 ? (
        <div className="empty-state">
          <ClassroomIllustration />
          <div className="empty-state-title">No classes yet</div>
          <div className="empty-state-text">
            Create your first class to get started.
          </div>
        </div>
      ) : (
        <div className="class-grid">
          {classes.map((cls) => (
            <div className="card class-card" key={cls.id}>
              <div>
                <div className="class-card-title">{cls.name}</div>
                <div className="class-card-meta">
                  {cls.student_count} student
                  {cls.student_count === 1 ? "" : "s"}
                </div>
              </div>
              <div className="class-card-actions">
                <button
                  className="class-card-delete"
                  onClick={() => handleDelete(cls)}
                  aria-label={`Delete class ${cls.name}`}
                >
                  Delete
                </button>
                <button
                  className="btn btn-small"
                  onClick={() => navigate(`/classes/${cls.id}`)}
                >
                  Open
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {modalOpen && (
        <CreateClassModal
          onClose={() => !submitting && setModalOpen(false)}
          onCreate={handleCreate}
          submitting={submitting}
        />
      )}
    </div>
  );
}
