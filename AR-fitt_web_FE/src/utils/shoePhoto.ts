type Point = readonly [number, number];
type ShoeReference = {
  size: Point;
  heel: Point;
  toe: Point;
  outline: readonly Point[];
  gaps?: readonly (readonly Point[])[];
};

// Coordinates refer to a single shoe in each catalog photograph. The heel
// and toe let the cutout follow the foot even when the original photo is tilted.
const references: Record<string, ShoeReference> = {
  '9a01f01e-0468-45ac-8706-f7479a8f7715': {
    size: [195,260], heel: [151,57], toe: [116,197],
    outline: [[135,55],[147,45],[159,45],[169,51],[175,66],[175,86],[167,104],[163,129],
      [161,155],[156,176],[149,196],[137,206],[121,213],[105,210],[94,202],[88,191],
      [88,171],[92,151],[101,140],[103,129],[104,117],[103,109],[110,96],[119,88],[128,86],[131,69]],
    gaps: [[[108,108],[115,98],[127,97],[132,108],[131,119],[125,126],[113,121]]],
  },
  'ce6465dc-fffd-467e-a128-de4abad3f678': {
    size: [200,150], heel: [120,31], toe: [127,112],
    outline: [[111,34],[118,27],[126,27],[133,34],[138,44],[143,51],[142,64],[145,78],
      [147,95],[145,107],[140,117],[129,122],[119,121],[110,117],[104,108],[102,93],[103,75],[105,55]],
  },
  '8bdb6338-eb3e-48b9-8a06-997b2b5fe8ce': {
    size: [195,260], heel: [122,47], toe: [118,157],
    outline: [[104,42],[112,37],[125,37],[134,42],[140,55],[142,73],[147,84],[150,103],
      [151,131],[147,150],[136,164],[121,172],[107,171],[97,166],[92,154],[90,137],[91,117],
      [94,99],[95,87],[98,77],[100,60]],
  },
  'c1323099-8eb8-4759-b7a1-63909906acec': {
    size: [195,260], heel: [114,76], toe: [117,200],
    outline: [[104,69],[112,65],[120,65],[126,72],[130,84],[132,96],[129,111],[132,124],
      [137,140],[141,160],[142,177],[139,192],[132,205],[123,214],[113,218],
      [104,214],[98,204],[94,191],[92,174],[94,152],[99,130],[100,110],[99,94],[101,79]],
  },
  '762abeb0-6a55-4556-bb44-8eac015b09ef': {
    size: [200,177], heel: [86,149], toe: [62,44],
    outline: [[37,68],[42,52],[50,38],[60,30],[73,30],[84,36],[91,46],[94,62],[96,82],
      [94,108],[98,128],[94,148],[93,165],[82,169],[78,153],[65,145],[58,131],
      [54,118],[47,111],[42,109],[40,99],[42,88],[38,78]],
  },
};

function getReference(url: string) {
  const id = url.split(/[?#]/)[0].split('/').pop()?.replace(/\.(jpg|jpeg|png|webp)$/i, '');
  return id && Object.prototype.hasOwnProperty.call(references, id) ? references[id] : undefined;
}

export function hasShoePhotoReference(photos: readonly string[]) {
  return photos.some(url => Boolean(getReference(url)));
}

export async function loadShoePhoto(photos: readonly string[], signal: AbortSignal) {
  for (const url of photos) {
    const reference = getReference(url);
    if (!reference || signal.aborted) continue;
    const photo = new Image();
    if (!url.startsWith('blob:')) photo.crossOrigin = 'anonymous';
    const cancel = () => photo.removeAttribute('src');
    const timeout = window.setTimeout(cancel, 8000);
    signal.addEventListener('abort', cancel, { once: true });
    try {
      photo.src = url;
      await photo.decode();
      if (signal.aborted) return;
      const relative = ([x, y]: Point): Point => [x - reference.heel[0], y - reference.heel[1]];
      const [dx, dy] = relative(reference.toe);
      const rotation = Math.atan2(dx, dy);
      const c = Math.cos(rotation), s = Math.sin(rotation);
      const align = (point: Point): Point => {
        const [x, y] = relative(point);
        return [x * c - y * s, x * s + y * c];
      };
      const outline = reference.outline.map(align);
      const radius = Math.ceil(Math.max(...outline.map(([x]) => Math.abs(x)))) + 2;
      const top = Math.floor(Math.min(...outline.map(([, y]) => y))) - 2;
      const bottom = Math.ceil(Math.max(...outline.map(([, y]) => y))) + 2;
      const canvas = document.createElement('canvas');
      canvas.width = radius * 6;
      canvas.height = (bottom - top) * 3;
      const context = canvas.getContext('2d');
      if (!context) return;
      context.scale(3, 3);
      context.translate(radius, -top);
      context.beginPath();
      for (const ring of [outline, ...(reference.gaps ?? []).map(gap => gap.map(align))]) {
        ring.forEach(([x, y], index) => { if (index === 0) context.moveTo(x, y); else context.lineTo(x, y); });
        context.closePath();
      }
      context.clip('evenodd');
      context.rotate(rotation);
      context.translate(-reference.heel[0], -reference.heel[1]);
      context.drawImage(photo, 0, 0, ...reference.size);
      return { canvas, heelY: -top / (bottom - top), footLength: Math.hypot(dx, dy) / (bottom - top) };
    } catch {
      // Try the next registered view if this URL no longer decodes.
    } finally {
      window.clearTimeout(timeout);
      signal.removeEventListener('abort', cancel);
    }
  }
}
