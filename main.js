// Constants and State
const canvas = document.getElementById("main-canvas");
const ctx = canvas.getContext("2d", { willReadFrequently: true });
const wrapper = document.getElementById("canvas-wrapper");
const brushPreview = document.getElementById("brush-preview");
const sourceMarker = document.getElementById("source-marker");
const sizeInput = document.getElementById("brush-size");
const opacityInput = document.getElementById("brush-opacity");
const hardnessInput = document.getElementById("brush-hardness");
const sizeVal = document.getElementById("size-val");
const opacityVal = document.getElementById("opacity-val");
const hardnessVal = document.getElementById("hardness-val");
const undoBtn = document.getElementById("undo-btn");
const downloadBtn = document.getElementById("download-btn");
const imageInput = document.getElementById("image-input");
const statusText = document.getElementById("status-text");

let originalImage = null;
let isDrawing = false;
let sourcePoint = null; // {x, y}
let history = [];
const MAX_HISTORY = 20;

let settings = {
    size: 40,
    opacity: 1,
    hardness: 0.5,
};

// Initialize
function init() {
    updateUI();
    attachListeners();
}

function updateUI() {
    sizeVal.textContent = `${settings.size}px`;
    opacityVal.textContent = `${Math.round(settings.opacity * 100)}%`;
    hardnessVal.textContent = `${Math.round(settings.hardness * 100)}%`;

    brushPreview.style.width = `${settings.size}px`;
    brushPreview.style.height = `${settings.size}px`;

    if (history.length > 0) {
        undoBtn.classList.remove("opacity-50", "cursor-not-allowed");
    } else {
        undoBtn.classList.add("opacity-50", "cursor-not-allowed");
    }
}

function attachListeners() {
    // Inputs
    sizeInput.addEventListener("input", (e) => {
        settings.size = parseInt(e.target.value);
        updateUI();
    });
    opacityInput.addEventListener("input", (e) => {
        settings.opacity = parseInt(e.target.value) / 100;
        updateUI();
    });
    hardnessInput.addEventListener("input", (e) => {
        settings.hardness = parseInt(e.target.value) / 100;
        updateUI();
    });

    // Image Loading
    imageInput.addEventListener("change", handleFile);

    // Canvas Interaction
    canvas.addEventListener("mousedown", startAction);
    window.addEventListener("mousemove", doAction);
    window.addEventListener("mouseup", endAction);
    canvas.addEventListener(
        "mouseenter",
        () => (brushPreview.style.display = "block")
    );
    canvas.addEventListener(
        "mouseleave",
        () => (brushPreview.style.display = "none")
    );

    // Keyboard Shortcuts
    window.addEventListener("keydown", (e) => {
        if (e.ctrlKey && e.key === "z") undo();
        if (e.key === "[") {
            settings.size = Math.max(1, settings.size - 5);
            sizeInput.value = settings.size;
            updateUI();
        }
        if (e.key === "]") {
            settings.size = Math.min(200, settings.size + 5);
            sizeInput.value = settings.size;
            updateUI();
        }
    });

    undoBtn.addEventListener("click", undo);
    downloadBtn.addEventListener("click", download);
}

function handleFile(e) {
    const file = e.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
        const img = new Image();
        img.onload = () => {
            originalImage = img;
            setupCanvas(img);
        };
        img.src = event.target.result;
    };
    reader.readAsDataURL(file);
}

function setupCanvas(img) {
    // Scale logic for large images
    const maxW = window.innerWidth * 0.8;
    const maxH = window.innerHeight * 0.8;
    let width = img.width;
    let height = img.height;

    if (width > maxW || height > maxH) {
        const ratio = Math.min(maxW / width, maxH / height);
        width *= ratio;
        height *= ratio;
    }

    canvas.width = img.width;
    canvas.height = img.height;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;

    ctx.drawImage(img, 0, 0);

    wrapper.style.opacity = "1";
    document.getElementById("empty-state").style.display = "none";
    document.getElementById(
        "canvas-dims"
    ).textContent = `${img.width} x ${img.height} px`;
    downloadBtn.classList.remove("opacity-50", "cursor-not-allowed");

    history = [];
    sourcePoint = null;
    sourceMarker.style.display = "none";
    saveHistory();
    updateUI();
}

function getMousePos(e) {
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
        x: (e.clientX - rect.left) * scaleX,
        y: (e.clientY - rect.top) * scaleY,
        clientX: e.clientX,
        clientY: e.clientY,
    };
}

function startAction(e) {
    if (!originalImage) return;
    const pos = getMousePos(e);

    if (e.altKey) {
        // Set Source Point
        sourcePoint = { x: pos.x, y: pos.y };
        sourceMarker.style.display = "block";
        const rect = canvas.getBoundingClientRect();
        sourceMarker.style.left = `${
            pos.x / (canvas.width / rect.width) + rect.left - window.scrollX
        }px`;
        sourceMarker.style.top = `${
            pos.y / (canvas.height / rect.height) + rect.top - window.scrollY
        }px`;

        // Absolute positioning relative to container instead
        const wrapperRect = wrapper.getBoundingClientRect();
        sourceMarker.style.left = `${
            pos.x / (canvas.width / wrapperRect.width)
        }px`;

        statusText.textContent = `Source set at ${Math.round(
            pos.x
        )}, ${Math.round(pos.y)}`;
        return;
    }

    if (!sourcePoint) {
        showToast("Alt-click to select a source point first!");
        return;
    }

    saveHistory();
    isDrawing = true;
    paint(pos);
}

function doAction(e) {
    const pos = getMousePos(e);

    // Move brush preview
    const rect = canvas.getBoundingClientRect();
    if (e.target === canvas) {
        brushPreview.style.left = `${e.clientX - rect.left}px`;
        brushPreview.style.top = `${e.clientY - rect.top}px`;
        brushPreview.style.display = "block";
    } else {
        brushPreview.style.display = "none";
    }

    if (!isDrawing) return;
    paint(pos);
}

function endAction() {
    isDrawing = false;
}

function paint(pos) {
    if (!sourcePoint) return;

    // Calculate the current offset from where the drag started
    // In Clone Stamp, the source moves relative to the brush
    // Offset = Source - StartPos.
    // So Source = CurrentPos + Offset.
    if (!isDrawing) return;

    const dx = pos.x - sourcePoint.lastBrushX;
    const dy = pos.y - sourcePoint.lastBrushY;

    // Simple implementation:
    // We create a temporary canvas or use a pattern to draw source onto target
    const stampX = sourcePoint.x + (pos.x - lastX);
    const stampY = sourcePoint.y + (pos.y - lastY);

    // Advanced brush with hardness
    drawCloneBrush(pos.x, pos.y);
}

// To track relative movement during a single stroke
let lastX, lastY;
canvas.addEventListener("mousedown", (e) => {
    const pos = getMousePos(e);
    lastX = pos.x;
    lastY = pos.y;
});

function drawCloneBrush(targetX, targetY) {
    if (!sourcePoint) return;

    const offsetX = targetX - lastX;
    const offsetY = targetY - lastY;

    // Update the source anchor for continuous movement
    sourcePoint.x += offsetX;
    sourcePoint.y += offsetY;
    lastX = targetX;
    lastY = targetY;

    // Move source marker UI
    const rect = canvas.getBoundingClientRect();
    const wrapperRect = wrapper.getBoundingClientRect();
    const displayX = sourcePoint.x * (rect.width / canvas.width);
    const displayY = sourcePoint.y * (rect.height / canvas.height);

    sourceMarker.style.left = `${displayX}px`;
    sourceMarker.style.top = `${displayY}px`;

    // Drawing logic
    ctx.save();

    // Create a clipping path for the brush
    ctx.beginPath();
    ctx.arc(targetX, targetY, settings.size / 2, 0, Math.PI * 2);
    ctx.clip();

    // Set global alpha for opacity
    ctx.globalAlpha = settings.opacity;

    // Feathering / Hardness
    // We use a radial gradient mask to simulate softness
    if (settings.hardness < 1) {
        const feather = (settings.size / 2) * (1 - settings.hardness);
        const gradient = ctx.createRadialGradient(
            targetX,
            targetY,
            settings.size / 2 - feather,
            targetX,
            targetY,
            settings.size / 2
        );
        gradient.addColorStop(0, "rgba(0,0,0,1)");
        gradient.addColorStop(1, "rgba(0,0,0,0)");

        // Use destination-in to apply the transparency mask
        // However, simple approach for stamp:
        // Draw the source pixels, then apply transparency
    }

    // Draw the source portion of the canvas onto the target
    // Note: We read from the current state (which allows recursive cloning)
    ctx.drawImage(
        canvas,
        sourcePoint.x - settings.size / 2,
        sourcePoint.y - settings.size / 2,
        settings.size,
        settings.size,
        targetX - settings.size / 2,
        targetY - settings.size / 2,
        settings.size,
        settings.size
    );

    ctx.restore();
}

function saveHistory() {
    if (history.length >= MAX_HISTORY) history.shift();
    history.push(canvas.toDataURL());
    updateUI();
}

function undo() {
    if (history.length === 0) return;
    const lastState = history.pop();
    const img = new Image();
    img.onload = () => {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0);
    };
    img.src = lastState;
    updateUI();
}

function download() {
    if (!originalImage) return;
    const link = document.createElement("a");
    link.download = "pixelpatch-edit.png";
    link.href = canvas.toDataURL("image/png");
    link.click();
}

function showToast(msg) {
    statusText.textContent = msg;
    statusText.classList.add("text-blue-400");
    setTimeout(() => {
        statusText.classList.remove("text-blue-400");
        statusText.textContent = "Ready";
    }, 3000);
}

init();
