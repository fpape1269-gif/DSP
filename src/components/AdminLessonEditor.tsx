import { useEffect, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import {
  ArrowLeft,
  BrainCircuit,
  Check,
  Download,
  ExternalLink,
  File as FileIcon,
  FileText,
  Image as ImageIcon,
  Link2,
  Paperclip,
  Plus,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  addLessonExternalLinkFile,
  deleteLessonFile,
  downloadLessonFileBlob,
  fetchLessonContent,
  fetchLessonFiles,
  saveLessonWithContent,
  uploadLessonDocumentFile,
} from '../lib/db';
import type {
  FileKind,
  Lesson,
  LessonFileRecord,
  LessonReferenceQuestion,
  MediaAttachment,
  Subject,
} from '../lib/types';
import {
  formatFileSize,
  isValidSafeHttpUrl,
  LIMITS,
  makeUniqueId,
} from '../lib/validation';
import { RichDocumentEditor } from './RichDocumentEditor';

interface AdminLessonEditorProps {
  lesson: Lesson | null;
  subjects: Subject[];
  defaultSubjectId: string;
  authorId: string;
  focusDocuments?: boolean;
  onSaved: (saved: Lesson) => void;
  onCancel: () => void;
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
}

export function AdminLessonEditor({
  lesson,
  subjects,
  defaultSubjectId,
  authorId,
  focusDocuments = false,
  onSaved,
  onCancel,
  onNotify,
}: AdminLessonEditorProps) {
  const [subjectId, setSubjectId] = useState(
    lesson?.subjectId || defaultSubjectId || subjects[0]?.id || '',
  );
  const [title, setTitle] = useState(lesson?.title || '');
  const [description, setDescription] = useState(lesson?.description || '');
  const [published, setPublished] = useState(lesson?.published ?? true);
  const [order, setOrder] = useState(lesson?.order ?? 1);
  const [estimatedMinutes, setEstimatedMinutes] = useState(lesson?.estimatedMinutes ?? 6);
  const [body, setBody] = useState('');
  const [images, setImages] = useState<MediaAttachment[]>([]);
  const [pdfs, setPdfs] = useState<MediaAttachment[]>([]);
  const [aiQuestions, setAiQuestions] = useState<LessonReferenceQuestion[]>([]);
  const [newAiQuestion, setNewAiQuestion] = useState('');
  const [newAiAnswer, setNewAiAnswer] = useState('');
  const [files, setFiles] = useState<LessonFileRecord[]>([]);

  const [lessonId, setLessonId] = useState<string | undefined>(lesson?.id);
  const [loadingContent, setLoadingContent] = useState(Boolean(lesson));
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [lastSavedSnapshot, setLastSavedSnapshot] = useState('');

  // Unified documents upload / link state
  const [attachMode, setAttachMode] = useState<'upload' | 'link'>('upload');
  const [docTitle, setDocTitle] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [linkKind, setLinkKind] = useState<FileKind>('pdf');
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [busyFileId, setBusyFileId] = useState<string | null>(null);

  const documentsSectionRef = useRef<HTMLDivElement | null>(null);
  const autoSaveTimerRef = useRef<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (!lesson) {
      setLoadingContent(false);
      return undefined;
    }

    setLoadingContent(true);
    Promise.all([fetchLessonContent(lesson.id), fetchLessonFiles(lesson.id)])
      .then(([res, filesRes]) => {
        if (cancelled) return;
        const loadedBody = res.content?.body || '';
        const loadedImages = res.content?.images || [];
        const loadedPdfs = res.content?.pdfs || [];
        const loadedAiQuestions = res.content?.aiQuestions || [];
        setBody(loadedBody);
        setImages(loadedImages);
        setPdfs(loadedPdfs);
        setAiQuestions(loadedAiQuestions);
        setFiles(filesRes.files);
        setLastSavedSnapshot(
          JSON.stringify({
            subjectId: lesson.subjectId,
            title: lesson.title,
            description: lesson.description,
            published: lesson.published,
            order: lesson.order,
            estimatedMinutes: lesson.estimatedMinutes,
            body: loadedBody,
            images: loadedImages,
            pdfs: loadedPdfs,
            aiQuestions: loadedAiQuestions,
          }),
        );
      })
      .finally(() => {
        if (!cancelled) {
          setLoadingContent(false);
          if (focusDocuments) {
            window.setTimeout(() => {
              documentsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }, 80);
          }
        }
      });

    return () => {
      cancelled = true;
    };
  }, [lesson, focusDocuments]);

  const currentSnapshot = JSON.stringify({
    subjectId,
    title: title.trim(),
    description: description.trim(),
    published,
    order,
    estimatedMinutes,
    body,
    images,
    pdfs,
    aiQuestions,
  });

  const saveLessonAndReturnId = async (isAuto: boolean): Promise<string | null> => {
    if (!subjectId || !title.trim()) {
      if (!isAuto) {
        onNotify('Veuillez choisir une matière et saisir un titre de leçon.', 'error');
      }
      return null;
    }

    if (isAuto && (!lessonId || currentSnapshot === lastSavedSnapshot)) {
      return lessonId ?? null;
    }

    setSaveState('saving');
    try {
      const isNew = !lessonId;
      const saved = await saveLessonWithContent({
        id: lessonId,
        isNew,
        authorId,
        subjectId,
        title: title.trim(),
        description: description.trim(),
        published,
        order,
        estimatedMinutes,
        body,
        images,
        pdfs,
        aiQuestions,
      });
      setLessonId(saved.id);
      setLastSavedSnapshot(currentSnapshot);
      setSaveState('saved');
      if (!isAuto) {
        onSaved(saved);
        onNotify(isNew ? 'Leçon créée avec succès.' : 'Modifications enregistrées.', 'success');
      }
      return saved.id;
    } catch {
      setSaveState('error');
      if (!isAuto) {
        onNotify("Impossible d'enregistrer la leçon. Vérifiez vos champs.", 'error');
      }
      return null;
    }
  };

  // Automatic save (debounced 1.5s) for existing lessons only, skipping no-ops
  useEffect(() => {
    if (loadingContent || !lessonId || !title.trim() || !subjectId) return undefined;
    if (currentSnapshot === lastSavedSnapshot) return undefined;

    setSaveState('idle');
    if (autoSaveTimerRef.current) {
      window.clearTimeout(autoSaveTimerRef.current);
    }
    autoSaveTimerRef.current = window.setTimeout(() => {
      void saveLessonAndReturnId(true);
    }, 1500);

    return () => {
      if (autoSaveTimerRef.current) {
        window.clearTimeout(autoSaveTimerRef.current);
      }
    };
  }, [currentSnapshot, lastSavedSnapshot, lessonId, loadingContent]);

  // Ensure lesson exists in Firestore before attaching a document
  const ensureSavedLessonId = async (): Promise<string | null> => {
    if (lessonId) return lessonId;
    if (!subjectId || !title.trim()) {
      onNotify(
        "Saisissez d'abord le titre et la matière de la leçon avant d'ajouter un document.",
        'error',
      );
      return null;
    }
    return saveLessonAndReturnId(false);
  };

  const processUploadFile = async (file: File) => {
    if (file.size > LIMITS.maxUploadBytes) {
      onNotify(
        'Ce fichier dépasse 4 Mo. Compressez-le ou utilisez l’onglet « Lien externe » (ex. Google Drive).',
        'error',
      );
      return;
    }

    const activeLessonId = await ensureSavedLessonId();
    if (!activeLessonId) return;

    setUploadProgress(0);
    try {
      const uploaded = await uploadLessonDocumentFile(
        activeLessonId,
        file,
        docTitle,
        (pct) => setUploadProgress(pct),
      );
      setFiles((prev) => [...prev, uploaded]);
      setDocTitle('');
      onNotify(`Document « ${uploaded.title} » ajouté avec succès.`, 'success');
    } catch (err) {
      const msg =
        err instanceof Error && !err.message.startsWith('{')
          ? err.message
          : "Impossible d'ajouter ce document. Vérifiez sa taille (4 Mo max) et réessayez.";
      onNotify(msg, 'error');
    } finally {
      setUploadProgress(null);
    }
  };

  const handleFileInputChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const selectedFiles = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = '';
    for (const file of selectedFiles) {
      await processUploadFile(file);
    }
  };

  const handleDrop = async (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const dropped = Array.from(e.dataTransfer.files);
    for (const file of dropped) {
      await processUploadFile(file);
    }
  };

  const handleAddExternalLink = async () => {
    if (!isValidSafeHttpUrl(linkUrl)) {
      onNotify('Veuillez saisir un lien valide commençant par https://', 'error');
      return;
    }
    const activeLessonId = await ensureSavedLessonId();
    if (!activeLessonId) return;

    setBusyFileId('new-link');
    try {
      const created = await addLessonExternalLinkFile(activeLessonId, {
        title: docTitle.trim() || 'Document externe',
        url: linkUrl.trim(),
        kind: linkKind,
      });
      setFiles((prev) => [...prev, created]);
      setDocTitle('');
      setLinkUrl('');
      onNotify('Lien de document ajouté.', 'success');
    } catch {
      onNotify("Impossible d'ajouter ce lien.", 'error');
    } finally {
      setBusyFileId(null);
    }
  };

  const handleDeleteFile = async (record: LessonFileRecord) => {
    if (!lessonId) return;
    setBusyFileId(record.id);
    try {
      await deleteLessonFile(lessonId, record);
      setFiles((prev) => prev.filter((f) => f.id !== record.id));
      onNotify('Document supprimé.', 'success');
    } catch {
      onNotify('Impossible de supprimer ce document.', 'error');
    } finally {
      setBusyFileId(null);
    }
  };

  const handleDownloadPreview = async (record: LessonFileRecord) => {
    if (record.source === 'link' && isValidSafeHttpUrl(record.externalUrl)) {
      window.open(record.externalUrl, '_blank', 'noopener,noreferrer');
      return;
    }
    if (!lessonId) return;
    setBusyFileId(record.id);
    try {
      const blob = await downloadLessonFileBlob(lessonId, record);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = record.fileName || record.title;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 4000);
    } catch {
      onNotify('Impossible de télécharger ce document.', 'error');
    } finally {
      setBusyFileId(null);
    }
  };

  const renderKindIcon = (kind: FileKind) => {
    if (kind === 'image') return <ImageIcon className="w-4 h-4 text-emerald-700" />;
    if (kind === 'pdf') return <FileText className="w-4 h-4 text-red-600" />;
    return <FileIcon className="w-4 h-4 text-sky-700" />;
  };

  const handleAddAiQuestion = () => {
    const q = newAiQuestion.trim();
    if (!q) {
      onNotify('Saisissez une question avant de l’ajouter.', 'error');
      return;
    }
    if (aiQuestions.length >= LIMITS.maxAiQuestions) {
      onNotify(`Limite atteinte (${LIMITS.maxAiQuestions} questions maximum par leçon).`, 'error');
      return;
    }
    setAiQuestions((prev) => [
      ...prev,
      {
        id: makeUniqueId('qa'),
        question: q.slice(0, LIMITS.aiQuestionMax),
        answer: newAiAnswer.trim().slice(0, LIMITS.aiAnswerMax),
      },
    ]);
    setNewAiQuestion('');
    setNewAiAnswer('');
  };

  const handleUpdateAiQuestion = (id: string, field: 'question' | 'answer', value: string) => {
    const maxLen = field === 'question' ? LIMITS.aiQuestionMax : LIMITS.aiAnswerMax;
    setAiQuestions((prev) =>
      prev.map((item) => (item.id === id ? { ...item, [field]: value.slice(0, maxLen) } : item)),
    );
  };

  const handleRemoveAiQuestion = (id: string) => {
    setAiQuestions((prev) => prev.filter((item) => item.id !== id));
  };

  return (
    <div className="space-y-6">
      {/* Editor Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-slate-200 dark:border-zinc-800">
        <button
          type="button"
          onClick={onCancel}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 dark:text-zinc-300 hover:text-emerald-700 dark:hover:text-emerald-400 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Retour aux leçons
        </button>

        <div className="flex items-center gap-3">
          <span className="text-xs text-slate-500 dark:text-zinc-400">
            {saveState === 'saving' && 'Enregistrement…'}
            {saveState === 'saved' && (
              <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                <Check className="w-3.5 h-3.5" />
                Enregistré
              </span>
            )}
            {saveState === 'error' && (
              <span className="text-red-600 dark:text-red-400">Erreur d'enregistrement</span>
            )}
            {saveState === 'idle' && lessonId && 'Sauvegarde auto active'}
          </span>

          <button
            type="button"
            onClick={() => void saveLessonAndReturnId(false)}
            disabled={saveState === 'saving'}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 text-white text-sm font-medium hover:bg-emerald-700 disabled:opacity-60 cursor-pointer"
          >
            <Save className="w-4 h-4" />
            Enregistrer
          </button>
        </div>
      </div>

      {loadingContent ? (
        <div className="py-12 text-center text-sm text-slate-500 dark:text-zinc-400">
          Chargement du contenu de la leçon…
        </div>
      ) : (
        <div className="space-y-6">
          {/* Metadata Section */}
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="sm:col-span-2 lg:col-span-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300 mb-1.5">
                Matière *
              </label>
              <select
                value={subjectId}
                onChange={(e) => setSubjectId(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-slate-900 dark:text-zinc-100 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
              >
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300 mb-1.5">
                Durée estimée (min)
              </label>
              <input
                type="number"
                min={1}
                max={600}
                value={estimatedMinutes}
                onChange={(e) => setEstimatedMinutes(Number(e.target.value) || 5)}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-slate-900 dark:text-zinc-100 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300 mb-1.5">
                Ordre d'affichage
              </label>
              <input
                type="number"
                min={0}
                max={10000}
                value={order}
                onChange={(e) => setOrder(Number(e.target.value) || 0)}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-slate-900 dark:text-zinc-100 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
              />
            </div>

            <div className="flex items-end">
              <button
                type="button"
                onClick={() => setPublished((p) => !p)}
                className={`w-full h-10 px-4 rounded-lg border text-sm font-medium transition-colors cursor-pointer ${
                  published
                    ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
                    : 'bg-slate-50 dark:bg-zinc-900 border-slate-300 dark:border-zinc-700 text-slate-600 dark:text-zinc-400'
                }`}
              >
                {published ? 'Publiée (visible élèves)' : 'Brouillon (masquée)'}
              </button>
            </div>
          </div>

          <div className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300 mb-1.5">
                Titre de la leçon *
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={LIMITS.lessonTitleMax}
                placeholder="Ex. La photosynthèse et la nutrition des plantes"
                className="w-full h-12 px-4 rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 font-display text-lg font-semibold text-slate-900 dark:text-zinc-50 placeholder:text-slate-400 dark:placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300 mb-1.5">
                Courte description
              </label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                maxLength={LIMITS.lessonDescMax}
                placeholder="Résumé rapide affiché sur la carte de la leçon…"
                className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
              />
            </div>
          </div>

          {/* ONLYOFFICE-Style Rich Document Editor */}
          <RichDocumentEditor
            key={lesson?.id || 'new-lesson-editor'}
            value={body}
            onChange={(html) => setBody(html)}
          />

          {/* AI Reference Questions Section */}
          <section className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50/40 dark:bg-[#111113] p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-zinc-50 inline-flex items-center gap-2">
                  <BrainCircuit className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                  Questions de référence pour Quiz IA
                </h3>
                <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                  Ajoutez des questions types (et leurs réponses attendues) pour guider et améliorer les quiz générés par l&apos;IA sur cette leçon.
                </p>
              </div>
              <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-zinc-400">
                {aiQuestions.length}/{LIMITS.maxAiQuestions}
              </span>
            </div>

            {/* Add new reference question form */}
            <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-4 space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300 mb-1">
                  Question
                </label>
                <input
                  type="text"
                  value={newAiQuestion}
                  onChange={(e) => setNewAiQuestion(e.target.value)}
                  maxLength={LIMITS.aiQuestionMax}
                  placeholder="Ex. Quel est le rôle principal de la chlorophylle ?"
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300 mb-1">
                  Réponse attendue (optionnelle)
                </label>
                <textarea
                  rows={2}
                  value={newAiAnswer}
                  onChange={(e) => setNewAiAnswer(e.target.value)}
                  maxLength={LIMITS.aiAnswerMax}
                  placeholder="Ex. Capter l’énergie lumineuse nécessaire à la photosynthèse."
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                />
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handleAddAiQuestion}
                  disabled={!newAiQuestion.trim() || aiQuestions.length >= LIMITS.maxAiQuestions}
                  className="inline-flex items-center gap-1.5 h-10 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-sm font-medium cursor-pointer transition-colors"
                >
                  <Plus className="w-4 h-4" />
                  Ajouter la question
                </button>
              </div>
            </div>

            {/* Existing reference questions list */}
            {aiQuestions.length > 0 && (
              <div className="space-y-2.5">
                {aiQuestions.map((item, idx) => (
                  <div
                    key={item.id}
                    className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-3.5 space-y-2.5"
                  >
                    <div className="flex items-start gap-2.5">
                      <span className="text-xs font-mono font-semibold text-emerald-700 dark:text-emerald-400 pt-2.5 shrink-0 tabular-nums">
                        Q{idx + 1}
                      </span>
                      <div className="flex-1 min-w-0 space-y-2">
                        <input
                          type="text"
                          value={item.question}
                          onChange={(e) => handleUpdateAiQuestion(item.id, 'question', e.target.value)}
                          maxLength={LIMITS.aiQuestionMax}
                          aria-label={`Question ${idx + 1}`}
                          className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50/70 dark:bg-zinc-900 text-slate-900 dark:text-zinc-100 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                        />
                        <input
                          type="text"
                          value={item.answer}
                          onChange={(e) => handleUpdateAiQuestion(item.id, 'answer', e.target.value)}
                          maxLength={LIMITS.aiAnswerMax}
                          placeholder="Réponse attendue (optionnelle)…"
                          aria-label={`Réponse attendue ${idx + 1}`}
                          className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50/70 dark:bg-zinc-900 text-slate-700 dark:text-zinc-300 placeholder:text-slate-400 dark:placeholder:text-zinc-500 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveAiQuestion(item.id)}
                        title="Supprimer cette question"
                        aria-label={`Supprimer la question ${idx + 1}`}
                        className="p-2 rounded-lg text-slate-400 dark:text-zinc-500 hover:bg-red-50 dark:hover:bg-red-950/40 hover:text-red-600 dark:hover:text-red-400 cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Unified Documents, PDF & Images Section */}
          <section
            ref={documentsSectionRef}
            className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50/40 dark:bg-[#111113] p-5 sm:p-6 space-y-5"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-zinc-50 inline-flex items-center gap-2">
                  <Paperclip className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                  Documents et fichiers joints
                </h3>
                <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                  Ajoutez directement des PDF, documents Word, Excel, PowerPoint, texte ou images
                  (jusqu'à 4 Mo) ou collez un lien externe.
                </p>
              </div>

              <div className="flex items-center p-1 rounded-lg bg-slate-200/70 dark:bg-zinc-800 w-fit shrink-0">
                <button
                  type="button"
                  onClick={() => setAttachMode('upload')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                    attachMode === 'upload'
                      ? 'bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 shadow-xs'
                      : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100'
                  }`}
                >
                  <Upload className="w-3.5 h-3.5" />
                  Depuis mon appareil
                </button>
                <button
                  type="button"
                  onClick={() => setAttachMode('link')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                    attachMode === 'link'
                      ? 'bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 shadow-xs'
                      : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100'
                  }`}
                >
                  <Link2 className="w-3.5 h-3.5" />
                  Lien externe
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300 mb-1.5">
                Titre affiché (optionnel pour un fichier)
              </label>
              <input
                type="text"
                value={docTitle}
                onChange={(e) => setDocTitle(e.target.value)}
                maxLength={LIMITS.mediaTitleMax}
                placeholder="Ex. Cours complet PDF, Fiche d'exercices, Schéma…"
                className="w-full sm:max-w-md h-10 px-3 rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
              />
            </div>

            {attachMode === 'upload' ? (
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => void handleDrop(e)}
                className={`rounded-xl border-2 border-dashed p-7 text-center transition-colors ${
                  isDragging
                    ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/30'
                    : 'border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 hover:border-emerald-400'
                }`}
              >
                {uploadProgress !== null ? (
                  <div className="max-w-xs mx-auto space-y-2.5">
                    <p className="text-sm font-medium text-slate-900 dark:text-zinc-100">
                      Ajout du document… <span className="font-mono tabular-nums">{uploadProgress}%</span>
                    </p>
                    <div className="h-2 rounded-full bg-slate-100 dark:bg-zinc-800 overflow-hidden">
                      <div
                        className="h-full bg-emerald-600 transition-[width] duration-150"
                        style={{ width: `${uploadProgress}%` }}
                      />
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="w-11 h-11 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 flex items-center justify-center mx-auto mb-3">
                      <Upload className="w-5 h-5" />
                    </div>
                    <p className="text-sm font-medium text-slate-900 dark:text-zinc-100">
                      Glissez vos documents ici ou choisissez un fichier
                    </p>
                    <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1 mb-4">
                      PDF, Word (.doc, .docx), Excel, PowerPoint, Texte, PNG, JPG, WebP · 4 Mo max
                    </p>
                    <label className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-emerald-600 text-white text-sm font-medium hover:bg-emerald-700 transition-colors cursor-pointer">
                      <Plus className="w-4 h-4" />
                      Ajouter un document
                      <input
                        type="file"
                        multiple
                        accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt,application/pdf,image/*"
                        className="hidden"
                        onChange={(e) => void handleFileInputChange(e)}
                      />
                    </label>
                  </>
                )}
              </div>
            ) : (
              <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-4 space-y-3">
                <div className="grid sm:grid-cols-12 gap-3">
                  <div className="sm:col-span-3">
                    <select
                      value={linkKind}
                      onChange={(e) => setLinkKind(e.target.value as FileKind)}
                      className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-slate-900 dark:text-zinc-100 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                    >
                      <option value="pdf">PDF</option>
                      <option value="image">Image</option>
                      <option value="document">Autre document</option>
                    </select>
                  </div>
                  <div className="sm:col-span-6">
                    <input
                      type="url"
                      value={linkUrl}
                      onChange={(e) => setLinkUrl(e.target.value)}
                      maxLength={LIMITS.urlMax}
                      placeholder="https://… (lien Google Drive, PDF ou image)"
                      className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-slate-900 dark:text-zinc-100 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <button
                      type="button"
                      disabled={busyFileId === 'new-link'}
                      onClick={() => void handleAddExternalLink()}
                      className="w-full h-10 inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 dark:bg-emerald-600 text-white text-sm font-medium hover:bg-slate-800 dark:hover:bg-emerald-700 disabled:opacity-60 cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      Ajouter
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Attached Files List */}
            {files.length > 0 && (
              <div className="space-y-2 pt-2">
                <p className="text-xs font-medium text-slate-600 dark:text-zinc-400 tabular-nums">
                  {files.length} {files.length > 1 ? 'documents enregistrés' : 'document enregistré'}
                </p>
                <div className="divide-y divide-slate-200 dark:divide-zinc-800 border border-slate-200 dark:border-zinc-800 rounded-xl bg-white dark:bg-zinc-950 overflow-hidden">
                  {files.map((record) => (
                    <div
                      key={record.id}
                      className="px-4 py-3 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-lg bg-slate-50 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 flex items-center justify-center shrink-0">
                          {renderKindIcon(record.kind)}
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-900 dark:text-zinc-100 truncate">
                            {record.title}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-zinc-400 truncate">
                            {record.source === 'upload'
                              ? `${record.fileName} · ${formatFileSize(record.sizeBytes)}`
                              : `Lien externe · ${record.externalUrl}`}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={busyFileId === record.id}
                          onClick={() => void handleDownloadPreview(record)}
                          title={record.source === 'link' ? 'Ouvrir' : 'Télécharger'}
                          className="p-2 rounded-lg text-slate-500 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-zinc-800 hover:text-emerald-700 dark:hover:text-emerald-400 cursor-pointer"
                        >
                          {record.source === 'link' ? (
                            <ExternalLink className="w-4 h-4" />
                          ) : (
                            <Download className="w-4 h-4" />
                          )}
                        </button>
                        <button
                          type="button"
                          disabled={busyFileId === record.id}
                          onClick={() => void handleDeleteFile(record)}
                          title="Supprimer ce document"
                          className="p-2 rounded-lg text-slate-400 dark:text-zinc-500 hover:bg-red-50 dark:hover:bg-red-950/40 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Legacy URL Attachments (if present on older lessons) */}
            {(images.length > 0 || pdfs.length > 0) && (
              <div className="pt-3 border-t border-slate-200 dark:border-zinc-800 space-y-2">
                <p className="text-xs text-slate-500 dark:text-zinc-400">Anciens liens intégrés :</p>
                {images.map((img) => (
                  <div
                    key={img.id}
                    className="flex items-center justify-between gap-3 px-3 py-2 rounded-lg bg-white dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 text-xs"
                  >
                    <span className="truncate text-slate-700 dark:text-zinc-300">Image : {img.title}</span>
                    <button
                      type="button"
                      onClick={() => setImages((prev) => prev.filter((i) => i.id !== img.id))}
                      className="text-slate-400 hover:text-red-600 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
                {pdfs.map((pdf) => (
                  <div
                    key={pdf.id}
                    className="flex items-center justify-between gap-3 px-3 py-2 rounded-lg bg-white dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 text-xs"
                  >
                    <span className="truncate text-slate-700 dark:text-zinc-300">PDF : {pdf.title}</span>
                    <button
                      type="button"
                      onClick={() => setPdfs((prev) => prev.filter((p) => p.id !== pdf.id))}
                      className="text-slate-400 hover:text-red-600 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
