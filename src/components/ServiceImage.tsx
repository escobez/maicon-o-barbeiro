import { useEffect, useState } from 'react';
import { Scissors } from 'lucide-react';

interface ServiceImageProps {
  src: string;
  alt: string;
  className?: string;
  imgClassName?: string;
}

export function ServiceImage({
  src,
  alt,
  className = '',
  imgClassName = 'w-full h-full object-cover object-top',
}: ServiceImageProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (failed || !src) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-[#18181B] text-[#A1A1AA] ${className}`}
        aria-label={alt}
      >
        <Scissors className="w-5 h-5" aria-hidden="true" />
      </div>
    );
  }

  return (
    <div className={`overflow-hidden bg-[#18181B] ${className}`}>
      <img
        src={src}
        alt={alt}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={imgClassName}
        loading="lazy"
        decoding="async"
      />
    </div>
  );
}
