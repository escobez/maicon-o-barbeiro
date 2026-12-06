import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Crop,
  Image as ImageIcon,
  Link2,
  Loader2,
  Trash2,
} from 'lucide-react';
import { BUILT_IN_GALLERY_PHOTOS, isSafeMediaUrl } from '../data/catalog';
import {
  compressFileToDataUrl,
  deleteGalleryPhoto,
  fetchGalleryPhotos,
  trySavePhotoToCloudGallery,
  type GalleryPhotoRecord,
} from '../services/firestoreService';
import { PhotoEditorModal, type PhotoEditorAspect } from './PhotoEditorModal';
import { ServiceImage } from './ServiceImage';

interface PhotoPickerFieldProps {
  label: string;
  value: string;
  onChange: (nextUrl: string) => void;
  helperText?: string;
  aspect?: PhotoEditorAspect;
  circularPreview?: boolean;
}

export function PhotoPickerField({
  label,
  value,
  onChange,
  helperText,
  aspect = 'square',
  circularPreview = false,
}: PhotoPickerFieldProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [processingFile, setProcessingFile] = useState(false);
  const [editorSource, setEditorSource] = useState<string | null>(null);
  const [showGallery, setShowGallery] = useState(false);
  const [showUrlInput, setShowUrlInput] = useState(false);
  const [urlDraft, setUrlDraft] = useState('');
  const [error, setError] = useState('');
  const [cloudPhotos, setCloudPhotos] = useState<GalleryPhotoRecord[]>([]);
  const [loadingGallery, setLoadingGallery] = useState(false);

  useEffect(() => {
    if (!showGallery) return;
    setLoadingGallery(true);
    void fetchGalleryPhotos()
      .then(setCloudPhotos)
      .finally(() => setLoadingGallery(false));
  }, [showGallery]);

  const handleFileSelected = async (file: File | undefined) => {
    if (!file) return;
    setError('');
    setProcessingFile(true);
    try {
      const maxChars = aspect === 'landscape' ? 180_000 : 145_000;
      const compressed = await compressFileToDataUrl(file, maxChars);
      onChange(compressed);
      const cleanName = file.name.replace(/\.[^.]+$/, '').trim() || label;
      void trySavePhotoToCloudGallery(compressed, cleanName).then((saved) => {
        if (saved) setCloudPhotos((prev) => [saved, ...prev]);
      });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Não foi possível carregar esta foto. Tente outra imagem.'
      );
    } finally {
      setProcessingFile(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleConfirmCropped = (compressedDataUrl: string) => {
    onChange(compressedDataUrl);
    setEditorSource(null);
    void trySavePhotoToCloudGallery(compressedDataUrl, label).then((saved) => {
      if (saved) setCloudPhotos((prev) => [saved, ...prev]);
    });
  };

  const handleDeleteCloudPhoto = async (photoId: string) => {
    setError('');
    try {
      await deleteGalleryPhoto(photoId);
      setCloudPhotos((prev) => prev.filter((p) => p.id !== photoId));
    } catch {
      setError('Não foi possível excluir esta foto da galeria.');
    }
  };

  const handleApplyUrl = () => {
    setError('');
    const trimmed = urlDraft.trim();
    if (!isSafeMediaUrl(trimmed)) {
      setError('Informe um link válido começando com https:// ou escolha da galeria.');
      return;
    }
    onChange(trimmed);
    setUrlDraft('');
    setShowUrlInput(false);
  };

  const displayCaption = value.startsWith('data:image/')
    ? 'Foto pronta para salvar no site'
    : value;

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between">
        <span className="text-sm font-semibold text-[#111215]">{label}</span>
        {helperText && <span className="text-xs text-[#71717A]">{helperText}</span>}
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center gap-3 p-3 rounded-xl border border-[#E5E7EB] bg-[#FAFAFB]">
        <button
          type="button"
          disabled={processingFile}
          onClick={() => fileInputRef.current?.click()}
          aria-label={`Escolher foto para ${label}`}
          className={`relative shrink-0 border border-[#D4D4D8] overflow-hidden cursor-pointer group ${
            circularPreview
              ? 'w-20 h-20 rounded-full'
              : aspect === 'landscape'
              ? 'w-28 h-16 rounded-xl'
              : 'w-20 h-20 rounded-xl'
          }`}
        >
          <ServiceImage src={value} alt={label} className="w-full h-full" />
          <span className="absolute bottom-1 right-1 w-6 h-6 rounded-full bg-[#111215]/90 text-white flex items-center justify-center shadow-sm">
            {processingFile ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Camera className="w-3.5 h-3.5" aria-hidden="true" />
            )}
          </span>
        </button>

        <div className="flex-1 min-w-0 space-y-2">
          <div className="flex flex-wrap gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => void handleFileSelected(e.target.files?.[0])}
            />

            <button
              type="button"
              disabled={processingFile || !value}
              onClick={() => setEditorSource(value)}
              className="min-h-[40px] px-3 py-1.5 rounded-lg border border-[#D4D4D8] bg-white text-[#111215] text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#F4F5F7] disabled:opacity-60 whitespace-nowrap cursor-pointer"
            >
              <Crop className="w-3.5 h-3.5" />
              Recortar
            </button>

            <button
              type="button"
              onClick={() => {
                setShowGallery((v) => !v);
                setShowUrlInput(false);
              }}
              className="min-h-[40px] px-3 py-1.5 rounded-lg border border-[#D4D4D8] bg-white text-[#111215] text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#F4F5F7] whitespace-nowrap cursor-pointer"
            >
              <ImageIcon className="w-3.5 h-3.5" />
              Galeria
            </button>

            <button
              type="button"
              onClick={() => {
                setShowUrlInput((v) => !v);
                setShowGallery(false);
              }}
              className="min-h-[40px] px-3 py-1.5 rounded-lg border border-[#D4D4D8] bg-white text-[#111215] text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#F4F5F7] whitespace-nowrap cursor-pointer"
            >
              <Link2 className="w-3.5 h-3.5" />
              Link URL
            </button>
          </div>

          <p className="text-[11px] text-[#71717A] truncate">
            Toque na foto ao lado para trocar · {displayCaption}
          </p>
        </div>
      </div>

      {error && <p className="text-xs font-medium text-red-600">{error}</p>}

      {showUrlInput && (
        <div className="flex gap-2">
          <input
            type="url"
            placeholder="https://exemplo.com/foto-corte.jpg"
            value={urlDraft}
            onChange={(e) => setUrlDraft(e.target.value)}
            className="flex-1 px-3 py-2 rounded-xl border border-[#D4D4D8] text-xs text-[#111215] focus:border-[#111215] focus:outline-none"
          />
          <button
            type="button"
            onClick={handleApplyUrl}
            className="px-3.5 py-2 rounded-xl bg-[#111215] text-white text-xs font-semibold cursor-pointer"
          >
            Usar link
          </button>
        </div>
      )}

      {showGallery && (
        <div className="p-3 rounded-xl border border-[#E5E7EB] bg-white space-y-3">
          {/* Uploaded Cloud Photos */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#111215]">
                Suas fotos enviadas
              </span>
              {loadingGallery && (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#71717A]" />
              )}
            </div>

            {cloudPhotos.length === 0 && !loadingGallery ? (
              <p className="text-[11px] text-[#71717A]">
                Nenhuma foto enviada ainda. Toque na miniatura acima para enviar do seu celular.
              </p>
            ) : (
              <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
                {cloudPhotos.map((photo) => {
                  const active = value === photo.imageUrl;
                  return (
                    <div key={photo.id} className="relative group">
                      <button
                        type="button"
                        title={photo.label}
                        onClick={() => {
                          onChange(photo.imageUrl);
                          setShowGallery(false);
                        }}
                        className={`w-full aspect-square rounded-lg overflow-hidden border-2 transition-transform cursor-pointer ${
                          active
                            ? 'border-[#111215] scale-105'
                            : 'border-transparent hover:border-[#A1A1AA]'
                        }`}
                      >
                        <img
                          src={photo.imageUrl}
                          alt={photo.label}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover object-top"
                        />
                      </button>
                      <button
                        type="button"
                        aria-label={`Remover ${photo.label}`}
                        onClick={() => void handleDeleteCloudPhoto(photo.id)}
                        className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-red-600 text-white flex items-center justify-center shadow-xs hover:bg-red-700 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Built-in Barbershop Photos */}
          <div className="space-y-1.5 pt-2 border-t border-[#F0F1F3]">
            <span className="text-xs font-semibold text-[#52525B]">
              Fotos padrão da barbearia
            </span>
            <div className="grid grid-cols-4 sm:grid-cols-8 gap-2">
              {BUILT_IN_GALLERY_PHOTOS.map((photo) => {
                const active = value === photo.url;
                return (
                  <button
                    key={photo.url}
                    type="button"
                    title={photo.label}
                    onClick={() => {
                      onChange(photo.url);
                      setShowGallery(false);
                    }}
                    className={`aspect-square rounded-lg overflow-hidden border-2 transition-transform cursor-pointer ${
                      active
                        ? 'border-[#111215] scale-105'
                        : 'border-transparent hover:border-[#A1A1AA]'
                    }`}
                  >
                    <img
                      src={photo.url}
                      alt={photo.label}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover object-top"
                    />
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {editorSource && (
        <PhotoEditorModal
          sourceUrl={editorSource}
          title={`Recortar · ${label}`}
          aspect={aspect}
          circularPreview={circularPreview}
          onCancel={() => setEditorSource(null)}
          onConfirm={handleConfirmCropped}
        />
      )}
    </div>
  );
}
