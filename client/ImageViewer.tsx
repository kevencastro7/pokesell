import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

type ViewedImage = { src: string; alt: string };

export function ImageViewer() {
  const [viewed, setViewed] = useState<ViewedImage | null>(null);

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof HTMLImageElement) || target.closest('[data-image-viewer], [data-no-image-viewer]')) return;
      if (!target.currentSrc && !target.src) return;
      event.preventDefault();
      event.stopPropagation();
      setViewed({ src: target.currentSrc || target.src, alt: target.alt || 'Imagem da carta' });
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, []);

  useEffect(() => {
    if (!viewed) return;
    const previousOverflow = document.body.style.overflow;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setViewed(null);
    };
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [viewed]);

  if (!viewed) return null;
  return createPortal(
    <div className="image-viewer-backdrop" data-image-viewer role="presentation" onClick={() => setViewed(null)}>
      <button className="image-viewer-close" type="button" aria-label="Fechar imagem" onClick={() => setViewed(null)}>×</button>
      <img className="image-viewer-image" src={viewed.src} alt={viewed.alt} onClick={event => event.stopPropagation()} />
    </div>,
    document.body,
  );
}
