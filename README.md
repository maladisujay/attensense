# Attensense

**Attensense** is a fully local, full-stack facial recognition attendance management system for educators. It runs entirely on your own machine — no cloud, no external APIs, no auth — and a professor can register their students with a single webcam photo, then run a live attendance session where students are automatically marked present as they appear in front of the camera.

> Portfolio project. Designed to demonstrate full-stack engineering across a React frontend, a Flask REST API, a relational data model, real-time webcam streaming, and on-device computer vision.

---

## Features

- **Multi-class management** — create, open, and delete classes from a clean dashboard.
- **One-shot student registration** — capture a single photo, encode the face to a 128-d vector, and persist it locally.
- **Live attendance** — webcam streams to the backend every 2 seconds; recognized students are auto-marked present in real time.
- **Manual fallback** — if a face isn't recognized, the student enters their name or ID and the backend re-compares the face against the stored encoding for that identity.
- **Dispute handling** — when a manually-entered identity doesn't match the face, the record is flagged as a dispute for the professor to review.
- **Auto-absent** — when a session ends, any students who weren't marked are automatically marked absent.
- **Professor override** — turn any absent or dispute record into "present" from the attendance history.
- **CSV export** — per-session and class-wide reports.
- **No telemetry, no cloud** — all data, including face encodings, stays on disk.

---

## Tech Stack

| Layer            | Stack                                                            |
| ---------------- | ---------------------------------------------------------------- |
| Frontend         | React 18, React Router v6, Axios, plain CSS                      |
| Backend          | Python 3.11/3.12, Flask, Flask-CORS, Flask-SQLAlchemy            |
| Database         | SQLite (auto-created at `backend/data/attendance.db`)            |
| Face recognition | OpenCV, `face_recognition` (dlib), NumPy, Pillow                 |
| Image transport  | base64-encoded JPEG over JSON                                    |

---

## Architecture

```
   React (port 3000)                       Flask (port 5000)
   ┌──────────────────┐  base64 image      ┌─────────────────────────┐
   │  Webcam capture  │ ─────────────────▶ │  /api/sessions/:id/     │
   │  (getUserMedia)  │                    │      recognize          │
   └──────────────────┘ ◀──── student? ─── └─────────────────────────┘
                                                      │
                                                      ▼
                                          face_recognition (dlib)
                                          ┌─────────────────────────┐
                                          │  per-class encoding     │
                                          │  cache (loaded at       │
                                          │  session start)         │
                                          └─────────────────────────┘
                                                      │
                                                      ▼
                                          SQLite + .npy files
                                          ┌─────────────────────────┐
                                          │  attendance.db          │
                                          │  data/faces/<id>.npy    │
                                          └─────────────────────────┘
```

Key design decisions:

- **Encoding cache** — when a session starts, the backend pre-loads every student's 128-d face encoding for that class into memory. Recognition requests then run a single vectorized `face_distance` against the in-memory matrix instead of re-reading `.npy` files each frame.
- **Single-flight scanner** — the frontend captures a frame every 2 seconds, but skips ticks where a previous request is still in flight, so a slow backend can never queue up frames.
- **Separation of detection vs. identification** — the backend distinguishes "no face detected" from "face detected but not matched". Only the latter pauses scanning and prompts the student to verify by name/ID.
- **Dispute as a first-class status** — `present`, `absent`, and `dispute` are stored on `AttendanceRecord.status`, alongside a `marked_by` field (`face`, `manual_id`, `dispute`, `auto`, `professor`) so the source of every record is auditable.

---

## Prerequisites

- **Python 3.11 or 3.12** — strongly recommended. `face_recognition` depends on `dlib`, and prebuilt `dlib` wheels are widely available for 3.11/3.12 but **not** for 3.13.
- **Node.js 16+** and **npm**
- A working **webcam**
- (Windows only, optional) [CMake](https://cmake.org/download/) + [Visual Studio Build Tools](https://visualstudio.microsoft.com/visual-cpp-build-tools/) — only if you'd rather build `dlib` from source instead of using the precompiled `dlib-bin` wheel (recommended path).

---

## Setup

### 1. Backend

```bat
cd attendance-app\backend
python -m venv venv
venv\Scripts\activate.bat        :: Windows cmd
:: venv\Scripts\Activate.ps1     :: PowerShell
:: source venv/bin/activate      :: macOS / Linux

python -m pip install --upgrade pip
```

**Windows** — install dlib via the precompiled `dlib-bin` wheel so you don't need a C++ compiler:

```bat
pip install dlib-bin
pip install face_recognition_models
pip install face_recognition --no-deps
pip install -r requirements.txt
```

**macOS / Linux** — `dlib` typically builds cleanly from PyPI:

```sh
pip install -r requirements.txt
pip install face_recognition
```

Then start the server:

```
python app.py
```

You should see `Running on http://127.0.0.1:5000`. The SQLite database is auto-created at `backend/data/attendance.db` and face encodings live as `.npy` files in `backend/data/faces/`.

### 2. Frontend

In a second terminal:

```
cd attendance-app\frontend
npm install
npm start
```

Open **http://localhost:3000** and grant webcam permission when the browser prompts. CORS is open for `/api/*` on the backend, so the two servers talk to each other without further config.

---

## Usage Walkthrough

1. **Create a class** from the home page.
2. **Open the class → Register Students.** Fill in the name and student ID, capture a clear, well-lit photo, then click Register. Repeat for every student.
3. When class begins, click **Take Attendance**. A session starts automatically and the webcam begins scanning every 2 seconds.
4. As recognized students appear, they're auto-marked present. The right panel updates live with running counts.
5. If a face is **detected but not recognized**, scanning pauses and a modal asks the student for their name or student ID. The backend re-compares their face against the stored encoding for that identity:
   - **Match** → marked present, scanning resumes.
   - **No match** → choose **Try Again** or **Mark as Dispute**.
6. Click **End Session**. Any unmarked students are auto-marked absent and you're taken to a session summary with a one-click CSV export.
7. From **Attendance History**, expand any past session to view full records. Professors can override "absent" or "dispute" entries via **Mark Present**, and export per-session or class-wide CSVs.

---

## Project Structure

```
attendance-app/
├── backend/
│   ├── app.py              # Flask app + all 14 API routes
│   ├── models.py           # SQLAlchemy models (Class, Student, Session, Record)
│   ├── face_utils.py       # encode_face, recognize_face, file I/O
│   ├── requirements.txt
│   └── data/
│       ├── attendance.db   # auto-created on first run
│       └── faces/          # one .npy per student (128-d encoding)
├── frontend/
│   ├── public/
│   │   └── index.html
│   └── src/
│       ├── App.js          # router setup, navbar, toast provider
│       ├── index.js
│       ├── index.css       # full design system (one file, no Tailwind)
│       ├── api.js          # all Axios calls in one place
│       ├── toast.js        # toast notification provider
│       ├── useWebcam.js    # webcam hook (getUserMedia + canvas capture)
│       └── pages/
│           ├── Home.js
│           ├── ClassDetail.js
│           ├── RegisterStudent.js
│           ├── RemoveStudents.js
│           ├── TakeAttendance.js
│           └── AttendanceHistory.js
└── README.md
```

---

## Data Model

```
Class (id, name, created_at)
  └─ Student (id, name, student_id, class_id, face_encoding_path)
  └─ AttendanceSession (id, class_id, date, start_time, end_time)
       └─ AttendanceRecord (id, session_id, student_id, status, marked_by, timestamp)
```

`AttendanceRecord` has a unique constraint on `(session_id, student_id)` so a student cannot be marked twice for the same session. All foreign keys cascade on delete — removing a class cleans up its students, sessions, records, and face encoding files.

---

## API Reference

All endpoints are JSON and live under `/api`.

### Classes

| Method | Endpoint               | Description                        |
| ------ | ---------------------- | ---------------------------------- |
| GET    | `/api/classes`         | List all classes                   |
| POST   | `/api/classes`         | Create a class `{ name }`          |
| GET    | `/api/classes/:id`     | Fetch a single class               |
| DELETE | `/api/classes/:id`     | Delete a class and all of its data |

### Students

| Method | Endpoint                       | Description                                          |
| ------ | ------------------------------ | ---------------------------------------------------- |
| GET    | `/api/classes/:id/students`    | List students in a class                             |
| POST   | `/api/classes/:id/students`    | Register `{ name, student_id, face_image_b64 }`      |
| DELETE | `/api/students/:id`            | Remove a student and their face data                 |

### Sessions

| Method | Endpoint                            | Description                                        |
| ------ | ----------------------------------- | -------------------------------------------------- |
| POST   | `/api/classes/:id/sessions/start`   | Start a session (caches face encodings in memory)  |
| POST   | `/api/sessions/:id/end`             | End a session, auto-mark remaining students absent |
| GET    | `/api/classes/:id/sessions`         | List sessions with summary counts                  |

### Records

| Method | Endpoint                          | Description                                              |
| ------ | --------------------------------- | -------------------------------------------------------- |
| POST   | `/api/sessions/:id/recognize`     | `{ face_image_b64 }` → recognition attempt               |
| POST   | `/api/sessions/:id/mark`          | `{ student_id, status, marked_by }`                      |
| POST   | `/api/sessions/:id/match_by_id`   | `{ identifier, face_image_b64 }` → verify by name/ID     |
| GET    | `/api/sessions/:id/records`       | All records for a session (with synthetic unmarked rows) |
| PATCH  | `/api/records/:id`                | Update status (professor override)                       |
| GET    | `/api/sessions/:id/export`        | Download CSV for one session                             |
| GET    | `/api/classes/:id/export`         | Download CSV for all sessions in a class                 |

---

## CSV Export Format

**Per-session CSV:**

```
Session Date, Start Time, End Time, Student Name, Student ID, Status, Marked By, Timestamp
2026-05-11, 09:05:00, 09:47:00, Alice Johnson, STU001, present, face, 09:12:34
...
```

**Class-wide CSV** (adds a `Session ID` column as the first field):

```
Session ID, Session Date, Start Time, End Time, Student Name, Student ID, Status, Marked By, Timestamp
1, 2026-05-11, 09:05:00, 09:47:00, Alice Johnson, STU001, present, face, 09:12:34
...
```

---

## Implementation Notes

- Face recognition uses `face_recognition.compare_faces` with `tolerance=0.5`. Reported confidence is `1 - face_distance`.
- The recognition endpoint is hot-path: it reuses the in-memory encoding matrix loaded at session start, so each frame is one image decode + one face encode + one vectorized distance computation.
- Frontend scans on a 2-second interval but is single-flight; ticks while a request is in flight are skipped. This protects the backend during slow recognitions without queueing stale frames.
- Times are stored as local datetimes (no UTC conversion), since the app runs on a single machine and the frontend renders times in local timezone.
- Each registered face is stored as a 128-d NumPy array at `backend/data/faces/<student_db_id>.npy`. Deleting a student also deletes that file.

---

## Troubleshooting

### `pip install face_recognition` fails / dlib build error on Windows

Installing `dlib` from source requires CMake plus a Visual Studio C++ compiler. The fast workaround is the precompiled `dlib-bin` wheel:

```bat
pip install dlib-bin
pip install face_recognition_models
pip install face_recognition --no-deps
pip install -r requirements.txt
```

If you'd rather build from source, install [Visual Studio Build Tools](https://visualstudio.microsoft.com/visual-cpp-build-tools/) with "Desktop development with C++", then [CMake](https://cmake.org/download/), and retry `pip install -r requirements.txt`.

On macOS: `brew install cmake` and re-run. On Linux: `sudo apt install cmake build-essential libopenblas-dev liblapack-dev libx11-dev libgtk-3-dev` and retry.

### `ModuleNotFoundError: No module named 'pkg_resources'`

`face_recognition_models` is an old package that still imports `pkg_resources`, which was removed from setuptools 81. Pin setuptools below 81:

```
pip install "setuptools<81"
```

This is already in `requirements.txt`, so a fresh `pip install -r requirements.txt` will fix it.

### "Webcam permission was denied"

The browser blocks camera access unless you explicitly allow it. Click the camera icon in your browser's address bar, grant permission, and reload the page. Chrome on `localhost` does not require HTTPS for camera access.

### "No face detected in the image. Please retake."

Use bright, even lighting, have the student face the camera directly, and avoid sunglasses or hats. The detector uses dlib's HOG model, which prefers a clear frontal face.

### CORS errors in the browser console

The backend enables CORS for `/api/*` from any origin. If you still see errors, make sure the backend is running on port 5000 and the frontend on 3000.

### Backend can't write to `data/`

The app auto-creates `backend/data/` and `backend/data/faces/`. On locked-down systems, create them manually before starting the server.

---

## Privacy

Everything stays local — no telemetry, no analytics, no outbound network calls. Face data is stored as 128-d vectors (not images), and removing a student permanently deletes their encoding from disk.
