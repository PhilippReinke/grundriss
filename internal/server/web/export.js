'use strict';

$('import').onclick = () => $('file').click();
$('file').onchange = async (event) => {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file) return;
  try {
    let data;
    try {
      data = JSON.parse((await file.text()).replace(/^\uFEFF/, ''));
    } catch {
      throw new Error('Die Datei enthält kein lesbares JSON.');
    }
    loadProject(validateProject(migrateProject(data)));
    toast('Projekt importiert.');
  } catch (error) {
    toast('Import fehlgeschlagen. ' + error.message);
  }
};

// Vector and bitmap exports share the exact same scene and metric viewBox.
function exportSvg() {
  const drawing = scene(false);
  const probe = document.createElementNS(
    'http://www.w3.org/2000/svg',
    'svg',
  );
  probe.style.cssText =
    'position:fixed;left:-10000px;top:0;visibility:hidden';
  probe.innerHTML = `<style>${sceneStyle}</style><g>${drawing}</g>`;
  document.body.append(probe);
  const measured = probe.querySelector('g').getBBox();
  probe.remove();
  const b = measured.width > 0 && measured.height > 0
    ? measured
    : visiblePlanBounds();
  const padding = 30;
  const width = Math.ceil(b.width + padding * 2),
    height = Math.ceil(b.height + padding * 2);
  const scale = Math.min(2, 4096 / Math.max(width, height));
  const pixelsX = Math.max(1, Math.round(width * scale)),
    pixelsY = Math.max(1, Math.round(height * scale));
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" xml:lang="de"
       width="${pixelsX}" height="${pixelsY}" viewBox="${
      b.x - padding
    } ${b.y - padding} ${width} ${height}"><title>${
      escapeText(project.name)
    } · ${
      escapeText(layout().name)
    }</title><style>${sceneStyle}</style><rect x="${b.x - padding}" y="${
      b.y - padding
    }" width="${width}" height="${height}" fill="#fff"/>${drawing}</svg>`;
  return { svg, pixelsX, pixelsY };
}
function download(blob, extension) {
  const name = project.name.trim().replace(/[^\p{L}\p{N}]+/gu, '-').replace(
    /^-|-$/g,
    '',
  )
    .toLowerCase() || 'grundriss';
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${name}.${extension}`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
async function exportProject(type) {
  if (type === 'json') {
    download(
      new Blob([JSON.stringify(project, null, 2) + '\n'], {
        type: 'application/json',
      }),
      'json',
    );
    return;
  }
  const { svg, pixelsX, pixelsY } = exportSvg();
  const vector = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
  if (type === 'svg') {
    download(vector, 'svg');
    return;
  }
  const url = URL.createObjectURL(vector);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const bitmap = document.createElement('canvas');
    bitmap.width = pixelsX;
    bitmap.height = pixelsY;
    bitmap.getContext('2d').drawImage(image, 0, 0);
    const png = await new Promise((resolve) =>
      bitmap.toBlob(resolve, 'image/png')
    );
    if (!png) throw new Error();
    download(png, 'png');
  } finally {
    URL.revokeObjectURL(url);
  }
}
document.querySelectorAll('[data-export]').forEach((button) =>
  button.onclick = async () => {
    try {
      await exportProject(button.dataset.export);
    } catch {
      toast('Die Datei konnte nicht exportiert werden.');
    }
  }
);
