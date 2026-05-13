const PAPER_SIZES = {
    a4:     { w: 210, h: 297 },
    a3:     { w: 297, h: 420 },
    letter: { w: 215.9, h: 279.4 },
    legal:  { w: 215.9, h: 355.6 },
};

const MM_PER_INCH = 25.4;
const MM_TO_PX = 3.7795; // at 96 dpi

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => document.querySelectorAll(sel);

let loadedImage = null;
let imageAspect = 1;
let currentUnit = 'mm'; // 'mm' or 'inch'

// Elements
const imageInput   = $('#imageInput');
const fileName     = $('#fileName');
const paperSize    = $('#paperSize');
const landscapeEl  = $('#landscape');
const colsEl       = $('#cols');
const rowsEl       = $('#rows');
const gapEl        = $('#gap');
const totalCopies  = $('#totalCopies');
const marginTop    = $('#marginTop');
const marginBottom = $('#marginBottom');
const marginLeft   = $('#marginLeft');
const marginRight  = $('#marginRight');
const printBtn     = $('#printBtn');
const paperPreview = $('#paperPreview');
const printArea    = $('#printArea');
const pcbWidth     = $('#pcbWidth');
const pcbHeight    = $('#pcbHeight');
const lockAspect   = $('#lockAspect');
const fitWarning   = $('#fitWarning');
const autoFitBtn   = $('#autoFitBtn');
const mirrorH      = $('#mirrorH');
const invertColors = $('#invertColors');
const calMeasured  = $('#calMeasured');
const calFactor    = $('#calFactor');

// --- Unit conversion helpers ---
function toMM(val) {
    return currentUnit === 'inch' ? val * MM_PER_INCH : val;
}

function fromMM(val) {
    return currentUnit === 'inch' ? val / MM_PER_INCH : val;
}

function switchUnit(newUnit) {
    if (newUnit === currentUnit) return;

    // Convert all dimension inputs from old unit to new unit
    const fields = [pcbWidth, pcbHeight, gapEl, marginTop, marginBottom, marginLeft, marginRight];
    fields.forEach((el) => {
        const mmVal = toMM(parseFloat(el.value) || 0);
        currentUnit = newUnit; // switch temporarily to convert back
        el.value = round2(fromMM(mmVal));
        currentUnit = newUnit === 'inch' ? 'mm' : 'inch'; // revert for next iteration
    });
    currentUnit = newUnit;

    // Update step attributes
    const step = newUnit === 'inch' ? '0.01' : '0.1';
    fields.forEach((el) => el.step = step);

    // Update labels
    const unitText = newUnit === 'inch' ? ' (in)' : ' (mm)';
    $$('.unit-label').forEach((el) => el.textContent = unitText);

    // Update active button
    $$('.unit-btn').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.unit === newUnit);
    });

    render();
}

function round2(v) {
    return Math.round(v * 100) / 100;
}

// Unit toggle buttons
$$('.unit-btn').forEach((btn) => {
    btn.addEventListener('click', () => switchUnit(btn.dataset.unit));
});

// Load image (raster or SVG)
imageInput.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;

    fileName.textContent = file.name;
    const isSVG = file.type === 'image/svg+xml' || file.name.toLowerCase().endsWith('.svg');

    const reader = new FileReader();
    reader.onload = (ev) => {
        if (isSVG) {
            // Read SVG as text to extract viewBox/width/height, then use as data URL
            const svgText = ev.target.result;
            const parser = new DOMParser();
            const doc = parser.parseFromString(svgText, 'image/svg+xml');
            const svgEl = doc.querySelector('svg');

            // Build a blob URL so the SVG renders as an image
            const blob = new Blob([svgText], { type: 'image/svg+xml' });
            const url = URL.createObjectURL(blob);

            const img = new Image();
            img.onload = () => {
                // Try to get real dimensions from SVG attributes
                let w = img.naturalWidth;
                let h = img.naturalHeight;

                // If SVG has explicit width/height in mm/in, try to parse
                if (svgEl) {
                    const svgW = parseSVGLength(svgEl.getAttribute('width'));
                    const svgH = parseSVGLength(svgEl.getAttribute('height'));
                    if (svgW && svgH) {
                        w = svgW.px;
                        h = svgH.px;
                        // Pre-fill PCB size from SVG dimensions
                        const wMM = svgW.mm;
                        const hMM = svgH.mm;
                        pcbWidth.value = round2(fromMM(wMM));
                        pcbHeight.value = round2(fromMM(hMM));
                    }
                }

                loadedImage = img;
                imageAspect = w / h;
                printBtn.disabled = false;
                render();
            };
            img.src = url;
        } else {
            // Raster image
            const img = new Image();
            img.onload = () => {
                loadedImage = img;
                imageAspect = img.naturalWidth / img.naturalHeight;
                printBtn.disabled = false;
                render();
            };
            img.src = ev.target.result;
        }
    };

    if (isSVG) {
        reader.readAsText(file);
    } else {
        reader.readAsDataURL(file);
    }
});

// Parse SVG length values like "100mm", "4in", "200px", "200"
function parseSVGLength(val) {
    if (!val) return null;
    val = val.trim();
    const match = val.match(/^([0-9.]+)\s*(mm|cm|in|pt|px|pc)?$/i);
    if (!match) return null;

    const num = parseFloat(match[1]);
    const unit = (match[2] || 'px').toLowerCase();

    let mm;
    switch (unit) {
        case 'mm': mm = num; break;
        case 'cm': mm = num * 10; break;
        case 'in': mm = num * 25.4; break;
        case 'pt': mm = num * 25.4 / 72; break;
        case 'pc': mm = num * 25.4 / 6; break;
        case 'px': default: mm = num * 25.4 / 96; break;
    }

    return { mm, px: mm * 96 / 25.4 };
}

// Lock aspect ratio
pcbWidth.addEventListener('input', () => {
    if (lockAspect.checked && loadedImage) {
        pcbHeight.value = round2(parseFloat(pcbWidth.value) / imageAspect);
    }
    render();
});

pcbHeight.addEventListener('input', () => {
    if (lockAspect.checked && loadedImage) {
        pcbWidth.value = round2(parseFloat(pcbHeight.value) * imageAspect);
    }
    render();
});

// Re-render on any change
[paperSize, landscapeEl, colsEl, rowsEl, gapEl, marginTop, marginBottom, marginLeft, marginRight, lockAspect, mirrorH, invertColors, calMeasured].forEach((el) => {
    el.addEventListener('change', render);
    el.addEventListener('input', render);
});

// Auto-fit: calculate max rows x cols that fit on the paper
autoFitBtn.addEventListener('click', () => {
    const s = getSettingsMM();
    const usableW = s.paperW - s.margins.left - s.margins.right;
    const usableH = s.paperH - s.margins.top - s.margins.bottom;

    // Max cols: pcbW * cols + gap * (cols-1) <= usableW
    // cols <= (usableW + gap) / (pcbW + gap)
    const maxCols = Math.max(1, Math.floor((usableW + s.gap) / (s.pcbW + s.gap)));
    const maxRows = Math.max(1, Math.floor((usableH + s.gap) / (s.pcbH + s.gap)));

    colsEl.value = maxCols;
    rowsEl.value = maxRows;
    render();
});

function getCalibration() {
    const measured = parseFloat(calMeasured.value) || 25.4;
    const factor = 25.4 / measured; // e.g. 25.4/24 = 1.058
    calFactor.textContent = factor.toFixed(3) + 'x';
    return factor;
}

function getSettingsMM() {
    const size = PAPER_SIZES[paperSize.value];
    const isLandscape = landscapeEl.checked;
    const pw = isLandscape ? size.h : size.w;
    const ph = isLandscape ? size.w : size.h;

    return {
        paperW: pw,
        paperH: ph,
        pcbW: toMM(parseFloat(pcbWidth.value) || 50),
        pcbH: toMM(parseFloat(pcbHeight.value) || 50),
        cols: parseInt(colsEl.value) || 1,
        rows: parseInt(rowsEl.value) || 1,
        gap: toMM(parseFloat(gapEl.value) || 0),
        margins: {
            top:    toMM(parseFloat(marginTop.value) || 0),
            bottom: toMM(parseFloat(marginBottom.value) || 0),
            left:   toMM(parseFloat(marginLeft.value) || 0),
            right:  toMM(parseFloat(marginRight.value) || 0),
        },
    };
}

function checkFit(s) {
    const usableW = s.paperW - s.margins.left - s.margins.right;
    const usableH = s.paperH - s.margins.top - s.margins.bottom;
    const neededW = s.pcbW * s.cols + s.gap * (s.cols - 1);
    const neededH = s.pcbH * s.rows + s.gap * (s.rows - 1);
    return neededW <= usableW + 0.01 && neededH <= usableH + 0.01;
}

function render() {
    if (!loadedImage) return;

    const s = getSettingsMM();

    totalCopies.textContent = s.cols * s.rows;

    // Check if layout fits
    const fits = checkFit(s);
    fitWarning.classList.toggle('hidden', fits);

    // Preview scaling
    const maxPreviewH = window.innerHeight - 120;
    const maxPreviewW = window.innerWidth - 420;
    const paperPxW = s.paperW * MM_TO_PX;
    const paperPxH = s.paperH * MM_TO_PX;
    const previewScale = Math.min(maxPreviewW / paperPxW, maxPreviewH / paperPxH, 1);

    paperPreview.style.width  = (paperPxW * previewScale) + 'px';
    paperPreview.style.height = (paperPxH * previewScale) + 'px';
    paperPreview.style.padding = `${s.margins.top * MM_TO_PX * previewScale}px ${s.margins.right * MM_TO_PX * previewScale}px ${s.margins.bottom * MM_TO_PX * previewScale}px ${s.margins.left * MM_TO_PX * previewScale}px`;

    paperPreview.innerHTML = '';

    const gapPx  = s.gap  * MM_TO_PX * previewScale;
    const cellWPx = s.pcbW * MM_TO_PX * previewScale;
    const cellHPx = s.pcbH * MM_TO_PX * previewScale;

    paperPreview.style.display = 'grid';
    paperPreview.style.gridTemplateColumns = `repeat(${s.cols}, ${cellWPx}px)`;
    paperPreview.style.gridTemplateRows = `repeat(${s.rows}, ${cellHPx}px)`;
    paperPreview.style.gap = gapPx + 'px';
    paperPreview.style.alignContent = 'start';
    paperPreview.style.justifyContent = 'start';

    const imgFilter = invertColors.checked ? 'invert(1)' : '';
    const imgTransform = mirrorH.checked ? 'scaleX(-1)' : '';

    for (let i = 0; i < s.cols * s.rows; i++) {
        const cell = document.createElement('div');
        cell.className = 'cell';
        cell.style.width  = cellWPx + 'px';
        cell.style.height = cellHPx + 'px';
        cell.style.border = '1px dashed #ccc';

        const img = document.createElement('img');
        img.src = loadedImage.src;
        if (imgFilter) img.style.filter = imgFilter;
        if (imgTransform) img.style.transform = imgTransform;
        cell.appendChild(img);
        paperPreview.appendChild(cell);
    }
}

// Print
printBtn.addEventListener('click', () => {
    if (!loadedImage) return;

    const s = getSettingsMM();
    const cf = getCalibration(); // correction factor

    // Apply calibration: if printer shrinks to 94.5%, we scale up by 1/0.945
    const pw = s.pcbW * cf;
    const ph = s.pcbH * cf;
    const gp = s.gap * cf;
    const mt = s.margins.top * cf;
    const mb = s.margins.bottom * cf;
    const ml = s.margins.left * cf;
    const mr = s.margins.right * cf;

    printArea.innerHTML = '';

    const page = document.createElement('div');
    page.className = 'print-page';
    page.style.width  = (s.paperW * cf) + 'mm';
    page.style.height = (s.paperH * cf) + 'mm';
    page.style.padding = `${mt}mm ${mr}mm ${mb}mm ${ml}mm`;
    page.style.display = 'grid';
    page.style.gridTemplateColumns = `repeat(${s.cols}, ${pw}mm)`;
    page.style.gridTemplateRows = `repeat(${s.rows}, ${ph}mm)`;
    page.style.gap = gp + 'mm';
    page.style.alignContent = 'start';
    page.style.justifyContent = 'start';
    page.style.boxSizing = 'border-box';

    const printFilter = invertColors.checked ? 'invert(1)' : '';
    const printTransform = mirrorH.checked ? 'scaleX(-1)' : '';

    for (let i = 0; i < s.cols * s.rows; i++) {
        const cell = document.createElement('div');
        cell.className = 'cell';
        cell.style.width  = pw + 'mm';
        cell.style.height = ph + 'mm';
        cell.style.overflow = 'hidden';

        const img = document.createElement('img');
        img.src = loadedImage.src;
        img.style.width = '100%';
        img.style.height = '100%';
        img.style.objectFit = 'contain';
        if (printFilter) img.style.filter = printFilter;
        if (printTransform) img.style.transform = printTransform;
        cell.appendChild(img);
        page.appendChild(cell);
    }

    // Add calibration ruler - compensated so it should print as exactly 1 inch
    const rulerW = 25.4 * cf; // compensated width in mm
    const cal = document.createElement('div');
    cal.className = 'calibration';
    cal.innerHTML = `
        <div class="calibration-ruler" style="width:${rulerW}mm">${'<div class="tick"></div>'.repeat(8)}</div>
        <div class="calibration-label">&larr; Should be exactly 1 inch (25.4 mm) &rarr; Calibration: ${cf.toFixed(3)}x</div>
    `;
    page.style.position = 'relative';
    page.appendChild(cal);

    printArea.appendChild(page);

    // Dynamic @page size
    let styleEl = document.getElementById('printPageStyle');
    if (!styleEl) {
        styleEl = document.createElement('style');
        styleEl.id = 'printPageStyle';
        document.head.appendChild(styleEl);
    }
    const orient = landscapeEl.checked ? 'landscape' : 'portrait';
    const sizeName = paperSize.value === 'letter' ? 'letter' : paperSize.value === 'legal' ? 'legal' : paperSize.value.toUpperCase();
    styleEl.textContent = `@media print { @page { size: ${sizeName} ${orient}; margin: 0; } }`;

    setTimeout(() => window.print(), 100);
});

window.addEventListener('resize', render);
