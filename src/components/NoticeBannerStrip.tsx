import { CalendarClock, Info, Tag, TrendingUp } from 'lucide-react';
import { NOTICE_TONE_META, type NoticeTone } from '../utils/scheduling';

interface NoticeBannerStripProps {
  tone?: NoticeTone;
  label?: string;
  text: string;
  preview?: boolean;
}

export function NoticeToneIcon({
  tone,
  className = 'w-3.5 h-3.5',
}: {
  tone: NoticeTone;
  className?: string;
}) {
  switch (tone) {
    case 'promo':
      return <Tag className={className} aria-hidden="true" />;
    case 'price':
      return <TrendingUp className={className} aria-hidden="true" />;
    case 'holiday':
      return <CalendarClock className={className} aria-hidden="true" />;
    default:
      return <Info className={className} aria-hidden="true" />;
  }
}

export function NoticeBannerStrip({
  tone = 'info',
  label,
  text,
  preview = false,
}: NoticeBannerStripProps) {
  const meta = NOTICE_TONE_META[tone] ?? NOTICE_TONE_META.info;
  const resolvedLabel = (label && label.trim()) || meta.defaultLabel;
  const cleanText = text.trim();

  if (!cleanText) return null;

  return (
    <div
      role={preview ? undefined : 'region'}
      aria-label={preview ? undefined : 'Aviso da barbearia'}
      className={`${meta.barClass} ${preview ? 'rounded-xl border' : 'w-full'}`}
    >
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-2 flex items-center justify-center gap-2 text-xs sm:text-[13px] leading-snug text-center">
        <NoticeToneIcon tone={tone} className={`w-3.5 h-3.5 shrink-0 ${meta.iconClass}`} />
        <p className="min-w-0">
          {resolvedLabel && (
            <>
              <span className={meta.labelClass}>{resolvedLabel}</span>
              <span className="mx-1.5 opacity-45" aria-hidden="true">
                ·
              </span>
            </>
          )}
          <span className="font-medium">{cleanText}</span>
        </p>
      </div>
    </div>
  );
}
