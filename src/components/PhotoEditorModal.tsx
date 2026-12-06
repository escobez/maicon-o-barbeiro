import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Loader2,
  Move,
  RotateCcw,
  RotateCw,
  Sun,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';

export type PhotoEditorAspect = 'square' | 'landscape';

interface PhotoEditorModalProps {
  /** Data URL, blob URL, or same-origin/CORS image path to edit */
  sourceUrl: string;
  title?: string;
  aspect?: PhotoEditorAspect;
  circularPreview?: boolean;
  saving?: boolean;
  onCancel: () => void;
  /** Receives the final compressed data:image/(webp|jpeg);base64,... string */
  onConfirm: (compressedDataUrl: string) => void | Promise<void>;
}

const PREVIEW_BOX_SQUARE = 280;
const PREVIEW_BOX_LANDSCAPE_W = 320;
const PREVIEW_BOX_LANDSCAPE_H = 180;

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (!src.startsWith('data:') && !src.startsWith('blob:')) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => resolve(img);
    img.onerror = () =>
      reject(new Error('Não foi possível abrir esta imagem para edição. Tente enviar outra foto.'));
    img.src = src;
  });
}

export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Não foi possível ler o arquivo de imagem.'));
      }
    };
    reader.onerror = () => reject(new Error('Erro ao ler a imagem selecionada.'));
    reader.readAsDataURL(file);
  });
}

export function PhotoEditorModal({
  sourceUrl,
  title = 'Ajustar e Recortar Foto',
  aspect = 'square',
  circularPreview = false,
  saving = false,
  onCancel,
  onConfirm,
}: PhotoEditorModalProps) {
  const [imageEl, setImageEl] = useState<HTMLImageElement | null>(null);
  const [loadError, setLoadError] = useState('');
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0); // 0, 90, 180, 270
  const [brightness, setBrightness] = useState(100); // 80..125
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [processing, setProcessing] = useState(false);

  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const dragStateRef = useRef<{
    active: boolean;
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  }>({
    active: false,
    pointerId: -1,
    startX: 0,
    startY: 0,
    originX: 0,
    originY: 0,
  });

  const frameW = aspect === 'landscape' ? PREVIEW_BOX_LANDSCAPE_W : PREVIEW_BOX_SQUARE;
  const frameH = aspect === 'landscape' ? PREVIEW_BOX_LANDSCAPE_H : PREVIEW_BOX_SQUARE;

  useEffect(() => {
    let active = true;
    setLoadError('');
    setImageEl(null);
    setZoom(1);
    setRotation(0);
    setBrightness(100);
    setOffset({ x: 0, y: 0 });

    void loadImageElement(sourceUrl)
      .then((img) => {
        if (active) setImageEl(img);
      })
      .catch((err) => {
        if (active) {
          setLoadError(
            err instanceof Error ? err.message : 'Não foi possível carregar esta imagem.'
          );
        }
      });

    return () => {
      active = false;
    };
  }, [sourceUrl]);

  // Render live WYSIWYG canvas preview
  useEffect(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas || !imageEl) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(frameW * dpr);
    canvas.height = Math.round(frameH * dpr);

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    drawTransformedImage(ctx, imageEl, canvas.width, canvas.height, {
      zoom,
      rotation,
      brightness,
      offsetXRatio: offset.x / frameW,
      offsetYRatio: offset.y / frameH,
    });
  }, [imageEl, zoom, rotation, brightness, offset, frameW, frameH]);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!imageEl || processing || saving) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = {
      active: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originX: offset.x,
      originY: offset.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragStateRef.current.active || dragStateRef.current.pointerId !== e.pointerId) return;
    const dx = e.clientX - dragStateRef.current.startX;
    const dy = e.clientY - dragStateRef.current.startY;
    const maxPanX = frameW * 0.85 * zoom;
    const maxPanY = frameH * 0.85 * zoom;
    setOffset({
      x: Math.max(-maxPanX, Math.min(maxPanX, dragStateRef.current.originX + dx)),
      y: Math.max(-maxPanY, Math.min(maxPanY, dragStateRef.current.originY + dy)),
    });
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (dragStateRef.current.pointerId === e.pointerId) {
      dragStateRef.current.active = false;
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore if capture was already released
      }
    }
  };

  const handleReset = () => {
    setZoom(1);
    setRotation(0);
    setBrightness(100);
    setOffset({ x: 0, y: 0 });
  };

  const handleConfirmClick = async () => {
    if (!imageEl || processing || saving) return;
    setProcessing(true);
    setLoadError('');

    try {
      const exportCanvas = document.createElement('canvas');
      const ctx = exportCanvas.getContext('2d');
      if (!ctx) {
        throw new Error('Seu navegador não suportou o processamento da imagem.');
      }

      const attempts =
        aspect === 'landscape'
          ? [
              { w: 960, h: 540, q: 0.8 },
              { w: 800, h: 450, q: 0.74 },
              { w: 640, h: 360, q: 0.68 },
              { w: 480, h: 270, q: 0.62 },
            ]
          : [
              { w: 720, h: 720, q: 0.8 },
              { w: 600, h: 600, q: 0.74 },
              { w: 480, h: 480, q: 0.68 },
              { w: 380, h: 380, q: 0.62 },
            ];

      let best = '';
      for (const { w, h, q } of attempts) {
        exportCanvas.width = w;
        exportCanvas.height = h;
        drawTransformedImage(ctx, imageEl, w, h, {
          zoom,
          rotation,
          brightness,
          offsetXRatio: offset.x / frameW,
          offsetYRatio: offset.y / frameH,
        });

        const webp = exportCanvas.toDataURL('image/webp', q);
        const candidate = webp.startsWith('data:image/webp;base64,')
          ? webp
          : exportCanvas.toDataURL('image/jpeg', q);

        best = candidate;
        // Keep each saved photo crisp and compact (<= 165 KB) so multiple photos per cut stay fast
        if (candidate.length <= 165_000) {
          break;
        }
      }

      if (!best || best.length > 340_000) {
        throw new Error('A foto ficou muito pesada. Tente outra imagem.');
      }

      await onConfirm(best);
    } catch (err) {
      setLoadError(
        err instanceof Error
          ? err.message
          : 'Não foi possível salvar a foto editada. Tente novamente.'
      );
    } finally {
      setProcessing(false);
    }
  };

  const busy = processing || saving;

  return (
    <div
      className="fixed inset-0 z-[70] bg-black/75 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={() => {
        if (!busy) onCancel();
      }}
    >
      <div
        className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-2xl border border-[#E5E7EB] max-h-[94vh] overflow-y-auto shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#F0F1F3] flex items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-base sm:text-lg font-bold text-[#111215]">
              {title}
            </h3>
            <p className="text-xs text-[#71717A]">
              Arraste a foto para enquadrar, dê zoom ou gire antes de salvar
            </p>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            aria-label="Fechar editor"
            className="w-9 h-9 rounded-full hover:bg-[#F4F5F7] flex items-center justify-center text-[#52525B] cursor-pointer disabled:opacity-50"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Interactive Canvas Cropper Area */}
        <div className="p-5 space-y-4">
          <div className="flex flex-col items-center justify-center">
            <div
              className="relative bg-[#111215] rounded-2xl overflow-hidden shadow-inner select-none"
              style={{ width: frameW, height: frameH }}
            >
              {!imageEl && !loadError && (
                <div className="absolute inset-0 flex flex-col items-center justify-center text-white/75 gap-2">
                  <Loader2 className="w-6 h-6 animate-spin" />
                  <span className="text-xs">Carregando imagem...</span>
                </div>
              )}

              <canvas
                ref={previewCanvasRef}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                style={{ width: frameW, height: frameH, touchAction: 'none' }}
                className="block cursor-grab active:cursor-grabbing"
              />

              {/* Visual framing guide */}
              {imageEl && (
                <div
                  className="pointer-events-none absolute inset-0"
                  aria-hidden="true"
                >
                  {circularPreview ? (
                    <div className="w-full h-full rounded-full ring-2 ring-white/85 shadow-[0_0_0_999px_rgba(0,0,0,0.45)]" />
                  ) : (
                    <div className="w-full h-full grid grid-cols-3 grid-rows-3 border border-white/30">
                      {Array.from({ length: 9 }).map((_, idx) => (
                        <div key={idx} className="border border-white/15" />
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            <p className="mt-2 inline-flex items-center gap-1.5 text-[11px] text-[#71717A]">
              <Move className="w-3.5 h-3.5" />
              Toque e arraste a imagem para centralizar o corte
            </p>
          </div>

          {loadError && (
            <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs font-medium text-red-700">
              {loadError}
            </div>
          )}

          {/* Controls */}
          <div className="space-y-3 bg-[#FAFAFB] rounded-xl border border-[#E5E7EB] p-3.5">
            {/* Zoom Slider */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs font-semibold text-[#111215]">
                <span className="inline-flex items-center gap-1.5">
                  <ZoomIn className="w-3.5 h-3.5 text-[#52525B]" />
                  Zoom
                </span>
                <span className="font-mono tabular-nums text-[#52525B]">
                  {Math.round(zoom * 100)}%
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setZoom((z) => Math.max(0.8, Number((z - 0.15).toFixed(2))))}
                  aria-label="Diminuir zoom"
                  className="w-8 h-8 rounded-lg border border-[#E5E7EB] bg-white flex items-center justify-center text-[#111215] hover:bg-[#F4F5F7] cursor-pointer"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <input
                  type="range"
                  min={0.8}
                  max={2.6}
                  step={0.05}
                  value={zoom}
                  disabled={busy}
                  onChange={(e) => setZoom(Number(e.target.value))}
                  aria-label="Ajustar zoom da foto"
                  className="flex-1 accent-[#111215] cursor-pointer"
                />
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setZoom((z) => Math.min(2.6, Number((z + 0.15).toFixed(2))))}
                  aria-label="Aumentar zoom"
                  className="w-8 h-8 rounded-lg border border-[#E5E7EB] bg-white flex items-center justify-center text-[#111215] hover:bg-[#F4F5F7] cursor-pointer"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Brightness Slider */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs font-semibold text-[#111215]">
                <span className="inline-flex items-center gap-1.5">
                  <Sun className="w-3.5 h-3.5 text-[#52525B]" />
                  Iluminação
                </span>
                <span className="font-mono tabular-nums text-[#52525B]">{brightness}%</span>
              </div>
              <input
                type="range"
                min={75}
                max={130}
                step={2}
                value={brightness}
                disabled={busy}
                onChange={(e) => setBrightness(Number(e.target.value))}
                aria-label="Ajustar brilho da foto"
                className="w-full accent-[#111215] cursor-pointer"
              />
            </div>

            {/* Rotate & Reset Buttons */}
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                disabled={busy}
                onClick={() => setRotation((r) => (r + 270) % 360)}
                className="flex-1 min-h-[38px] px-3 py-1.5 rounded-lg border border-[#D4D4D8] bg-white text-xs font-semibold text-[#111215] inline-flex items-center justify-center gap-1.5 hover:bg-[#F4F5F7] cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Girar esq.
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => setRotation((r) => (r + 90) % 360)}
                className="flex-1 min-h-[38px] px-3 py-1.5 rounded-lg border border-[#D4D4D8] bg-white text-xs font-semibold text-[#111215] inline-flex items-center justify-center gap-1.5 hover:bg-[#F4F5F7] cursor-pointer"
              >
                <RotateCw className="w-3.5 h-3.5" />
                Girar dir.
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleReset}
                className="min-h-[38px] px-3 py-1.5 rounded-lg border border-[#E5E7EB] bg-white text-xs font-medium text-[#52525B] hover:text-[#111215] cursor-pointer"
              >
                Resetar
              </button>
            </div>
          </div>

          {/* Primary Actions */}
          <div className="flex gap-2.5 pt-1">
            <button
              type="button"
              disabled={busy}
              onClick={onCancel}
              className="flex-1 min-h-[46px] rounded-xl border border-[#D4D4D8] text-sm font-semibold text-[#111215] hover:bg-[#F4F5F7] disabled:opacity-50 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={!imageEl || busy}
              onClick={() => void handleConfirmClick()}
              className="flex-1 min-h-[46px] rounded-xl bg-[#111215] text-white text-sm font-bold inline-flex items-center justify-center gap-2 hover:bg-[#27272A] disabled:opacity-50 cursor-pointer"
            >
              {busy ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Salvando...
                </>
              ) : (
                <>
                  <Check className="w-4 h-4" />
                  Salvar foto
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function drawTransformedImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  canvasW: number,
  canvasH: number,
  opts: {
    zoom: number;
    rotation: number;
    brightness: number;
    offsetXRatio: number;
    offsetYRatio: number;
  }
) {
  ctx.save();
  ctx.clearRect(0, 0, canvasW, canvasH);
  ctx.fillStyle = '#111215';
  ctx.fillRect(0, 0, canvasW, canvasH);

  const isRotatedSideways = opts.rotation === 90 || opts.rotation === 270;
  const effectiveW = isRotatedSideways ? img.naturalHeight : img.naturalWidth;
  const effectiveH = isRotatedSideways ? img.naturalWidth : img.naturalHeight;

  // Base cover scale so the photo naturally fills the frame
  const baseScale = Math.max(canvasW / effectiveW, canvasH / effectiveH);
  const drawW = img.naturalWidth * baseScale * opts.zoom;
  const drawH = img.naturalHeight * baseScale * opts.zoom;

  ctx.translate(
    canvasW / 2 + opts.offsetXRatio * canvasW,
    canvasH / 2 + opts.offsetYRatio * canvasH
  );
  ctx.rotate((opts.rotation * Math.PI) / 180);

  if (opts.brightness !== 100) {
    ctx.filter = `brightness(${opts.brightness}%)`;
  }
  ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
  ctx.restore();
}
