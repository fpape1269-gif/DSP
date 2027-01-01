import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Check,
  Edit3,
  Eye,
  EyeOff,
  Paperclip,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { formatDateFr, formatDateTimeFr } from '../lib/access';
import {
  PLAN_DURATION_DAYS,
  SUBJECT_COLOR_PALETTE,
  SUBJECT_ICON_OPTIONS,
} from '../lib/constants';
import {
  adminUpdateUserSubscription,
  approvePaymentAtomic,
  listAllUsers,
  rejectPayment,
  removeLesson,
  removeSubject,
  saveSubject,
  seedDefaultSubjects,
  seedSampleLessons,
  toggleLessonPublished,
} from '../lib/db';
import type { Lesson, PaymentRecord, Subject, UserProfile } from '../lib/types';
import { LIMITS } from '../lib/validation';
import { AdminLessonEditor } from './AdminLessonEditor';
import { SubjectIcon } from './SubjectIcon';

interface AdminDashboardViewProps {
  adminUid: string;
  subjects: Subject[];
  lessons: Lesson[];
  payments: PaymentRecord[];
  onRefreshData: () => Promise<void>;
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
}

type AdminTab = 'lessons' | 'subjects' | 'payments' | 'students';

export function AdminDashboardView({
  adminUid,
  subjects,
  lessons,
  payments,
  onRefreshData,
  onNotify,
}: AdminDashboardViewProps) {
  const [tab, setTab] = useState<AdminTab>('lessons');
  const [filterSubjectId, setFilterSubjectId] = useState<string>('all');
  const [paymentSearch, setPaymentSearch] = useState('');
  const [paymentStatusFilter, setPaymentStatusFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('all');
  const [editingLesson, setEditingLesson] = useState<Lesson | null | undefined>(undefined);
  const [focusDocsOnEdit, setFocusDocsOnEdit] = useState(false);
  const [students, setStudents] = useState<UserProfile[]>([]);
  const [loadingStudents, setLoadingStudents] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<{
    type: 'lesson' | 'subject';
    id: string;
    label: string;
  } | null>(null);

  // Subject form state
  const [subjectModal, setSubjectModal] = useState<Subject | 'new' | null>(null);
  const [subCode, setSubCode] = useState('');
  const [subCodeTouched, setSubCodeTouched] = useState(false);
  const [subName, setSubName] = useState('');
  const [subDesc, setSubDesc] = useState('');
  const [subColor, setSubColor] = useState(SUBJECT_COLOR_PALETTE[0].value);
  const [subIcon, setSubIcon] = useState('leaf');
  const [subOrder, setSubOrder] = useState(subjects.length + 1);
  const [subjectError, setSubjectError] = useState<string | null>(null);

  const pendingPaymentsCount = useMemo(
    () => payments.filter((p) => p.status === 'pending').length,
    [payments],
  );

  const subjectById = useMemo(() => {
    const map: Record<string, Subject> = {};
    for (const s of subjects) map[s.id] = s;
    return map;
  }, [subjects]);

  const filteredLessons = useMemo(() => {
    if (filterSubjectId === 'all') return lessons;
    return lessons.filter((l) => l.subjectId === filterSubjectId);
  }, [lessons, filterSubjectId]);

  const filteredPayments = useMemo(() => {
    const q = paymentSearch.trim().toLowerCase();
    return payments.filter((p) => {
      if (paymentStatusFilter !== 'all' && p.status !== paymentStatusFilter) return false;
      if (!q) return true;
      const haystack = [
        p.userName,
        p.userEmail,
        p.senderPhone,
        p.waveReference,
        p.note,
      ]
        .join(' ')
        .toLowerCase();
      const phoneDigits = p.senderPhone.replace(/\D/g, '');
      const qDigits = q.replace(/\D/g, '');
      return haystack.includes(q) || (qDigits.length >= 3 && phoneDigits.includes(qDigits));
    });
  }, [payments, paymentSearch, paymentStatusFilter]);

  useEffect(() => {
    if (tab !== 'students') return;
    setLoadingStudents(true);
    listAllUsers()
      .then((list) => setStudents(list))
      .catch(() => onNotify('Impossible de charger la liste des élèves.', 'error'))
      .finally(() => setLoadingStudents(false));
  }, [tab, onNotify]);

  const openSubjectModal = (target: Subject | 'new') => {
    setSubjectError(null);
    if (target === 'new') {
      setSubCode('');
      setSubCodeTouched(false);
      setSubName('');
      setSubDesc('');
      setSubColor(SUBJECT_COLOR_PALETTE[subjects.length % SUBJECT_COLOR_PALETTE.length].value);
      setSubIcon('book');
      setSubOrder(subjects.length + 1);
    } else {
      setSubCode(target.code);
      setSubCodeTouched(true);
      setSubName(target.name);
      setSubDesc(target.description);
      setSubColor(target.color);
      setSubIcon(target.icon);
      setSubOrder(target.order);
    }
    setSubjectModal(target);
  };

  const handleSubjectNameChange = (value: string) => {
    setSubName(value);
    if (subjectModal === 'new' && !subCodeTouched) {
      const autoCode = value
        .trim()
        .toUpperCase()
        .slice(0, LIMITS.subjectCodeMax);
      setSubCode(autoCode);
    }
  };

  const handleSaveSubject = async (e: FormEvent) => {
    e.preventDefault();
    setSubjectError(null);
    const finalName = subName.trim();
    const finalCode = (subCode.trim() || finalName).slice(0, LIMITS.subjectCodeMax);
    if (!finalName || !finalCode) {
      setSubjectError('Veuillez saisir le nom de la matière.');
      return;
    }
    setBusyId('subject-form');
    try {
      await saveSubject(
        {
          id: subjectModal === 'new' ? finalCode : subjectModal?.id,
          code: finalCode,
          name: finalName,
          description: subDesc,
          color: subColor,
          icon: subIcon,
          order: subOrder,
        },
        subjectModal === 'new',
      );
      await onRefreshData();
      setSubjectModal(null);
      setSubjectError(null);
      onNotify(
        subjectModal === 'new'
          ? `Matière « ${finalName} » ajoutée.`
          : `Matière « ${finalName} » mise à jour.`,
        'success',
      );
    } catch (err) {
      const msg =
        err instanceof Error && !err.message.startsWith('{')
          ? err.message
          : "Erreur lors de l'enregistrement de la matière. Vérifiez vos droits d'administrateur.";
      setSubjectError(msg);
      onNotify(msg, 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDelete) return;
    setBusyId(confirmDelete.id);
    try {
      if (confirmDelete.type === 'lesson') {
        await removeLesson(confirmDelete.id);
        onNotify('Leçon supprimée.', 'success');
      } else {
        await removeSubject(confirmDelete.id);
        onNotify('Matière supprimée.', 'success');
      }
      setConfirmDelete(null);
      await onRefreshData();
    } catch {
      onNotify('Suppression impossible.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleTogglePublished = async (lesson: Lesson) => {
    setBusyId(lesson.id);
    try {
      await toggleLessonPublished(lesson.id, !lesson.published);
      await onRefreshData();
      onNotify(lesson.published ? 'Leçon passée en brouillon.' : 'Leçon publiée.', 'success');
    } catch {
      onNotify('Erreur lors du changement de statut.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleApprovePayment = async (payment: PaymentRecord) => {
    setBusyId(payment.id);
    try {
      await approvePaymentAtomic(payment, adminUid, 'Paiement Wave vérifié');
      await onRefreshData();
      onNotify(`Paiement validé : +${payment.planDays} jours pour ${payment.userName}.`, 'success');
    } catch {
      onNotify('Impossible de valider ce paiement.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleRejectPayment = async (payment: PaymentRecord) => {
    setBusyId(payment.id);
    try {
      await rejectPayment(payment, adminUid, 'Paiement non confirmé');
      await onRefreshData();
      onNotify('Paiement refusé.', 'success');
    } catch {
      onNotify('Erreur lors du refus.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleManualSubscription = async (
    student: UserProfile,
    action: 'extend' | 'expire',
  ) => {
    setBusyId(student.uid);
    try {
      if (action === 'extend') {
        await adminUpdateUserSubscription(
          student.uid,
          'active',
          PLAN_DURATION_DAYS,
          student.subscriptionExpiresAt,
        );
        onNotify(`+30 jours accordés à ${student.displayName}.`, 'success');
      } else {
        await adminUpdateUserSubscription(student.uid, 'expired', 0, null);
        onNotify(`Abonnement expiré pour ${student.displayName}.`, 'success');
      }
      const list = await listAllUsers();
      setStudents(list);
    } catch {
      onNotify('Impossible de mettre à jour cet abonnement.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleSeedSubjects = async () => {
    setBusyId('seed-subjects');
    try {
      await seedDefaultSubjects();
      await onRefreshData();
      onNotify('Les 6 matières principales ont été créées.', 'success');
    } catch {
      onNotify("Impossible d'initialiser les matières.", 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleSeedSampleLessons = async () => {
    setBusyId('seed-lessons');
    try {
      await seedSampleLessons(adminUid);
      await onRefreshData();
      onNotify('Les leçons de démarrage ont été ajoutées.', 'success');
    } catch {
      onNotify("Impossible d'ajouter les leçons d'exemple.", 'error');
    } finally {
      setBusyId(null);
    }
  };

  if (editingLesson !== undefined) {
    return (
      <div className="max-w-5xl mx-auto px-5 sm:px-8 py-8 pb-24 md:pb-16">
        <AdminLessonEditor
          lesson={editingLesson}
          subjects={subjects}
          defaultSubjectId={filterSubjectId !== 'all' ? filterSubjectId : subjects[0]?.id || ''}
          authorId={adminUid}
          focusDocuments={focusDocsOnEdit}
          onSaved={async () => {
            await onRefreshData();
          }}
          onCancel={() => {
            setEditingLesson(undefined);
            setFocusDocsOnEdit(false);
            void onRefreshData();
          }}
          onNotify={onNotify}
        />
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-8 py-6 sm:py-10 pb-[calc(5.5rem+env(safe-area-inset-bottom,0px))] md:pb-16">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 sm:pb-6 border-b border-slate-200 dark:border-zinc-800 mb-6 sm:mb-7">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-zinc-50 tracking-tight">
            Espace administrateur
          </h1>
          <p className="text-sm text-slate-600 dark:text-zinc-400 mt-1">
            Gérez vos matières, leçons, publications et validations manuelles de paiements Wave.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => openSubjectModal('new')}
            className={`inline-flex items-center justify-center gap-1.5 min-h-[42px] sm:min-h-[38px] px-4 py-2 rounded-xl sm:rounded-lg text-sm font-medium active:scale-[0.98] transition-all cursor-pointer whitespace-nowrap ${
              tab === 'subjects'
                ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                : 'border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-950/70'
            }`}
          >
            <Plus className="w-4 h-4" />
            Nouvelle matière
          </button>
          {subjects.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setFocusDocsOnEdit(false);
                setEditingLesson(null);
              }}
              className={`inline-flex items-center justify-center gap-1.5 min-h-[42px] sm:min-h-[38px] px-4 py-2 rounded-xl sm:rounded-lg text-sm font-medium active:scale-[0.98] transition-all cursor-pointer whitespace-nowrap ${
                tab === 'subjects'
                  ? 'border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-slate-700 dark:text-zinc-200 hover:bg-slate-50 dark:hover:bg-zinc-800'
                  : 'bg-emerald-600 text-white hover:bg-emerald-700'
              }`}
            >
              <Plus className="w-4 h-4" />
              Nouvelle leçon
            </button>
          )}
        </div>
      </div>

      {/* Quick Starter Setup Callout if Catalog Empty */}
      {(subjects.length === 0 || lessons.length === 0) && (
        <div className="mb-7 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/50 dark:bg-emerald-950/35 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <p className="font-display text-sm font-semibold text-slate-900 dark:text-zinc-100">
              Démarrage rapide DSP DASP
            </p>
            <p className="text-xs text-slate-600 dark:text-zinc-400 mt-0.5">
              Initialisez en un clic les 6 matières (SVT, GH, EC COM, GO, MATHS, MUSIQUE) et des
              fiches de cours d'exemple modifiables.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {subjects.length === 0 && (
              <button
                type="button"
                disabled={busyId === 'seed-subjects'}
                onClick={handleSeedSubjects}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-medium hover:bg-emerald-700 disabled:opacity-60 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                {busyId === 'seed-subjects' ? 'Création…' : 'Initialiser les 6 matières'}
              </button>
            )}
            {subjects.length > 0 && lessons.length === 0 && (
              <button
                type="button"
                disabled={busyId === 'seed-lessons'}
                onClick={handleSeedSampleLessons}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-white dark:bg-zinc-900 border border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 text-xs font-medium hover:bg-emerald-50 dark:hover:bg-emerald-950 disabled:opacity-60 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                {busyId === 'seed-lessons' ? 'Ajout…' : 'Ajouter des leçons d’exemple'}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Segmented Tabs */}
      <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-zinc-900 border border-transparent dark:border-zinc-800 w-fit mb-7 overflow-x-auto max-w-full">
        {(
          [
            { id: 'lessons', label: `Leçons (${lessons.length})` },
            { id: 'subjects', label: `Matières (${subjects.length})` },
            {
              id: 'payments',
              label:
                pendingPaymentsCount > 0
                  ? `Paiements (${pendingPaymentsCount} en attente)`
                  : `Paiements (${payments.length})`,
            },
            { id: 'students', label: 'Élèves' },
          ] as { id: AdminTab; label: string }[]
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              tab === item.id
                ? 'bg-white dark:bg-zinc-800 text-slate-900 dark:text-zinc-50 shadow-xs'
                : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-200'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* TAB 1: LESSONS */}
      {tab === 'lessons' && (
        <div className="space-y-4">
          {subjects.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setFilterSubjectId('all')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium border cursor-pointer ${
                  filterSubjectId === 'all'
                    ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-700 text-emerald-800 dark:text-emerald-300'
                    : 'bg-white dark:bg-zinc-900 border-slate-200 dark:border-zinc-800 text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100'
                }`}
              >
                Toutes
              </button>
              {subjects.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setFilterSubjectId(s.id)}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium border cursor-pointer ${
                    filterSubjectId === s.id
                      ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-700 text-emerald-800 dark:text-emerald-300'
                      : 'bg-white dark:bg-zinc-900 border-slate-200 dark:border-zinc-800 text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100'
                  }`}
                >
                  {s.name}
                </button>
              ))}
            </div>
          )}

          {filteredLessons.length === 0 ? (
            <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50/40 dark:bg-zinc-900/50 p-10 text-center text-sm text-slate-500 dark:text-zinc-400">
              Aucune leçon dans cette sélection.
            </div>
          ) : (
            <div className="border border-slate-200 dark:border-zinc-800 rounded-xl overflow-x-auto bg-white dark:bg-[#111113]">
              <table className="w-full text-sm text-left min-w-[680px]">
                <thead className="border-b border-slate-200 dark:border-zinc-800 bg-slate-50/70 dark:bg-zinc-900 text-xs font-medium text-slate-600 dark:text-zinc-400">
                  <tr>
                    <th className="px-5 py-3">Leçon</th>
                    <th className="px-5 py-3">Matière</th>
                    <th className="px-5 py-3">Contenu</th>
                    <th className="px-5 py-3">Statut</th>
                    <th className="px-5 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-zinc-800">
                  {filteredLessons.map((lesson) => {
                    const media: string[] = [];
                    if (lesson.hasImages) media.push('Images');
                    if (lesson.hasPdf) media.push('Documents');
                    return (
                      <tr key={lesson.id}>
                        <td className="px-5 py-3.5 max-w-xs">
                          <p className="font-medium text-slate-900 dark:text-zinc-100 truncate">{lesson.title}</p>
                          <p className="text-xs text-slate-500 dark:text-zinc-400 truncate mt-0.5">
                            {lesson.description || '—'}
                          </p>
                        </td>
                        <td className="px-5 py-3.5 text-slate-700 dark:text-zinc-300 whitespace-nowrap">
                          {subjectById[lesson.subjectId]?.name || lesson.subjectId}
                        </td>
                        <td className="px-5 py-3.5 text-xs text-slate-500 dark:text-zinc-400 whitespace-nowrap">
                          {media.length > 0 ? media.join(' · ') : 'Texte'} ·{' '}
                          <span className="tabular-nums">{lesson.estimatedMinutes} min</span>
                        </td>
                        <td className="px-5 py-3.5 whitespace-nowrap">
                          {lesson.published ? (
                            <span className="text-emerald-700 dark:text-emerald-400 font-medium text-xs">Publiée</span>
                          ) : (
                            <span className="text-slate-500 dark:text-zinc-400 text-xs">Brouillon</span>
                          )}
                        </td>
                        <td className="px-5 py-3.5 whitespace-nowrap">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              disabled={busyId === lesson.id}
                              onClick={() => void handleTogglePublished(lesson)}
                              title={lesson.published ? 'Dépublier' : 'Publier'}
                              className="p-1.5 rounded-lg text-slate-500 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-zinc-800 hover:text-slate-900 dark:hover:text-zinc-100 cursor-pointer"
                            >
                              {lesson.published ? (
                                <EyeOff className="w-4 h-4" />
                              ) : (
                                <Eye className="w-4 h-4" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setFocusDocsOnEdit(true);
                                setEditingLesson(lesson);
                              }}
                              title="Ajouter un document"
                              className="p-1.5 rounded-lg text-slate-500 dark:text-zinc-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 hover:text-emerald-700 dark:hover:text-emerald-400 cursor-pointer"
                            >
                              <Paperclip className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setFocusDocsOnEdit(false);
                                setEditingLesson(lesson);
                              }}
                              title="Modifier"
                              className="p-1.5 rounded-lg text-slate-500 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-zinc-800 hover:text-emerald-700 dark:hover:text-emerald-400 cursor-pointer"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setConfirmDelete({
                                  type: 'lesson',
                                  id: lesson.id,
                                  label: lesson.title,
                                })
                              }
                              title="Supprimer"
                              className="p-1.5 rounded-lg text-slate-400 dark:text-zinc-500 hover:bg-red-50 dark:hover:bg-red-950/40 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: SUBJECTS */}
      {tab === 'subjects' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 sm:gap-4">
          <button
            type="button"
            onClick={() => openSubjectModal('new')}
            className="min-h-[140px] rounded-2xl sm:rounded-xl border-2 border-dashed border-emerald-300 dark:border-emerald-800 bg-emerald-50/40 dark:bg-emerald-950/25 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 hover:border-emerald-400 active:scale-[0.99] p-5 flex flex-col items-center justify-center gap-2 text-emerald-800 dark:text-emerald-300 transition-all cursor-pointer"
          >
            <span className="w-10 h-10 rounded-full bg-emerald-100 dark:bg-emerald-950 flex items-center justify-center">
              <Plus className="w-5 h-5" />
            </span>
            <span className="font-display text-sm font-semibold">Ajouter une matière</span>
            <span className="text-xs text-emerald-700/80 dark:text-emerald-400/80">
              Nom, code, couleur et icône
            </span>
          </button>
          {subjects.map((subject) => (
            <div
              key={subject.id}
              className="rounded-2xl sm:rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#111113] p-5 flex flex-col gap-3"
            >
              <div className="flex items-start justify-between gap-3">
                <SubjectIcon icon={subject.icon} color={subject.color} size="md" />
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => openSubjectModal(subject)}
                    aria-label="Modifier la matière"
                    className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-400 dark:text-zinc-500 hover:bg-slate-100 dark:hover:bg-zinc-800 hover:text-slate-900 dark:hover:text-zinc-100 cursor-pointer"
                  >
                    <Edit3 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setConfirmDelete({
                        type: 'subject',
                        id: subject.id,
                        label: subject.name,
                      })
                    }
                    aria-label="Supprimer la matière"
                    className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-400 dark:text-zinc-500 hover:bg-red-50 dark:hover:bg-red-950/40 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <div>
                <h3 className="font-display text-lg font-bold text-slate-900 dark:text-zinc-50">{subject.name}</h3>
                <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5 tabular-nums">
                  Code : {subject.code} · Ordre : {subject.order}
                </p>
                <p className="text-sm text-slate-600 dark:text-zinc-400 mt-2 line-clamp-2">{subject.description}</p>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* TAB 3: WAVE PAYMENTS */}
      {tab === 'payments' && (
        <div className="space-y-4">
          {payments.length === 0 ? (
            <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50/40 dark:bg-zinc-900/50 p-10 text-center text-sm text-slate-500 dark:text-zinc-400">
              Aucune déclaration de paiement Wave reçue.
            </div>
          ) : (
            <>
              {/* Search Bar & Status Filter */}
              <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                <div className="relative flex-1 min-w-0">
                  <Search className="w-4 h-4 text-slate-400 dark:text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={paymentSearch}
                    onChange={(e) => setPaymentSearch(e.target.value)}
                    placeholder="Rechercher par nom, e-mail, téléphone Wave ou référence…"
                    aria-label="Rechercher un paiement"
                    className="w-full h-11 pl-10 pr-20 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-sm text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                  />
                  {paymentSearch && (
                    <button
                      type="button"
                      onClick={() => setPaymentSearch('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 px-2 py-1 text-xs font-medium text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100 cursor-pointer"
                    >
                      Effacer
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 sm:pb-0">
                  {(
                    [
                      { id: 'all', label: 'Tous' },
                      { id: 'pending', label: 'En attente' },
                      { id: 'approved', label: 'Validés' },
                      { id: 'rejected', label: 'Refusés' },
                    ] as const
                  ).map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => setPaymentStatusFilter(st.id)}
                      className={`h-9 px-3 rounded-lg text-xs font-medium border whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                        paymentStatusFilter === st.id
                          ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-300'
                          : 'bg-white dark:bg-zinc-900 border-slate-200 dark:border-zinc-800 text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100'
                      }`}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>
              </div>

              {filteredPayments.length === 0 ? (
                <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50/40 dark:bg-zinc-900/50 p-10 text-center text-sm text-slate-500 dark:text-zinc-400">
                  {paymentSearch.trim()
                    ? `Aucun paiement ne correspond à « ${paymentSearch.trim()} ».`
                    : 'Aucun paiement dans ce statut.'}
                </div>
              ) : (
                <div className="border border-slate-200 dark:border-zinc-800 rounded-xl overflow-x-auto bg-white dark:bg-[#111113]">
                  <table className="w-full text-sm text-left min-w-[780px]">
                    <thead className="border-b border-slate-200 dark:border-zinc-800 bg-slate-50/70 dark:bg-zinc-900 text-xs font-medium text-slate-600 dark:text-zinc-400">
                      <tr>
                        <th className="px-5 py-3">Élève</th>
                        <th className="px-5 py-3">Numéro Wave / Réf.</th>
                        <th className="px-5 py-3">Date</th>
                        <th className="px-5 py-3">Montant</th>
                        <th className="px-5 py-3">Statut</th>
                        <th className="px-5 py-3 text-right">Validation</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-zinc-800">
                      {filteredPayments.map((p) => (
                        <tr key={p.id}>
                          <td className="px-5 py-3.5">
                            <p className="font-medium text-slate-900 dark:text-zinc-100">{p.userName}</p>
                            <p className="text-xs text-slate-500 dark:text-zinc-400">{p.userEmail}</p>
                          </td>
                          <td className="px-5 py-3.5">
                            <p className="font-mono tabular-nums text-slate-900 dark:text-zinc-100">{p.senderPhone}</p>
                            <p className="text-xs text-slate-500 dark:text-zinc-400 font-mono">
                              {p.waveReference || 'Sans réf.'}
                              {p.note ? ` · ${p.note}` : ''}
                            </p>
                          </td>
                          <td className="px-5 py-3.5 text-xs text-slate-600 dark:text-zinc-400 tabular-nums whitespace-nowrap">
                            {formatDateTimeFr(p.createdAt?.toMillis() ?? null)}
                          </td>
                          <td className="px-5 py-3.5 font-mono tabular-nums font-medium text-slate-900 dark:text-zinc-100 whitespace-nowrap">
                            {p.amount} {p.currency}
                          </td>
                          <td className="px-5 py-3.5 whitespace-nowrap">
                            {p.status === 'approved' ? (
                              <span className="text-emerald-700 dark:text-emerald-400 font-medium text-xs">Validé</span>
                            ) : p.status === 'rejected' ? (
                              <span className="text-red-600 dark:text-red-400 font-medium text-xs">Refusé</span>
                            ) : (
                              <span className="text-amber-700 dark:text-amber-400 font-medium text-xs">En attente</span>
                            )}
                          </td>
                          <td className="px-5 py-3.5 whitespace-nowrap">
                            {p.status === 'pending' ? (
                              <div className="flex items-center justify-end gap-2">
                                <button
                                  type="button"
                                  disabled={busyId === p.id}
                                  onClick={() => void handleApprovePayment(p)}
                                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-medium hover:bg-emerald-700 disabled:opacity-60 cursor-pointer"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                  Valider (+30j)
                                </button>
                                <button
                                  type="button"
                                  disabled={busyId === p.id}
                                  onClick={() => void handleRejectPayment(p)}
                                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-zinc-700 text-slate-700 dark:text-zinc-300 text-xs font-medium hover:bg-red-50 dark:hover:bg-red-950/40 hover:text-red-700 dark:hover:text-red-300 hover:border-red-200 dark:hover:border-red-900 disabled:opacity-60 cursor-pointer"
                                >
                                  <X className="w-3.5 h-3.5" />
                                  Refuser
                                </button>
                              </div>
                            ) : (
                              <p className="text-xs text-slate-400 dark:text-zinc-500 text-right tabular-nums">
                                {formatDateTimeFr(p.reviewedAt?.toMillis() ?? null)}
                              </p>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* TAB 4: STUDENTS */}
      {tab === 'students' && (
        <div>
          {loadingStudents ? (
            <p className="text-sm text-slate-500 dark:text-zinc-400 py-8 text-center">Chargement des comptes…</p>
          ) : students.length === 0 ? (
            <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50/40 dark:bg-zinc-900/50 p-10 text-center text-sm text-slate-500 dark:text-zinc-400">
              Aucun compte élève enregistré.
            </div>
          ) : (
            <div className="border border-slate-200 dark:border-zinc-800 rounded-xl overflow-x-auto bg-white dark:bg-[#111113]">
              <table className="w-full text-sm text-left min-w-[700px]">
                <thead className="border-b border-slate-200 dark:border-zinc-800 bg-slate-50/70 dark:bg-zinc-900 text-xs font-medium text-slate-600 dark:text-zinc-400">
                  <tr>
                    <th className="px-5 py-3">Élève</th>
                    <th className="px-5 py-3">Statut</th>
                    <th className="px-5 py-3">Expiration</th>
                    <th className="px-5 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-zinc-800">
                  {students.map((student) => {
                    const expMs = student.subscriptionExpiresAt?.toMillis() ?? null;
                    const isSubActive =
                      student.subscriptionStatus === 'active' && expMs !== null && expMs > Date.now();
                    return (
                      <tr key={student.uid}>
                        <td className="px-5 py-3.5">
                          <p className="font-medium text-slate-900 dark:text-zinc-100">{student.displayName}</p>
                          <p className="text-xs text-slate-500 dark:text-zinc-400">{student.email}</p>
                        </td>
                        <td className="px-5 py-3.5 whitespace-nowrap">
                          {isSubActive ? (
                            <span className="text-emerald-700 dark:text-emerald-400 text-xs font-medium">
                              Abonné actif
                            </span>
                          ) : student.subscriptionStatus === 'trial' ? (
                            <span className="text-slate-700 dark:text-zinc-300 text-xs">Essai 24h</span>
                          ) : (
                            <span className="text-amber-700 dark:text-amber-400 text-xs font-medium">Expiré</span>
                          )}
                        </td>
                        <td className="px-5 py-3.5 text-xs text-slate-600 dark:text-zinc-400 tabular-nums whitespace-nowrap">
                          {expMs ? formatDateFr(expMs) : '—'}
                        </td>
                        <td className="px-5 py-3.5 whitespace-nowrap">
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              disabled={busyId === student.uid}
                              onClick={() => void handleManualSubscription(student, 'extend')}
                              className="px-3 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 text-xs font-medium hover:bg-emerald-100 dark:hover:bg-emerald-950/80 cursor-pointer"
                            >
                              +30 jours
                            </button>
                            {isSubActive && (
                              <button
                                type="button"
                                disabled={busyId === student.uid}
                                onClick={() => void handleManualSubscription(student, 'expire')}
                                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-zinc-700 text-slate-600 dark:text-zinc-300 text-xs font-medium hover:bg-red-50 dark:hover:bg-red-950/40 hover:text-red-700 dark:hover:text-red-300 cursor-pointer"
                              >
                                Suspendre
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Subject Create/Edit Bottom Sheet (Mobile) / Modal (Desktop) */}
      {subjectModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[2px] p-0 sm:p-4 flex items-end sm:items-center justify-center"
          onClick={() => setSubjectModal(null)}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="w-full max-w-md rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#111113] border-t sm:border border-slate-200 dark:border-zinc-800 p-5 sm:p-6 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] sm:pb-6 max-h-[92vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div
              aria-hidden="true"
              className="sm:hidden w-10 h-1 rounded-full bg-slate-300 dark:bg-zinc-700 mx-auto mb-4"
            />
            <div className="flex items-center justify-between mb-5">
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-zinc-50">
                {subjectModal === 'new' ? 'Nouvelle matière' : 'Modifier la matière'}
              </h2>
              <button
                type="button"
                onClick={() => setSubjectModal(null)}
                aria-label="Fermer"
                className="min-h-[40px] min-w-[40px] -mr-2 flex items-center justify-center rounded-lg text-slate-400 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {subjectError && (
              <div
                role="alert"
                className="mb-4 rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300"
              >
                {subjectError}
              </div>
            )}

            <form onSubmit={handleSaveSubject} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300 mb-1">
                  Nom de la matière *
                </label>
                <input
                  type="text"
                  required
                  value={subName}
                  onChange={(e) => handleSubjectNameChange(e.target.value)}
                  maxLength={LIMITS.subjectNameMax}
                  placeholder="Ex. Physique-Chimie, Anglais, SVT…"
                  className="w-full h-11 sm:h-10 px-3 rounded-xl sm:rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-slate-900 dark:text-zinc-100 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300 mb-1">
                    Code court *
                  </label>
                  <input
                    type="text"
                    required
                    value={subCode}
                    onChange={(e) => {
                      setSubCodeTouched(true);
                      setSubCode(e.target.value);
                    }}
                    maxLength={LIMITS.subjectCodeMax}
                    placeholder="Ex. PC"
                    className="w-full h-11 sm:h-10 px-3 rounded-xl sm:rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-slate-900 dark:text-zinc-100 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300 mb-1">
                    Ordre
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={1000}
                    value={subOrder}
                    onChange={(e) => setSubOrder(Number(e.target.value) || 0)}
                    className="w-full h-11 sm:h-10 px-3 rounded-xl sm:rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-slate-900 dark:text-zinc-100 text-base sm:text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300 mb-1">
                  Description
                </label>
                <textarea
                  rows={2}
                  value={subDesc}
                  onChange={(e) => setSubDesc(e.target.value)}
                  maxLength={LIMITS.subjectDescMax}
                  placeholder="Courte présentation de la matière…"
                  className="w-full px-3 py-2 rounded-xl sm:rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-slate-900 dark:text-zinc-100 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500 resize-none"
                />
              </div>
              <div className="space-y-3 sm:space-y-0 sm:grid sm:grid-cols-2 sm:gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300 mb-1.5">
                    Couleur
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {SUBJECT_COLOR_PALETTE.map((c) => (
                      <button
                        key={c.value}
                        type="button"
                        title={c.label}
                        onClick={() => setSubColor(c.value)}
                        className={`w-8 h-8 sm:w-6 sm:h-6 rounded-full cursor-pointer transition-transform ${
                          subColor === c.value ? 'ring-2 ring-offset-2 ring-slate-900 dark:ring-zinc-100 dark:ring-offset-zinc-900 scale-105' : ''
                        }`}
                        style={{ backgroundColor: c.value }}
                      />
                    ))}
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300 mb-1.5">
                    Icône
                  </label>
                  <select
                    value={subIcon}
                    onChange={(e) => setSubIcon(e.target.value)}
                    className="w-full h-11 sm:h-10 px-3 rounded-xl sm:rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-slate-900 dark:text-zinc-100 text-base sm:text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                  >
                    {SUBJECT_ICON_OPTIONS.map((ic) => (
                      <option key={ic.id} value={ic.id}>
                        {ic.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSubjectModal(null)}
                  className="w-full sm:w-auto min-h-[44px] sm:min-h-0 px-4 py-2 rounded-xl sm:rounded-lg border border-slate-200 dark:border-zinc-700 text-sm font-medium text-slate-700 dark:text-zinc-300 hover:bg-slate-50 dark:hover:bg-zinc-800 cursor-pointer"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={busyId === 'subject-form'}
                  className="w-full sm:w-auto min-h-[48px] sm:min-h-0 px-5 py-2.5 sm:py-2 rounded-xl sm:rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 active:scale-[0.99] disabled:opacity-60 transition-all cursor-pointer"
                >
                  {busyId === 'subject-form'
                    ? 'Enregistrement…'
                    : subjectModal === 'new'
                      ? 'Ajouter la matière'
                      : 'Enregistrer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {confirmDelete && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 p-4 flex items-center justify-center"
          onClick={() => setConfirmDelete(null)}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#111113] border border-slate-200 dark:border-zinc-800 p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-zinc-50 mb-2">
              Confirmer la suppression
            </h2>
            <p className="text-sm text-slate-600 dark:text-zinc-400 mb-5">
              Voulez-vous supprimer définitivement{' '}
              <strong className="text-slate-900 dark:text-zinc-100">« {confirmDelete.label} »</strong> ?
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="px-4 py-2 rounded-lg border border-slate-200 dark:border-zinc-700 text-sm font-medium text-slate-700 dark:text-zinc-300 hover:bg-slate-50 dark:hover:bg-zinc-800 cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="button"
                disabled={busyId === confirmDelete.id}
                onClick={() => void handleConfirmDelete()}
                className="px-4 py-2 rounded-lg bg-red-600 text-white text-sm font-medium hover:bg-red-700 disabled:opacity-60 cursor-pointer"
              >
                Supprimer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
