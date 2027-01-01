import { useState } from 'react';
import type { ImgHTMLAttributes } from 'react';

const placeholder = '/placeholder.png';

type Props = Omit<ImgHTMLAttributes<HTMLImageElement>, 'src'> & { src?: string | null };

export function CardImage({ src, onError, ...props }: Props) {
  const [usingPlaceholder, setUsingPlaceholder] = useState(!src);
  return <img
    {...props}
    src={usingPlaceholder ? placeholder : src || placeholder}
    onError={event => {
      if (!usingPlaceholder) setUsingPlaceholder(true);
      onError?.(event);
    }}
  />;
}
