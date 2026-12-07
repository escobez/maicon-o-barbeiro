import { useState, useEffect } from 'react';
import { Check, Clock, Plus, X, Sparkles } from 'lucide-react';
import {
  formatCurrency,
  formatDuration,
  type BarbershopService,
} from '../data/catalog';
import { ServiceImage } from './ServiceImage';

interface ServiceDetailModalProps {
  service: BarbershopService | null;
  isSelected: boolean;
  onClose: () => void;
  onToggleSelect: (serviceId: string) => void;
  onBookNow: (serviceId: string) => void;
}

export function ServiceDetailModal({
  service,
  isSelected,
  onClose,
  onToggleSelect,
  onBookNow,
}: ServiceDetailModalProps) {
  const [activePhotoIndex, setActivePhotoIndex] = useState(0);

  useEffect(() => {
    setActivePhotoIndex(0);
  }, [service?.id]);

  useEffect(() => {
    if (!service) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [service, onClose]);

  if (!service) return null;

  const photos =
    service.galleryImages.length > 0 ? service.galleryImages : [service.imageUrl];
  const currentPhoto = photos[activePhotoIndex] ?? service.imageUrl;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/65 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="service-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-2xl overflow-hidden shadow-2xl border border-[#E5E7EB] max-h-[92vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Photo Header */}
        <div className="relative aspect-[4/3] w-full bg-[#111215] shrink-0">
          <ServiceImage
            src={currentPhoto}
            alt={service.name}
            className="w-full h-full"
            imgClassName="w-full h-full object-cover object-top"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar detalhes"
            className="absolute top-3 right-3 w-10 h-10 rounded-full bg-black/65 text-white flex items-center justify-center hover:bg-black/85 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>

          {photos.length > 1 && (
            <div className="absolute bottom-3 left-3 right-3 flex items-center justify-center gap-2">
              {photos.map((photo, idx) => (
                <button
                  key={photo}
                  type="button"
                  onClick={() => setActivePhotoIndex(idx)}
                  aria-label={`Ver foto ${idx + 1}`}
                  className={`w-12 h-12 rounded-lg overflow-hidden border-2 transition-transform cursor-pointer ${
                    idx === activePhotoIndex
                      ? 'border-white scale-105 shadow-md'
                      : 'border-white/40 opacity-75 hover:opacity-100'
                  }`}
                >
                  <img
                    src={photo}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover object-top"
                  />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Details Body */}
        <div className="p-5 sm:p-6 overflow-y-auto space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3
                id="service-modal-title"
                className="font-display text-xl font-bold text-[#111215]"
              >
                {service.name}
              </h3>
              <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm text-[#52525B]">
                {service.originalPriceReais !== undefined &&
                  service.originalPriceReais > service.priceReais && (
                    <span className="font-mono tabular-nums text-xs text-[#71717A] line-through">
                      {formatCurrency(service.originalPriceReais)}
                    </span>
                  )}
                <span className="font-mono tabular-nums font-semibold text-[#111215]">
                  {formatCurrency(service.priceReais)}
                </span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                  <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                  {formatDuration(service.durationMin)}
                </span>
                {service.promoLabel && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-xs font-semibold text-amber-700">
                      {service.promoLabel}
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          <p className="text-sm text-[#3F3F46] leading-relaxed">
            {service.description}
          </p>

          {service.includedNote && (
            <div className="flex items-start gap-2.5 rounded-xl bg-[#F4F5F7] p-3 text-xs text-[#27272A]">
              <Sparkles className="w-4 h-4 text-[#111215] shrink-0 mt-0.5" aria-hidden="true" />
              <span>{service.includedNote}</span>
            </div>
          )}

          <div className="pt-2 flex flex-col sm:flex-row gap-2.5">
            <button
              type="button"
              onClick={() => {
                onToggleSelect(service.id);
              }}
              className={`flex-1 min-h-[46px] px-4 py-2.5 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                isSelected
                  ? 'bg-[#16A34A] text-white hover:bg-[#15803D]'
                  : 'bg-[#F4F5F7] text-[#111215] hover:bg-[#E5E7EB]'
              }`}
            >
              {isSelected ? (
                <>
                  <Check className="w-4 h-4" />
                  Adicionado
                </>
              ) : (
                <>
                  <Plus className="w-4 h-4" />
                  Adicionar serviço
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                onBookNow(service.id);
                onClose();
              }}
              className="flex-1 min-h-[46px] px-4 py-2.5 rounded-xl bg-[#111215] text-white text-sm font-semibold hover:bg-[#27272A] transition-colors cursor-pointer"
            >
              Agendar agora
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
