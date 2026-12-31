import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Download,
  ExternalLink,
  File as FileIcon,
  FileText,
  Image as ImageIcon,
  Lock,
  Printer,
  Star,
  Type,
  X,
} from 'lucide-react';
import { formatDateFr, type AccessSummary } from '../lib/access';
import { SUBSCRIPTION_PRICE_FCFA, WAVE_PHONE_DISPLAY } from '../lib/constants';
import {
  downloadLessonFileBlob,
  fetchLessonContent,
  fetchLessonFiles,
} from '../lib/db';
import type {
  Lesson,
  LessonContent,
  LessonFileRecord,
  MediaAttachment,
  Subject,
} from '../lib/types';
import { formatFileSize, isValidSafeHttpUrl, toPdfEmbedUrl } from '../lib/validation';
import { DocumentViewer } from './DocumentViewer';

interface LessonReaderViewProps {
  lesson: Lesson;
  subject: Subject | undefined;
  isFavorite: boolean;
  initialScrollPercent: number;
  access: AccessSummary;
  onBack: () => void;
  onToggleFavorite: () => void;
  onSaveProgress: (scrollPercent: number) => void;
  onOpenSubscription: () => void;
}

export function LessonReaderView({
  lesson,
  subject,
  isFavorite,
  initialScrollPercent,
  access,
  onBack,
  onToggleFavorite,
  onSaveProgress,
  onOpenSubscription,
}: LessonReaderViewProps) {
  const [content, setContent] = useState<LessonContent | null>(null);
  const [files, setFiles] = useState<LessonFileRecord[]>([]);
  const [blobUrls, setBlobUrls] = useState<Record<string, string>>({});
  const [loadingFileId, setLoadingFileId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [locked, setLocked] = useState(false);
  const [fontScale, setFontScale] = useState<'small' | 'normal' | 'large' | 'xlarge'>('normal');
  const [scrollPercent, setScrollPercent] = useState(initialScrollPercent);
  const [lightboxImage, setLightboxImage] = useState<MediaAttachment | null>(null);
  const [activePdf, setActivePdf] = useState<{ id: string; title: string; url: string; externalUrl?: string } | null>(null);

  const lastSavedPctRef = useRef(initialScrollPercent);
  const scrollTimerRef = useRef<number | null>(null);
  const createdUrlsRef = useRef<string[]>([]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLocked(false);
    setActivePdf(null);
    setBlobUrls({});

    if (!access.hasAccess) {
      setLocked(true);
      setLoading(false);
      return undefined;
    }

    Promise.all([fetchLessonContent(lesson.id), fetchLessonFiles(lesson.id)])
      .then(([res, filesRes]) => {
        if (cancelled) return;
        setContent(res.content);
        setFiles(filesRes.files);
        setLocked(res.locked || filesRes.locked);

        // Pre-select first legacy PDF link if no uploaded PDFs exist
        const firstLinkPdf = filesRes.files.find((f) => f.kind === 'pdf' && f.source === 'link');
        if (firstLinkPdf && isValidSafeHttpUrl(firstLinkPdf.externalUrl)) {
          setActivePdf({
            id: firstLinkPdf.id,
            title: firstLinkPdf.title,
            url: toPdfEmbedUrl(firstLinkPdf.externalUrl),
            externalUrl: firstLinkPdf.externalUrl,
          });
        } else if (res.content && res.content.pdfs.length > 0) {
          const legacy = res.content.pdfs[0];
          setActivePdf({
            id: legacy.id,
            title: legacy.title,
            url: toPdfEmbedUrl(legacy.url),
            externalUrl: legacy.url,
          });
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [lesson.id, access.hasAccess]);

  // Revoke any generated Blob URLs on unmount
  useEffect(() => {
    return () => {
      for (const u of createdUrlsRef.current) {
        URL.revokeObjectURL(u);
      }
      createdUrlsRef.current = [];
    };
  }, [lesson.id]);

  // Automatically load uploaded image thumbnails so they render inline
  useEffect(() => {
    if (locked || files.length === 0) return;
    let cancelled = false;
    const uploadedImages = files.filter((f) => f.kind === 'image' && f.source === 'upload' && !blobUrls[f.id]);
    if (uploadedImages.length === 0) return;

    uploadedImages.forEach(async (imgRec) => {
      try {
        const blob = await downloadLessonFileBlob(lesson.id, imgRec);
        if (cancelled) return;
        const url = URL.createObjectURL(blob);
        createdUrlsRef.current.push(url);
        setBlobUrls((prev) => ({ ...prev, [imgRec.id]: url }));
      } catch {
        // ignore thumbnail error
      }
    });

    return () => {
      cancelled = true;
    };
  }, [files, lesson.id, locked]);

  // Restore saved reading position smoothly once content renders
  useEffect(() => {
    if (!loading && !locked && content && initialScrollPercent > 5 && initialScrollPercent < 98) {
      const timer = window.setTimeout(() => {
        const docHeight = document.documentElement.scrollHeight - window.innerHeight;
        if (docHeight > 100) {
          window.scrollTo({ top: (docHeight * initialScrollPercent) / 100, behavior: 'auto' });
        }
      }, 80);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [loading, locked, content, initialScrollPercent]);

  // Track scroll progress with debounced Firestore write (>= 1.5s)
  useEffect(() => {
    if (locked || loading) return undefined;

    const handleScroll = () => {
      const docHeight = document.documentElement.scrollHeight - window.innerHeight;
      const pct = docHeight > 0 ? Math.min(100, Math.max(0, Math.round((window.scrollY / docHeight) * 100))) : 100;
      setScrollPercent(pct);

      if (scrollTimerRef.current) {
        window.clearTimeout(scrollTimerRef.current);
      }
      scrollTimerRef.current = window.setTimeout(() => {
        if (Math.abs(pct - lastSavedPctRef.current) >= 5) {
          lastSavedPctRef.current = pct;
          onSaveProgress(pct);
        }
      }, 1500);
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', handleScroll);
      if (scrollTimerRef.current) {
        window.clearTimeout(scrollTimerRef.current);
      }
    };
  }, [locked, loading, onSaveProgress]);

  const getOrLoadBlobUrl = async (record: LessonFileRecord): Promise<string | null> => {
    if (blobUrls[record.id]) return blobUrls[record.id];
    setLoadingFileId(record.id);
    try {
      const blob = await downloadLessonFileBlob(lesson.id, record);
      const url = URL.createObjectURL(blob);
      createdUrlsRef.current.push(url);
      setBlobUrls((prev) => ({ ...prev, [record.id]: url }));
      return url;
    } catch {
      return null;
    } finally {
      setLoadingFileId(null);
    }
  };

  const handleOpenUploadedPdf = async (record: LessonFileRecord) => {
    if (record.source === 'link' && isValidSafeHttpUrl(record.externalUrl)) {
      setActivePdf({
        id: record.id,
        title: record.title,
        url: toPdfEmbedUrl(record.externalUrl),
        externalUrl: record.externalUrl,
      });
      return;
    }
    const url = await getOrLoadBlobUrl(record);
    if (url) {
      setActivePdf({ id: record.id, title: record.title, url, externalUrl: url });
    }
  };

  const handleDownloadFile = async (record: LessonFileRecord) => {
    if (record.source === 'link' && isValidSafeHttpUrl(record.externalUrl)) {
      window.open(record.externalUrl, '_blank', 'noopener,noreferrer');
      return;
    }
    const url = await getOrLoadBlobUrl(record);
    if (!url) return;
    const a = document.createElement('a');
    a.href = url;
    a.download = record.fileName || record.title;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const cycleFontSize = () => {
    setFontScale((prev) =>
      prev === 'small'
        ? 'normal'
        : prev === 'normal'
          ? 'large'
          : prev === 'large'
            ? 'xlarge'
            : 'small',
    );
  };

  const zoomLabel =
    fontScale === 'small'
      ? '90%'
      : fontScale === 'normal'
        ? '100%'
        : fontScale === 'large'
          ? '110%'
          : '125%';

  const handleClose = () => {
    if (!locked && Math.abs(scrollPercent - lastSavedPctRef.current) >= 3) {
      onSaveProgress(scrollPercent);
    }
    onBack();
  };

  const imageFiles = files.filter((f) => f.kind === 'image');
  const documentFiles = files.filter((f) => f.kind === 'pdf' || f.kind === 'document');
  const legacyImages = (content?.images || []).filter((img) => isValidSafeHttpUrl(img.url));
  const legacyPdfs = (content?.pdfs || []).filter((pdf) => isValidSafeHttpUrl(pdf.url));

  return (
    <div className="min-h-screen bg-[#EEF2F0] print-bg flex flex-col">
      {/* Calm ONLYOFFICE-Style Document Toolbar */}
      <header className="no-print sticky top-0 z-30 bg-white border-b border-slate-200/90">
        <div className="max-w-5xl mx-auto px-3 sm:px-6 h-14 flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={handleClose}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-1.5 -ml-1.5 rounded-lg text-sm font-medium text-slate-700 hover:text-emerald-700 hover:bg-slate-50 active:bg-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer max-w-[170px] sm:max-w-none"
            >
              <ArrowLeft className="w-4 h-4 shrink-0" />
              <span className="truncate">{subject?.name || 'Retour'}</span>
            </button>
            <span className="hidden md:inline text-slate-300" aria-hidden="true">|</span>
            <span className="hidden md:inline text-sm text-slate-600 truncate max-w-[320px]">
              {lesson.title}
            </span>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {!locked && (
              <span className="hidden sm:inline text-xs font-mono tabular-nums text-slate-500 mr-1">
                {scrollPercent}%
              </span>
            )}
            <button
              type="button"
              onClick={cycleFontSize}
              title="Zoom du texte"
              className="inline-flex items-center justify-center gap-1 min-h-[40px] px-2.5 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 active:bg-slate-200/70 transition-colors cursor-pointer font-mono tabular-nums"
            >
              <Type className="w-3.5 h-3.5" />
              <span>{zoomLabel}</span>
            </button>
            {!locked && (
              <button
                type="button"
                onClick={() => window.print()}
                title="Imprimer ou enregistrer en PDF"
                aria-label="Imprimer ou enregistrer en PDF"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900 active:bg-slate-200/70 transition-colors cursor-pointer"
              >
                <Printer className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onToggleFavorite}
              aria-label={isFavorite ? 'Retirer des favoris' : 'Ajouter aux favoris'}
              className={`min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg transition-colors cursor-pointer ${
                isFavorite
                  ? 'text-amber-500 hover:bg-amber-50'
                  : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <Star className="w-4 h-4" fill={isFavorite ? 'currentColor' : 'none'} />
            </button>
          </div>
        </div>
        {!locked && (
          <div className="h-0.5 w-full bg-slate-100">
            <div
              className="h-full bg-emerald-600 transition-[width] duration-150"
              style={{ width: `${scrollPercent}%` }}
            />
          </div>
        )}
      </header>

      {/* Elevated A4 Document Paper Sheet (full-bleed on phones for comfortable reading) */}
      <main className="flex-1 w-full px-0 sm:px-6 py-0 sm:py-10">
        <article className="print-sheet max-w-[820px] mx-auto bg-white sm:border sm:border-slate-200/90 sm:shadow-xs sm:rounded-sm px-5 sm:px-14 py-6 sm:py-14 pb-[calc(2rem+env(safe-area-inset-bottom,0px))] sm:pb-14 min-h-[calc(100vh-3.5rem)] sm:min-h-[75vh] flex flex-col">
          {/* Quiet Running Document Header */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400 border-b border-slate-100 pb-3 mb-6 sm:mb-7">
            <span className="font-medium text-slate-500">
              DSP DASP · {subject?.name || 'Cours'}
            </span>
            <span className="tabular-nums">
              {lesson.estimatedMinutes} min
              {lesson.updatedAt ? ` · ${formatDateFr(lesson.updatedAt.toMillis())}` : ''}
              {!lesson.published ? ' · Brouillon' : ''}
            </span>
          </div>

          <header className="mb-8">
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight leading-snug text-balance">
              {lesson.title}
            </h1>
            {lesson.description && (
              <p className="text-sm sm:text-base text-slate-600 mt-2.5 leading-relaxed">
                {lesson.description}
              </p>
            )}
          </header>

          {loading ? (
            <div className="space-y-4 py-6">
              <div className="h-5 bg-slate-100 rounded w-3/4 animate-pulse" />
              <div className="h-4 bg-slate-100 rounded w-full animate-pulse" />
              <div className="h-4 bg-slate-100 rounded w-5/6 animate-pulse" />
              <div className="h-4 bg-slate-100 rounded w-2/3 animate-pulse" />
            </div>
          ) : locked ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-8 sm:p-10 text-center my-auto">
              <div className="w-12 h-12 rounded-full bg-amber-100 text-amber-700 flex items-center justify-center mx-auto mb-4">
                <Lock className="w-5 h-5" />
              </div>
              <h2 className="font-display text-2xl font-bold text-slate-900 mb-2">
                Document verrouillé
              </h2>
              <p className="text-sm sm:text-base text-slate-600 max-w-md mx-auto mb-6 leading-relaxed">
                Votre période d'essai gratuite de 1 jour est terminée. Activez votre abonnement
                DSP DASP à <strong className="font-mono tabular-nums">{SUBSCRIPTION_PRICE_FCFA} FCFA</strong>{' '}
                via Wave (<span className="font-mono tabular-nums">{WAVE_PHONE_DISPLAY}</span>) pour
                lire et télécharger toutes les leçons.
              </p>
              <button
                type="button"
                onClick={onOpenSubscription}
                className="px-6 py-3 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 transition-colors cursor-pointer"
              >
                Payer avec Wave
              </button>
            </div>
          ) : (
            <div className="flex-1">
              {/* ONLYOFFICE-Style Document Body */}
              {content?.body ? (
                <DocumentViewer content={content.body} fontScale={fontScale} />
              ) : (
                documentFiles.length === 0 &&
                imageFiles.length === 0 && (
                  <p className="text-slate-500 text-sm italic">
                    Cette leçon ne contient pas encore de texte rédigé.
                  </p>
                )
              )}

            {/* Attached Images Gallery (uploaded + legacy URLs) */}
            {(imageFiles.length > 0 || legacyImages.length > 0) && (
              <section className="mt-12 pt-8 border-t border-slate-200">
                <h2 className="font-display text-xl font-semibold text-slate-900 mb-5">
                  Illustrations et schémas
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {imageFiles.map((imgRec) => {
                    const src =
                      imgRec.source === 'link' ? imgRec.externalUrl : blobUrls[imgRec.id] || '';
                    return (
                      <figure
                        key={imgRec.id}
                        className="rounded-xl border border-slate-200 overflow-hidden bg-slate-50"
                      >
                        {src ? (
                          <button
                            type="button"
                            onClick={() =>
                              setLightboxImage({ id: imgRec.id, title: imgRec.title, url: src })
                            }
                            className="w-full block cursor-zoom-in"
                          >
                            <img
                              src={src}
                              alt={imgRec.title}
                              referrerPolicy="no-referrer"
                              className="w-full h-56 object-cover bg-slate-100"
                            />
                          </button>
                        ) : (
                          <div className="w-full h-56 flex items-center justify-center text-slate-400 text-xs">
                            <ImageIcon className="w-5 h-5 mr-2" />
                            Chargement…
                          </div>
                        )}
                        <figcaption className="px-4 py-2.5 text-xs text-slate-600 bg-white border-t border-slate-100 flex items-center justify-between gap-2">
                          <span className="truncate">{imgRec.title}</span>
                          {src && (
                            <a
                              href={src}
                              download={imgRec.fileName}
                              className="text-emerald-700 hover:underline shrink-0"
                            >
                              Télécharger
                            </a>
                          )}
                        </figcaption>
                      </figure>
                    );
                  })}

                  {legacyImages.map((img) => (
                    <figure
                      key={img.id}
                      className="rounded-xl border border-slate-200 overflow-hidden bg-slate-50"
                    >
                      <button
                        type="button"
                        onClick={() => setLightboxImage(img)}
                        className="w-full block cursor-zoom-in"
                      >
                        <img
                          src={img.url}
                          alt={img.title || 'Illustration de cours'}
                          referrerPolicy="no-referrer"
                          className="w-full h-56 object-cover bg-slate-100"
                        />
                      </button>
                      {img.title && (
                        <figcaption className="px-4 py-2.5 text-xs text-slate-600 bg-white border-t border-slate-100">
                          {img.title}
                        </figcaption>
                      )}
                    </figure>
                  ))}
                </div>
              </section>
            )}

            {/* Attached Documents & PDFs (uploaded + legacy URLs) */}
            {(documentFiles.length > 0 || legacyPdfs.length > 0) && (
              <section className="mt-12 pt-8 border-t border-slate-200">
                <h2 className="font-display text-xl font-semibold text-slate-900 mb-4">
                  Documents joints
                </h2>

                <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden bg-white mb-5">
                  {documentFiles.map((docRec) => (
                    <div
                      key={docRec.id}
                      className="px-4 py-3.5 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-center shrink-0">
                          {docRec.kind === 'pdf' ? (
                            <FileText className="w-5 h-5 text-red-600" />
                          ) : (
                            <FileIcon className="w-5 h-5 text-sky-700" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-900 truncate">
                            {docRec.title}
                          </p>
                          <p className="text-xs text-slate-500">
                            {docRec.kind === 'pdf' ? 'PDF' : 'Document'}
                            {docRec.sizeBytes > 0 ? ` · ${formatFileSize(docRec.sizeBytes)}` : ''}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {docRec.kind === 'pdf' && (
                          <button
                            type="button"
                            disabled={loadingFileId === docRec.id}
                            onClick={() => void handleOpenUploadedPdf(docRec)}
                            className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                              activePdf?.id === docRec.id
                                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            {loadingFileId === docRec.id ? 'Ouverture…' : 'Lire'}
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={loadingFileId === docRec.id}
                          onClick={() => void handleDownloadFile(docRec)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-medium hover:bg-emerald-700 cursor-pointer"
                        >
                          {docRec.source === 'link' ? (
                            <>
                              Ouvrir
                              <ExternalLink className="w-3.5 h-3.5" />
                            </>
                          ) : (
                            <>
                              Télécharger
                              <Download className="w-3.5 h-3.5" />
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  ))}

                  {legacyPdfs.map((pdf) => (
                    <div
                      key={pdf.id}
                      className="px-4 py-3.5 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-center shrink-0">
                          <FileText className="w-5 h-5 text-red-600" />
                        </div>
                        <p className="text-sm font-medium text-slate-900 truncate">{pdf.title}</p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            setActivePdf({
                              id: pdf.id,
                              title: pdf.title,
                              url: toPdfEmbedUrl(pdf.url),
                              externalUrl: pdf.url,
                            })
                          }
                          className={`px-3 py-1.5 rounded-lg text-xs font-medium border cursor-pointer ${
                            activePdf?.id === pdf.id
                              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                              : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          Lire
                        </button>
                        <a
                          href={pdf.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-medium hover:bg-emerald-700"
                        >
                          Ouvrir
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      </div>
                    </div>
                  ))}
                </div>

                {activePdf && (
                  <div className="rounded-xl border border-slate-200 overflow-hidden bg-slate-50">
                    <div className="px-4 py-3 bg-white border-b border-slate-200 flex items-center justify-between gap-4">
                      <p className="text-sm font-medium text-slate-900 truncate">
                        {activePdf.title}
                      </p>
                      {activePdf.externalUrl && (
                        <a
                          href={activePdf.externalUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 hover:text-emerald-800 whitespace-nowrap shrink-0"
                        >
                          Plein écran
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                    </div>
                    <iframe
                      title={activePdf.title}
                      src={activePdf.url}
                      className="w-full h-[540px] bg-white"
                      loading="lazy"
                    />
                  </div>
                )}
              </section>
            )}

            {/* End of Document Actions */}
            <div className="no-print mt-14 pt-6 border-t border-slate-200 flex flex-wrap items-center justify-between gap-4">
              <button
                type="button"
                onClick={handleClose}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-xl sm:rounded-lg border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50 active:scale-[0.99] transition-all cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                Retour aux leçons
              </button>
            </div>
            </div>
          )}
          {/* Subtle Document Footer */}
          <footer className="mt-10 pt-4 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-400">
            <span>DSP DASP</span>
            <span>{subject?.name || 'Cours'} · Document de révision</span>
          </footer>
        </article>
      </main>

      {/* Lightbox for images */}
      {lightboxImage && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/85 p-4 sm:p-8 flex items-center justify-center"
          onClick={() => setLightboxImage(null)}
          role="dialog"
          aria-modal="true"
        >
          <button
            type="button"
            onClick={() => setLightboxImage(null)}
            aria-label="Fermer l'image"
            className="absolute top-4 right-4 p-2 rounded-full bg-white/15 text-white hover:bg-white/25 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
          <div
            className="max-w-5xl w-full flex flex-col items-center gap-3"
            onClick={(e) => e.stopPropagation()}
          >
            <img
              src={lightboxImage.url}
              alt={lightboxImage.title}
              referrerPolicy="no-referrer"
              className="max-h-[82vh] w-auto rounded-lg object-contain bg-white"
            />
            {lightboxImage.title && (
              <p className="text-sm text-white/90 text-center">{lightboxImage.title}</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
