import React, { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api, downloadBlob, extractError } from "../api";
import { useToast } from "../toast";

function StatusBadge({ status }) {
  const cls = ["present", "absent", "dispute"].includes(status)
    ? status
    : "unmarked";
  return <span className={`badge ${cls}`}>{status || "unmarked"}</span>;
}

function formatDate(dateString) {
  if (!dateString) return "";
  try {
    const d = new Date(dateString + "T00:00:00");
    return d.toLocaleDateString([], {
      weekday: "long",
      year: "numeric",
      month: "long",
      day: "numeric",
    });
  } catch {
    return dateString;
  }
}

function formatTime(iso) {
  if (!iso) return "—";
  try {
    const d = new Date(iso);
    return d.toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "—";
  }
}

function formatTimeSec(iso) {
  if (!iso) return "—";
  try {
    const d = new Date(iso);
    return d.toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
  } catch {
    return "—";
  }
}

function SessionRow({ session, classId, onUpdateCounts }) {
  const [open, setOpen] = useState(false);
  const [records, setRecords] = useState(null);
  const [loading, setLoading] = useState(false);
  const [updatingId, setUpdatingId] = useState(null);
  const [downloading, setDownloading] = useState(false);
  const toast = useToast();

  const counts = session.counts || { present: 0, absent: 0, dispute: 0 };

  const loadRecords = async () => {
    if (records || loading) return;
    try {
      setLoading(true);
      const data = await api.sessionRecords(session.id);
      setRecords(data.records);
    } catch (err) {
      toast.push(extractError(err, "Could not load records."), "error");
    } finally {
      setLoading(false);
    }
  };

  const handleToggle = () => {
    setOpen((o) => {
      const next = !o;
      if (next) loadRecords();
      return next;
    });
  };

  const handleExport = async (e) => {
    e.stopPropagation();
    try {
      setDownloading(true);
      const res = await api.exportSessionCSV(session.id);
      downloadBlob(res.data, `session_${session.id}.csv`);
    } catch (err) {
      toast.push(extractError(err, "Could not export CSV."), "error");
    } finally {
      setDownloading(false);
    }
  };

  const handleMarkPresent = async (record) => {
    if (!record.id) {
      // Should not happen for ended sessions, but guard anyway.
      toast.push("Record not found.", "error");
      return;
    }
    try {
      setUpdatingId(record.id);
      const updated = await api.updateRecord(record.id, "present");
      setRecords((prev) =>
        prev.map((r) => (r.id === updated.id ? updated : r))
      );
      // Update parent session counts
      onUpdateCounts(session.id, record.status, updated.status);
      toast.push(`Updated ${updated.student_name} → present.`, "success");
    } catch (err) {
      toast.push(extractError(err, "Could not update record."), "error");
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <div className="session-card">
      <div
        className="session-header"
        onClick={handleToggle}
        role="button"
        tabIndex={0}
        onKeyDown={(e) =>
          (e.key === "Enter" || e.key === " ") && handleToggle()
        }
      >
        <div>
          <div className="session-title">{formatDate(session.date)}</div>
          <div className="session-subtitle">
            {formatTime(session.start_time)}
            {session.end_time
              ? ` – ${formatTime(session.end_time)}`
              : " · in progress"}
          </div>
        </div>
        <div className="session-summary">
          <span className="chip present">Present: {counts.present}</span>
          <span className="chip absent">Absent: {counts.absent}</span>
          <span className="chip dispute">Dispute: {counts.dispute}</span>
          <button
            className="btn-secondary btn btn-small"
            onClick={handleExport}
            disabled={downloading}
          >
            {downloading ? "…" : "Export CSV"}
          </button>
        </div>
      </div>
      {open && (
        <div className="session-body">
          {loading ? (
            <div className="empty-state" style={{ padding: 20 }}>
              <span className="spinner" /> &nbsp; Loading records…
            </div>
          ) : !records || records.length === 0 ? (
            <div className="muted">No records for this session.</div>
          ) : (
            <table className="session-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Student ID</th>
                  <th>Status</th>
                  <th>Marked By</th>
                  <th>Time</th>
                  <th className="actions-col">Action</th>
                </tr>
              </thead>
              <tbody>
                {records.map((r) => {
                  const canOverride =
                    r.id && (r.status === "absent" || r.status === "dispute");
                  return (
                    <tr key={`${r.session_id}-${r.student_id}`}>
                      <td>{r.student_name}</td>
                      <td>{r.student_code}</td>
                      <td>
                        <StatusBadge status={r.status} />
                      </td>
                      <td>{r.marked_by || "—"}</td>
                      <td>{formatTimeSec(r.timestamp)}</td>
                      <td className="actions-col">
                        {canOverride ? (
                          <button
                            className="btn btn-small"
                            onClick={() => handleMarkPresent(r)}
                            disabled={updatingId === r.id}
                          >
                            {updatingId === r.id ? "Saving…" : "Mark Present"}
                          </button>
                        ) : (
                          <span className="muted" style={{ fontSize: 12 }}>
                            —
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  );
}

export default function AttendanceHistory() {
  const { id: classId } = useParams();
  const [cls, setCls] = useState(null);
  const [sessions, setSessions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState(false);
  const navigate = useNavigate();
  const toast = useToast();

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        setLoading(true);
        const [clsData, list] = await Promise.all([
          api.getClass(classId),
          api.listSessions(classId),
        ]);
        if (!cancelled) {
          setCls(clsData);
          setSessions(list);
        }
      } catch (err) {
        if (!cancelled) {
          toast.push(extractError(err, "Could not load history."), "error");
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

  const handleExportAll = async () => {
    try {
      setDownloading(true);
      const res = await api.exportClassCSV(classId);
      const safe = (cls && cls.name ? cls.name : `class_${classId}`)
        .replace(/[^a-z0-9_-]+/gi, "_")
        .toLowerCase();
      downloadBlob(res.data, `${safe}_all_sessions.csv`);
    } catch (err) {
      toast.push(extractError(err, "Could not export CSV."), "error");
    } finally {
      setDownloading(false);
    }
  };

  const updateCounts = (sessionId, oldStatus, newStatus) => {
    setSessions((prev) =>
      prev.map((s) => {
        if (s.id !== sessionId) return s;
        const counts = { ...(s.counts || {}) };
        if (oldStatus && counts[oldStatus] !== undefined) {
          counts[oldStatus] = Math.max(0, counts[oldStatus] - 1);
        }
        if (newStatus && counts[newStatus] !== undefined) {
          counts[newStatus] = (counts[newStatus] || 0) + 1;
        } else if (newStatus) {
          counts[newStatus] = 1;
        }
        return { ...s, counts };
      })
    );
  };

  return (
    <div className="page">
      <div className="breadcrumb">
        <Link to="/">Home</Link>
        <span className="breadcrumb-sep">/</span>
        <Link to={`/classes/${classId}`}>{cls ? cls.name : "Class"}</Link>
        <span className="breadcrumb-sep">/</span>
        <span>Attendance History</span>
      </div>

      <div className="page-header">
        <div>
          <h1>Attendance History</h1>
          <div className="subtitle">
            Review past sessions and export records.
          </div>
        </div>
        <button
          className="btn"
          onClick={handleExportAll}
          disabled={downloading || sessions.length === 0}
        >
          {downloading ? "Exporting…" : "Export All Sessions (CSV)"}
        </button>
      </div>

      {loading ? (
        <div className="empty-state">
          <span className="spinner" /> &nbsp; Loading sessions…
        </div>
      ) : sessions.length === 0 ? (
        <div className="empty-state">
          <div className="empty-state-title">No sessions yet</div>
          <div className="empty-state-text">
            Start a session from the class page to record attendance.
          </div>
        </div>
      ) : (
        <div className="session-list">
          {sessions.map((s) => (
            <SessionRow
              key={s.id}
              session={s}
              classId={classId}
              onUpdateCounts={updateCounts}
            />
          ))}
        </div>
      )}
    </div>
  );
}
