import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Hook for managing a webcam stream.
 *
 * Returns:
 *  - videoRef: ref to attach to a <video> element
 *  - ready: true once stream is active
 *  - error: string if permission/availability failed
 *  - capture(width, height): returns base64 PNG dataURL from current frame
 *  - stop(): stop the stream
 */
export default function useWebcam({ width = 640, height = 480 } = {}) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    let mounted = true;

    async function start() {
      try {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
          throw new Error("Webcam is not supported in this browser.");
        }
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { width: { ideal: width }, height: { ideal: height } },
          audio: false,
        });
        if (!mounted) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          // Wait for metadata so dimensions are known before declaring ready.
          videoRef.current.onloadedmetadata = () => {
            videoRef.current
              .play()
              .then(() => mounted && setReady(true))
              .catch(() => mounted && setReady(true));
          };
        }
      } catch (err) {
        if (!mounted) return;
        let msg = "Could not access webcam.";
        if (err && err.name === "NotAllowedError") {
          msg =
            "Webcam permission was denied. Please allow camera access and reload.";
        } else if (err && err.name === "NotFoundError") {
          msg = "No webcam was found on this device.";
        } else if (err && err.message) {
          msg = err.message;
        }
        setError(msg);
      }
    }

    start();

    return () => {
      mounted = false;
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, [width, height]);

  const capture = useCallback(
    (w, h) => {
      const video = videoRef.current;
      if (!video || !video.videoWidth) return null;
      const targetW = w || video.videoWidth;
      const targetH = h || video.videoHeight;
      const canvas = document.createElement("canvas");
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(video, 0, 0, targetW, targetH);
      return canvas.toDataURL("image/jpeg", 0.85);
    },
    []
  );

  const stop = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setReady(false);
  }, []);

  return { videoRef, ready, error, capture, stop };
}
