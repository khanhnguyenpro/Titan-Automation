import { toPng } from 'html-to-image';
import { jsPDF } from 'jspdf';

function sanitizeFileName(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/[\\/:*?"<>|]+/g, '-')
    .replace(/\s+/g, '-');
  return cleaned || 'Bao-gia';
}

export async function exportElementToA4Pdf(
  element: HTMLElement,
  quoteNumber: string
): Promise<string> {
  if (typeof document !== 'undefined' && 'fonts' in document) {
    try {
      await document.fonts.ready;
    } catch {
      // Ignore font readiness errors
    }
  }

  const captureOptions = {
    pixelRatio: 2.5,
    backgroundColor: '#ffffff',
    cacheBust: false,
    style: {
      boxShadow: 'none',
      border: 'none',
      borderRadius: '0',
    },
  };

  let dataUrl: string;
  try {
    dataUrl = await toPng(element, captureOptions);
  } catch {
    // Fallback if external font stylesheets block CSS rule inspection
    dataUrl = await toPng(element, {
      ...captureOptions,
      skipFonts: true,
    });
  }

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Không thể tạo ảnh cho trang báo giá.'));
    image.src = dataUrl;
  });

  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const pageWidthMm = pdf.internal.pageSize.getWidth();
  const pageHeightMm = pdf.internal.pageSize.getHeight();
  const marginMm = 10;
  const contentWidthMm = pageWidthMm - marginMm * 2;
  const printableHeightMm = pageHeightMm - marginMm * 2;

  const imgHeightMm = (img.height * contentWidthMm) / img.width;

  let heightLeft = imgHeightMm;
  let positionY = marginMm;

  pdf.addImage(dataUrl, 'PNG', marginMm, positionY, contentWidthMm, imgHeightMm, undefined, 'FAST');
  heightLeft -= printableHeightMm;

  while (heightLeft > 1) {
    positionY = marginMm - (imgHeightMm - heightLeft);
    pdf.addPage();
    pdf.addImage(
      dataUrl,
      'PNG',
      marginMm,
      positionY,
      contentWidthMm,
      imgHeightMm,
      undefined,
      'FAST'
    );
    heightLeft -= printableHeightMm;
  }

  const fileName = `${sanitizeFileName(quoteNumber)}.pdf`;
  pdf.save(fileName);
  return fileName;
}
