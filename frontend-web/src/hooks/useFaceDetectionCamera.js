import { useCallback, useEffect, useRef, useState } from "react";
import { FaceDetector, FilesetResolver } from "@mediapipe/tasks-vision";

const DETECTION_INTERVAL_MS = 100;
const MAX_CAPTURE_WIDTH = 720;

function formatCameraError(err) {
  const name = err?.name || "";
  if (name === "NotAllowedError" || name === "PermissionDeniedError") {
    return "Camera permission was denied. Please allow camera access in your browser settings and tap Retry.";
  }
  if (name === "NotFoundError" || name === "DevicesNotFoundError") {
    return "No front-facing camera was found on this device. Connect a camera and tap Retry.";
  }
  if (name === "NotReadableError" || name === "AbortError") {
    return "Your camera is busy in another app. Close other camera apps and tap Retry.";
  }
  return "Unable to access your camera for face verification. Please try again.";
}

function evaluateFacePlacement(detections, videoWidth, videoHeight) {
  if (!detections || detections.length === 0) {
    return {
      faceCount: 0,
      faceStatus: "none",
      statusMessage: "Position your face inside the frame",
      isValidFace: false,
    };
  }

  if (detections.length > 1) {
    return {
      faceCount: detections.length,
      faceStatus: "multiple",
      statusMessage: "Multiple faces detected — only your face must be visible",
      isValidFace: false,
    };
  }

  const box = detections[0]?.boundingBox;
  if (!box || !videoWidth || !videoHeight) {
    return {
      faceCount: 1,
      faceStatus: "off_center",
      statusMessage: "Position your face inside the frame",
      isValidFace: false,
    };
  }

  const centerX = (box.originX + box.width / 2) / videoWidth;
  const centerY = (box.originY + box.height / 2) / videoHeight;
  const widthRatio = box.width / videoWidth;
  const heightRatio = box.height / videoHeight;

  if (widthRatio < 0.16 || heightRatio < 0.22) {
    return {
      faceCount: 1,
      faceStatus: "too_far",
      statusMessage: "Move a little closer so your face fills the frame",
      isValidFace: false,
    };
  }

  if (widthRatio > 0.88 || heightRatio > 0.92) {
    return {
      faceCount: 1,
      faceStatus: "too_close",
      statusMessage: "Move slightly back from the camera",
      isValidFace: false,
    };
  }

  if (Math.abs(centerX - 0.5) > 0.2 || Math.abs(centerY - 0.5) > 0.22) {
    return {
      faceCount: 1,
      faceStatus: "off_center",
      statusMessage: "Center your face inside the oval frame",
      isValidFace: false,
    };
  }

  return {
    faceCount: 1,
    faceStatus: "valid",
    statusMessage: "Valid face detected",
    isValidFace: true,
  };
}

function stopTracksOnStream(stream) {
  if (!stream) return;
  stream.getTracks().forEach((track) => {
    try {
      track.stop();
    } catch {
      // Ignore already-ended tracks
    }
  });
}

async function attachStreamToVideo(videoEl, stream) {
  if (!videoEl || !stream) return false;
  if (videoEl.srcObject !== stream) {
    videoEl.srcObject = stream;
  }

  if (videoEl.readyState < 1) {
    await new Promise((resolve) => {
      let settled = false;
      const timerId = window.setTimeout(() => {
        if (settled) return;
        settled = true;
        videoEl.removeEventListener("loadedmetadata", finish);
        videoEl.removeEventListener("error", finish);
        resolve();
      }, 1500);

      const finish = () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timerId);
        videoEl.removeEventListener("loadedmetadata", finish);
        videoEl.removeEventListener("error", finish);
        resolve();
      };

      videoEl.addEventListener("loadedmetadata", finish, { once: true });
      videoEl.addEventListener("error", finish, { once: true });
    });
  }

  if (videoEl.srcObject !== stream) return false;
  await videoEl.play().catch(() => {});
  return videoEl.srcObject === stream;
}

/**
 * Manages front-facing camera permission/stream, real-time MediaPipe face detection,
 * oval frame validation, JPEG snapshot capture, cleanup, and reliable retake restarts.
 */
export function useFaceDetectionCamera() {
  const videoRef = useRef(null);
  const detectorRef = useRef(null);
  const streamRef = useRef(null);
  const rafRef = useRef(null);
  const lastDetectTsRef = useRef(0);
  const requestSeqRef = useRef(0);
  const mountedRef = useRef(true);

  const [cameraState, setCameraState] = useState("initializing"); // initializing | ready | error
  const [cameraError, setCameraError] = useState("");
  const [faceCount, setFaceCount] = useState(0);
  const [faceStatus, setFaceStatus] = useState("initializing");
  const [statusMessage, setStatusMessage] = useState("Starting camera & face detector...");
  const [isValidFace, setIsValidFace] = useState(false);
  const [previewDataUrl, setPreviewDataUrl] = useState("");
  const [retryToken, setRetryToken] = useState(0);

  const stopDetectionLoop = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  const stopCameraStream = useCallback(() => {
    stopDetectionLoop();
    if (streamRef.current) {
      stopTracksOnStream(streamRef.current);
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, [stopDetectionLoop]);

  const attachVideoRef = useCallback((node) => {
    videoRef.current = node;
    if (node && streamRef.current && node.srcObject !== streamRef.current) {
      void attachStreamToVideo(node, streamRef.current);
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    const seq = ++requestSeqRef.current;

    async function initCameraAndDetector() {
      stopCameraStream();
      setCameraState("initializing");
      setCameraError("");
      setIsValidFace(false);
      setFaceCount(0);
      setFaceStatus("initializing");
      setStatusMessage("Starting camera & face detector...");
      lastDetectTsRef.current = 0;

      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraState("error");
        setCameraError(
          "Live camera access is not supported in this browser. Please switch to a modern browser with camera support."
        );
        return;
      }

      try {
        const [stream, detector] = await Promise.all([
          navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: "user",
              width: { ideal: 720 },
              height: { ideal: 540 },
            },
            audio: false,
          }),
          detectorRef.current
            ? Promise.resolve(detectorRef.current)
            : FilesetResolver.forVisionTasks("/mediapipe/wasm").then((vision) =>
                FaceDetector.createFromOptions(vision, {
                  baseOptions: {
                    modelAssetPath: "/mediapipe/blaze_face_short_range.tflite",
                  },
                  runningMode: "VIDEO",
                  minDetectionConfidence: 0.6,
                })
              ),
        ]);

        if (!mountedRef.current || seq !== requestSeqRef.current) {
          stopTracksOnStream(stream);
          if (!detectorRef.current && detector) {
            detector.close?.();
          }
          return;
        }

        detectorRef.current = detector;
        streamRef.current = stream;

        if (videoRef.current) {
          await attachStreamToVideo(videoRef.current, stream);
        }

        if (!mountedRef.current || seq !== requestSeqRef.current) {
          return;
        }

        setCameraState("ready");
        setFaceCount(0);
        setFaceStatus("none");
        setIsValidFace(false);
        setStatusMessage("Position your face inside the frame");
      } catch (err) {
        if (!mountedRef.current || seq !== requestSeqRef.current) return;
        stopCameraStream();
        setCameraState("error");
        const message =
          err?.name === "NotAllowedError" ||
          err?.name === "PermissionDeniedError" ||
          err?.name === "NotFoundError" ||
          err?.name === "DevicesNotFoundError" ||
          err?.name === "NotReadableError" ||
          err?.name === "AbortError"
            ? formatCameraError(err)
            : err?.message || "Unable to initialize camera face detection. Tap Retry.";
        setCameraError(message);
      }
    }

    initCameraAndDetector();

    return () => {
      requestSeqRef.current += 1;
      stopCameraStream();
    };
  }, [retryToken, stopCameraStream]);

  useEffect(() => {
    return () => {
      mountedRef.current = false;
      requestSeqRef.current += 1;
      stopCameraStream();
      if (detectorRef.current) {
        detectorRef.current.close?.();
        detectorRef.current = null;
      }
    };
  }, [stopCameraStream]);

  useEffect(() => {
    if (cameraState !== "ready" || previewDataUrl) {
      stopDetectionLoop();
      return undefined;
    }

    const videoEl = videoRef.current;
    const stream = streamRef.current;
    if (videoEl && stream && videoEl.srcObject !== stream) {
      void attachStreamToVideo(videoEl, stream);
    }

    let cancelled = false;

    const runDetectionFrame = () => {
      if (cancelled) return;
      const video = videoRef.current;
      const detector = detectorRef.current;
      const now = performance.now();

      if (
        video &&
        detector &&
        video.readyState >= 2 &&
        video.videoWidth > 0 &&
        video.videoHeight > 0 &&
        !video.paused &&
        now - lastDetectTsRef.current >= DETECTION_INTERVAL_MS
      ) {
        lastDetectTsRef.current = now;
        try {
          const result = detector.detectForVideo(video, now);
          const evaluation = evaluateFacePlacement(
            result?.detections || [],
            video.videoWidth,
            video.videoHeight
          );
          setFaceCount(evaluation.faceCount);
          setFaceStatus(evaluation.faceStatus);
          setStatusMessage(evaluation.statusMessage);
          setIsValidFace(evaluation.isValidFace);
        } catch {
          // Ignore transient frame decode errors while video initializes.
        }
      }

      rafRef.current = requestAnimationFrame(runDetectionFrame);
    };

    rafRef.current = requestAnimationFrame(runDetectionFrame);

    return () => {
      cancelled = true;
      stopDetectionLoop();
    };
  }, [cameraState, previewDataUrl, stopDetectionLoop]);

  const captureSnapshot = useCallback(() => {
    const video = videoRef.current;
    if (!video || cameraState !== "ready" || !isValidFace || !video.videoWidth) {
      return "";
    }

    const scale = video.videoWidth > MAX_CAPTURE_WIDTH ? MAX_CAPTURE_WIDTH / video.videoWidth : 1;
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) return "";

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.88);
    requestSeqRef.current += 1;
    stopCameraStream();
    setPreviewDataUrl(dataUrl);
    return dataUrl;
  }, [cameraState, isValidFace, stopCameraStream]);

  const retake = useCallback(() => {
    requestSeqRef.current += 1;
    stopCameraStream();
    lastDetectTsRef.current = 0;
    setPreviewDataUrl("");
    setCameraError("");
    setIsValidFace(false);
    setFaceCount(0);
    setFaceStatus("initializing");
    setStatusMessage("Restarting camera & face detector...");
    setCameraState("initializing");
    setRetryToken((prev) => prev + 1);
  }, [stopCameraStream]);

  const retryCamera = useCallback(() => {
    requestSeqRef.current += 1;
    stopCameraStream();
    lastDetectTsRef.current = 0;
    setPreviewDataUrl("");
    setCameraError("");
    setIsValidFace(false);
    setFaceCount(0);
    setRetryToken((prev) => prev + 1);
  }, [stopCameraStream]);

  return {
    videoRef: attachVideoRef,
    cameraState,
    cameraError,
    faceCount,
    faceStatus,
    statusMessage,
    isValidFace,
    previewDataUrl,
    captureSnapshot,
    retake,
    retryCamera,
    stopCamera: stopCameraStream,
  };
}
