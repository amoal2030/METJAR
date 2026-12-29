import React, { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, ExternalLink, Megaphone, Pause, Pencil, Play, Plus, Trash2 } from 'lucide-react';
import { useTheme } from '../../contexts/ThemeContext';
import { usePlatform } from '../../contexts/PlatformContext';
import { useToast } from '../../contexts/ToastContext';
import { EmptyState } from '../common/EmptyState';
import { formatDateTime, t } from '../../utils/i18n';
import {
  ANNOUNCEMENT_AUDIENCE_LABELS,
  deletePlatformAnnouncement,
  savePlatformAnnouncement,
  setAnnouncementStatus,
  normalizeAnnouncementSlideSeconds,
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
 * Announcement slider on the organization home page (manager and
 * employee), below the subscription strip and welcome heading — one
 * large card like the reference محمد sent (2026-12-27): full-width
 * image, title bar beneath it and navigation dots. It auto-advances
 * every owner-set interval (platformSettings.announcementSlideSeconds,
 * default 5s), pauses on hover/touch/focus, honours reduced motion,
 * and managers/employees cannot hide it; it stays until the owner
 * pauses/deletes it or it expires.
 */
export const OrgHomeAnnouncements: React.FC = () => {
  const { language } = useTheme();
  const { session, db } = usePlatform();
  const [items, setItems] = useState<PlatformAnnouncement[]>([]);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const touchStartX = useRef<number | null>(null);

  useEffect(() => {
    if (session?.role !== 'organization_manager' && session?.role !== 'employee') return;
    try {
      return subscribePlatformAnnouncements(
        (list) => {
          setItems(list);
        },
        // Optional section: a failed announcements read must never
        // banner the home page or block the rest of it.
        () => undefined,
        session.role
      );
    } catch {
      return undefined;
    }
  }, [session?.role]);

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const apply = () => setReducedMotion(media.matches);
    apply();
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, []);

  const visible =
    session && (session.role === 'organization_manager' || session.role === 'employee')
      ? visibleAnnouncementsForRole(items, session.role)
      : [];
  const slideSeconds = normalizeAnnouncementSlideSeconds(db.platformSettings.announcementSlideSeconds);

  // Keep the index inside the list when announcements come and go.
  useEffect(() => {
    if (index >= visible.length) setIndex(0);
  }, [index, visible.length]);

  // Auto-advance; depending on index restarts the timer after any
  // manual navigation too.
  useEffect(() => {
    if (visible.length < 2 || paused || reducedMotion) return;
    const timer = window.setInterval(
      () => setIndex((i) => (i + 1) % visible.length),
      slideSeconds * 1000
    );
    return () => window.clearInterval(timer);
  }, [visible.length, paused, reducedMotion, slideSeconds, index]);

  if (!session || (session.role !== 'organization_manager' && session.role !== 'employee')) {
    return null;
  }
  if (visible.length === 0) return null;

  const current = visible[Math.min(index, visible.length - 1)];
  const go = (next: number) => setIndex(((next % visible.length) + visible.length) % visible.length);
  const rtl = language === 'ar';

  return (
    <section
      aria-label={t(language, 'إعلانات المنصة', 'Platform announcements')}
      aria-roledescription="carousel"
      className="overflow-hidden rounded-2xl border border-[#E8E0CF] bg-white shadow-sm dark:border-stone-700 dark:bg-stone-900"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      onTouchStart={(e) => {
        setPaused(true);
        touchStartX.current = e.touches[0]?.clientX ?? null;
      }}
      onTouchEnd={(e) => {
        const startX = touchStartX.current;
        touchStartX.current = null;
        setPaused(false);
        if (startX === null || visible.length < 2) return;
        const dx = (e.changedTouches[0]?.clientX ?? startX) - startX;
        if (Math.abs(dx) < 40) return;
        // Swipe towards the reading direction moves to the next slide.
        go(index + ((dx < 0) !== rtl ? 1 : -1));
      }}
    >
      <div className="flex items-center justify-between px-4 pt-3 sm:px-5">
        <h2 className="border-b-[3px] border-[#C9A227] pb-1.5 text-base font-black text-[#171512] dark:text-white">
          {t(language, 'الإعلانات', 'Announcements')}
        </h2>
        {visible.length > 1 && (
          <span className="text-xs font-bold text-stone-400" dir="ltr">
            {Math.min(index, visible.length - 1) + 1} / {visible.length}
          </span>
        )}
      </div>

      <div className="relative px-3 pt-3 sm:px-4">
        <article key={current.id} className="metjar-announcement-slide overflow-hidden rounded-xl">
          {current.imageUrl ? (
            <div className="flex aspect-[16/8] w-full items-center justify-center bg-[#171512] sm:aspect-[21/9]">
              <img
                src={current.imageUrl}
                alt=""
                className="h-full w-full object-contain"
                loading="lazy"
                draggable={false}
              />
            </div>
          ) : (
            <div className="flex aspect-[16/8] w-full flex-col items-center justify-center gap-3 bg-gradient-to-bl from-[#171512] via-[#2A2519] to-[#8A6508] px-6 text-center sm:aspect-[21/9]">
              <span className="flex h-14 w-14 items-center justify-center rounded-full bg-[#C9A227] text-[#171512]">
                <Megaphone className="h-7 w-7" />
              </span>
              <div className="text-xl font-black text-white sm:text-2xl">{current.title}</div>
            </div>
          )}
          <div className="bg-[#171512] px-4 py-3.5 sm:px-5">
            <div className="text-[11px] font-bold text-[#C9A227]">
              {t(language, 'إعلان من صاحب المنصة', 'Announcement from the platform owner')}
            </div>
            <h3 className="mt-0.5 text-base font-black text-white sm:text-lg">{current.title}</h3>
            <p className="mt-1 line-clamp-2 whitespace-pre-line text-sm leading-relaxed text-stone-300">
              {current.body}
            </p>
            {current.linkUrl && (
              <a
                href={current.linkUrl}
                target="_blank"
                rel="noreferrer"
                className="mt-2.5 inline-flex items-center gap-1.5 rounded-lg bg-[#C9A227] px-3.5 py-1.5 text-xs font-black text-[#171512] hover:bg-[#A67F1A]"
              >
                {current.linkLabel || t(language, 'افتح الرابط', 'Open link')}
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
          </div>
        </article>

        {visible.length > 1 && (
          <>
            <button
              type="button"
              aria-label={t(language, 'الإعلان السابق', 'Previous announcement')}
              onClick={() => go(index - 1)}
              className="absolute top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur transition hover:bg-black/70 start-5"
            >
              {rtl ? <ChevronRight className="h-5 w-5" /> : <ChevronLeft className="h-5 w-5" />}
            </button>
            <button
              type="button"
              aria-label={t(language, 'الإعلان التالي', 'Next announcement')}
              onClick={() => go(index + 1)}
              className="absolute top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur transition hover:bg-black/70 end-5"
            >
              {rtl ? <ChevronLeft className="h-5 w-5" /> : <ChevronRight className="h-5 w-5" />}
            </button>
          </>
        )}
      </div>

      {visible.length > 1 && (
        <div className="flex items-center justify-center gap-2 py-3.5">
          {visible.map((a, i) => (
            <button
              key={a.id}
              type="button"
              aria-label={t(language, `الإعلان ${i + 1}`, `Announcement ${i + 1}`)}
              aria-current={i === Math.min(index, visible.length - 1)}
              onClick={() => go(i)}
              className={`h-2.5 rounded-full transition-all ${
                i === Math.min(index, visible.length - 1)
                  ? 'w-7 bg-[#C9A227]'
                  : 'w-2.5 bg-stone-300 hover:bg-stone-400 dark:bg-stone-600'
              }`}
            />
          ))}
        </div>
      )}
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
  const { session, db, updatePlatformSettings } = usePlatform();
  const { showToast } = useToast();
  const [items, setItems] = useState<PlatformAnnouncement[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<AnnouncementInput>(EMPTY_INPUT);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [slideSecondsInput, setSlideSecondsInput] = useState(
    String(normalizeAnnouncementSlideSeconds(db.platformSettings.announcementSlideSeconds))
  );
  const [savingSlideSeconds, setSavingSlideSeconds] = useState(false);

  // Follow the saved value as the settings subscription delivers it.
  useEffect(() => {
    setSlideSecondsInput(
      String(normalizeAnnouncementSlideSeconds(db.platformSettings.announcementSlideSeconds))
    );
  }, [db.platformSettings.announcementSlideSeconds]);

  const saveSlideSeconds = async () => {
    const seconds = normalizeAnnouncementSlideSeconds(Number(slideSecondsInput));
    setSlideSecondsInput(String(seconds));
    setSavingSlideSeconds(true);
    try {
      await updatePlatformSettings({ announcementSlideSeconds: seconds });
      showToast(
        t(
          language,
          `حُفظ: الإعلان يقلب كل ${seconds} ثوانٍ في رئيسية المؤسسات والموظفين.`,
          `Saved: announcements advance every ${seconds} seconds.`
        ),
        'success'
      );
    } catch {
      showToast(
        t(
          language,
          'تعذر حفظ وقت التقليب؛ قد يحتاج نشر قواعد موقعي الإلكتروني المحدّثة بإذنك أولاً على قاعدة موقعي الإلكتروني فقط.',
          'Could not save the slide interval; the updated platform rules may need publishing first.'
        ),
        'error'
      );
    } finally {
      setSavingSlideSeconds(false);
    }
  };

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
      <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-6">
        <h2 className="text-lg font-bold text-[#171512] dark:text-white">
          {t(language, 'تقليب الإعلانات تلقائياً', 'Automatic announcement rotation')}
        </h2>
        <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">
          {t(
            language,
            'إعلاناتك تظهر سلايدر واحداً في رئيسية مدير المؤسسة والموظف ويقلب بينها تلقائياً. حدّد كل كم ثانية ينتقل للإعلان التالي (من 2 إلى 60).',
            'Your announcements show as one auto-rotating slider on manager and employee home pages. Choose how many seconds each stays (2–60).'
          )}
        </p>
        <div className="mt-4 flex flex-wrap items-end gap-3">
          <label className="block">
            <span className="mb-1.5 block text-xs font-bold">
              {t(language, 'كل كم ثانية يقلب الإعلان؟', 'Seconds per announcement')}
            </span>
            <input
              className={`${inputCls} w-32 text-center`}
              type="number"
              min={2}
              max={60}
              step={1}
              inputMode="numeric"
              value={slideSecondsInput}
              onChange={(e) => setSlideSecondsInput(e.target.value)}
            />
          </label>
          <button
            type="button"
            disabled={savingSlideSeconds}
            onClick={() => void saveSlideSeconds()}
            className="rounded-lg bg-[#C9A227] px-4 py-2 text-sm font-black text-[#171512] hover:bg-[#A67F1A] disabled:opacity-50"
          >
            {savingSlideSeconds ? t(language, 'جارٍ الحفظ...', 'Saving...') : t(language, 'احفظ وقت التقليب', 'Save interval')}
          </button>
          <span className="pb-2 text-xs text-stone-500">
            {t(
              language,
              `يعمل الآن: كل ${normalizeAnnouncementSlideSeconds(db.platformSettings.announcementSlideSeconds)} ثوانٍ`,
              `Currently: every ${normalizeAnnouncementSlideSeconds(db.platformSettings.announcementSlideSeconds)} seconds`
            )}
          </span>
        </div>
      </div>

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
              placeholder={t(language, 'مثال: ميزة جديدة في موقعي الإلكتروني', 'e.g. A new موقعي الإلكتروني feature')} />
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
