import { useRef, useState } from 'react';
import { Image as ImageIcon, Link2, Loader2, Upload } from 'lucide-react';
import { BUILT_IN_GALLERY_PHOTOS, isSafeMediaUrl } from '../data/catalog';
import { uploadAdminPhoto } from '../services/firestoreService';
import { ServiceImage } from './ServiceImage';

interface PhotoPickerFieldProps {
  label: string;
  value: string;
  onChange: (nextUrl: string) => void;
  helperText?: string;
}

export function PhotoPickerField({
  label,
  value,
  onChange,
  helperText,
}: PhotoPickerFieldProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = useState(false);
  const [showGallery, setShowGallery] = useState(false);
  const [showUrlInput, setShowUrlInput] = useState(false);
  const [urlDraft, setUrlDraft] = useState('');
  const [error, setError] = useState('');

  const handleFileSelected = async (file: File | undefined) => {
    if (!file) return;
    setError('');
    setUploading(true);
    try {
      const uploadedUrl = await uploadAdminPhoto(file);
      onChange(uploadedUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao enviar foto.');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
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

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between">
        <span className="text-sm font-semibold text-[#111215]">{label}</span>
        {helperText && <span className="text-xs text-[#71717A]">{helperText}</span>}
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center gap-3 p-3 rounded-xl border border-[#E5E7EB] bg-[#FAFAFB]">
        <ServiceImage
          src={value}
          alt={label}
          className="w-20 h-20 rounded-xl shrink-0 border border-[#E5E7EB]"
        />

        <div className="flex-1 space-y-2">
          <div className="flex flex-wrap gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={(e) => void handleFileSelected(e.target.files?.[0])}
            />
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
              className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[#111215] text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#27272A] disabled:opacity-60 cursor-pointer"
            >
              {uploading ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Enviando...
                </>
              ) : (
                <>
                  <Upload className="w-3.5 h-3.5" />
                  Enviar foto
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                setShowGallery((v) => !v);
                setShowUrlInput(false);
              }}
              className="min-h-[38px] px-3 py-1.5 rounded-lg border border-[#D4D4D8] bg-white text-[#111215] text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#F4F5F7] cursor-pointer"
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
              className="min-h-[38px] px-3 py-1.5 rounded-lg border border-[#D4D4D8] bg-white text-[#111215] text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#F4F5F7] cursor-pointer"
            >
              <Link2 className="w-3.5 h-3.5" />
              Link URL
            </button>
          </div>

          <p className="text-[11px] text-[#71717A] truncate font-mono">{value}</p>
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
        <div className="grid grid-cols-4 sm:grid-cols-8 gap-2 p-2.5 rounded-xl border border-[#E5E7EB] bg-white">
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
      )}
    </div>
  );
}
