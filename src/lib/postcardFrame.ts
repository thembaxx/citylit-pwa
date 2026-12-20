export interface PostcardFrameLayout {
  width: number;
  height: number;
  padX: number;
  padTop: number;
  padBottom: number;
  innerWidth: number;
  innerHeight: number;
  stampWidth: number;
  stampHeight: number;
  stampX: number;
  stampY: number;
}

export function computePostcardFrameLayout(
  srcWidth: number,
  srcHeight: number
): PostcardFrameLayout {
  const padX = Math.round(srcWidth * 0.055);
  const padTop = Math.round(srcWidth * 0.055);
  const padBottom = Math.round(srcWidth * 0.105);
  const stampWidth = Math.round(srcWidth * 0.145);
  const stampHeight = Math.round(srcWidth * 0.05);
  return {
    width: srcWidth + padX * 2,
    height: srcHeight + padTop + padBottom,
    padX,
    padTop,
    padBottom,
    innerWidth: srcWidth,
    innerHeight: srcHeight,
    stampWidth,
    stampHeight,
    stampX: padX + srcWidth - stampWidth - Math.round(srcWidth * 0.032),
    stampY: padTop + Math.round(srcWidth * 0.032),
  };
}

export async function composeVintagePostcardDataUrl(
  srcDataUrl: string,
  landmarkName: string
): Promise<string> {
  if (!srcDataUrl || typeof document === 'undefined') return srcDataUrl;
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Failed to load postcard image'));
    el.src = srcDataUrl;
  });

  const layout = computePostcardFrameLayout(img.naturalWidth || 1080, img.naturalHeight || 1350);
  const canvas = document.createElement('canvas');
  canvas.width = layout.width;
  canvas.height = layout.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return srcDataUrl;

  ctx.fillStyle = '#efe8d8';
  ctx.fillRect(0, 0, layout.width, layout.height);

  ctx.strokeStyle = '#c7b999';
  ctx.lineWidth = Math.max(2, Math.round(layout.width * 0.004));
  ctx.strokeRect(
    ctx.lineWidth / 2,
    ctx.lineWidth / 2,
    layout.width - ctx.lineWidth,
    layout.height - ctx.lineWidth
  );

  ctx.drawImage(img, layout.padX, layout.padTop, layout.innerWidth, layout.innerHeight);

  ctx.strokeStyle = 'rgba(138, 120, 92, 0.72)';
  ctx.lineWidth = Math.max(2, Math.round(layout.width * 0.002));
  ctx.strokeRect(layout.padX, layout.padTop, layout.innerWidth, layout.innerHeight);

  ctx.save();
  ctx.fillStyle = 'rgba(246, 241, 229, 0.9)';
  ctx.fillRect(layout.stampX, layout.stampY, layout.stampWidth, layout.stampHeight);
  ctx.setLineDash([6, 4]);
  ctx.strokeStyle = 'rgba(92, 72, 48, 0.75)';
  ctx.lineWidth = Math.max(1.5, Math.round(layout.width * 0.0018));
  ctx.strokeRect(layout.stampX, layout.stampY, layout.stampWidth, layout.stampHeight);
  ctx.restore();

  ctx.fillStyle = '#5c4830';
  ctx.font = `600 ${Math.round(layout.stampHeight * 0.44)}px ui-monospace, monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(
    'ZA · AIR',
    layout.stampX + layout.stampWidth / 2,
    layout.stampY + layout.stampHeight / 2 + 1
  );

  const footerMidY = layout.padTop + layout.innerHeight + layout.padBottom * 0.54;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#4a3e2d';
  ctx.font = `italic 400 ${Math.round(layout.padBottom * 0.34)}px Georgia, serif`;
  ctx.fillText(`Greetings from ${landmarkName}`, layout.padX, footerMidY);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#7b6a52';
  ctx.font = `600 ${Math.round(layout.padBottom * 0.24)}px ui-monospace, monospace`;
  ctx.fillText('SOUTH AFRICA', layout.padX + layout.innerWidth, footerMidY);

  return canvas.toDataURL('image/png');
}
