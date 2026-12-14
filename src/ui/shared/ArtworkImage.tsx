import React from 'react';
import { Disc3 } from 'lucide-react';

interface ArtworkImageProps {
  src?: string;
  alt: string;
  className?: string;
  fallbackClassName?: string;
}

export const ArtworkImage: React.FC<ArtworkImageProps> = ({
  src,
  alt,
  className = 'w-full h-full object-cover',
  fallbackClassName = 'w-full h-full bg-zinc-800 flex items-center justify-center'
}) => {
  if (!src) {
    return (
      <div className={fallbackClassName}>
        <Disc3 className="w-1/3 h-1/3 text-zinc-600" />
      </div>
    );
  }

  return <img src={src} alt={alt} loading="lazy" className={className} />;
};
