import React, { useEffect, useState } from 'react';
import { ExternalLink, Megaphone, Pause, Pencil, Play, Plus, Trash2, X } from 'lucide-react';
import { useTheme } from '../../contexts/ThemeContext';
import { usePlatform } from '../../contexts/PlatformContext';
import { useToast } from '../../contexts/ToastContext';
import { EmptyState } from '../common/EmptyState';
import { formatDateTime, t } from '../../utils/i18n';
import { safeLocalStorage } from '../../services/safeStorage';
import {
  ANNOUNCEMENT_AUDIENCE_LABELS,
  announcementDismissKey,
  deletePlatformAnnouncement,
  savePlatformAnnouncement,
  setAnnouncementStatus,
  subscribePlatformAnnouncements,
  validateAnnouncement,
  visibleAnnouncementsForRole,
  type AnnouncementAudience,
  type AnnouncementInput,
  type PlatformAnnouncement,
} from '../../services/platformAnnouncements';

const inputCls =
  'w-full rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 px-3 py-2 text-sm';

/**
 * Announcement cards on the organization home page (manager and
 * employee), below the subscription strip and welcome heading.
 * Dismissing marks the announcement read on this device only.
 */
export const OrgHomeAnnouncements: React.FC = () => {
  const { language } = useTheme();
  const { session } = usePlatform();
  const [items, setItems] = useState<PlatformAnnouncement[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState<string[]>([]);

  useEffect(() => {
    if (session?.role !== 'organization_manager' && session?.role !== 'employee') return;
    try {
      return subscribePlatformAnnouncements(
        (list) => {
          setItems(list);
          setError(null);
        },
        (err) => setError(err.message)
      );
    } catch {
      setError('تعذر تحميل إعلانات المنصة.');
      return undefined;
    }
  }, [session?.role]);

  if (!session || (session.role !== 'organization_manager' && session.role !== 'employee')) {
    return null;
  }
  if (error) {
    return (
      <div className="rounded-xl border border-amber-300 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/40 px-4 py-3 text-sm text-amber-900 dark:text-amber-200" role="status">
        {error}
      </div>
    );
  }
  const visible = visibleAnnouncementsForRole(items, session.role).filter(
    (a) =>
      !dismissed.includes(a.id) &&
      !safeLocalStorage.get(announcementDismissKey(session.userId, a.id))
  );
  if (visible.length === 0) return null;

  const dismiss = (id: string) => {
    try {
      safeLocalStorage.set(announcementDismissKey(session.userId, id), 'read');
    } catch {
      // Storage blocked: still hide it for this session.
    }
    setDismissed((prev) => [...prev, id]);
  };

  return (
    <section aria-label={t(language, 'إعلانات المنصة', 'Platform announcements')} className="space-y-3">
      {visible.map((a) => (
        <article
          key={a.id}
          className="overflow-hidden rounded-xl border border-[#E8E0CF] bg-[#FAF7F0] dark:border-stone-700 dark:bg-stone-900"
        >
          {a.imageUrl && (
            <img src={a.imageUrl} alt="" className="max-h-56 w-full object-cover" loading="lazy" />
          )}
          <div className="flex items-start gap-3 px-4 py-3">
            <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#C9A227] text-[#171512]">
              <Megaphone className="h-5 w-5" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-xs font-bold text-[#8A6508] dark:text-[#C9A227]">
                {t(language, 'إعلان من صاحب مِتجار', 'Announcement from the METJAR owner')}
              </div>
              <h3 className="mt-0.5 font-black text-[#171512] dark:text-white">{a.title}</h3>
              <p className="mt-1 whitespace-pre-line text-sm leading-relaxed text-stone-600 dark:text-stone-300">
                {a.body}
              </p>
              {a.linkUrl && (
                <a
                  href={a.linkUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-[#C9A227] px-3.5 py-1.5 text-xs font-black text-[#171512] hover:bg-[#A67F1A]"
                >
                  {a.linkLabel || t(language, 'افتح الرابط', 'Open link')}
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              )}
            </div>
            <button
              type="button"
              onClick={() => dismiss(a.id)}
              aria-label={t(language, 'إغلاق الإعلان وتعليمه كمقروء', 'Dismiss announcement')}
              className="shrink-0 rounded-lg p-1.5 text-stone-500 hover:bg-stone-200/70 dark:hover:bg-stone-800"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </article>
      ))}
    </section>
  );
};

const EMPTY_INPUT: AnnouncementInput = {
  title: '',
  body: '',
  imageUrl: '',
  linkUrl: '',
  linkLabel: '',
  audience: 'all',
  status: 'active',
  expiresAt: null,
};

/** Owner section: add, publish, pause, edit and delete announcements. */
export const PlatformAnnouncementsAdmin: React.FC = () => {
  const { language } = useTheme();
  const { session } = usePlatform();
  const { showToast } = useToast();
  const [items, setItems] = useState<PlatformAnnouncement[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<AnnouncementInput>(EMPTY_INPUT);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  useEffect(() => {
    if (session?.role !== 'platform_admin') return;
    try {
      return subscribePlatformAnnouncements(
        (list) => {
          setItems(list);
          setError(null);
        },
        (err) => setError(err.message)
      );
    } catch {
      setError('تعذر تحميل إعلانات المنصة.');
      return undefined;
    }
  }, [session?.role]);

  const submit = async (status: AnnouncementInput['status']) => {
    const input = { ...form, status };
    const invalid = validateAnnouncement(input);
    if (invalid) {
      showToast(invalid, 'error');
      return;
    }
    if (!session) return;
    setSaving(true);
    try {
      await savePlatformAnnouncement(input, session.userId, editingId ?? undefined);
      showToast(
        editingId
          ? t(language, 'حُفظ تعديل الإعلان.', 'Announcement updated.')
          : status === 'active'
            ? t(language, 'نُشر الإعلان وصار يظهر في رئيسية المؤسسات والموظفين حسب جمهوره.', 'Announcement published.')
            : t(language, 'حُفظ الإعلان موقوفاً ولن يظهر حتى تنشره.', 'Saved as paused.'),
        'success'
      );
      setForm(EMPTY_INPUT);
      setEditingId(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر حفظ الإعلان.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const startEdit = (a: PlatformAnnouncement) => {
    setEditingId(a.id);
    setForm({
      title: a.title,
      body: a.body,
      imageUrl: a.imageUrl,
      linkUrl: a.linkUrl,
      linkLabel: a.linkLabel,
      audience: a.audience,
      status: a.status,
      expiresAt: a.expiresAt ? a.expiresAt.slice(0, 10) : null,
    });
  };

  const toggleStatus = async (a: PlatformAnnouncement) => {
    try {
      await setAnnouncementStatus(a.id, a.status === 'active' ? 'paused' : 'active');
      showToast(
        a.status === 'active'
          ? t(language, 'أُوقف الإعلان ولن يظهر حتى تنشره من جديد.', 'Announcement paused.')
          : t(language, 'نُشر الإعلان من جديد.', 'Announcement published again.'),
        'success'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر تحديث الإعلان.', 'error');
    }
  };

  const remove = async (a: PlatformAnnouncement) => {
    try {
      await deletePlatformAnnouncement(a.id);
      setConfirmDeleteId(null);
      showToast(t(language, 'حُذف الإعلان نهائياً.', 'Announcement deleted.'), 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر حذف الإعلان.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <form
        onSubmit={(e) => { e.preventDefault(); void submit('active'); }}
        className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-6 space-y-4"
      >
        <div>
          <h2 className="text-lg font-bold text-[#171512] dark:text-white">
            {editingId
              ? t(language, 'تعديل إعلان المنصة', 'Edit announcement')
              : t(language, 'إعلانات المنصة', 'Platform announcements')}
          </h2>
          <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">
            {t(
              language,
              'إعلانك يظهر في رئيسية مدير المؤسسة والموظف أسفل الترحيب حسب الجمهور الذي تختاره، ولا يراه العميل أبداً.',
              'Your announcement appears on manager and employee home pages for the audience you choose, never to customers.'
            )}
          </p>
        </div>
        {error && (
          <div className="rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 p-4 text-sm text-rose-700 dark:text-rose-300">
            {error}
          </div>
        )}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label className="block">
            <span className="mb-1.5 block text-xs font-bold">{t(language, 'عنوان الإعلان *', 'Title *')}</span>
            <input className={inputCls} value={form.title} maxLength={140}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder={t(language, 'مثال: ميزة جديدة في مِتجار', 'e.g. A new METJAR feature')} />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-xs font-bold">{t(language, 'يظهر لمن؟', 'Audience')}</span>
            <select className={inputCls} value={form.audience}
              onChange={(e) => setForm({ ...form, audience: e.target.value as AnnouncementAudience })}>
              {(Object.keys(ANNOUNCEMENT_AUDIENCE_LABELS) as AnnouncementAudience[]).map((key) => (
                <option key={key} value={key}>
                  {language === 'ar' ? ANNOUNCEMENT_AUDIENCE_LABELS[key].ar : ANNOUNCEMENT_AUDIENCE_LABELS[key].en}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="block">
          <span className="mb-1.5 block text-xs font-bold">{t(language, 'نص الإعلان *', 'Announcement text *')}</span>
          <textarea className={inputCls} rows={3} maxLength={1000} value={form.body}
            onChange={(e) => setForm({ ...form, body: e.target.value })} />
        </label>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label className="block">
            <span className="mb-1.5 block text-xs font-bold">{t(language, 'رابط صورة (اختياري)', 'Image URL (optional)')}</span>
            <input className={inputCls} dir="ltr" value={form.imageUrl}
              onChange={(e) => setForm({ ...form, imageUrl: e.target.value })} placeholder="https://…" />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-xs font-bold">{t(language, 'رابط عند الضغط (اختياري)', 'Link URL (optional)')}</span>
            <input className={inputCls} dir="ltr" value={form.linkUrl}
              onChange={(e) => setForm({ ...form, linkUrl: e.target.value })} placeholder="https://…" />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-xs font-bold">{t(language, 'نص زر الرابط (اختياري)', 'Link button text (optional)')}</span>
            <input className={inputCls} value={form.linkLabel} maxLength={60}
              onChange={(e) => setForm({ ...form, linkLabel: e.target.value })}
              placeholder={t(language, 'مثال: جرّب الميزة', 'e.g. Try it')} />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-xs font-bold">{t(language, 'ينتهي في (اختياري)', 'Expires on (optional)')}</span>
            <input className={inputCls} type="date" value={form.expiresAt ?? ''}
              onChange={(e) => setForm({ ...form, expiresAt: e.target.value || null })} />
          </label>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="submit" disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#C9A227] px-4 py-2 text-sm font-black text-[#171512] hover:bg-[#A67F1A] disabled:opacity-50">
            <Plus className="h-4 w-4" />
            {saving ? t(language, 'جارٍ الحفظ...', 'Saving...') : editingId ? t(language, 'حفظ ونشر', 'Save & publish') : t(language, 'انشر الإعلان', 'Publish announcement')}
          </button>
          <button type="button" disabled={saving}
            onClick={() => void submit('paused')}
            className="rounded-lg border border-stone-300 dark:border-stone-700 px-4 py-2 text-sm font-bold disabled:opacity-50">
            {t(language, 'احفظ موقوفاً', 'Save paused')}
          </button>
          {editingId && (
            <button type="button" onClick={() => { setEditingId(null); setForm(EMPTY_INPUT); }}
              className="rounded-lg px-4 py-2 text-sm font-bold text-stone-500">
              {t(language, 'إلغاء التعديل', 'Cancel edit')}
            </button>
          )}
        </div>
      </form>

      <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-6 space-y-3">
        <h3 className="font-bold">{t(language, 'إعلاناتك', 'Your announcements')}</h3>
        {!error && items.length === 0 ? (
          <EmptyState icon={Megaphone}
            title={t(language, 'لا إعلانات بعد', 'No announcements yet')}
            description={t(language, 'اكتب أول إعلان بالأعلى وانشره، وسيظهر في رئيسية المؤسسات والموظفين.', 'Write your first announcement above and publish it.')} />
        ) : (
          items.map((a) => {
            const expired = Boolean(a.expiresAt && Date.parse(a.expiresAt) <= Date.now());
            return (
              <div key={a.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-stone-200 dark:border-stone-800 p-4">
                {a.imageUrl && <img src={a.imageUrl} alt="" className="h-14 w-20 rounded-lg object-cover" loading="lazy" />}
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-bold">{a.title}</div>
                  <div className="mt-0.5 line-clamp-2 text-xs text-stone-500">{a.body}</div>
                  <div className="mt-1 text-xs text-stone-500">
                    {language === 'ar' ? ANNOUNCEMENT_AUDIENCE_LABELS[a.audience].ar : ANNOUNCEMENT_AUDIENCE_LABELS[a.audience].en}
                    {' · '}
                    <span className={a.status === 'active' && !expired ? 'font-black text-emerald-600' : 'font-black text-amber-600'}>
                      {expired ? t(language, 'منتهي', 'Expired') : a.status === 'active' ? t(language, 'منشور ويظهر الآن', 'Published') : t(language, 'موقوف', 'Paused')}
                    </span>
                    {a.expiresAt && <> · {t(language, 'ينتهي', 'Expires')} {formatDateTime(a.expiresAt, language)}</>}
                  </div>
                </div>
                <button type="button" onClick={() => void toggleStatus(a)}
                  className="inline-flex items-center gap-1 rounded-lg border border-stone-300 dark:border-stone-700 px-3 py-1.5 text-xs font-bold">
                  {a.status === 'active' ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                  {a.status === 'active' ? t(language, 'إيقاف', 'Pause') : t(language, 'نشر', 'Publish')}
                </button>
                <button type="button" onClick={() => startEdit(a)}
                  className="inline-flex items-center gap-1 rounded-lg border border-stone-300 dark:border-stone-700 px-3 py-1.5 text-xs font-bold">
                  <Pencil className="h-3.5 w-3.5" /> {t(language, 'تعديل', 'Edit')}
                </button>
                {confirmDeleteId === a.id ? (
                  <button type="button" onClick={() => void remove(a)}
                    className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-black text-white">
                    {t(language, 'تأكيد الحذف نهائياً', 'Confirm delete')}
                  </button>
                ) : (
                  <button type="button" onClick={() => setConfirmDeleteId(a.id)}
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-300 px-3 py-1.5 text-xs font-bold text-rose-600">
                    <Trash2 className="h-3.5 w-3.5" /> {t(language, 'حذف', 'Delete')}
                  </button>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
