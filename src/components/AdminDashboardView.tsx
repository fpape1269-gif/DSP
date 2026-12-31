import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Check,
  Edit3,
  Eye,
  EyeOff,
  Paperclip,
  Plus,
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
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 sm:pb-6 border-b border-slate-200 mb-6 sm:mb-7">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
            Espace administrateur
          </h1>
          <p className="text-sm text-slate-600 mt-1">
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
                : 'border border-emerald-200 bg-emerald-50/70 text-emerald-800 hover:bg-emerald-100'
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
                  ? 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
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
        <div className="mb-7 rounded-xl border border-emerald-200 bg-emerald-50/50 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <p className="font-display text-sm font-semibold text-slate-900">
              Démarrage rapide DSP DASP
            </p>
            <p className="text-xs text-slate-600 mt-0.5">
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
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-white border border-emerald-300 text-emerald-800 text-xs font-medium hover:bg-emerald-50 disabled:opacity-60 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                {busyId === 'seed-lessons' ? 'Ajout…' : 'Ajouter des leçons d’exemple'}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Segmented Tabs */}
      <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 w-fit mb-7 overflow-x-auto max-w-full">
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
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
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
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-white border-slate-200 text-slate-600 hover:text-slate-900'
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
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : 'bg-white border-slate-200 text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {s.name}
                </button>
              ))}
            </div>
          )}

          {filteredLessons.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-slate-50/40 p-10 text-center text-sm text-slate-500">
              Aucune leçon dans cette sélection.
            </div>
          ) : (
            <div className="border border-slate-200 rounded-xl overflow-x-auto bg-white">
              <table className="w-full text-sm text-left min-w-[680px]">
                <thead className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-600">
                  <tr>
                    <th className="px-5 py-3">Leçon</th>
                    <th className="px-5 py-3">Matière</th>
                    <th className="px-5 py-3">Contenu</th>
                    <th className="px-5 py-3">Statut</th>
                    <th className="px-5 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filteredLessons.map((lesson) => {
                    const media: string[] = [];
                    if (lesson.hasImages) media.push('Images');
                    if (lesson.hasPdf) media.push('Documents');
                    return (
                      <tr key={lesson.id}>
                        <td className="px-5 py-3.5 max-w-xs">
                          <p className="font-medium text-slate-900 truncate">{lesson.title}</p>
                          <p className="text-xs text-slate-500 truncate mt-0.5">
                            {lesson.description || '—'}
                          </p>
                        </td>
                        <td className="px-5 py-3.5 text-slate-700 whitespace-nowrap">
                          {subjectById[lesson.subjectId]?.name || lesson.subjectId}
                        </td>
                        <td className="px-5 py-3.5 text-xs text-slate-500 whitespace-nowrap">
                          {media.length > 0 ? media.join(' · ') : 'Texte'} ·{' '}
                          <span className="tabular-nums">{lesson.estimatedMinutes} min</span>
                        </td>
                        <td className="px-5 py-3.5 whitespace-nowrap">
                          {lesson.published ? (
                            <span className="text-emerald-700 font-medium text-xs">Publiée</span>
                          ) : (
                            <span className="text-slate-500 text-xs">Brouillon</span>
                          )}
                        </td>
                        <td className="px-5 py-3.5 whitespace-nowrap">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              disabled={busyId === lesson.id}
                              onClick={() => void handleTogglePublished(lesson)}
                              title={lesson.published ? 'Dépublier' : 'Publier'}
                              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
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
                              className="p-1.5 rounded-lg text-slate-500 hover:bg-emerald-50 hover:text-emerald-700 cursor-pointer"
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
                              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-emerald-700 cursor-pointer"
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
                              className="p-1.5 rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600 cursor-pointer"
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
            className="min-h-[140px] rounded-2xl sm:rounded-xl border-2 border-dashed border-emerald-300 bg-emerald-50/40 hover:bg-emerald-50 hover:border-emerald-400 active:scale-[0.99] p-5 flex flex-col items-center justify-center gap-2 text-emerald-800 transition-all cursor-pointer"
          >
            <span className="w-10 h-10 rounded-full bg-emerald-100 flex items-center justify-center">
              <Plus className="w-5 h-5" />
            </span>
            <span className="font-display text-sm font-semibold">Ajouter une matière</span>
            <span className="text-xs text-emerald-700/80">
              Nom, code, couleur et icône
            </span>
          </button>
          {subjects.map((subject) => (
            <div
              key={subject.id}
              className="rounded-2xl sm:rounded-xl border border-slate-200 bg-white p-5 flex flex-col gap-3"
            >
              <div className="flex items-start justify-between gap-3">
                <SubjectIcon icon={subject.icon} color={subject.color} size="md" />
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => openSubjectModal(subject)}
                    aria-label="Modifier la matière"
                    className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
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
                    className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <div>
                <h3 className="font-display text-lg font-bold text-slate-900">{subject.name}</h3>
                <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                  Code : {subject.code} · Ordre : {subject.order}
                </p>
                <p className="text-sm text-slate-600 mt-2 line-clamp-2">{subject.description}</p>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* TAB 3: WAVE PAYMENTS */}
      {tab === 'payments' && (
        <div className="space-y-4">
          {payments.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-slate-50/40 p-10 text-center text-sm text-slate-500">
              Aucune déclaration de paiement Wave reçue.
            </div>
          ) : (
            <div className="border border-slate-200 rounded-xl overflow-x-auto bg-white">
              <table className="w-full text-sm text-left min-w-[780px]">
                <thead className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-600">
                  <tr>
                    <th className="px-5 py-3">Élève</th>
                    <th className="px-5 py-3">Numéro Wave / Réf.</th>
                    <th className="px-5 py-3">Date</th>
                    <th className="px-5 py-3">Montant</th>
                    <th className="px-5 py-3">Statut</th>
                    <th className="px-5 py-3 text-right">Validation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {payments.map((p) => (
                    <tr key={p.id}>
                      <td className="px-5 py-3.5">
                        <p className="font-medium text-slate-900">{p.userName}</p>
                        <p className="text-xs text-slate-500">{p.userEmail}</p>
                      </td>
                      <td className="px-5 py-3.5">
                        <p className="font-mono tabular-nums text-slate-900">{p.senderPhone}</p>
                        <p className="text-xs text-slate-500 font-mono">
                          {p.waveReference || 'Sans réf.'}
                          {p.note ? ` · ${p.note}` : ''}
                        </p>
                      </td>
                      <td className="px-5 py-3.5 text-xs text-slate-600 tabular-nums whitespace-nowrap">
                        {formatDateTimeFr(p.createdAt?.toMillis() ?? null)}
                      </td>
                      <td className="px-5 py-3.5 font-mono tabular-nums font-medium text-slate-900 whitespace-nowrap">
                        {p.amount} {p.currency}
                      </td>
                      <td className="px-5 py-3.5 whitespace-nowrap">
                        {p.status === 'approved' ? (
                          <span className="text-emerald-700 font-medium text-xs">Validé</span>
                        ) : p.status === 'rejected' ? (
                          <span className="text-red-600 font-medium text-xs">Refusé</span>
                        ) : (
                          <span className="text-amber-700 font-medium text-xs">En attente</span>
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
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 text-slate-700 text-xs font-medium hover:bg-red-50 hover:text-red-700 hover:border-red-200 disabled:opacity-60 cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                              Refuser
                            </button>
                          </div>
                        ) : (
                          <p className="text-xs text-slate-400 text-right tabular-nums">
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
        </div>
      )}

      {/* TAB 4: STUDENTS */}
      {tab === 'students' && (
        <div>
          {loadingStudents ? (
            <p className="text-sm text-slate-500 py-8 text-center">Chargement des comptes…</p>
          ) : students.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-slate-50/40 p-10 text-center text-sm text-slate-500">
              Aucun compte élève enregistré.
            </div>
          ) : (
            <div className="border border-slate-200 rounded-xl overflow-x-auto bg-white">
              <table className="w-full text-sm text-left min-w-[700px]">
                <thead className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-600">
                  <tr>
                    <th className="px-5 py-3">Élève</th>
                    <th className="px-5 py-3">Statut</th>
                    <th className="px-5 py-3">Expiration</th>
                    <th className="px-5 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {students.map((student) => {
                    const expMs = student.subscriptionExpiresAt?.toMillis() ?? null;
                    const isSubActive =
                      student.subscriptionStatus === 'active' && expMs !== null && expMs > Date.now();
                    return (
                      <tr key={student.uid}>
                        <td className="px-5 py-3.5">
                          <p className="font-medium text-slate-900">{student.displayName}</p>
                          <p className="text-xs text-slate-500">{student.email}</p>
                        </td>
                        <td className="px-5 py-3.5 whitespace-nowrap">
                          {isSubActive ? (
                            <span className="text-emerald-700 text-xs font-medium">
                              Abonné actif
                            </span>
                          ) : student.subscriptionStatus === 'trial' ? (
                            <span className="text-slate-700 text-xs">Essai 24h</span>
                          ) : (
                            <span className="text-amber-700 text-xs font-medium">Expiré</span>
                          )}
                        </td>
                        <td className="px-5 py-3.5 text-xs text-slate-600 tabular-nums whitespace-nowrap">
                          {expMs ? formatDateFr(expMs) : '—'}
                        </td>
                        <td className="px-5 py-3.5 whitespace-nowrap">
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              disabled={busyId === student.uid}
                              onClick={() => void handleManualSubscription(student, 'extend')}
                              className="px-3 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-800 text-xs font-medium hover:bg-emerald-100 cursor-pointer"
                            >
                              +30 jours
                            </button>
                            {isSubActive && (
                              <button
                                type="button"
                                disabled={busyId === student.uid}
                                onClick={() => void handleManualSubscription(student, 'expire')}
                                className="px-3 py-1.5 rounded-lg border border-slate-200 text-slate-600 text-xs font-medium hover:bg-red-50 hover:text-red-700 cursor-pointer"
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
          className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-[2px] p-0 sm:p-4 flex items-end sm:items-center justify-center"
          onClick={() => setSubjectModal(null)}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="w-full max-w-md rounded-t-3xl sm:rounded-2xl bg-white border-t sm:border border-slate-200 p-5 sm:p-6 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] sm:pb-6 max-h-[92vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div
              aria-hidden="true"
              className="sm:hidden w-10 h-1 rounded-full bg-slate-300 mx-auto mb-4"
            />
            <div className="flex items-center justify-between mb-5">
              <h2 className="font-display text-lg font-bold text-slate-900">
                {subjectModal === 'new' ? 'Nouvelle matière' : 'Modifier la matière'}
              </h2>
              <button
                type="button"
                onClick={() => setSubjectModal(null)}
                aria-label="Fermer"
                className="min-h-[40px] min-w-[40px] -mr-2 flex items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {subjectError && (
              <div
                role="alert"
                className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700"
              >
                {subjectError}
              </div>
            )}

            <form onSubmit={handleSaveSubject} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Nom de la matière *
                </label>
                <input
                  type="text"
                  required
                  value={subName}
                  onChange={(e) => handleSubjectNameChange(e.target.value)}
                  maxLength={LIMITS.subjectNameMax}
                  placeholder="Ex. Physique-Chimie, Anglais, SVT…"
                  className="w-full h-11 sm:h-10 px-3 rounded-xl sm:rounded-lg border border-slate-300 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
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
                    className="w-full h-11 sm:h-10 px-3 rounded-xl sm:rounded-lg border border-slate-300 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Ordre
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={1000}
                    value={subOrder}
                    onChange={(e) => setSubOrder(Number(e.target.value) || 0)}
                    className="w-full h-11 sm:h-10 px-3 rounded-xl sm:rounded-lg border border-slate-300 text-base sm:text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Description
                </label>
                <textarea
                  rows={2}
                  value={subDesc}
                  onChange={(e) => setSubDesc(e.target.value)}
                  maxLength={LIMITS.subjectDescMax}
                  placeholder="Courte présentation de la matière…"
                  className="w-full px-3 py-2 rounded-xl sm:rounded-lg border border-slate-300 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500 resize-none"
                />
              </div>
              <div className="space-y-3 sm:space-y-0 sm:grid sm:grid-cols-2 sm:gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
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
                          subColor === c.value ? 'ring-2 ring-offset-2 ring-slate-900 scale-105' : ''
                        }`}
                        style={{ backgroundColor: c.value }}
                      />
                    ))}
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Icône
                  </label>
                  <select
                    value={subIcon}
                    onChange={(e) => setSubIcon(e.target.value)}
                    className="w-full h-11 sm:h-10 px-3 rounded-xl sm:rounded-lg border border-slate-300 bg-white text-base sm:text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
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
                  className="w-full sm:w-auto min-h-[44px] sm:min-h-0 px-4 py-2 rounded-xl sm:rounded-lg border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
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
          className="fixed inset-0 z-50 bg-slate-950/50 p-4 flex items-center justify-center"
          onClick={() => setConfirmDelete(null)}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-white border border-slate-200 p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="font-display text-lg font-bold text-slate-900 mb-2">
              Confirmer la suppression
            </h2>
            <p className="text-sm text-slate-600 mb-5">
              Voulez-vous supprimer définitivement{' '}
              <strong className="text-slate-900">« {confirmDelete.label} »</strong> ?
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="px-4 py-2 rounded-lg border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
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
