import { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  MessageCircle,
  Printer,
  QrCode,
  Smartphone,
} from 'lucide-react';
import type { ShopProfileData } from '../data/catalog';
import { getAppDownloadUrl } from '../hooks/usePWAInstall';

interface AdminAppShareCardProps {
  shopProfile: ShopProfileData;
}

export function AdminAppShareCard({ shopProfile }: AdminAppShareCardProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copiedLink, setCopiedLink] = useState(false);
  const [statusNote, setStatusNote] = useState('');

  const downloadUrl = useMemo(() => getAppDownloadUrl(), []);

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(downloadUrl, {
      width: 512,
      margin: 2,
      color: { dark: '#111215', light: '#FFFFFF' },
      errorCorrectionLevel: 'H',
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [downloadUrl]);

  const whatsappInviteHref = useMemo(() => {
    const message =
      `Fala! Agora a ${shopProfile.brandName} tem aplicativo próprio para Android e iPhone.\n\n` +
      `Baixe em segundos pelo link abaixo (grátis e sem loja) para agendar seu corte rapidinho e receber avisos e lembretes no celular:\n` +
      `${downloadUrl}`;
    return `https://wa.me/?text=${encodeURIComponent(message)}`;
  }, [shopProfile.brandName, downloadUrl]);

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(downloadUrl);
      setCopiedLink(true);
      setStatusNote('Link de download copiado! Agora é só colar no WhatsApp ou na bio do Instagram.');
      window.setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      setStatusNote(`Copie manualmente o link: ${downloadUrl}`);
    }
  };

  const handleDownloadQrPng = () => {
    if (!qrDataUrl) return;
    const link = document.createElement('a');
    link.href = qrDataUrl;
    link.download = 'qrcode-app-barbearia-maicon-douglas.png';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setStatusNote('Imagem do QR Code baixada em alta resolução.');
  };

  const handlePrintPoster = () => {
    if (!qrDataUrl) return;

    const escapeHtml = (value: string) =>
      value
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');

    const safeBrand = escapeHtml(shopProfile.brandName);
    const safeAddress = escapeHtml(shopProfile.addressShort || shopProfile.address);
    const safeUrl = escapeHtml(downloadUrl);

    const posterHtml = `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <title>Cartaz Aplicativo — ${safeBrand}</title>
  <style>
    @page { margin: 16mm; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      color: #111215;
      background: #ffffff;
      display: flex;
      justify-content: center;
      padding: 24px;
    }
    .poster {
      width: 100%;
      max-width: 520px;
      border: 2px solid #111215;
      border-radius: 24px;
      padding: 36px 28px;
      text-align: center;
    }
    .kicker {
      font-size: 13px;
      font-weight: 700;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: #52525B;
      margin: 0 0 8px;
    }
    h1 {
      font-size: 28px;
      font-weight: 800;
      margin: 0 0 10px;
      line-height: 1.15;
    }
    .subtitle {
      font-size: 15px;
      color: #3F3F46;
      margin: 0 auto 24px;
      max-width: 380px;
      line-height: 1.45;
    }
    .qr-box {
      display: inline-block;
      padding: 16px;
      border: 1.5px solid #E5E7EB;
      border-radius: 20px;
      background: #ffffff;
    }
    .qr-box img {
      width: 260px;
      height: 260px;
      display: block;
    }
    .steps {
      margin: 22px auto 0;
      max-width: 380px;
      text-align: left;
      font-size: 14px;
      color: #27272A;
      line-height: 1.55;
      padding-left: 18px;
    }
    .steps li { margin-bottom: 6px; }
    .url {
      margin-top: 20px;
      padding: 10px 14px;
      border-radius: 12px;
      background: #F4F5F7;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 12px;
      color: #111215;
      word-break: break-all;
    }
    .footer {
      margin-top: 16px;
      font-size: 12px;
      color: #71717A;
    }
  </style>
</head>
<body>
  <div class="poster">
    <p class="kicker">Aplicativo Oficial · Android e iPhone</p>
    <h1>${safeBrand}</h1>
    <p class="subtitle">Aponte a câmera do celular para baixar nosso aplicativo e agendar seu corte em segundos.</p>
    <div class="qr-box">
      <img src="${qrDataUrl}" alt="QR Code do aplicativo" />
    </div>
    <ol class="steps">
      <li>Aponte a câmera do celular para o QR Code acima.</li>
      <li>Toque em <strong>Instalar Aplicativo</strong> (no iPhone: Compartilhar → Tela de Início).</li>
      <li>Ative as notificações para receber lembretes e promoções.</li>
    </ol>
    <div class="url">${safeUrl}</div>
    <p class="footer">${safeAddress}</p>
  </div>
</body>
</html>`;

    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    iframe.setAttribute('aria-hidden', 'true');
    document.body.appendChild(iframe);

    iframe.onload = () => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } catch {
        setStatusNote('Não foi possível abrir a impressão aqui — use "Baixar QR Code (PNG)".');
      } finally {
        window.setTimeout(() => {
          if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
        }, 1500);
      }
    };
    iframe.srcdoc = posterHtml;
  };

  return (
    <section
      id="divulgar-app-section"
      className="bg-white rounded-2xl border border-[#E5E7EB] p-5 sm:p-6 space-y-5 scroll-mt-24"
    >
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Smartphone className="w-5 h-5 text-[#111215]" aria-hidden="true" />
            <h2 className="font-display text-base sm:text-lg font-bold text-[#111215]">
              Aplicativo para Clientes (Link & QR Code)
            </h2>
          </div>
          <p className="text-xs text-[#71717A] leading-relaxed">
            Envie o link direto para seus clientes baixarem o aplicativo no Android ou iPhone, ou imprima o cartaz com QR Code para colocar no balcão e no espelho.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-center">
        {/* QR Code Preview */}
        <div className="md:col-span-4 flex flex-col items-center justify-center p-4 rounded-2xl bg-[#FAFAFB] border border-[#E5E7EB] space-y-2.5">
          {qrDataUrl ? (
            <img
              src={qrDataUrl}
              alt={`QR Code para baixar o app ${shopProfile.brandName}`}
              className="w-40 h-40 rounded-xl bg-white p-2 border border-[#E5E7EB]"
            />
          ) : (
            <div className="w-40 h-40 rounded-xl bg-white border border-[#E5E7EB] flex items-center justify-center text-[#71717A]">
              <QrCode className="w-10 h-10" aria-hidden="true" />
            </div>
          )}
          <p className="text-xs font-medium text-[#52525B] text-center">
            Aponte a câmera para baixar
          </p>
        </div>

        {/* Share Link & Actions */}
        <div className="md:col-span-8 space-y-3.5 min-w-0">
          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-[#52525B]">
              Link direto de download (coloque na bio do Instagram e WhatsApp)
            </p>
            <div className="flex flex-col sm:flex-row gap-2">
              <div className="flex-1 min-w-0 rounded-xl bg-[#F4F5F7] border border-[#E5E7EB] px-3.5 py-2.5 text-xs font-mono text-[#111215] truncate select-all">
                {downloadUrl}
              </div>
              <button
                type="button"
                onClick={() => void handleCopyLink()}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-[#111215] hover:bg-[#27272A] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
              >
                {copiedLink ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    Copiado!
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Copiar link
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <a
              href={whatsappInviteHref}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[42px] px-3.5 py-2 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
            >
              <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
              Enviar convite no WhatsApp
            </a>

            <button
              type="button"
              onClick={handlePrintPoster}
              disabled={!qrDataUrl}
              className="min-h-[42px] px-3.5 py-2 rounded-xl border border-[#D4D4D8] bg-white hover:bg-[#F4F5F7] text-[#111215] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer disabled:opacity-50"
            >
              <Printer className="w-3.5 h-3.5" aria-hidden="true" />
              Imprimir cartaz de balcão
            </button>

            <button
              type="button"
              onClick={handleDownloadQrPng}
              disabled={!qrDataUrl}
              className="min-h-[42px] px-3.5 py-2 rounded-xl border border-[#D4D4D8] bg-white hover:bg-[#F4F5F7] text-[#111215] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              Baixar QR Code (PNG)
            </button>

            <a
              href="/baixar"
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[42px] px-3.5 py-2 rounded-xl text-[#52525B] hover:text-[#111215] hover:bg-[#F4F5F7] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              Ver página de download
            </a>
          </div>

          {statusNote && (
            <p className="text-xs font-medium text-[#111215] bg-[#F4F5F7] rounded-xl px-3.5 py-2">
              {statusNote}
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
