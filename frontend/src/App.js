import React from "react";
import { Link, Route, Routes } from "react-router-dom";
import Home from "./pages/Home";
import ClassDetail from "./pages/ClassDetail";
import RegisterStudent from "./pages/RegisterStudent";
import RemoveStudents from "./pages/RemoveStudents";
import TakeAttendance from "./pages/TakeAttendance";
import AttendanceHistory from "./pages/AttendanceHistory";
import { ToastProvider } from "./toast";

function Navbar() {
  return (
    <nav className="navbar">
      <div className="navbar-inner">
        <Link to="/" className="navbar-logo">
          <span className="navbar-logo-dot" />
          Attensense
        </Link>
        <span className="navbar-tag">Local Facial Attendance</span>
      </div>
    </nav>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <div className="app-shell">
        <Navbar />
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/classes/:id" element={<ClassDetail />} />
          <Route
            path="/classes/:id/register"
            element={<RegisterStudent />}
          />
          <Route
            path="/classes/:id/remove"
            element={<RemoveStudents />}
          />
          <Route
            path="/classes/:id/attendance/live"
            element={<TakeAttendance />}
          />
          <Route
            path="/classes/:id/history"
            element={<AttendanceHistory />}
          />
          <Route
            path="*"
            element={
              <div className="page">
                <h1>Page not found</h1>
                <p className="subtitle">
                  The page you're looking for doesn't exist.{" "}
                  <Link to="/" style={{ textDecoration: "underline" }}>
                    Return home
                  </Link>
                  .
                </p>
              </div>
            }
          />
        </Routes>
      </div>
    </ToastProvider>
  );
}
