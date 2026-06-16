const canvas = document.getElementById("signature-canvas");
const clearButton = document.getElementById("clear-button");
const submitButton = document.getElementById("submit-button");
const statusMessage = document.getElementById("status-message");
const errorMessage = document.getElementById("error-message");
const signatureFlow = document.getElementById("signature-flow");
const confirmationScreen = document.getElementById("confirmation-screen");

const context = canvas.getContext("2d");

let hasSignature = false;
let isDrawing = false;
let isSubmitting = false;
let lastPoint = null;
let resizeVersion = 0;
let isSubmitted = false;

function getFrameToken() {
  const segments = window.location.pathname.split("/").filter(Boolean);
  const frameIndex = segments.indexOf("frame+");

  if (frameIndex === -1 || frameIndex === segments.length - 1) {
    return "";
  }

  return segments[frameIndex + 1];
}

function updateStatus(message) {
  statusMessage.textContent = message;
}

function showError(message) {
  errorMessage.textContent = message;
  errorMessage.hidden = !message;
}

function updateSubmitState() {
  submitButton.disabled = !hasSignature || isSubmitting || isSubmitted;
  clearButton.disabled = isSubmitting || isSubmitted;
}

function configureContext() {
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.scale(window.devicePixelRatio || 1, window.devicePixelRatio || 1);
  context.lineCap = "round";
  context.lineJoin = "round";
  context.strokeStyle = "#12324b";
  context.fillStyle = "#ffffff";
  context.lineWidth = 3.5;
}

function clearCanvasSurface() {
  context.save();
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.clearRect(0, 0, canvas.width, canvas.height);
  context.restore();

  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.clientWidth, canvas.clientHeight);
  context.strokeStyle = "#12324b";
}

function resizeCanvas() {
  const snapshot = hasSignature ? canvas.toDataURL("image/png") : "";
  const dpr = window.devicePixelRatio || 1;
  const version = ++resizeVersion;
  const rect = canvas.getBoundingClientRect();
  const width = Math.max(Math.floor(rect.width), 1);
  const height = Math.max(Math.floor(rect.height), 1);

  canvas.width = Math.floor(width * dpr);
  canvas.height = Math.floor(height * dpr);

  configureContext();
  clearCanvasSurface();

  if (!snapshot) {
    return;
  }

  const image = new Image();
  image.onload = () => {
    if (version !== resizeVersion) {
      return;
    }

    clearCanvasSurface();
    const scale = Math.min(width / image.width, height / image.height);
    const drawWidth = image.width * scale;
    const drawHeight = image.height * scale;
    const offsetX = (width - drawWidth) / 2;
    const offsetY = (height - drawHeight) / 2;

    context.drawImage(image, offsetX, offsetY, drawWidth, drawHeight);
  };
  image.src = snapshot;
}

function getCanvasPoint(event) {
  const rect = canvas.getBoundingClientRect();

  return {
    x: event.clientX - rect.left,
    y: event.clientY - rect.top
  };
}

function drawDot(point) {
  context.beginPath();
  context.arc(point.x, point.y, context.lineWidth / 2, 0, Math.PI * 2);
  context.fillStyle = "#12324b";
  context.fill();
}

function drawLine(from, to) {
  context.beginPath();
  context.moveTo(from.x, from.y);
  context.lineTo(to.x, to.y);
  context.stroke();
}

function beginDrawing(event) {
  if (isSubmitting || isSubmitted) {
    return;
  }

  event.preventDefault();
  showError("");

  isDrawing = true;
  lastPoint = getCanvasPoint(event);
  canvas.setPointerCapture(event.pointerId);
  drawDot(lastPoint);

  if (!hasSignature) {
    hasSignature = true;
    updateStatus("Signature added. Submit when you are ready.");
    updateSubmitState();
  }
}

function continueDrawing(event) {
  if (!isDrawing || isSubmitted) {
    return;
  }

  event.preventDefault();
  const nextPoint = getCanvasPoint(event);
  drawLine(lastPoint, nextPoint);
  lastPoint = nextPoint;
}

function endDrawing(event) {
  if (!isDrawing) {
    return;
  }

  isDrawing = false;
  lastPoint = null;

  if (typeof event.pointerId === "number" && canvas.hasPointerCapture(event.pointerId)) {
    canvas.releasePointerCapture(event.pointerId);
  }
}

function clearSignature() {
  if (isSubmitted) {
    return;
  }

  hasSignature = false;
  showError("");
  updateStatus("Please add your signature before submitting.");
  clearCanvasSurface();
  updateSubmitState();
}

function showConfirmationState() {
  isSubmitted = true;
  isSubmitting = false;
  isDrawing = false;
  lastPoint = null;

  document.body.classList.add("is-submitted");
  signatureFlow.hidden = true;
  confirmationScreen.hidden = false;
  canvas.setAttribute("aria-hidden", "true");
  clearButton.disabled = true;
  submitButton.disabled = true;
  updateSubmitState();
}

async function submitSignature() {
  if (!hasSignature || isSubmitting || isSubmitted) {
    return;
  }

  const token = getFrameToken();

  if (!token) {
    showError("Frame session token not found in the current URL.");
    return;
  }

  isSubmitting = true;
  updateSubmitState();
  showError("");
  updateStatus("Submitting your signature...");
  submitButton.textContent = "Submitting...";

  try {
    const dataUrl = canvas.toDataURL("image/png");
    const base64 = dataUrl.split(",")[1];
    const response = await fetch("/frame+/submit", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${token}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        payload: {
          type: "signature_capture",
          bank: "EasyFinance",
          action: "card_block_authorization",
          submittedAt: new Date().toISOString(),
          signature: {
            mimeType: "image/png",
            base64
          }
        }
      })
    });

    if (!response.ok) {
      throw new Error(`Submission failed with status ${response.status}.`);
    }

    showConfirmationState();
  } catch (error) {
    showError(error instanceof Error ? error.message : "Unable to submit your signature.");
    updateStatus("Submission failed. You can try again without re-signing.");
  } finally {
    isSubmitting = false;
    submitButton.textContent = "Submit";
    updateSubmitState();
  }
}

canvas.addEventListener("pointerdown", beginDrawing);
canvas.addEventListener("pointermove", continueDrawing);
canvas.addEventListener("pointerup", endDrawing);
canvas.addEventListener("pointerleave", endDrawing);
canvas.addEventListener("pointercancel", endDrawing);

clearButton.addEventListener("click", clearSignature);
submitButton.addEventListener("click", submitSignature);
window.addEventListener("resize", resizeCanvas);

resizeCanvas();
clearSignature();
