import axios from "axios";

const API_BASE =
  process.env.REACT_APP_API_BASE || "http://localhost:5000/api";

const client = axios.create({
  baseURL: API_BASE,
  timeout: 20000,
  headers: { "Content-Type": "application/json" },
});

function extractError(err, fallback = "Something went wrong.") {
  if (err && err.response && err.response.data && err.response.data.error) {
    return err.response.data.error;
  }
  if (err && err.message) return err.message;
  return fallback;
}

export const api = {
  // ---------------- Classes ----------------
  listClasses: () => client.get("/classes").then((r) => r.data),
  createClass: (name) =>
    client.post("/classes", { name }).then((r) => r.data),
  deleteClass: (id) => client.delete(`/classes/${id}`).then((r) => r.data),
  getClass: (id) => client.get(`/classes/${id}`).then((r) => r.data),

  // ---------------- Students ----------------
  listStudents: (classId) =>
    client.get(`/classes/${classId}/students`).then((r) => r.data),
  registerStudent: (classId, payload) =>
    client.post(`/classes/${classId}/students`, payload).then((r) => r.data),
  deleteStudent: (studentId) =>
    client.delete(`/students/${studentId}`).then((r) => r.data),

  // ---------------- Sessions ----------------
  startSession: (classId) =>
    client.post(`/classes/${classId}/sessions/start`).then((r) => r.data),
  endSession: (sessionId) =>
    client.post(`/sessions/${sessionId}/end`).then((r) => r.data),
  listSessions: (classId) =>
    client.get(`/classes/${classId}/sessions`).then((r) => r.data),

  // ---------------- Records ----------------
  recognize: (sessionId, image_b64) =>
    client
      .post(`/sessions/${sessionId}/recognize`, { face_image_b64: image_b64 })
      .then((r) => r.data),
  markRecord: (sessionId, payload) =>
    client.post(`/sessions/${sessionId}/mark`, payload).then((r) => r.data),
  matchById: (sessionId, identifier, image_b64) =>
    client
      .post(`/sessions/${sessionId}/match_by_id`, {
        identifier,
        face_image_b64: image_b64 || "",
      })
      .then((r) => r.data),
  sessionRecords: (sessionId) =>
    client.get(`/sessions/${sessionId}/records`).then((r) => r.data),
  updateRecord: (recordId, status) =>
    client.patch(`/records/${recordId}`, { status }).then((r) => r.data),

  // ---------------- Export ----------------
  exportSessionCSV: async (sessionId) => {
    const res = await client.get(`/sessions/${sessionId}/export`, {
      responseType: "blob",
    });
    return res;
  },
  exportClassCSV: async (classId) => {
    const res = await client.get(`/classes/${classId}/export`, {
      responseType: "blob",
    });
    return res;
  },
};

export function downloadBlob(blob, filename) {
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.URL.revokeObjectURL(url);
}

export { extractError };
