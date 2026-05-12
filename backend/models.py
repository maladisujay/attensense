from flask_sqlalchemy import SQLAlchemy
from datetime import datetime

db = SQLAlchemy()


class Class(db.Model):
    __tablename__ = "classes"

    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(120), unique=True, nullable=False)
    created_at = db.Column(db.DateTime, default=datetime.now, nullable=False)

    students = db.relationship(
        "Student",
        backref="class_ref",
        cascade="all, delete-orphan",
        lazy=True,
    )
    sessions = db.relationship(
        "AttendanceSession",
        backref="class_ref",
        cascade="all, delete-orphan",
        lazy=True,
    )

    def to_dict(self):
        return {
            "id": self.id,
            "name": self.name,
            "created_at": self.created_at.isoformat() if self.created_at else None,
            "student_count": len(self.students),
        }


class Student(db.Model):
    __tablename__ = "students"

    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(120), nullable=False)
    student_id = db.Column(db.String(60), unique=True, nullable=False)
    class_id = db.Column(
        db.Integer, db.ForeignKey("classes.id"), nullable=False
    )
    face_encoding_path = db.Column(db.String(255), nullable=True)
    created_at = db.Column(db.DateTime, default=datetime.now, nullable=False)

    records = db.relationship(
        "AttendanceRecord",
        backref="student",
        cascade="all, delete-orphan",
        lazy=True,
    )

    def to_dict(self):
        return {
            "id": self.id,
            "name": self.name,
            "student_id": self.student_id,
            "class_id": self.class_id,
        }


class AttendanceSession(db.Model):
    __tablename__ = "attendance_sessions"

    id = db.Column(db.Integer, primary_key=True)
    class_id = db.Column(
        db.Integer, db.ForeignKey("classes.id"), nullable=False
    )
    date = db.Column(
        db.Date, default=lambda: datetime.now().date(), nullable=False
    )
    start_time = db.Column(db.DateTime, default=datetime.now, nullable=False)
    end_time = db.Column(db.DateTime, nullable=True)

    records = db.relationship(
        "AttendanceRecord",
        backref="session",
        cascade="all, delete-orphan",
        lazy=True,
    )

    def to_dict(self):
        present = sum(1 for r in self.records if r.status == "present")
        absent = sum(1 for r in self.records if r.status == "absent")
        dispute = sum(1 for r in self.records if r.status == "dispute")
        return {
            "id": self.id,
            "class_id": self.class_id,
            "date": self.date.isoformat() if self.date else None,
            "start_time": self.start_time.isoformat() if self.start_time else None,
            "end_time": self.end_time.isoformat() if self.end_time else None,
            "counts": {"present": present, "absent": absent, "dispute": dispute},
        }


class AttendanceRecord(db.Model):
    __tablename__ = "attendance_records"

    id = db.Column(db.Integer, primary_key=True)
    session_id = db.Column(
        db.Integer, db.ForeignKey("attendance_sessions.id"), nullable=False
    )
    student_id = db.Column(
        db.Integer, db.ForeignKey("students.id"), nullable=False
    )
    status = db.Column(db.String(30), nullable=False, default="absent")
    marked_by = db.Column(db.String(30), nullable=False, default="professor")
    timestamp = db.Column(db.DateTime, default=datetime.now, nullable=False)

    __table_args__ = (
        db.UniqueConstraint("session_id", "student_id", name="uq_session_student"),
    )

    def to_dict(self):
        return {
            "id": self.id,
            "session_id": self.session_id,
            "student_id": self.student_id,
            "student_name": self.student.name if self.student else None,
            "student_code": self.student.student_id if self.student else None,
            "status": self.status,
            "marked_by": self.marked_by,
            "timestamp": self.timestamp.isoformat() if self.timestamp else None,
        }
