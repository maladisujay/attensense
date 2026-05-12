import os
import io
import csv
from datetime import datetime, date

from flask import Flask, jsonify, request, send_file, abort
from flask_cors import CORS
from sqlalchemy.exc import IntegrityError

from models import db, Class, Student, AttendanceSession, AttendanceRecord
import face_utils


BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DATA_DIR = os.path.join(BASE_DIR, "data")
os.makedirs(DATA_DIR, exist_ok=True)
DB_PATH = os.path.join(DATA_DIR, "attendance.db")


def create_app():
    app = Flask(__name__)
    app.config["SQLALCHEMY_DATABASE_URI"] = f"sqlite:///{DB_PATH}"
    app.config["SQLALCHEMY_TRACK_MODIFICATIONS"] = False
    app.config["JSON_SORT_KEYS"] = False

    CORS(app, resources={r"/api/*": {"origins": "*"}})
    db.init_app(app)

    with app.app_context():
        db.create_all()

    # In-memory cache of face encodings per active session
    # { session_id: { "encodings": [np.ndarray, ...], "students": [Student, ...] } }
    app.session_face_cache = {}

    register_routes(app)
    return app


def error(message, status=400):
    return jsonify({"error": message}), status


def get_or_404(model, obj_id, name="Resource"):
    obj = db.session.get(model, obj_id)
    if not obj:
        abort(404, description=f"{name} not found.")
    return obj


def register_routes(app):
    # ------------------------------------------------------------------ Classes
    @app.route("/api/classes", methods=["GET"])
    def list_classes():
        classes = Class.query.order_by(Class.created_at.desc()).all()
        return jsonify([c.to_dict() for c in classes])

    @app.route("/api/classes", methods=["POST"])
    def create_class():
        data = request.get_json(silent=True) or {}
        name = (data.get("name") or "").strip()
        if not name:
            return error("Class name is required.")
        if Class.query.filter_by(name=name).first():
            return error("A class with that name already exists.", 409)
        new_class = Class(name=name)
        db.session.add(new_class)
        db.session.commit()
        return jsonify(new_class.to_dict()), 201

    @app.route("/api/classes/<int:class_id>", methods=["GET"])
    def get_class(class_id):
        cls = get_or_404(Class, class_id, "Class")
        return jsonify(cls.to_dict())

    @app.route("/api/classes/<int:class_id>", methods=["DELETE"])
    def delete_class(class_id):
        cls = get_or_404(Class, class_id, "Class")
        # Delete face encoding files for all students in this class
        for s in cls.students:
            face_utils.delete_encoding(s.id)
        db.session.delete(cls)
        db.session.commit()
        return jsonify({"success": True})

    # ----------------------------------------------------------------- Students
    @app.route("/api/classes/<int:class_id>/students", methods=["GET"])
    def list_students(class_id):
        cls = get_or_404(Class, class_id, "Class")
        students = sorted(cls.students, key=lambda s: s.name.lower())
        return jsonify([s.to_dict() for s in students])

    @app.route("/api/classes/<int:class_id>/students", methods=["POST"])
    def register_student(class_id):
        cls = get_or_404(Class, class_id, "Class")
        data = request.get_json(silent=True) or {}
        name = (data.get("name") or "").strip()
        student_code = (data.get("student_id") or "").strip()
        image_b64 = data.get("face_image_b64") or ""

        if not name:
            return error("Student name is required.")
        if not student_code:
            return error("Student ID is required.")
        if not image_b64:
            return error("A face photo is required.")

        if Student.query.filter_by(student_id=student_code).first():
            return error("A student with that ID already exists.", 409)

        try:
            encoding = face_utils.encode_face(image_b64)
        except ValueError as exc:
            return error(str(exc))

        if encoding is None:
            return error(
                "No face detected in the image. Please retake the photo with good lighting.",
                400,
            )

        student = Student(name=name, student_id=student_code, class_id=cls.id)
        db.session.add(student)
        try:
            db.session.commit()
        except IntegrityError:
            db.session.rollback()
            return error("A student with that ID already exists.", 409)

        path = face_utils.save_encoding(student.id, encoding)
        student.face_encoding_path = path
        db.session.commit()

        return jsonify(student.to_dict()), 201

    @app.route("/api/students/<int:student_id>", methods=["DELETE"])
    def delete_student(student_id):
        student = get_or_404(Student, student_id, "Student")
        face_utils.delete_encoding(student.id)
        db.session.delete(student)
        db.session.commit()
        return jsonify({"success": True})

    # -------------------------------------------------------- Attendance sessions
    @app.route("/api/classes/<int:class_id>/sessions/start", methods=["POST"])
    def start_session(class_id):
        cls = get_or_404(Class, class_id, "Class")
        session = AttendanceSession(class_id=cls.id, date=datetime.now().date())
        db.session.add(session)
        db.session.commit()

        # Cache encodings for fast recognition
        encodings, students = face_utils.load_class_encodings(cls.students)
        app.session_face_cache[session.id] = {
            "encodings": encodings,
            "students": students,
            "class_id": cls.id,
        }

        return jsonify(session.to_dict()), 201

    @app.route("/api/sessions/<int:session_id>/end", methods=["POST"])
    def end_session(session_id):
        session = get_or_404(AttendanceSession, session_id, "Session")
        if session.end_time is None:
            session.end_time = datetime.now()

        cls = db.session.get(Class, session.class_id)
        existing_student_ids = {r.student_id for r in session.records}
        for student in cls.students:
            if student.id in existing_student_ids:
                continue
            absent_record = AttendanceRecord(
                session_id=session.id,
                student_id=student.id,
                status="absent",
                marked_by="auto",
            )
            db.session.add(absent_record)
        db.session.commit()

        app.session_face_cache.pop(session.id, None)
        return jsonify(session.to_dict())

    @app.route("/api/classes/<int:class_id>/sessions", methods=["GET"])
    def list_sessions(class_id):
        cls = get_or_404(Class, class_id, "Class")
        sessions = (
            AttendanceSession.query.filter_by(class_id=cls.id)
            .order_by(AttendanceSession.start_time.desc())
            .all()
        )
        return jsonify([s.to_dict() for s in sessions])

    # -------------------------------------------------------- Attendance records
    @app.route("/api/sessions/<int:session_id>/recognize", methods=["POST"])
    def recognize(session_id):
        session = get_or_404(AttendanceSession, session_id, "Session")
        data = request.get_json(silent=True) or {}
        image_b64 = data.get("face_image_b64") or ""
        if not image_b64:
            return error("Image data is required.")

        cache = app.session_face_cache.get(session.id)
        if cache is None:
            cls = db.session.get(Class, session.class_id)
            encodings, students = face_utils.load_class_encodings(cls.students)
            cache = {
                "encodings": encodings,
                "students": students,
                "class_id": session.class_id,
            }
            app.session_face_cache[session.id] = cache

        result = face_utils.recognize_face(
            image_b64, cache["encodings"], cache["students"]
        )

        student_payload = result["student"].to_dict() if result["student"] else None
        already_marked = False
        if result["matched"] and result["student"]:
            existing = AttendanceRecord.query.filter_by(
                session_id=session.id, student_id=result["student"].id
            ).first()
            already_marked = (
                existing is not None and existing.status in ("present", "dispute")
            )

        return jsonify({
            "face_detected": result["face_detected"],
            "matched": result["matched"],
            "student": student_payload,
            "confidence": round(result["confidence"], 4),
            "already_marked": already_marked,
        })

    @app.route("/api/sessions/<int:session_id>/mark", methods=["POST"])
    def mark_record(session_id):
        session = get_or_404(AttendanceSession, session_id, "Session")
        data = request.get_json(silent=True) or {}
        student_db_id = data.get("student_id")
        status = (data.get("status") or "present").strip()
        marked_by = (data.get("marked_by") or "face").strip()

        if status not in ("present", "absent", "dispute"):
            return error("Invalid status.")
        if not student_db_id:
            return error("student_id is required.")

        student = get_or_404(Student, int(student_db_id), "Student")
        if student.class_id != session.class_id:
            return error("Student does not belong to this class.", 400)

        record = AttendanceRecord.query.filter_by(
            session_id=session.id, student_id=student.id
        ).first()
        if record:
            record.status = status
            record.marked_by = marked_by
            record.timestamp = datetime.now()
        else:
            record = AttendanceRecord(
                session_id=session.id,
                student_id=student.id,
                status=status,
                marked_by=marked_by,
            )
            db.session.add(record)
        db.session.commit()
        return jsonify(record.to_dict())

    @app.route("/api/sessions/<int:session_id>/match_by_id", methods=["POST"])
    def match_by_id(session_id):
        session = get_or_404(AttendanceSession, session_id, "Session")
        data = request.get_json(silent=True) or {}
        identifier = (data.get("identifier") or "").strip()
        image_b64 = data.get("face_image_b64") or ""

        if not identifier:
            return error("An identifier (name or student ID) is required.")

        ident_lower = identifier.lower()
        student = (
            Student.query.filter_by(class_id=session.class_id)
            .filter(
                (Student.student_id == identifier)
                | (db.func.lower(Student.name) == ident_lower)
            )
            .first()
        )

        if not student:
            return jsonify({
                "found": False,
                "matched": False,
                "student": None,
                "confidence": 0.0,
                "message": "No student in this class matches that name or ID.",
            }), 404

        match_result = {"face_detected": False, "matched": False, "confidence": 0.0}
        if image_b64:
            match_result = face_utils.compare_face_to_student(image_b64, student)

        return jsonify({
            "found": True,
            "matched": bool(match_result["matched"]),
            "face_detected": bool(match_result["face_detected"]),
            "student": student.to_dict(),
            "confidence": round(float(match_result["confidence"]), 4),
        })

    @app.route("/api/sessions/<int:session_id>/records", methods=["GET"])
    def session_records(session_id):
        session = get_or_404(AttendanceSession, session_id, "Session")
        cls = db.session.get(Class, session.class_id)

        records_by_student = {r.student_id: r for r in session.records}
        rows = []
        for student in sorted(cls.students, key=lambda s: s.name.lower()):
            record = records_by_student.get(student.id)
            if record:
                rows.append(record.to_dict())
            else:
                rows.append({
                    "id": None,
                    "session_id": session.id,
                    "student_id": student.id,
                    "student_name": student.name,
                    "student_code": student.student_id,
                    "status": "unmarked",
                    "marked_by": None,
                    "timestamp": None,
                })
        return jsonify({
            "session": session.to_dict(),
            "records": rows,
        })

    @app.route("/api/records/<int:record_id>", methods=["PATCH"])
    def update_record(record_id):
        record = get_or_404(AttendanceRecord, record_id, "Record")
        data = request.get_json(silent=True) or {}
        status = (data.get("status") or "").strip()
        if status not in ("present", "absent", "dispute"):
            return error("Invalid status.")
        record.status = status
        record.marked_by = "professor"
        record.timestamp = datetime.now()
        db.session.commit()
        return jsonify(record.to_dict())

    # ---------------------------------------------------------------- CSV export
    @app.route("/api/sessions/<int:session_id>/export", methods=["GET"])
    def export_session(session_id):
        session = get_or_404(AttendanceSession, session_id, "Session")
        cls = db.session.get(Class, session.class_id)

        buf = io.StringIO()
        writer = csv.writer(buf)
        writer.writerow([
            "Session Date", "Start Time", "End Time",
            "Student Name", "Student ID", "Status", "Marked By", "Timestamp",
        ])

        records_by_student = {r.student_id: r for r in session.records}
        date_str = session.date.isoformat() if session.date else ""
        start_str = session.start_time.strftime("%H:%M:%S") if session.start_time else ""
        end_str = session.end_time.strftime("%H:%M:%S") if session.end_time else ""

        for student in sorted(cls.students, key=lambda s: s.name.lower()):
            r = records_by_student.get(student.id)
            status = r.status if r else "absent"
            marked_by = r.marked_by if r else "auto"
            ts = r.timestamp.strftime("%H:%M:%S") if (r and r.timestamp) else ""
            writer.writerow([
                date_str, start_str, end_str,
                student.name, student.student_id, status, marked_by, ts,
            ])

        return _csv_response(buf, f"session_{session.id}_{date_str or 'export'}.csv")

    @app.route("/api/classes/<int:class_id>/export", methods=["GET"])
    def export_all_sessions(class_id):
        cls = get_or_404(Class, class_id, "Class")
        sessions = (
            AttendanceSession.query.filter_by(class_id=cls.id)
            .order_by(AttendanceSession.start_time.asc())
            .all()
        )

        buf = io.StringIO()
        writer = csv.writer(buf)
        writer.writerow([
            "Session ID", "Session Date", "Start Time", "End Time",
            "Student Name", "Student ID", "Status", "Marked By", "Timestamp",
        ])

        for session in sessions:
            date_str = session.date.isoformat() if session.date else ""
            start_str = session.start_time.strftime("%H:%M:%S") if session.start_time else ""
            end_str = session.end_time.strftime("%H:%M:%S") if session.end_time else ""
            records_by_student = {r.student_id: r for r in session.records}
            for student in sorted(cls.students, key=lambda s: s.name.lower()):
                r = records_by_student.get(student.id)
                status = r.status if r else "absent"
                marked_by = r.marked_by if r else "auto"
                ts = r.timestamp.strftime("%H:%M:%S") if (r and r.timestamp) else ""
                writer.writerow([
                    session.id, date_str, start_str, end_str,
                    student.name, student.student_id, status, marked_by, ts,
                ])

        safe_name = "".join(c for c in cls.name if c.isalnum() or c in ("-", "_")) or f"class_{cls.id}"
        return _csv_response(buf, f"{safe_name}_all_sessions.csv")

    # ----------------------------------------------------------------- Error handlers
    @app.errorhandler(404)
    def not_found(err):
        msg = getattr(err, "description", "Not found.")
        return jsonify({"error": msg}), 404

    @app.errorhandler(500)
    def server_error(err):
        return jsonify({"error": "Internal server error."}), 500


def _csv_response(buf, filename):
    buf.seek(0)
    return send_file(
        io.BytesIO(buf.getvalue().encode("utf-8")),
        mimetype="text/csv",
        as_attachment=True,
        download_name=filename,
    )


app = create_app()


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5000, debug=True, use_reloader=False)
