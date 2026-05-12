import os
import io
import base64
import numpy as np
from PIL import Image

try:
    import face_recognition
    FACE_RECOGNITION_AVAILABLE = True
except Exception as e:
    print(f"[face_utils] WARNING: face_recognition could not be imported: {e}")
    face_recognition = None
    FACE_RECOGNITION_AVAILABLE = False


FACES_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "data", "faces")
os.makedirs(FACES_DIR, exist_ok=True)

TOLERANCE = 0.5


def _decode_b64_image(image_b64: str) -> np.ndarray:
    """Decode a base64 image string into an RGB numpy array."""
    if not image_b64:
        raise ValueError("Empty image data.")
    if "," in image_b64:
        image_b64 = image_b64.split(",", 1)[1]
    try:
        image_bytes = base64.b64decode(image_b64)
    except Exception:
        raise ValueError("Invalid base64 image data.")
    try:
        image = Image.open(io.BytesIO(image_bytes)).convert("RGB")
    except Exception:
        raise ValueError("Could not decode image bytes.")
    return np.array(image)


def encode_face(image_b64: str):
    """
    Decode the base64 image, detect a face, and return its 128-d encoding.
    Returns None if no face is detected or recognition is unavailable.
    """
    if not FACE_RECOGNITION_AVAILABLE:
        return None
    rgb_image = _decode_b64_image(image_b64)
    face_locations = face_recognition.face_locations(rgb_image, model="hog")
    if not face_locations:
        return None
    # Pick the largest face to be robust to small background faces.
    def area(loc):
        top, right, bottom, left = loc
        return max(0, bottom - top) * max(0, right - left)

    face_locations.sort(key=area, reverse=True)
    encodings = face_recognition.face_encodings(rgb_image, [face_locations[0]])
    if not encodings:
        return None
    return encodings[0]


def encoding_path_for_student(student_db_id: int) -> str:
    return os.path.join(FACES_DIR, f"{student_db_id}.npy")


def save_encoding(student_db_id: int, encoding: np.ndarray) -> str:
    path = encoding_path_for_student(student_db_id)
    np.save(path, encoding)
    return path


def delete_encoding(student_db_id: int) -> None:
    path = encoding_path_for_student(student_db_id)
    if os.path.exists(path):
        try:
            os.remove(path)
        except OSError:
            pass


def load_encoding(path: str):
    if not path or not os.path.exists(path):
        return None
    try:
        return np.load(path)
    except Exception:
        return None


def load_class_encodings(students):
    """
    Load all encodings for a list of Student objects.
    Returns (encodings_list, students_list) of equal length, skipping missing.
    """
    encodings = []
    valid_students = []
    for s in students:
        enc = load_encoding(s.face_encoding_path) if s.face_encoding_path else None
        if enc is not None:
            encodings.append(enc)
            valid_students.append(s)
    return encodings, valid_students


def recognize_face(image_b64: str, encodings_list, students_list):
    """
    Compare the face in the given image against the supplied encodings.
    Returns dict:
      { "face_detected": bool, "matched": bool, "student": Student or None,
        "confidence": float, "distance": float }
    """
    result = {
        "face_detected": False,
        "matched": False,
        "student": None,
        "confidence": 0.0,
        "distance": None,
    }

    if not FACE_RECOGNITION_AVAILABLE:
        return result

    try:
        rgb_image = _decode_b64_image(image_b64)
    except ValueError:
        return result

    face_locations = face_recognition.face_locations(rgb_image, model="hog")
    if not face_locations:
        return result

    def area(loc):
        top, right, bottom, left = loc
        return max(0, bottom - top) * max(0, right - left)

    face_locations.sort(key=area, reverse=True)
    encodings = face_recognition.face_encodings(rgb_image, [face_locations[0]])
    if not encodings:
        return result

    probe = encodings[0]
    result["face_detected"] = True

    if not encodings_list:
        return result

    distances = face_recognition.face_distance(encodings_list, probe)
    best_idx = int(np.argmin(distances))
    best_distance = float(distances[best_idx])
    confidence = max(0.0, 1.0 - best_distance)

    result["distance"] = best_distance
    result["confidence"] = confidence

    if best_distance <= TOLERANCE:
        result["matched"] = True
        result["student"] = students_list[best_idx]

    return result


def compare_face_to_student(image_b64: str, student) -> dict:
    """
    Compare the face in the image to a specific student's stored encoding.
    Returns { "face_detected": bool, "matched": bool, "confidence": float }.
    """
    out = {"face_detected": False, "matched": False, "confidence": 0.0, "distance": None}
    if not FACE_RECOGNITION_AVAILABLE:
        return out

    stored = load_encoding(student.face_encoding_path) if student.face_encoding_path else None
    if stored is None:
        return out

    try:
        rgb_image = _decode_b64_image(image_b64)
    except ValueError:
        return out

    face_locations = face_recognition.face_locations(rgb_image, model="hog")
    if not face_locations:
        return out

    def area(loc):
        top, right, bottom, left = loc
        return max(0, bottom - top) * max(0, right - left)

    face_locations.sort(key=area, reverse=True)
    encodings = face_recognition.face_encodings(rgb_image, [face_locations[0]])
    if not encodings:
        return out

    probe = encodings[0]
    out["face_detected"] = True
    distance = float(face_recognition.face_distance([stored], probe)[0])
    out["distance"] = distance
    out["confidence"] = max(0.0, 1.0 - distance)
    out["matched"] = distance <= TOLERANCE
    return out
