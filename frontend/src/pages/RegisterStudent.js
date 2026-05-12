import React, { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api, extractError } from "../api";
import useWebcam from "../useWebcam";
import { useToast } from "../toast";

export default function RegisterStudent() {
  const { id: classId } = useParams();
  const [cls, setCls] = useState(null);
  const [name, setName] = useState("");
  const [studentCode, setStudentCode] = useState("");
  const [captured, setCaptured] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const navigate = useNavigate();
  const toast = useToast();

  const { videoRef, ready, error, capture, stop } = useWebcam({
    width: 640,
    height: 480,
  });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const data = await api.getClass(classId);
        if (!cancelled) setCls(data);
      } catch (err) {
        if (!cancelled) {
          toast.push(extractError(err, "Could not load class."), "error");
          navigate("/");
        }
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [classId]);

  const handleCapture = () => {
    const dataUrl = capture();
    if (!dataUrl) {
      toast.push("Webcam frame not ready. Try again.", "error");
      return;
    }
    setCaptured(dataUrl);
  };

  const handleRetake = () => {
    setCaptured(null);
  };

  const canSubmit =
    name.trim().length > 0 &&
    studentCode.trim().length > 0 &&
    captured &&
    !submitting;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!canSubmit) return;
    try {
      setSubmitting(true);
      await api.registerStudent(classId, {
        name: name.trim(),
        student_id: studentCode.trim(),
        face_image_b64: captured,
      });
      toast.push(`Registered "${name.trim()}" successfully.`, "success");
      setName("");
      setStudentCode("");
      setCaptured(null);
      setCls((c) =>
        c ? { ...c, student_count: (c.student_count || 0) + 1 } : c
      );
    } catch (err) {
      toast.push(extractError(err, "Could not register student."), "error");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="page">
      <div className="breadcrumb">
        <Link to="/">Home</Link>
        <span className="breadcrumb-sep">/</span>
        <Link to={`/classes/${classId}`}>{cls ? cls.name : "Class"}</Link>
        <span className="breadcrumb-sep">/</span>
        <span>Register Student</span>
      </div>

      <div className="page-header">
        <div>
          <h1>Register New Student</h1>
          <div className="subtitle">
            Enter the student's details and capture a clear photo of their
            face.
          </div>
        </div>
        <button
          className="btn-secondary btn btn-small"
          onClick={() => {
            stop();
            navigate(`/classes/${classId}`);
          }}
        >
          Back
        </button>
      </div>

      <form onSubmit={handleSubmit}>
        <div className="register-grid">
          <div className="card">
            <div className="step-title">Step 1 · Details</div>
            <div className="field">
              <label className="label" htmlFor="full-name">
                Full Name
              </label>
              <input
                id="full-name"
                className="input"
                type="text"
                placeholder="e.g. Alice Johnson"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={120}
                disabled={submitting}
              />
            </div>
            <div className="field">
              <label className="label" htmlFor="student-code">
                Student ID
              </label>
              <input
                id="student-code"
                className="input"
                type="text"
                placeholder="e.g. STU001"
                value={studentCode}
                onChange={(e) => setStudentCode(e.target.value)}
                maxLength={60}
                disabled={submitting}
              />
            </div>
            <div className="muted" style={{ fontSize: 13 }}>
              The Student ID must be unique across all classes.
            </div>
          </div>

          <div className="card">
            <div className="step-title">Step 2 · Photo</div>
            {!captured ? (
              <>
                <div className="video-box">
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
                    style={{ display: ready && !error ? "block" : "none" }}
                  />
                </div>
                <button
                  type="button"
                  className="btn"
                  onClick={handleCapture}
                  disabled={!ready || !!error || submitting}
                >
                  Capture Photo
                </button>
              </>
            ) : (
              <>
                <div className="thumb-box">
                  <img src={captured} alt="Captured face" />
                </div>
                <button
                  type="button"
                  className="btn-secondary btn"
                  onClick={handleRetake}
                  disabled={submitting}
                >
                  Retake
                </button>
              </>
            )}
          </div>
        </div>

        <hr className="divider" />

        <div className="row-flex">
          <div className="muted" style={{ fontSize: 13 }}>
            {captured
              ? "Photo captured. Ready to register."
              : "Capture a photo to enable registration."}
          </div>
          <div className="flex-spacer" />
          <button type="submit" className="btn" disabled={!canSubmit}>
            {submitting ? (
              <>
                <span className="spinner" /> Registering…
              </>
            ) : (
              "Register Student"
            )}
          </button>
        </div>
      </form>
    </div>
  );
}
