import React, { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api, extractError } from "../api";
import { useToast } from "../toast";

function IconCamera({ color = "currentColor" }) {
  return (
    <svg
      width="28"
      height="28"
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
      <circle cx="12" cy="13" r="4" />
    </svg>
  );
}

function IconCalendar() {
  return (
    <svg
      width="28"
      height="28"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
      <line x1="16" y1="2" x2="16" y2="6" />
      <line x1="8" y1="2" x2="8" y2="6" />
      <line x1="3" y1="10" x2="21" y2="10" />
    </svg>
  );
}

function IconUserPlus() {
  return (
    <svg
      width="28"
      height="28"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
      <circle cx="8.5" cy="7" r="4" />
      <line x1="20" y1="8" x2="20" y2="14" />
      <line x1="23" y1="11" x2="17" y2="11" />
    </svg>
  );
}

function IconTrash() {
  return (
    <svg
      width="28"
      height="28"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <polyline points="3 6 5 6 21 6" />
      <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
      <path d="M10 11v6" />
      <path d="M14 11v6" />
      <path d="M9 6V4a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2" />
    </svg>
  );
}

export default function ClassDetail() {
  const { id } = useParams();
  const [cls, setCls] = useState(null);
  const [loading, setLoading] = useState(true);
  const toast = useToast();
  const navigate = useNavigate();

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        setLoading(true);
        const data = await api.getClass(id);
        if (!cancelled) setCls(data);
      } catch (err) {
        if (!cancelled) {
          toast.push(extractError(err, "Could not load class."), "error");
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
  }, [id]);

  if (loading) {
    return (
      <div className="page">
        <div className="empty-state">
          <span className="spinner" /> &nbsp; Loading…
        </div>
      </div>
    );
  }
  if (!cls) return null;

  const ActionCard = ({ to, title, desc, icon, variant }) => (
    <div
      className={`action-card${variant ? " " + variant : ""}`}
      onClick={() => navigate(to)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) =>
        (e.key === "Enter" || e.key === " ") && navigate(to)
      }
    >
      <div className="action-card-icon">{icon}</div>
      <div className="action-card-title">{title}</div>
      <div className="action-card-desc">{desc}</div>
    </div>
  );

  return (
    <div className="page">
      <div className="breadcrumb">
        <Link to="/">Home</Link>
        <span className="breadcrumb-sep">/</span>
        <span>{cls.name}</span>
      </div>

      <div className="page-header">
        <div>
          <h1>{cls.name}</h1>
          <div className="subtitle">
            {cls.student_count} student{cls.student_count === 1 ? "" : "s"}{" "}
            registered
          </div>
        </div>
      </div>

      <div className="action-grid">
        <ActionCard
          to={`/classes/${cls.id}/attendance/live`}
          title="Take Attendance"
          desc="Start a live session and let face recognition mark students present."
          icon={<IconCamera color="#ffffff" />}
          variant="primary"
        />
        <ActionCard
          to={`/classes/${cls.id}/history`}
          title="Attendance History"
          desc="Review past sessions, fix records, and export CSV reports."
          icon={<IconCalendar />}
        />
        <ActionCard
          to={`/classes/${cls.id}/register`}
          title="Register Students"
          desc="Add a new student by capturing a clear photo of their face."
          icon={<IconUserPlus />}
        />
        <ActionCard
          to={`/classes/${cls.id}/remove`}
          title="Remove Students"
          desc="Permanently remove a student and their stored face data."
          icon={<IconTrash />}
          variant="danger"
        />
      </div>
    </div>
  );
}
