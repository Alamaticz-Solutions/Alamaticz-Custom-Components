import { useEffect, useRef } from 'react';
import type { Drawable } from './edit';

type ImagePreviewProps = { image: Drawable; label: string };

/** Draws on a canvas instead of an img tag, so a strict image policy on the page can't block it. */
export const ImagePreview = ({ image, label }: ImagePreviewProps) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.width = image.width;
    canvas.height = image.height;
    canvas.getContext('2d')?.drawImage(image, 0, 0);
  }, [image]);

  return <canvas ref={canvasRef} className='preview' role='img' aria-label={label} />;
};
