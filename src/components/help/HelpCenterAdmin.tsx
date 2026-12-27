import React, { useEffect, useState } from 'react';
import { Copy, Inbox, LifeBuoy, MessageCircle, Pencil, Plus, Trash2 } from 'lucide-react';
import { useTheme } from '../../contexts/ThemeContext';
import { usePlatform } from '../../contexts/PlatformContext';
import { useToast } from '../../contexts/ToastContext';
import { EmptyState } from '../common/EmptyState';
import { formatDateTime, t } from '../../utils/i18n';
import {
  BUILT_IN_HELP_ARTICLES,
  HELP_CATEGORIES,
  deleteHelpArticle,
  saveHelpArticle,
  subscribeAllHelpArticles,
  subscribeHelpRequests,
  updateHelpRequestStatus,
  validateHelpArticle,
  type HelpArticle,
  type HelpArticleInput,
  type HelpCategoryId,
  type HelpRequest,
  type HelpRequestStatus,
} from '../../services/helpCenter';

const inputCls =
  'w-full rounded-lg border border-stone-200 bg-white px-3 py-2 text-sm dark:border-stone-700 dark:bg-stone-800';

const EMPTY: HelpArticleInput = {
  categoryId: 'start',
  title: '',
  summary: '',
  stepsText: '',
  keywords: '',
  status: 'published',
  sortOrder: 100,
};

const REQUEST_STATUS: Record<HelpRequestStatus, { ar: string; en: string }> = {
  new: { ar: 'جديد', en: 'New' },
  in_progress: { ar: 'قيد المتابعة', en: 'In progress' },
  resolved: { ar: 'تم الحل', en: 'Resolved' },
};

/**
 * Owner help-center management: add/edit/publish owner articles and
 * review support requests. Built-in guides always show to visitors;
 * a built-in guide can be copied into an editable owner article.
 * Saving needs the prepared helpArticles/helpRequests rules.
 */
export const HelpCenterAdmin: React.FC = () => {
  const { language } = useTheme();
  const { session } = usePlatform();
  const { showToast } = useToast();
  const [articles, setArticles] = useState<HelpArticle[]>([]);
  const [requests, setRequests] = useState<HelpRequest[]>([]);
  const [articlesError, setArticlesError] = useState<string | null>(null);
  const [requestsError, setRequestsError] = useState<string | null>(null);
  const [form, setForm] = useState<HelpArticleInput>(EMPTY);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  useEffect(() => {
    if (session?.role !== 'platform_admin') return;
    let unsubArticles: (() => void) | undefined;
    let unsubRequests: (() => void) | undefined;
    try {
      unsubArticles = subscribeAllHelpArticles(
        (items) => { setArticles(items); setArticlesError(null); },
        (err) => setArticlesError(err.message)
      );
    } catch {
      setArticlesError('تعذر تحميل مقالات المساعدة الإضافية.');
    }
    try {
      unsubRequests = subscribeHelpRequests(
        (items) => { setRequests(items); setRequestsError(null); },
        (err) => setRequestsError(err.message)
      );
    } catch {
      setRequestsError('تعذر تحميل طلبات المساعدة.');
    }
    return () => {
      unsubArticles?.();
      unsubRequests?.();
    };
  }, [session?.role]);

  const startEdit = (item: HelpArticle, copy = false) => {
    setEditingId(copy || item.source === 'built_in' ? null : item.id);
    setForm({
      categoryId: item.categoryId,
      title: item.title,
      summary: item.summary,
      stepsText: item.steps.join('\n'),
      keywords: item.keywords,
      status: item.status,
      sortOrder: item.sortOrder,
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const invalid = validateHelpArticle(form);
    if (invalid) {
      showToast(invalid, 'error');
      return;
    }
    if (!session) return;
    setSaving(true);
    try {
      await saveHelpArticle(form, session.userId, editingId ?? undefined);
      showToast(
        editingId
          ? t(language, 'حُفظ تعديل مقال المساعدة.', 'Help article updated.')
          : form.status === 'published'
            ? t(language, 'نُشر مقال المساعدة وصار يظهر في مركز المساعدة.', 'Help article published.')
            : t(language, 'حُفظ المقال مسودة ولن يظهر للزوار.', 'Saved as draft.'),
        'success'
      );
      setForm(EMPTY);
      setEditingId(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر حفظ المقال.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const remove = async (id: string) => {
    try {
      await deleteHelpArticle(id);
      setConfirmDeleteId(null);
      showToast(t(language, 'حُذف مقال المساعدة.', 'Help article deleted.'), 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر حذف المقال.', 'error');
    }
  };

  const setRequestStatus = async (id: string, status: HelpRequestStatus) => {
    try {
      await updateHelpRequestStatus(id, status);
      showToast(t(language, 'تم تحديث حالة طلب المساعدة.', 'Support request updated.'), 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر تحديث الحالة.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <form onSubmit={(e) => void submit(e)} className="rounded-xl border border-stone-200 bg-white p-6 space-y-4 dark:border-stone-800 dark:bg-stone-900">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold text-[#171512] dark:text-white">
            <LifeBuoy className="h-5 w-5 text-[#8A6508] dark:text-[#C9A227]" />
            {editingId
              ? t(language, 'تعديل مقال مساعدة', 'Edit help article')
              : t(language, 'مركز المساعدة — إضافة مقال', 'Help center — add article')}
          </h2>
          <p className="mt-1 text-sm leading-7 text-stone-600 dark:text-stone-400">
            {t(
              language,
              'الأدلة الأساسية مدمجة وتظهر دائماً. مقالاتك المنشورة تُضاف إليها في مركز المساعدة للزائر والعميل ومدير المؤسسة والموظف.',
              'Built-in guides always show. Your published articles are added for visitors, customers, managers and employees.'
            )}
          </p>
        </div>
        {articlesError && (
          <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm leading-7 text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
            {articlesError}
          </div>
        )}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <label className="block">
            <span className="mb-1.5 block text-xs font-bold">{t(language, 'عنوان المقال *', 'Title *')}</span>
            <input className={inputCls} value={form.title} maxLength={140}
              onChange={(e) => setForm({ ...form, title: e.target.value })} />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-xs font-bold">{t(language, 'القسم', 'Category')}</span>
            <select className={inputCls} value={form.categoryId}
              onChange={(e) => setForm({ ...form, categoryId: e.target.value as HelpCategoryId })}>
              {HELP_CATEGORIES.map((c) => (
                <option key={c.id} value={c.id}>{language === 'ar' ? c.labelAr : c.labelEn}</option>
              ))}
            </select>
          </label>
        </div>
        <label className="block">
          <span className="mb-1.5 block text-xs font-bold">{t(language, 'ملخص قصير *', 'Short summary *')}</span>
          <textarea className={inputCls} rows={2} maxLength={500} value={form.summary}
            onChange={(e) => setForm({ ...form, summary: e.target.value })} />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-xs font-bold">{t(language, 'الخطوات — كل خطوة في سطر *', 'Steps — one per line *')}</span>
          <textarea className={inputCls} rows={6} value={form.stepsText}
            placeholder={t(language, 'افتح لوحة المؤسسة\nاختر القسم\nاضغط حفظ', 'Open the dashboard\nPick a section\nPress save')}
            onChange={(e) => setForm({ ...form, stepsText: e.target.value })} />
        </label>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <label className="block">
            <span className="mb-1.5 block text-xs font-bold">{t(language, 'كلمات بحث', 'Search keywords')}</span>
            <input className={inputCls} value={form.keywords} maxLength={300}
              onChange={(e) => setForm({ ...form, keywords: e.target.value })} />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-xs font-bold">{t(language, 'الحالة', 'Status')}</span>
            <select className={inputCls} value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value as HelpArticleInput['status'] })}>
              <option value="published">{t(language, 'منشور', 'Published')}</option>
              <option value="draft">{t(language, 'مسودة', 'Draft')}</option>
            </select>
          </label>
          <label className="block">
            <span className="mb-1.5 block text-xs font-bold">{t(language, 'الترتيب', 'Sort order')}</span>
            <input className={inputCls} type="number" min={0} max={9999} value={form.sortOrder}
              onChange={(e) => setForm({ ...form, sortOrder: Number(e.target.value) })} />
          </label>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="submit" disabled={saving}
            className="inline-flex items-center gap-2 rounded-lg bg-[#C9A227] px-5 py-2.5 text-sm font-black text-[#171512] transition hover:bg-[#A67F1A] disabled:opacity-60">
            <Plus className="h-4 w-4" />
            {saving ? t(language, 'جارٍ الحفظ...', 'Saving...') : editingId ? t(language, 'حفظ التعديل', 'Save changes') : t(language, 'إضافة المقال', 'Add article')}
          </button>
          {(editingId || form.title) && (
            <button type="button" onClick={() => { setForm(EMPTY); setEditingId(null); }}
              className="rounded-lg border border-stone-200 px-5 py-2.5 text-sm font-bold dark:border-stone-700">
              {t(language, 'إلغاء', 'Cancel')}
            </button>
          )}
        </div>
      </form>

      <div className="rounded-xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-stone-900">
        <h3 className="font-black">{t(language, 'مقالاتك الإضافية', 'Your articles')} ({articles.length})</h3>
        {articles.length === 0 ? (
          <p className="mt-2 text-sm text-stone-600 dark:text-stone-400">
            {t(language, 'لا مقالات إضافية بعد؛ الأدلة الأساسية المدمجة ظاهرة للجميع.', 'No extra articles yet; built-in guides are live.')}
          </p>
        ) : (
          <div className="mt-4 space-y-3">
            {articles.map((item) => (
              <div key={item.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-stone-200 p-4 dark:border-stone-800">
                <div className="min-w-0 flex-1">
                  <div className="font-bold text-sm">{item.title}</div>
                  <div className="mt-0.5 text-xs text-stone-500">
                    {HELP_CATEGORIES.find((c) => c.id === item.categoryId)?.labelAr} ·{' '}
                    {item.status === 'published' ? t(language, 'منشور', 'Published') : t(language, 'مسودة', 'Draft')}
                  </div>
                </div>
                <button type="button" onClick={() => startEdit(item)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 px-3 py-1.5 text-xs font-bold dark:border-stone-700">
                  <Pencil className="h-3.5 w-3.5" /> {t(language, 'تعديل', 'Edit')}
                </button>
                {confirmDeleteId === item.id ? (
                  <button type="button" onClick={() => void remove(item.id)}
                    className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-black text-white">
                    {t(language, 'تأكيد الحذف', 'Confirm delete')}
                  </button>
                ) : (
                  <button type="button" onClick={() => setConfirmDeleteId(item.id)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 px-3 py-1.5 text-xs font-bold text-rose-600 dark:border-rose-900">
                    <Trash2 className="h-3.5 w-3.5" /> {t(language, 'حذف', 'Delete')}
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
        <details className="mt-6">
          <summary className="cursor-pointer text-sm font-black text-[#8A6508] dark:text-[#C9A227]">
            {t(language, `الأدلة الأساسية المدمجة (${BUILT_IN_HELP_ARTICLES.length}) — انسخ أي دليل لتعديله كمقالك`, 'Built-in guides — copy one to edit')}
          </summary>
          <div className="mt-3 grid gap-2 md:grid-cols-2">
            {BUILT_IN_HELP_ARTICLES.map((item) => (
              <div key={item.id} className="flex items-center gap-2 rounded-lg bg-[#FAF7F0] px-3 py-2 text-sm dark:bg-stone-800/60">
                <span className="min-w-0 flex-1 truncate font-semibold">{item.title}</span>
                <button type="button" onClick={() => startEdit(item, true)}
                  className="inline-flex shrink-0 items-center gap-1 text-xs font-black text-[#8A6508] hover:underline dark:text-[#C9A227]">
                  <Copy className="h-3.5 w-3.5" /> {t(language, 'نسخ وتعديل', 'Copy & edit')}
                </button>
              </div>
            ))}
          </div>
        </details>
      </div>

      <div className="rounded-xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-stone-900">
        <h3 className="flex items-center gap-2 font-black">
          <Inbox className="h-5 w-5 text-[#8A6508] dark:text-[#C9A227]" />
          {t(language, 'طلبات المساعدة', 'Support requests')} ({requests.filter((r) => r.status === 'new').length} {t(language, 'جديد', 'new')})
        </h3>
        {requestsError && (
          <div className="mt-4 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm leading-7 text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
            {requestsError}
          </div>
        )}
        {!requestsError && requests.length === 0 ? (
          <EmptyState icon={Inbox}
            title={t(language, 'لا طلبات مساعدة بعد', 'No support requests yet')}
            description={t(language, 'عندما يرسل زائر أو عميل أو مؤسسة طلباً من مركز المساعدة سيظهر هنا.', 'Requests sent from the help center will appear here.')}
          />
        ) : (
          <div className="mt-4 space-y-3">
            {requests.map((req) => {
              const phone = req.contact.replace(/[^0-9+]/g, '');
              const wa = /^\+?[0-9]{9,15}$/.test(phone)
                ? `https://wa.me/${phone.replace('+', '')}?text=${encodeURIComponent(`السلام عليكم ${req.name}، بخصوص طلب المساعدة: ${req.subject}`)}`
                : null;
              return (
                <article key={req.id} className="rounded-xl border border-stone-200 p-4 dark:border-stone-800">
                  <div className="flex flex-wrap items-start gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="font-black text-sm">{req.subject}</div>
                      <div className="mt-1 text-xs leading-6 text-stone-500">
                        {req.name} · <span dir="ltr">{req.contact}</span> ·{' '}
                        {HELP_CATEGORIES.find((c) => c.id === req.categoryId)?.labelAr}
                        {req.context ? ` · ${req.context}` : ''}
                        {req.createdAt ? ` · ${formatDateTime(req.createdAt, language)}` : ''}
                      </div>
                      <p className="mt-2 whitespace-pre-line text-sm leading-7 text-stone-700 dark:text-stone-200">{req.message}</p>
                    </div>
                    <select value={req.status}
                      onChange={(e) => void setRequestStatus(req.id, e.target.value as HelpRequestStatus)}
                      className="rounded-lg border border-stone-200 bg-white px-2 py-1.5 text-xs font-bold dark:border-stone-700 dark:bg-stone-800"
                      aria-label={t(language, 'حالة طلب المساعدة', 'Support request status')}>
                      {(Object.keys(REQUEST_STATUS) as HelpRequestStatus[]).map((key) => (
                        <option key={key} value={key}>{language === 'ar' ? REQUEST_STATUS[key].ar : REQUEST_STATUS[key].en}</option>
                      ))}
                    </select>
                    {wa && (
                      <a href={wa} target="_blank" rel="noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#171512] px-3 py-1.5 text-xs font-black text-[#C9A227]">
                        <MessageCircle className="h-3.5 w-3.5" /> {t(language, 'رد واتساب', 'Reply on WhatsApp')}
                      </a>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
