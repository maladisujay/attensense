import React, { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api, extractError } from "../api";
import { useToast } from "../toast";

function ConfirmRemoveModal({ student, onCancel, onConfirm, busy }) {
  if (!student) return null;
  return (
    <div className="modal-backdrop" onClick={busy ? undefined : onCancel}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h2>Remove student?</h2>
        <p>
          Are you sure you want to remove <strong>{student.name}</strong> (
          {student.student_id})? This cannot be undone — their stored face
          data and all attendance records will be deleted.
        </p>
        <div className="modal-actions">
          <button className="btn-link" onClick={onCancel} disabled={busy}>
            Cancel
          </button>
          <button className="btn btn-danger" onClick={onConfirm} disabled={busy}>
            {busy ? "Removing…" : "Remove"}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function RemoveStudents() {
  const { id: classId } = useParams();
  const [cls, setCls] = useState(null);
  const [students, setStudents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [confirmTarget, setConfirmTarget] = useState(null);
  const [removingIds, setRemovingIds] = useState(new Set());
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  const toast = useToast();

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        setLoading(true);
        const [clsData, list] = await Promise.all([
          api.getClass(classId),
          api.listStudents(classId),
        ]);
        if (!cancelled) {
          setCls(clsData);
          setStudents(list);
        }
      } catch (err) {
        if (!cancelled) {
          toast.push(extractError(err, "Could not load students."), "error");
          navigate("/");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [classId]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return students;
    return students.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.student_id.toLowerCase().includes(q)
    );
  }, [students, query]);

  const handleConfirm = async () => {
    if (!confirmTarget) return;
    const target = confirmTarget;
    try {
      setBusy(true);
      await api.deleteStudent(target.id);
      // Trigger fade-out animation, then remove from list.
      setRemovingIds((prev) => new Set(prev).add(target.id));
      setTimeout(() => {
        setStudents((prev) => prev.filter((s) => s.id !== target.id));
        setRemovingIds((prev) => {
          const next = new Set(prev);
          next.delete(target.id);
          return next;
        });
      }, 220);
      toast.push(`Removed "${target.name}".`, "success");
      setConfirmTarget(null);
    } catch (err) {
      toast.push(extractError(err, "Could not remove student."), "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page">
      <div className="breadcrumb">
        <Link to="/">Home</Link>
        <span className="breadcrumb-sep">/</span>
        <Link to={`/classes/${classId}`}>{cls ? cls.name : "Class"}</Link>
        <span className="breadcrumb-sep">/</span>
        <span>Remove Students</span>
      </div>

      <div className="page-header">
        <div>
          <h1>Remove Students</h1>
          <div className="subtitle">
            Search and permanently remove registered students.
          </div>
        </div>
      </div>

      <div className="search-bar">
        <input
          type="text"
          className="input"
          placeholder="Search by name or student ID…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      {loading ? (
        <div className="empty-state">
          <span className="spinner" /> &nbsp; Loading students…
        </div>
      ) : students.length === 0 ? (
        <div className="empty-state">
          <div className="empty-state-title">
            No students registered in this class.
          </div>
          <div className="empty-state-text">
            <Link
              to={`/classes/${classId}/register`}
              style={{ textDecoration: "underline" }}
            >
              Register a student
            </Link>
            {" "}to get started.
          </div>
        </div>
      ) : filtered.length === 0 ? (
        <div className="empty-state">
          <div className="empty-state-title">No matches</div>
          <div className="empty-state-text">
            Try a different name or ID.
          </div>
        </div>
      ) : (
        <div className="student-list">
          {filtered.map((s) => (
            <div
              key={s.id}
              className={`student-row${
                removingIds.has(s.id) ? " fade-out" : ""
              }`}
            >
              <div className="student-row-main">
                <span className="student-name">{s.name}</span>
                <span className="student-code">ID: {s.student_id}</span>
              </div>
              <button
                className="btn btn-danger btn-small"
                onClick={() => setConfirmTarget(s)}
                disabled={removingIds.has(s.id)}
              >
                Remove
              </button>
            </div>
          ))}
        </div>
      )}

      <ConfirmRemoveModal
        student={confirmTarget}
        busy={busy}
        onCancel={() => setConfirmTarget(null)}
        onConfirm={handleConfirm}
      />
    </div>
  );
}
