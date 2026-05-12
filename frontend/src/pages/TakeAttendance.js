import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api, downloadBlob, extractError } from "../api";
import useWebcam from "../useWebcam";
import { useToast } from "../toast";

const SCAN_INTERVAL_MS = 2000;

function StatusBadge({ status }) {
  const map = {
    present: "present",
    absent: "absent",
    dispute: "dispute",
    unmarked: "unmarked",
  };
  const cls = map[status] || "unmarked";
  const label = status || "unmarked";
  return <span className={`badge ${cls}`}>{label}</span>;
}

function formatTime(iso) {
  if (!iso) return "";
  try {
    const d = new Date(iso);
    return d.toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
  } catch {
    return "";
  }
}

function VerifyModal({
  open,
  busy,
  status,
  message,
  onSubmit,
  onCancel,
  onDispute,
  onTryAgain,
}) {
  const [identifier, setIdentifier] = useState("");
  useEffect(() => {
    if (open) setIdentifier("");
  }, [open]);

  if (!open) return null;

  return (
    <div className="modal-backdrop" onClick={busy ? undefined : onCancel}>
      <div
        className="modal modal-large"
        onClick={(e) => e.stopPropagation()}
      >
        {status === "ask" ? (
          <>
            <h2>Face not recognized</h2>
            <p>
              We detected a face but couldn't match it to a registered
              student. Please enter your <strong>Name</strong> or{" "}
              <strong>Student ID</strong> to verify.
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!identifier.trim() || busy) return;
                onSubmit(identifier.trim());
              }}
            >
              <div className="field">
                <input
                  className="input"
                  type="text"
                  placeholder="Name or Student ID"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  autoFocus
                  disabled={busy}
                />
              </div>
              <div className="modal-actions">
                <button
                  type="button"
                  className="btn-link"
                  onClick={onCancel}
                  disabled={busy}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn"
                  disabled={busy || !identifier.trim()}
                >
                  {busy ? "Verifying…" : "Verify"}
                </button>
              </div>
            </form>
          </>
        ) : (
          <>
            <h2>Face does not match</h2>
            <p>{message || "The submitted face does not match the stored records for this student."}</p>
            <div className="modal-actions">
              <button
                className="btn-secondary btn"
                onClick={onTryAgain}
                disabled={busy}
              >
                Try Again
              </button>
              <button
                className="btn btn-danger-outline"
                onClick={onDispute}
                disabled={busy}
              >
                {busy ? "Saving…" : "Mark as Dispute"}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function SessionSummary({ classId, summary, onClose }) {
  const [downloading, setDownloading] = useState(false);
  const navigate = useNavigate();
  const toast = useToast();

  const handleExport = async () => {
    try {
      setDownloading(true);
      const res = await api.exportSessionCSV(summary.session.id);
      const filename =
        (res.headers && res.headers["content-disposition"]
          ? /filename="?([^"]+)"?/i.exec(
              res.headers["content-disposition"]
            )?.[1]
          : null) || `session_${summary.session.id}.csv`;
      downloadBlob(res.data, filename);
    } catch (err) {
      toast.push(extractError(err, "Could not export CSV."), "error");
    } finally {
      setDownloading(false);
    }
  };

  const counts = summary.session.counts || {
    present: 0,
    absent: 0,
    dispute: 0,
  };

  return (
    <div className="page">
      <div className="breadcrumb">
        <Link to="/">Home</Link>
        <span className="breadcrumb-sep">/</span>
        <Link to={`/classes/${classId}`}>Class</Link>
        <span className="breadcrumb-sep">/</span>
        <span>Session Summary</span>
      </div>

      <div className="page-header">
        <div>
          <h1>Session Summary</h1>
          <div className="subtitle">
            {summary.session.date} ·{" "}
            {formatTime(summary.session.start_time)} —{" "}
            {formatTime(summary.session.end_time)}
          </div>
        </div>
        <div className="row-flex">
          <button
            className="btn-secondary btn"
            onClick={() => navigate(`/classes/${classId}/history`)}
          >
            Go to History
          </button>
          <button
            className="btn"
            onClick={handleExport}
            disabled={downloading}
          >
            {downloading ? "Exporting…" : "Export as CSV"}
          </button>
        </div>
      </div>

      <div className="session-summary" style={{ marginBottom: 16 }}>
        <span className="chip present">Present: {counts.present}</span>
        <span className="chip absent">Absent: {counts.absent}</span>
        <span className="chip dispute">Dispute: {counts.dispute}</span>
      </div>

      <table className="session-table">
        <thead>
          <tr>
            <th>Name</th>
            <th>Student ID</th>
            <th>Status</th>
            <th>Marked By</th>
            <th>Time</th>
          </tr>
        </thead>
        <tbody>
          {summary.records.map((r) => (
            <tr key={`${r.session_id}-${r.student_id}`}>
              <td>{r.student_name}</td>
              <td>{r.student_code}</td>
              <td>
                <StatusBadge status={r.status} />
              </td>
              <td>{r.marked_by || "—"}</td>
              <td>{formatTime(r.timestamp)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function TakeAttendance() {
  const { id: classId } = useParams();
  const [cls, setCls] = useState(null);
  const [sessionId, setSessionId] = useState(null);
  const [students, setStudents] = useState([]);
  const [records, setRecords] = useState({}); // { student_id: record }
  const [paused, setPaused] = useState(false);
  const [modal, setModal] = useState({ open: false, status: "ask" });
  const [modalBusy, setModalBusy] = useState(false);
  const [pendingStudent, setPendingStudent] = useState(null); // {id,name,...}
  const [ending, setEnding] = useState(false);
  const [endSummary, setEndSummary] = useState(null);
  const [confirmEnd, setConfirmEnd] = useState(false);

  const sessionIdRef = useRef(null);
  const pausedRef = useRef(false);
  const inFlightRef = useRef(false);
  const recordsRef = useRef({});
  const studentsRef = useRef([]);

  const toast = useToast();
  const navigate = useNavigate();

  const { videoRef, ready, error, capture, stop } = useWebcam({
    width: 640,
    height: 480,
  });

  useEffect(() => {
    sessionIdRef.current = sessionId;
  }, [sessionId]);
  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);
  useEffect(() => {
    recordsRef.current = records;
  }, [records]);
  useEffect(() => {
    studentsRef.current = students;
  }, [students]);

  // Bootstrap: load class, load students, start session.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [clsData, studentsList, session] = await Promise.all([
          api.getClass(classId),
          api.listStudents(classId),
          api.startSession(classId),
        ]);
        if (cancelled) return;
        setCls(clsData);
        setStudents(studentsList);
        setSessionId(session.id);
      } catch (err) {
        if (!cancelled) {
          toast.push(
            extractError(err, "Could not start attendance session."),
            "error"
          );
          navigate(`/classes/${classId}`);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [classId]);

  const markStudent = useCallback(
    async (student, status, markedBy) => {
      if (!sessionIdRef.current) return null;
      try {
        const record = await api.markRecord(sessionIdRef.current, {
          student_id: student.id,
          status,
          marked_by: markedBy,
        });
        setRecords((prev) => ({ ...prev, [student.id]: record }));
        return record;
      } catch (err) {
        toast.push(extractError(err, "Could not mark student."), "error");
        return null;
      }
    },
    [toast]
  );

  // Scanner loop
  useEffect(() => {
    if (!sessionId || !ready || error) return;
    let timer = null;
    let cancelled = false;

    const tick = async () => {
      if (
        cancelled ||
        pausedRef.current ||
        inFlightRef.current ||
        !sessionIdRef.current
      ) {
        return;
      }
      const frame = capture(480, 360);
      if (!frame) return;
      inFlightRef.current = true;
      try {
        const result = await api.recognize(sessionIdRef.current, frame);
        if (cancelled) return;

        if (result.face_detected) {
          if (result.matched && result.student) {
            const existing = recordsRef.current[result.student.id];
            if (existing && existing.status === "present") {
              // already marked, skip silently
            } else {
              const rec = await markStudent(
                result.student,
                "present",
                "face"
              );
              if (rec) {
                toast.push(
                  `✓ ${result.student.name} marked present`,
                  "success"
                );
              }
            }
          } else {
            // face detected but not recognized → pause and prompt
            pausedRef.current = true;
            setPaused(true);
            setModal({ open: true, status: "ask" });
          }
        }
      } catch (err) {
        // Network errors during scanning shouldn't spam toasts.
        console.warn("recognize failed:", err);
      } finally {
        inFlightRef.current = false;
      }
    };

    timer = window.setInterval(tick, SCAN_INTERVAL_MS);
    return () => {
      cancelled = true;
      if (timer) window.clearInterval(timer);
    };
  }, [sessionId, ready, error, capture, markStudent, toast]);

  const resumeScanning = useCallback(() => {
    setModal({ open: false, status: "ask" });
    setPendingStudent(null);
    setPaused(false);
  }, []);

  const handleVerifySubmit = async (identifier) => {
    if (!sessionIdRef.current) return;
    setModalBusy(true);
    const frame = capture(480, 360);
    try {
      const res = await api.matchById(
        sessionIdRef.current,
        identifier,
        frame || ""
      );
      if (!res.found) {
        toast.push(
          res.message || "No student matched that name or ID.",
          "error"
        );
        return;
      }
      setPendingStudent(res.student);
      if (res.matched) {
        const rec = await markStudent(res.student, "present", "manual_id");
        if (rec) {
          toast.push(`✓ ${res.student.name} marked present`, "success");
        }
        resumeScanning();
      } else {
        setModal({ open: true, status: "no_match" });
      }
    } catch (err) {
      toast.push(extractError(err, "Verification failed."), "error");
    } finally {
      setModalBusy(false);
    }
  };

  const handleTryAgain = () => {
    setModal({ open: true, status: "ask" });
  };

  const handleMarkDispute = async () => {
    if (!pendingStudent) {
      resumeScanning();
      return;
    }
    setModalBusy(true);
    try {
      const rec = await markStudent(pendingStudent, "dispute", "dispute");
      if (rec) {
        toast.push(
          `${pendingStudent.name} marked as dispute.`,
          "info"
        );
      }
      resumeScanning();
    } finally {
      setModalBusy(false);
    }
  };

  const handleEndSession = async () => {
    if (!sessionIdRef.current || ending) return;
    setEnding(true);
    try {
      await api.endSession(sessionIdRef.current);
      const data = await api.sessionRecords(sessionIdRef.current);
      setEndSummary(data);
      stop();
    } catch (err) {
      toast.push(extractError(err, "Could not end session."), "error");
    } finally {
      setEnding(false);
      setConfirmEnd(false);
    }
  };

  // Live counts derived from records
  const counts = useMemo(() => {
    let present = 0;
    let dispute = 0;
    let unmarked = 0;
    students.forEach((s) => {
      const r = records[s.id];
      if (!r) {
        unmarked += 1;
      } else if (r.status === "present") present += 1;
      else if (r.status === "dispute") dispute += 1;
      else if (r.status === "absent") unmarked += 1;
    });
    return { present, dispute, unmarked };
  }, [records, students]);

  if (endSummary) {
    return (
      <SessionSummary
        classId={classId}
        summary={endSummary}
        onClose={() => navigate(`/classes/${classId}/history`)}
      />
    );
  }

  return (
    <div className="page">
      <div className="breadcrumb">
        <Link to="/">Home</Link>
        <span className="breadcrumb-sep">/</span>
        <Link to={`/classes/${classId}`}>{cls ? cls.name : "Class"}</Link>
        <span className="breadcrumb-sep">/</span>
        <span>Take Attendance</span>
      </div>

      <div className="page-header">
        <div>
          <h1>Live Attendance</h1>
          <div className="subtitle">
            {sessionId
              ? `Session #${sessionId} · scanning every 2 seconds`
              : "Starting session…"}
          </div>
        </div>
        <button
          className="btn btn-danger-outline"
          onClick={() => setConfirmEnd(true)}
          disabled={!sessionId || ending}
        >
          End Session
        </button>
      </div>

      <div className="attendance-layout">
        <div className="cam-panel">
          <div className="cam-wrap">
            {error ? (
              <div className="video-status">{error}</div>
            ) : !ready ? (
              <div className="video-status">Starting camera…</div>
            ) : null}
            <video
              ref={videoRef}
              autoPlay
              muted
              playsInline
              style={{
                display: ready && !error ? "block" : "none",
              }}
            />
          </div>
          <div className="cam-status">
            <span className={`scan-dot ${paused ? "paused" : ""}`} />
            {paused
              ? "Scanning paused — resolve the modal to continue."
              : ready
              ? "Scanning for faces…"
              : "Waiting for camera…"}
          </div>
        </div>

        <div className="attendance-side">
          <h3 style={{ marginBottom: 12 }}>Attendance</h3>
          <div className="attendance-counts">
            <span className="chip present">Present: {counts.present}</span>
            <span className="chip dispute">Dispute: {counts.dispute}</span>
            <span className="chip absent">
              Unmarked: {counts.unmarked}
            </span>
          </div>
          <div className="attendance-list">
            {students.length === 0 ? (
              <div className="empty-state">
                <div className="empty-state-title">
                  No students in this class.
                </div>
                <div className="empty-state-text">
                  Register students first to take attendance.
                </div>
              </div>
            ) : (
              students
                .slice()
                .sort((a, b) => {
                  const ra = records[a.id];
                  const rb = records[b.id];
                  const ta = ra ? new Date(ra.timestamp).getTime() : 0;
                  const tb = rb ? new Date(rb.timestamp).getTime() : 0;
                  return tb - ta;
                })
                .map((s) => {
                  const r = records[s.id];
                  const status = r ? r.status : "unmarked";
                  return (
                    <div className="student-row" key={s.id}>
                      <div className="student-row-main">
                        <span className="student-name">{s.name}</span>
                        <span className="student-code">
                          ID: {s.student_id}
                          {r && r.timestamp
                            ? ` · ${formatTime(r.timestamp)}`
                            : ""}
                        </span>
                      </div>
                      <StatusBadge status={status} />
                    </div>
                  );
                })
            )}
          </div>
        </div>
      </div>

      <VerifyModal
        open={modal.open}
        status={modal.status}
        busy={modalBusy}
        onSubmit={handleVerifySubmit}
        onCancel={resumeScanning}
        onDispute={handleMarkDispute}
        onTryAgain={handleTryAgain}
      />

      {confirmEnd && (
        <div
          className="modal-backdrop"
          onClick={ending ? undefined : () => setConfirmEnd(false)}
        >
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h2>End session?</h2>
            <p>
              All students who haven't been marked yet will be marked{" "}
              <strong>absent</strong>. You can manually override this later
              from Attendance History.
            </p>
            <div className="modal-actions">
              <button
                className="btn-link"
                onClick={() => setConfirmEnd(false)}
                disabled={ending}
              >
                Cancel
              </button>
              <button
                className="btn btn-danger"
                onClick={handleEndSession}
                disabled={ending}
              >
                {ending ? "Ending…" : "End Session"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
