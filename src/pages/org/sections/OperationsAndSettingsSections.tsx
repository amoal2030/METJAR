import React, { useEffect, useMemo, useState } from 'react';
import {
  Ban,
  Clock,
  CreditCard,
  Globe,
  Lock,
  Plus,
  Shield,
  ShoppingBag,
  Trash2,
  Pencil,
  UserPlus,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useTheme } from '../../../contexts/ThemeContext';
import { usePlatform } from '../../../contexts/PlatformContext';
import { useToast } from '../../../contexts/ToastContext';
import { EmptyState } from '../../../components/common/EmptyState';
import { storefrontUrl } from '../../../utils/storefrontRouting';
import { Modal } from '../../../components/common/Modal';
import {
  OrderStatus,
  Organization,
  StaffPermissionKey,
  StoreProfile,
} from '../../../types/metjar';
import {
  ORDER_STATUS_LABELS,
  PAYMENT_STATUS_LABELS,
  PERMISSION_LABELS,
  formatCurrency,
  formatDateTime,
  t,
} from '../../../utils/i18n';
import { playNewOrderChime } from '../../../utils/soundAlert';
import { allowedOrderTransitions } from '../../../services/orderStatus';
import { parsePosMarker, posOrderTypeLabel, posPaymentLabel } from '../../../services/groceryPos';
import { carPickupLabel } from '../../../services/carPickup';
import { defaultPaymentGateway, electronicCheckoutAvailable, paymentServerEnabled } from '../../../services/paymentGateway';
import { getMoyasarServerStatus, refundServerPayment, saveMoyasarSecretOnServer } from '../../../services/paymentServerClient';
import { computeCustomerStats, saveCustomerDoc } from '../../../services/firestoreDataService';
import {
  CASHIER_ONLY_PERMISSIONS, creditAccounts, decodePosSettings,
  loyaltyBalance, phoneKey,
} from '../../../services/posPhase3';
import { generateId } from '../../../services/storageService';
import {
  ConfirmDeleteModal,
  PendingDelete,
} from '../../../components/common/ConfirmDeleteModal';
import {
  BUSINESS_TYPE_PROFILES,
  resolveBusinessType,
} from '../../../services/businessTypes';
import { AppointmentsSection } from './SiteContentSection';
import { allBranchesOptionLabel, employeeCanSeeBranch, visibleBranchesForSession } from '../../../services/employeeAccess';

const ALL_PERMISSIONS: StaffPermissionKey[] = [
  'orders.view',
  'orders.update_status',
  'products.view',
  'products.manage',
  'inventory.manage',
  'reports.view',
  'pos.cashier',
];

const ORDER_FLOW: OrderStatus[] = [
  'new',
  'confirming',
  'preparing',
  'ready_for_pickup',
  'out_for_delivery',
  'completed',
  'cancelled',
];

export const StaffSection: React.FC<{ org: Organization }> = ({ org }) => {
  const { language } = useTheme();
  const { db, inviteEmployee, revokeInvitation, updateStaffAccount, deleteEmployee } = usePlatform();
  const { showToast } = useToast();

  const employeeList = db.accounts.filter((a) => a.orgId === org.id && a.role === 'employee');
  const employeeInvites = db.invitations.filter(
    (inv) => inv.organizationId === org.id && inv.targetRole === 'employee'
  );
  const branches = db.branches.filter((b) => b.orgId === org.id);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<null | { id: string; name: string; branchIds: string[]; permissions: StaffPermissionKey[]; isActive: boolean }>(null);
  const [pendingDelete, setPendingDelete] = useState<PendingDelete | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [branchIds, setBranchIds] = useState<string[]>([]);
  const [permissions, setPermissions] = useState<StaffPermissionKey[]>([
    'orders.view',
    'orders.update_status',
  ]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const invitation = await inviteEmployee(org.id, {
        name,
        email,
        branchIds,
        permissions,
      });
      // No email is actually sent: the invitation only exists in
      // Firestore, so the manager must tell the employee themselves.
      showToast(
        t(
          language,
          `تم إنشاء دعوة الموظف ${invitation.invitedEmail}. لا يُرسل بريد تلقائياً؛ أخبر الموظف أن يدخل من مكان الدخول الواحد في موقعي الإلكتروني بنفس هذا البريد، وستفتح لوحته تلقائياً.`,
          `Employee invitation created for ${invitation.invitedEmail}. No email is sent automatically; tell the employee to sign in from the employee portal with this exact email.`
        ),
        'success'
      );
      setModalOpen(false);
      setName('');
      setEmail('');
      setBranchIds([]);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">{t(language, 'الموظفون', 'Employees')}</h2>
          <p className="text-xs text-stone-500">
            {t(
              language,
              'ادعُ موظفيك بالبريد، وحدد لكل واحد فرعه والمهام المسموحة له فقط.',
              'Invite your employees by email, and set each one\'s branch and allowed tasks.'
            )}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#C9A227] text-[#171512] text-sm font-semibold"
        >
          <UserPlus className="w-4 h-4" />
          <span>{t(language, 'دعوة موظف', 'Invite Employee')}</span>
        </button>
      </div>

      {employeeInvites.length > 0 && (
        <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-5 space-y-3">
          <div>
            <h3 className="text-sm font-bold">{t(language, 'الدعوات', 'Invitations')}</h3>
            <p className="text-xs text-stone-500 mt-0.5">
              {t(language, 'الدعوات التي أنشأتها ومن فعّل حسابه منها. لا يُرسل بريد تلقائياً؛ أخبر كل موظف أن يدخل بنفس بريده المدعو.', 'Invitations you created and who has activated their account. No email is sent automatically; tell each employee to sign in with their invited email.')}
            </p>
          </div>
          <div className="space-y-2.5">
            {employeeInvites.map((inv) => (
              <div
                key={inv.id}
                className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-lg border border-stone-100 dark:border-stone-800 bg-[#FAF7F0] dark:bg-stone-950 text-xs"
              >
                <div>
                  <div className="font-bold text-sm">{inv.invitedName}</div>
                  <div className="text-stone-500 font-mono-num">{inv.invitedEmail}</div>
                  <div className="text-stone-500 mt-1">
                    {inv.permissions.length} {t(language, 'صلاحية', 'permissions')} ·{' '}
                    {inv.branchIds.length === 0
                      ? t(language, 'كل الفروع', 'All branches')
                      : `${inv.branchIds.length} ${t(language, 'فرع', 'branches')}`}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1 font-semibold ${
                      inv.status === 'accepted'
                        ? 'text-emerald-600'
                        : inv.status === 'pending'
                          ? 'text-amber-600'
                          : 'text-rose-600'
                    }`}
                  >
                    <Clock className="w-3.5 h-3.5" />
                    {inv.status === 'pending'
                      ? t(language, 'بانتظار التفعيل', 'Pending')
                      : inv.status === 'accepted'
                        ? t(language, 'مقبولة', 'Accepted')
                        : inv.status === 'expired'
                          ? t(language, 'منتهية', 'Expired')
                          : t(language, 'ملغاة', 'Revoked')}
                  </span>
                  {inv.status === 'pending' && (
                    <button
                      type="button"
                      onClick={() => {
                        void revokeInvitation(org.id, inv.id)
                          .then(() =>
                            showToast(t(language, 'تم إلغاء دعوة الموظف.', 'Employee invitation revoked.'), 'info')
                          )
                          .catch((err) =>
                            showToast(err instanceof Error ? err.message : 'Error', 'error')
                          );
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-rose-200 dark:border-rose-800 text-rose-600"
                    >
                      <Ban className="w-3.5 h-3.5" />
                      <span>{t(language, 'إلغاء', 'Revoke')}</span>
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {employeeList.length === 0 && employeeInvites.length === 0 ? (
        <EmptyState
          icon={Users}
          title={t(language, 'لا يوجد موظفون بعد', 'No employees yet')}
          description={t(language, 'سيظهر موظفوك ودعواتهم هنا بعد إنشاء أول دعوة، ليتمكنوا من مساعدتك في الطلبات والمخزون.', 'Your employees and their invitations will appear here after you create the first invite, so they can help with orders and stock.')}
          actionLabel={t(language, 'دعوة موظف', 'Invite Employee')}
          onAction={() => setModalOpen(true)}
        />
      ) : employeeList.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {employeeList.map((st) => (
            <div key={st.id} className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-5 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-bold">{st.name}</h3>
                  <p className="text-xs text-stone-500 font-mono-num">{st.email}</p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    void updateStaffAccount(org.id, st.id, { isActive: !st.isActive })
                      .then(() =>
                        showToast(
                          t(
                            language,
                            st.isActive ? 'تم تعطيل حساب الموظف.' : 'تم تفعيل حساب الموظف.',
                            st.isActive ? 'Employee account disabled.' : 'Employee account enabled.'
                          ),
                          'success'
                        )
                      )
                      .catch((err) =>
                        showToast(err instanceof Error ? err.message : 'Error', 'error')
                      );
                  }}
                  className={`text-xs font-semibold px-2.5 py-1 rounded border ${
                    st.isActive ? 'text-emerald-600 border-emerald-200' : 'text-rose-600 border-rose-200'
                  }`}
                >
                  {st.isActive ? t(language, 'نشط', 'Active') : t(language, 'معطل', 'Disabled')}
                </button>
              </div>
              <div className="text-xs text-stone-600 dark:text-stone-400">
                <span className="font-semibold">{t(language, 'الفروع المرتبطة:', 'Branches:')} </span>
                {st.branchIds.length === 0
                  ? t(language, 'غير مرتبط بفرع', 'No branches assigned')
                  : st.branchIds
                      .map((bid) => branches.find((b) => b.id === bid)?.name)
                      .filter(Boolean)
                      .join(' · ')}
              </div>
              <div className="text-xs text-stone-500">
                {st.permissions.length} {t(language, 'صلاحية مفعلة', 'enabled permissions')}
              </div>
              <div className="flex flex-wrap gap-2 pt-1">
                <button type="button" onClick={() => setEditing({ id: st.id, name: st.name, branchIds: [...st.branchIds], permissions: [...st.permissions], isActive: st.isActive })} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 text-xs font-semibold">
                  <Pencil className="w-3.5 h-3.5" />{t(language, 'تعديل الموظف ومهامه', 'Edit employee & tasks')}
                </button>
                <button type="button" onClick={() => setPendingDelete({
                  title: st.name,
                  description: t(language, 'سيُحذف الموظف نهائياً من مؤسستك ويفقد دخول لوحتها فوراً وصلاحياته وفروعه. حسابه الشخصي يبقى عميلاً عادياً. لا رجعة في هذا الإجراء إلا بدعوة جديدة.', 'The employee will be permanently removed from your organization and lose dashboard access, permissions and branches immediately. Their personal account stays as a customer.'),
                  run: () => deleteEmployee(org.id, st.id),
                  onDone: () => showToast(t(language, 'تم حذف الموظف من المؤسسة نهائياً.', 'Employee permanently removed.'), 'success'),
                })} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-rose-200 dark:border-rose-800 text-rose-600 text-xs font-semibold">
                  <Trash2 className="w-3.5 h-3.5" />{t(language, 'حذف الموظف', 'Delete employee')}
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : null}

      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title={t(language, 'دعوة موظف جديد', 'Invite New Employee')}>
        <form onSubmit={(e) => void handleCreate(e)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">{t(language, 'اسم الموظف *', 'Name *')}</label>
              <input type="text" required value={name} onChange={(e) => setName(e.target.value)} className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">{t(language, 'البريد الإلكتروني المدعو *', 'Invited Email *')}</label>
              <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm" />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1.5">{t(language, 'ربط الموظف بالفروع', 'Assign Branches')}</label>
            {branches.length === 0 ? (
              <p className="text-xs text-amber-600">{t(language, 'أضف فرعاً أولاً لتتمكن من ربط الموظف به.', 'Add a branch first to bind employee.')}</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {branches.map((b) => (
                  <label key={b.id} className="inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={branchIds.includes(b.id)}
                      onChange={(e) =>
                        setBranchIds(e.target.checked ? [...branchIds, b.id] : branchIds.filter((id) => id !== b.id))
                      }
                    />
                    <span>{b.name}</span>
                  </label>
                ))}
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1.5">{t(language, 'المهام والصلاحيات المسموحة', 'Allowed Permissions')}</label>
            <div className="space-y-2">
              {ALL_PERMISSIONS.map((perm) => (
                <label key={perm} className="flex items-start gap-2.5 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={permissions.includes(perm)}
                    onChange={(e) =>
                      setPermissions(
                        e.target.checked
                          ? perm === 'pos.cashier'
                            ? [...new Set([...permissions, ...CASHIER_ONLY_PERMISSIONS])]
                            : [...permissions, perm]
                          : permissions.filter((p) => p !== perm)
                      )
                    }
                    className="mt-0.5"
                  />
                  <span>
                    <strong className="block">{PERMISSION_LABELS[perm][language]}</strong>
                    <span className="text-stone-500">
                      {language === 'ar' ? PERMISSION_LABELS[perm].descAr : PERMISSION_LABELS[perm].descEn}
                    </span>
                  </span>
                </label>
              ))}
            </div>
          </div>

          <p className="text-[11px] text-stone-500">
            {t(
              language,
              'لن يُرسل بريد إلى الموظف. أخبره أن يفعّل حسابه من مكان الدخول الواحد في موقعي الإلكتروني (عندي دعوة؟) باستخدام كلمة مرور يختارها أو عبر Google بنفس البريد المدعو أعلاه.',
              'No email will be sent to the employee. Tell them to activate via the Employee Portal with their own password or Google, using the exact invited email above.'
            )}
          </p>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-lg border border-stone-200 dark:border-stone-700 text-sm">
              {t(language, 'إلغاء', 'Cancel')}
            </button>
            <button type="submit" disabled={submitting} className="px-5 py-2 rounded-lg bg-[#C9A227] disabled:opacity-50 text-[#171512] text-sm font-semibold">
              {t(language, 'إنشاء الدعوة', 'Create Invitation')}
            </button>
          </div>
        </form>
      </Modal>

      <Modal isOpen={editing !== null} onClose={() => setEditing(null)} title={t(language, 'تعديل الموظف ومهامه', 'Edit employee & tasks')}>
        {editing && (
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); setSubmitting(true); void updateStaffAccount(org.id, editing.id, { name: editing.name, branchIds: editing.branchIds, permissions: editing.permissions, isActive: editing.isActive }).then(() => { showToast(t(language, 'تم حفظ تعديلات الموظف.', 'Employee changes saved.'), 'success'); setEditing(null); }).catch((err) => showToast(err instanceof Error ? err.message : 'Error', 'error')).finally(() => setSubmitting(false)); }}>
            <div>
              <label className="block text-xs font-medium mb-1">{t(language, 'اسم الموظف *', 'Name *')}</label>
              <input required value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1.5">{t(language, 'الفروع', 'Branches')}</label>
              <div className="flex flex-wrap gap-2">
                {branches.map((b) => (
                  <label key={b.id} className="inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 cursor-pointer">
                    <input type="checkbox" checked={editing.branchIds.includes(b.id)} onChange={(e) => setEditing({ ...editing, branchIds: e.target.checked ? [...editing.branchIds, b.id] : editing.branchIds.filter((id) => id !== b.id) })} />
                    <span>{b.name}</span>
                  </label>
                ))}
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1.5">{t(language, 'المهام والصلاحيات', 'Tasks & permissions')}</label>
              <div className="space-y-2">
                {ALL_PERMISSIONS.map((perm) => (
                  <label key={perm} className="flex items-start gap-2.5 text-xs cursor-pointer">
                    <input type="checkbox" checked={editing.permissions.includes(perm)} onChange={(e) => setEditing({ ...editing, permissions: e.target.checked ? [...editing.permissions, perm] : editing.permissions.filter((x) => x !== perm) })} className="mt-0.5" />
                    <span><strong className="block">{PERMISSION_LABELS[perm][language]}</strong><span className="text-stone-500">{language === 'ar' ? PERMISSION_LABELS[perm].descAr : PERMISSION_LABELS[perm].descEn}</span></span>
                  </label>
                ))}
              </div>
            </div>
            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <input type="checkbox" checked={editing.isActive} onChange={(e) => setEditing({ ...editing, isActive: e.target.checked })} />
              {t(language, 'الحساب نشط (ألغِ التحديد لإيقافه)', 'Account active (uncheck to disable)')}
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEditing(null)} className="px-4 py-2 rounded-lg border border-stone-200 dark:border-stone-700 text-sm">{t(language, 'إلغاء', 'Cancel')}</button>
              <button type="submit" disabled={submitting} className="px-5 py-2 rounded-lg bg-[#C9A227] disabled:opacity-50 text-[#171512] text-sm font-semibold">{t(language, 'حفظ التعديلات', 'Save changes')}</button>
            </div>
          </form>
        )}
      </Modal>
      <ConfirmDeleteModal pending={pendingDelete} onClose={() => setPendingDelete(null)} onError={(m) => showToast(m, 'error')} />
    </div>
  );
};

export const PermissionsSection: React.FC<{ org: Organization }> = ({ org }) => {
  const { language } = useTheme();
  const { db, updateStaffAccount } = usePlatform();
  const { showToast } = useToast();

  const staffList = db.accounts.filter((a) => a.orgId === org.id && a.role === 'employee');
  const branches = db.branches.filter((b) => b.orgId === org.id);

  if (staffList.length === 0) {
    return (
      <div className="space-y-4">
        <div>
          <h2 className="text-lg font-bold">{t(language, 'صلاحيات الموظفين', 'Employee Permissions')}</h2>
          <p className="text-xs text-stone-500">
            {t(language, 'حدد ما يستطيع كل موظف رؤيته وفعله، وفي أي فرع.', 'Choose what each employee can see and do, and in which branch.')}
          </p>
        </div>
        <EmptyState
          icon={Shield}
          title={t(language, 'لا يوجد موظفون بعد', 'No employees yet')}
          description={t(language, 'عند إضافة موظفين من قسم «الموظفون» سيظهرون هنا لتحديد صلاحيات كل واحد منهم.', 'Once you add employees in the Employees section, they will appear here so you can set each one\'s permissions.')}
        />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-bold">{t(language, 'صلاحيات الموظفين', 'Employee Permissions')}</h2>
        <p className="text-xs text-stone-500">
          {t(language, 'حدد ما يستطيع كل موظف رؤيته وفعله، وفي أي فرع. لا يصل الموظفون أبداً لإعدادات الدفع أو حذف المؤسسة.', 'Choose what each employee can see and do, and in which branch. Employees never get access to payment settings or deleting the organization.')}
        </p>
      </div>

      <div className="space-y-4">
        {staffList.map((st) => (
          <div key={st.id} className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-stone-100 dark:border-stone-800">
              <div>
                <h3 className="font-bold">{st.name}</h3>
                <p className="text-xs text-stone-500 font-mono-num">{st.email}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                {branches.map((br) => {
                  const linked = st.branchIds.includes(br.id);
                  return (
                    <button
                      key={br.id}
                      type="button"
                      onClick={() => {
                        const nextBranches = linked
                          ? st.branchIds.filter((id) => id !== br.id)
                          : [...st.branchIds, br.id];
                        void updateStaffAccount(org.id, st.id, { branchIds: nextBranches })
                          .then(() =>
                            showToast(t(language, 'تم تحديث فروع الموظف.', 'Staff branches updated.'), 'info')
                          )
                          .catch((err) =>
                            showToast(err instanceof Error ? err.message : 'Error', 'error')
                          );
                      }}
                      className={`px-2.5 py-1 rounded text-xs font-semibold border ${
                        linked
                          ? 'bg-[#171512] text-white border-[#171512]'
                          : 'border-stone-200 dark:border-stone-700 text-stone-500'
                      }`}
                    >
                      {br.name}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  void updateStaffAccount(org.id, st.id, { permissions: [...CASHIER_ONLY_PERMISSIONS] })
                    .then(() => showToast(t(language,
                      `أصبح «${st.name}» كاشيراً فقط: يرى نقطة البيع والفواتير والوردية فقط، دون منتجات أو تقارير.`,
                      'Employee is now cashier-only.'), 'success'))
                    .catch((err) => showToast(err instanceof Error ? err.message : 'Error', 'error'));
                }}
                className="rounded-xl bg-[#C9A227] px-4 py-2.5 text-sm font-black text-[#171512]"
              >
                {t(language, 'اجعله كاشيراً فقط', 'Make cashier-only')}
              </button>
              {st.permissions.includes('pos.cashier') && (
                <span className="rounded-full bg-[#FAF3DC] px-3 py-1.5 text-xs font-black text-[#8A6508] dark:bg-stone-800">
                  {t(language, 'كاشير فقط الآن: نقطة البيع والفواتير والوردية', 'Cashier-only now: POS, invoices & shift')}
                </span>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {ALL_PERMISSIONS.map((perm) => {
                const enabled = st.permissions.includes(perm);
                return (
                  <label
                    key={perm}
                    className={`flex items-start gap-2.5 p-3 rounded-lg border cursor-pointer text-xs ${
                      enabled
                        ? 'border-[#C9A227] bg-[#C9A227]/5'
                        : 'border-stone-200 dark:border-stone-800'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={enabled}
                      onChange={() => {
                        // Cashier-only needs orders.view +
                        // orders.update_status to ring a sale under
                        // the published rules; ticking it pulls both in.
                        const nextPerms = enabled
                          ? st.permissions.filter((p) => p !== perm)
                          : perm === 'pos.cashier'
                            ? [...new Set([...st.permissions, ...CASHIER_ONLY_PERMISSIONS])]
                            : [...st.permissions, perm];
                        void updateStaffAccount(org.id, st.id, { permissions: nextPerms })
                          .then(() =>
                            showToast(t(language, 'تم تحديث الصلاحية.', 'Permission updated.'), 'success')
                          )
                          .catch((err) =>
                            showToast(err instanceof Error ? err.message : 'Error', 'error')
                          );
                      }}
                      className="mt-0.5"
                    />
                    <div>
                      <div className="font-semibold">{PERMISSION_LABELS[perm][language]}</div>
                      <div className="text-[11px] text-stone-500 mt-0.5">
                        {language === 'ar' ? PERMISSION_LABELS[perm].descAr : PERMISSION_LABELS[perm].descEn}
                      </div>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

export const OrdersSection: React.FC<{ org: Organization }> = ({ org }) => {
  const { language } = useTheme();
  const { db, session, hasPermission, soundAlertEnabled, setSoundAlertEnabled, updateOrderStatus } =
    usePlatform();
  const { showToast } = useToast();

  // Booking requests live inside Orders (محمد 2026-12-26): no separate
  // «المواعيد والحجز» menu item; a clear tab beside store orders.
  const [ordersTab, setOrdersTab] = useState<'store' | 'booking'>('store');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [branchFilter, setBranchFilter] = useState<string>('all');
  const [updatingOrderId, setUpdatingOrderId] = useState<string | null>(null);
  const [refundingOrderId, setRefundingOrderId] = useState<string | null>(null);

  const allBranches = db.branches.filter((b) => b.orgId === org.id);
  // Employee filters list ONLY assigned branches — never «جميع الفروع»
  // with other branches selectable (محمد 2026-12-26 screenshot).
  const branches = visibleBranchesForSession(allBranches, session?.role, session?.branchIds ?? []);
  const allOption = allBranchesOptionLabel(session?.role, session?.branchIds ?? [], allBranches.length);
  const canUpdateStatus = session?.role === 'organization_manager' || hasPermission('orders.update_status');

  const orders = useMemo(() => {
    return db.orders.filter((o) => {
      if (o.orgId !== org.id) return false;
      if (!employeeCanSeeBranch(session?.role, session?.branchIds ?? [], o.branchId)) {
        return false;
      }
      if (statusFilter !== 'all' && o.status !== statusFilter) return false;
      if (branchFilter !== 'all' && o.branchId !== branchFilter) return false;
      return true;
    });
  }, [db.orders, org.id, session, statusFilter, branchFilter]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">{t(language, 'الطلبات', 'Orders')}</h2>
          <p className="text-xs text-stone-500">
            {t(
              language,
              'طلبات عملائك في مكان واحد: تابعها وغيّر حالتها خطوة بخطوة. حالة الدفع لا تُعدَّل يدوياً.',
              'Your customers\' orders in one place: follow them and update their status step by step. Payment status cannot be edited by hand.'
            )}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            title={t(
              language,
              'عند التفعيل يُسمَع صوت فور وصول طلب جديد أثناء فتح اللوحة، ويُحفظ اختيارك على هذا الجهاز.',
              'When on, a chime plays as soon as a new order arrives while the dashboard is open; your choice is saved on this device.'
            )}
            onClick={() => {
              const next = !soundAlertEnabled;
              setSoundAlertEnabled(next);
              if (next) playNewOrderChime();
            }}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border text-xs font-semibold transition-colors ${
              soundAlertEnabled
                ? 'border-[#C9A227] bg-[#C9A227]/10 text-[#171512] dark:text-[#C9A227]'
                : 'border-stone-200 dark:border-stone-700 text-stone-500'
            }`}
          >
            {soundAlertEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            <span>
              {soundAlertEnabled
                ? t(language, 'التنبيه الصوتي مفعل', 'Sound Alerts On')
                : t(language, 'التنبيه الصوتي صامت', 'Sound Alerts Muted')}
            </span>
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2" role="tablist" aria-label={t(language, 'الطلبات والمواعيد', 'Orders and bookings')}>
        <button type="button" role="tab" aria-selected={ordersTab === 'store'} onClick={() => setOrdersTab('store')}
          className={`px-5 py-2.5 rounded-xl border-2 text-sm font-black ${ordersTab === 'store' ? 'border-[#C9A227] bg-[#C9A227] text-[#171512]' : 'border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900'}`}>
          {t(language, 'طلبات المتجر', 'Store orders')}
        </button>
        {session?.role === 'organization_manager' && (
        <button type="button" role="tab" aria-selected={ordersTab === 'booking'} onClick={() => setOrdersTab('booking')}
          className={`px-5 py-2.5 rounded-xl border-2 text-sm font-black ${ordersTab === 'booking' ? 'border-[#C9A227] bg-[#C9A227] text-[#171512]' : 'border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900'}`}>
          {t(language, 'مواعيد وحجز', 'Appointments & booking')}
        </button>
        )}
      </div>

      {ordersTab === 'booking' && session?.role === 'organization_manager' ? (
        <AppointmentsSection org={org} embedded />
      ) : (
      <>
      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <select
          value={branchFilter}
          onChange={(e) => setBranchFilter(e.target.value)}
          className="rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2 text-xs font-semibold"
        >
          <option value="all">{t(language, allOption.ar, allOption.en)}</option>
          {branches.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2 text-xs font-semibold"
        >
          <option value="all">{t(language, 'كل الحالات', 'All Statuses')}</option>
          {ORDER_FLOW.map((st) => (
            <option key={st} value={st}>
              {ORDER_STATUS_LABELS[st][language]}
            </option>
          ))}
        </select>
      </div>

      {orders.length === 0 ? (
        <EmptyState
          icon={ShoppingBag}
          title={t(language, 'لا توجد طلبات هنا', 'No orders here')}
          description={t(language, 'عندما يطلب عميل من متجرك سيظهر طلبه هنا فوراً. إن كنت تستخدم الفلاتر بالأعلى، جرّب إظهار كل الطلبات.', 'When a customer orders from your store, their order will appear here right away. If you are using the filters above, try showing all orders.')}
        />
      ) : (
        <div className="space-y-4">
          {orders.map((ord) => (
            <div key={ord.id} className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono-num text-base font-bold text-[#171512] dark:text-white">
                      {ord.orderNumber}
                    </span>
                    <span className="text-xs text-stone-400">·</span>
                    <span className="text-xs font-semibold text-[#8A6508] dark:text-[#C9A227]">
                      {ORDER_STATUS_LABELS[ord.status][language]}
                    </span>
                    <span className="text-xs text-stone-400">·</span>
                    <span className="text-xs text-stone-500">{ord.branchName}</span>
                  </div>
                  <div className="mt-1 text-xs text-stone-600 dark:text-stone-400">
                    {ord.customerName} · <span className="font-mono-num">{ord.customerPhone}</span> ·{' '}
                    {posOrderTypeLabel(ord.notes)
                      ? `${posOrderTypeLabel(ord.notes)![language]}${ord.customerAddress ? ` — ${ord.customerAddress}` : ''}`
                      : ord.fulfillmentType === 'delivery'
                        ? `${t(language, 'توصيل:', 'Delivery:')} ${ord.customerAddress}`
                        : carPickupLabel(ord.notes, language) ?? t(language, 'استلام من الفرع', 'Branch Pickup')}
                  </div>
                  <div className="mt-1 text-[11px] text-stone-400 flex items-center gap-1.5">
                    <Lock className="w-3 h-3" />
                    <span className={ord.paymentStatus === 'failed' ? 'font-bold text-rose-600' : ord.paymentStatus === 'paid_test' || posPaymentLabel(ord.notes) ? 'font-bold text-emerald-600' : ''}>{posPaymentLabel(ord.notes)?.[language] ?? PAYMENT_STATUS_LABELS[ord.paymentStatus][language]}{ord.paymentStatus === 'failed' ? t(language, ' — لا تجهّز الطلب حتى يدفع العميل أو يختار الاستلام', ' — do not prepare until the customer pays') : ''}</span>
                    <span>·</span>
                    <span className="tabular-nums">{formatDateTime(ord.createdAt, language)}</span>
                  </div>
                </div>

                <div className="text-end">
                  <div className="text-lg font-bold font-mono-num text-[#171512] dark:text-white">
                    {formatCurrency(ord.grandTotal, org.currency, language)}
                  </div>
                  <div className="text-[11px] text-stone-500 tabular-nums">
                    {t(language, 'خصم:', 'Discount:')} {formatCurrency(ord.discountTotal, org.currency, language)} ·{' '}
                    {(parsePosMarker(ord.notes)?.taxAmount ?? 0) > 0 && (
                      <>{t(language, `ضريبة ${parsePosMarker(ord.notes)?.taxPercent ?? 0}٪:`, `Tax ${parsePosMarker(ord.notes)?.taxPercent ?? 0}%:`)} {formatCurrency(parsePosMarker(ord.notes)!.taxAmount!, org.currency, language)} ·{' '}</>
                    )}
                    {t(language, 'توصيل:', 'Delivery:')} {formatCurrency(ord.deliveryFee, org.currency, language)}
                  </div>
                </div>
              </div>

              {/* Order Items */}
              <div className="rounded-lg bg-[#FAF7F0] dark:bg-stone-950 p-3 space-y-1.5 text-xs">
                {ord.items.map((item, i) => (
                  <div key={i} className="flex justify-between gap-2">
                    <div>
                      <span className="font-semibold">
                        {item.quantity}× {item.productName}
                      </span>
                      {(item.selectedOptions.length > 0 || item.selectedAddons.length > 0) && (
                        <span className="text-stone-500 ms-2">
                          {[
                            ...item.selectedOptions.map((o) => `${o.groupName}: ${o.choiceLabel}`),
                            ...item.selectedAddons.map((a) => `+ ${a.itemLabel}`),
                          ].join(' · ')}
                        </span>
                      )}
                    </div>
                    <span className="font-mono-num font-semibold">
                      {formatCurrency(item.lineTotal, org.currency, language)}
                    </span>
                  </div>
                ))}
              </div>

              {/* Status Controls: only lifecycle-valid next states */}
              {canUpdateStatus && allowedOrderTransitions(ord.status, ord.fulfillmentType).length > 0 && (
                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-stone-100 dark:border-stone-800">
                  <span className="text-xs text-stone-500 me-1">{t(language, 'تغيير الحالة:', 'Set Status:')}</span>
                  {allowedOrderTransitions(ord.status, ord.fulfillmentType).map((st) => (
                    <button
                      key={st}
                      type="button"
                      disabled={updatingOrderId === ord.id}
                      onClick={async () => {
                        setUpdatingOrderId(ord.id);
                        try {
                          await updateOrderStatus(org.id, ord.id, st);
                          showToast(
                            t(language, `تم تحديث الطلب ${ord.orderNumber} إلى "${ORDER_STATUS_LABELS[st].ar}".`, `Order updated to ${ORDER_STATUS_LABELS[st].en}.`),
                            'success'
                          );
                        } catch (err) {
                          showToast(err instanceof Error ? err.message : 'Error', 'error');
                        } finally {
                          setUpdatingOrderId(null);
                        }
                      }}
                      className="px-2.5 py-1 rounded text-xs font-semibold border transition-colors border-stone-200 dark:border-stone-700 hover:border-[#C9A227] disabled:opacity-50"
                    >
                      {updatingOrderId === ord.id
                        ? t(language, 'جاري التحديث...', 'Updating...')
                        : ORDER_STATUS_LABELS[st][language]}
                    </button>
                  ))}
                </div>
              )}

              {paymentServerEnabled() && session?.role === 'organization_manager' &&
                ['paid_verified', 'partially_refunded'].includes(ord.paymentStatus) && (
                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-stone-100 dark:border-stone-800">
                  <span className="text-xs text-stone-500">
                    {t(language, 'استرجاع خادمي عبر ميسر لمدير المؤسسة فقط:', 'Server refund via Moyasar, organization manager only:')}
                  </span>
                  <button
                    type="button"
                    disabled={refundingOrderId === ord.id}
                    onClick={async () => {
                      const remaining = Math.max(0, ord.grandTotal - (ord.refundedAmount ?? 0));
                      const amountText = window.prompt(
                        t(language, `مبلغ الاسترجاع بالريال (المتبقي ${remaining.toFixed(2)}). اتركه فارغاً لاسترجاع المتبقي كاملاً.`, `Refund amount in SAR (remaining ${remaining.toFixed(2)}). Leave empty for full remaining.`),
                        ''
                      );
                      if (amountText === null) return;
                      const reason = window.prompt(t(language, 'سبب الاسترجاع (اختياري):', 'Refund reason (optional):'), '') ?? '';
                      setRefundingOrderId(ord.id);
                      try {
                        const result = await refundServerPayment({
                          orgId: org.id,
                          orderId: ord.id,
                          amountSar: amountText.trim() ? Number(amountText) : undefined,
                          reason,
                          idempotencyKey: `refund_${ord.id}_${Date.now().toString(36)}`,
                        });
                        showToast(
                          t(language, `تم الاسترجاع خادمياً، حالة الدفع الآن: ${result.paymentStatus}`, `Refund completed server-side: ${result.paymentStatus}`),
                          'success'
                        );
                      } catch (err) {
                        showToast(err instanceof Error ? err.message : 'تعذر الاسترجاع', 'error');
                      } finally {
                        setRefundingOrderId(null);
                      }
                    }}
                    className="px-2.5 py-1 rounded text-xs font-semibold border border-rose-200 text-rose-700 hover:border-rose-400 disabled:opacity-50"
                  >
                    {refundingOrderId === ord.id ? t(language, 'جاري الاسترجاع...', 'Refunding...') : t(language, 'استرجاع عبر ميسر', 'Refund via Moyasar')}
                  </button>
                </div>
              )}

              {/* Timeline */}
              <div className="pt-2 border-t border-stone-100 dark:border-stone-800">
                <div className="text-[11px] font-semibold text-stone-500 mb-1.5">
                  {t(language, 'السجل الزمني للطلب', 'Order Timeline')}
                </div>
                <div className="flex flex-wrap gap-x-5 gap-y-1 text-[11px] text-stone-500">
                  {ord.timeline.map((entry, idx) => (
                    <span key={idx}>
                      <strong className="text-[#171512] dark:text-stone-300">
                        {ORDER_STATUS_LABELS[entry.status][language]}
                      </strong>{' '}
                      ({entry.actorName} · {formatDateTime(entry.timestamp, language)})
                    </span>
                  ))}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
      </>
      )}
    </div>
  );
};

export const CustomersSection: React.FC<{ org: Organization }> = ({ org }) => {
  const { language } = useTheme();
  const { db } = usePlatform();
  const { showToast } = useToast();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [saving, setSaving] = useState(false);
  // Stored ordersCount/totalSpent stay zero by design (a customer may
  // never write their own stats), so derive both from the org's live
  // orders instead of displaying the stored zeros.
  const customers = useMemo(
    () =>
      computeCustomerStats(
        db.customers.filter((c) => c.orgId === org.id),
        db.orders.filter((o) => o.orgId === org.id)
      ),
    [db.customers, db.orders, org.id]
  );
  const orgOrders = useMemo(
    () => db.orders.filter((o) => o.orgId === org.id),
    [db.orders, org.id]
  );
  const accounts = useMemo(
    () => creditAccounts(db.orders, org.id, new Date().toISOString().slice(0, 10)),
    [db.orders, org.id]
  );
  const store = db.stores.find((st) => st.orgId === org.id);
  const posSettings = decodePosSettings(store?.palette.posJson);

  const addCustomer = async () => {
    if (name.trim().length < 2) {
      showToast(t(language, 'اكتب اسم العميل.', 'Enter the customer name.'), 'error');
      return;
    }
    if (phone.replace(/[^0-9]/g, '').length < 9) {
      showToast(t(language, 'اكتب رقم جوال صحيحاً للعميل.', 'Enter a valid mobile.'), 'error');
      return;
    }
    const existing = customers.find((c) => phoneKey(c.phone) === phoneKey(phone));
    if (existing) {
      showToast(t(language,
        `هذا الجوال محفوظ أصلاً باسم «${existing.name}» حتى لا يتكرر العميل.`,
        'This mobile is already saved.'), 'info');
      return;
    }
    setSaving(true);
    try {
      const id = generateId('cust');
      await saveCustomerDoc({
        id, orgId: org.id, uid: id,
        name: name.trim(), phone: phone.trim(), lastAddress: address.trim(),
        ordersCount: 0, totalSpent: 0, lastOrderAt: new Date().toISOString(),
      });
      showToast(t(language, `أُضيف العميل «${name.trim()}» وحُفظ.`, 'Customer added.'), 'success');
      setName(''); setPhone(''); setAddress('');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر حفظ العميل؛ حاول مجدداً.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const inputClass =
    'w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2.5 text-sm outline-none focus:border-[#C9A227]';

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-bold">{t(language, 'العملاء', 'Customers')}</h2>
        <p className="text-xs text-stone-500">
          {t(language, 'أضف عميلاً يدوياً، وتابع طلباته وإنفاقه وحسابه الآجل ونقاط ولائه. عملاء المتجر يظهرون تلقائياً بعد أول طلب.', 'Add a customer manually and follow their orders, spending, credit account and loyalty points.')}
        </p>
      </div>

      <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-5">
        <h3 className="mb-3 flex items-center gap-2 font-bold">
          <UserPlus className="h-5 w-5 text-[#C9A227]" />
          {t(language, 'إضافة عميل يدوياً', 'Add a customer manually')}
        </h3>
        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-bold">{t(language, 'اسم العميل *', 'Customer name *')}</label>
            <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold">{t(language, 'الجوال *', 'Mobile *')}</label>
            <input className={inputClass} value={phone} inputMode="tel"
              onChange={(e) => setPhone(e.target.value)} placeholder="05xxxxxxxx" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold">{t(language, 'العنوان (اختياري)', 'Address (optional)')}</label>
            <input className={inputClass} value={address} onChange={(e) => setAddress(e.target.value)} />
          </div>
        </div>
        <button type="button" disabled={saving} onClick={() => void addCustomer()}
          className="mt-3 flex items-center gap-2 rounded-xl bg-[#C9A227] px-5 py-3 font-black text-[#171512] disabled:opacity-40">
          <UserPlus className="h-4 w-4" /> {saving ? '…' : t(language, 'إضافة العميل', 'Add customer')}
        </button>
      </div>

      {accounts.length > 0 && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 dark:border-amber-800 dark:bg-amber-950/40">
          <h3 className="font-black text-amber-900 dark:text-amber-100">
            {t(language,
              `حسابات آجلة مفتوحة: ${accounts.length} عميل بإجمالي ${formatCurrency(accounts.reduce((sum, a) => sum + a.pendingTotal, 0), org.currency, language)} — السداد والمتابعة من بطاقة العملاء في الكاشير.`,
              `Open credit accounts: ${accounts.length}`)}
          </h3>
          <div className="mt-2 flex flex-wrap gap-2">
            {accounts.map((account) => (
              <span key={account.phoneKey} className="rounded-full bg-white px-3 py-1.5 text-xs font-black dark:bg-stone-900">
                {account.customerName}: {formatCurrency(account.pendingTotal, org.currency, language)}
                {account.overdueCount > 0 ? ` · ${t(language, 'متأخر', 'overdue')}` : ''}
              </span>
            ))}
          </div>
        </div>
      )}

      {customers.length === 0 ? (
        <EmptyState
          icon={Users}
          title={t(language, 'لا يوجد عملاء بعد', 'No customers yet')}
          description={t(language, 'أضف أول عميل يدوياً من الأعلى، أو سيظهر عملاؤك هنا تلقائياً بعد أول طلب حقيقي من متجرك.', 'Add your first customer manually above, or customers appear automatically after their first store order.')}
        />
      ) : (
        <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-stone-200 dark:border-stone-800 text-xs text-stone-500">
                <th className="py-3 px-4 text-start">{t(language, 'العميل', 'Customer')}</th>
                <th className="py-3 px-4 text-start">{t(language, 'رقم الجوال', 'Phone')}</th>
                <th className="py-3 px-4 text-start">{t(language, 'آخر عنوان', 'Last Address')}</th>
                <th className="py-3 px-4 text-start">{t(language, 'عدد الطلبات', 'Orders')}</th>
                <th className="py-3 px-4 text-start">{t(language, 'حساب آجل مفتوح', 'Open credit')}</th>
                {posSettings.loyaltyEnabled && (
                  <th className="py-3 px-4 text-start">{t(language, 'نقاط الولاء', 'Loyalty points')}</th>
                )}
                <th className="py-3 px-4 text-end">{t(language, 'إجمالي الإنفاق', 'Total Spent')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
              {customers.map((c) => {
                const account = accounts.find((a) => a.phoneKey === phoneKey(c.phone));
                const balance = loyaltyBalance(orgOrders, c.phone);
                return (
                  <tr key={c.id}>
                    <td className="py-3 px-4 font-semibold">{c.name}</td>
                    <td className="py-3 px-4 font-mono-num">{c.phone}</td>
                    <td className="py-3 px-4 text-xs text-stone-500">{c.lastAddress || '-'}</td>
                    <td className="py-3 px-4 tabular-nums">{c.ordersCount}</td>
                    <td className="py-3 px-4 font-bold text-amber-700">
                      {account
                        ? `${formatCurrency(account.pendingTotal, org.currency, language)} (${account.pending.length})`
                        : '-'}
                    </td>
                    {posSettings.loyaltyEnabled && (
                      <td className="py-3 px-4 font-bold">{balance.balance}</td>
                    )}
                    <td className="py-3 px-4 text-end font-mono-num font-semibold">
                      {formatCurrency(c.totalSpent, org.currency, language)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

export const PaymentSettingsSection: React.FC<{ org: Organization; store: StoreProfile }> = ({
  org,
  store,
}) => {
  const { language } = useTheme();
  const { savePaymentGateway } = usePlatform();
  const { showToast } = useToast();
  const initial = store.paymentGateway ?? defaultPaymentGateway();
  const [enabled, setEnabled] = useState(initial.enabled);
  const [mode, setMode] = useState<'test' | 'live'>(initial.mode);
  const [publishableKey, setPublishableKey] = useState(initial.publishableKey);
  const [saving, setSaving] = useState(false);
  const [secretKey, setSecretKey] = useState('');
  const [webhookToken, setWebhookToken] = useState('');
  const [serverStatus, setServerStatus] = useState<{ configured: boolean; mode: 'test' | 'live' | null; webhookConfigured: boolean } | null>(null);
  const serverEnabled = paymentServerEnabled();
  useEffect(() => {
    if (!serverEnabled) return;
    let cancelled = false;
    void getMoyasarServerStatus(org.id)
      .then((status) => { if (!cancelled) setServerStatus(status); })
      .catch(() => { if (!cancelled) setServerStatus(null); });
    return () => { cancelled = true; };
  }, [org.id, serverEnabled]);
  const liveCheckout = electronicCheckoutAvailable(store.paymentGateway);
  const statusLabel = !store.paymentGateway?.publishableKey
    ? t(language, 'غير مربوط بعد', 'Not linked yet')
    : store.paymentGateway.mode === 'live'
      ? serverEnabled
        ? t(language, 'مربوط — خادم الدفع مفعّل', 'Linked — payment server enabled')
        : t(language, 'مربوط — بانتظار خادم الدفع الحقيقي', 'Linked — awaiting the real-payment server')
      : liveCheckout
        ? t(language, 'مربوط — وضع اختبار يعمل', 'Linked — test mode working')
        : t(language, 'مربوط — الدفع الإلكتروني متوقف', 'Linked — electronic payment off');

  return (
    <div className="max-w-3xl space-y-6">
      <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-6 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-[#C9A227]/10 text-[#8A6508] dark:text-[#C9A227] flex items-center justify-center">
              <CreditCard className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold">{t(language, 'بوابة الدفع — ميسر Moyasar', 'Payment Gateway — Moyasar')}</h2>
              <p className="text-xs text-stone-500">
                {t(language, 'عميلك يدفع بمدى وApple Pay وبطاقات، والمال يذهب لحساب مؤسستك أنت عند ميسر لا لحساب المنصة.', 'Your customer pays by mada, Apple Pay and cards; the money goes to your own Moyasar account, not the platform.')}
              </p>
            </div>
          </div>
          <span className="text-xs font-semibold text-amber-600">{statusLabel}</span>
        </div>

        <div className="rounded-lg bg-[#FAF7F0] dark:bg-stone-950 border border-stone-200 dark:border-stone-800 p-4 space-y-2 text-xs text-stone-600 dark:text-stone-300 leading-relaxed">
          <p className="font-bold text-[#171512] dark:text-white">
            {t(language, 'خطوات سهلة:', 'Easy steps:')}
          </p>
          <ol className="list-decimal list-inside space-y-1">
            <li>{t(language, 'افتح حساب تاجر باسم مؤسستك عند ميسر (moyasar.com) بسجلك وحسابك البنكي.', 'Open a merchant account for your organization at Moyasar (moyasar.com).')}</li>
            <li>{serverEnabled
              ? t(language, 'انسخ المفتاح القابل للنشر هنا، ثم المفتاح السري ورمز Webhook في قسم الخادم بالأسفل؛ يُرسلان مرة واحدة للخادم ويُحفظان مشفرين ولا يظهران مجدداً.', 'Paste the publishable key here, then the secret key and webhook token in the server section below; they are sent once to the server, encrypted, and never shown again.')
              : t(language, 'من لوحة ميسر انسخ «المفتاح القابل للنشر» فقط والصقه هنا. لا تدخل المفتاح السري في موقعي الإلكتروني أبداً قبل تفعيل خادم الدفع.', 'Copy only the publishable key from Moyasar and paste it here. Never enter the secret key before the payment server is enabled.')}</li>
            <li>{serverEnabled
              ? t(language, 'جرّب وضع الاختبار أولاً بمفاتيح pk_test_/sk_test_ وبطاقات ميسر التجريبية، ثم بدّل للحقيقي بعد نجاح طلب كامل واسترجاعه.', 'Test first with pk_test_/sk_test_ keys and Moyasar test cards, then switch to live after a full order and refund succeed.')
              : t(language, 'فعّل الدفع الإلكتروني بوضع الاختبار وجرّب طلباً: لا خصم حقيقي. الدفع الحقيقي يبدأ بعد خادم آمن يتحقق من المبلغ ويستقبل تأكيد ميسر.', 'Enable test mode and try an order: no real charge. Real payment starts after a secure server verifies amounts and receives Moyasar confirmation.')}</li>
          </ol>
          <p>{t(language, 'بيانات بطاقة العميل تذهب لميسر مباشرة ولا تمر بموقعي الإلكتروني. المفتاح السري يُحفظ خادمياً مشفراً ولا يُقرأ من المتصفح.', 'Card data goes straight to Moyasar and never through موقعي الإلكتروني. The secret key is encrypted server-side and cannot be read from the browser.')}</p>
        </div>

        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setSaving(true);
            try {
              await savePaymentGateway(org.id, {
                provider: 'moyasar',
                enabled,
                mode,
                publishableKey,
              });
              if (serverEnabled && secretKey.trim()) {
                const status = await saveMoyasarSecretOnServer({
                  orgId: org.id, mode, secretKey, webhookToken,
                });
                setServerStatus(status);
                setSecretKey('');
                setWebhookToken('');
              }
              showToast(
                serverEnabled
                  ? t(language, 'تم حفظ بوابة الدفع وإعداد الخادم المشفر. جرّب طلباً من متجرك.', 'Payment gateway and encrypted server setup saved. Try a store order.')
                  : mode === 'test'
                    ? t(language, 'تم حفظ بوابة الدفع بوضع الاختبار. جرّب طلباً من متجرك، لا خصم حقيقي.', 'Payment gateway saved in test mode. Try a store order; no real charge.')
                    : t(language, 'تم الحفظ. الدفع الحقيقي بانتظار خادم الدفع، ومتجرك يبقى بالدفع عند الاستلام حتى تفعيله.', 'Saved. Real payment awaits the payment server; your store stays cash-on-delivery until then.'),
                'success'
              );
            } catch (err) {
              showToast(err instanceof Error ? err.message : 'تعذر الحفظ', 'error');
            } finally {
              setSaving(false);
            }
          }}
          className="space-y-4 pt-2"
        >
          <div>
            <label className="block text-xs font-medium mb-1">
              {t(language, 'المفتاح القابل للنشر من ميسر (يبدأ بـ pk_)', 'Moyasar publishable key (starts with pk_)')}
            </label>
            <input
              type="text"
              dir="ltr"
              value={publishableKey}
              onChange={(e) => setPublishableKey(e.target.value)}
              placeholder={mode === 'test' ? 'pk_test_...' : 'pk_live_...'}
              className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm font-mono-num"
            />
            <p className="mt-1 text-[11px] text-rose-600 font-semibold">
              {t(language, 'تحذير: إن بدأ المفتاح بـ sk_ فهو سري، لا تلصقه هنا أبداً.', 'Warning: a key starting with sk_ is secret; never paste it here.')}
            </p>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setMode('test')}
              className={`py-2.5 px-3 rounded-lg border text-xs font-bold ${mode === 'test' ? 'border-[#C9A227] bg-[#C9A227]/10' : 'border-stone-200 dark:border-stone-700'}`}
            >
              {t(language, 'وضع اختبار — لا خصم', 'Test mode — no charge')}
            </button>
            <button
              type="button"
              onClick={() => setMode('live')}
              className={`py-2.5 px-3 rounded-lg border text-xs font-bold ${mode === 'live' ? 'border-[#C9A227] bg-[#C9A227]/10' : 'border-stone-200 dark:border-stone-700'}`}
            >
              {serverEnabled ? t(language, 'حقيقي — خصم فعلي', 'Live — real charge') : t(language, 'حقيقي — بانتظار الخادم', 'Live — awaiting server')}
            </button>
          </div>
          {serverEnabled ? (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 dark:border-emerald-800 dark:bg-emerald-950/30 p-3 space-y-3">
              <p className="text-xs font-bold">
                {serverStatus?.configured
                  ? t(language, `خادم الدفع مربوط (${serverStatus.mode === 'live' ? 'حقيقي' : 'اختبار'}) وWebhook مهيأ. اترك الحقلين فارغين إن لم تغيّر المفاتيح.`, 'Payment server linked and webhook configured. Leave both fields empty unless rotating keys.')
                  : t(language, 'خادم الدفع مفعّل: أدخل المفتاح السري ورمز Webhook مرة واحدة لحفظهما مشفرين خادمياً.', 'Payment server enabled: enter the secret key and webhook token once to store them encrypted server-side.')}
              </p>
              <input
                type="password"
                dir="ltr"
                autoComplete="off"
                value={secretKey}
                onChange={(e) => setSecretKey(e.target.value)}
                placeholder={mode === 'test' ? 'sk_test_...' : 'sk_live_...'}
                className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm font-mono-num"
              />
              <input
                type="password"
                dir="ltr"
                autoComplete="off"
                value={webhookToken}
                onChange={(e) => setWebhookToken(e.target.value)}
                placeholder={t(language, 'رمز Webhook السري (16 حرفاً على الأقل، نفسه في ميسر)', 'Webhook secret token (16+ chars, same in Moyasar)')}
                className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm font-mono-num"
              />
            </div>
          ) : (
            <p className="rounded-lg border border-amber-200 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/30 p-3 text-xs font-semibold">
              {t(language, 'خادم الدفع الحقيقي مجهز في الكود وغير منشور بعد؛ لا تدخل المفتاح السري الآن. يظهر حقلاه هنا بعد تفعيل صاحب المنصة Blaze ونشر الخادم.', 'The real payment server is prepared in code but not deployed yet; do not enter the secret key now. Its fields appear after Blaze and server deployment.')}
            </p>
          )}
          <label className="flex items-center justify-between gap-3 rounded-lg border border-stone-200 dark:border-stone-700 px-3 py-2.5 text-sm font-semibold cursor-pointer">
            <span>{t(language, 'تفعيل الدفع الإلكتروني في متجري', 'Enable electronic payment in my store')}</span>
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
              className="h-5 w-5 accent-[#C9A227]"
            />
          </label>
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2.5 rounded-lg bg-[#171512] hover:bg-[#8A6508] disabled:opacity-50 text-white text-sm font-bold transition-colors"
          >
            {saving ? t(language, 'جاري الحفظ...', 'Saving...') : t(language, 'حفظ بوابة الدفع', 'Save payment gateway')}
          </button>
        </form>
      </div>
    </div>
  );
};

export const DomainsSection: React.FC<{ org: Organization; store: StoreProfile }> = ({
  org,
  store,
}) => {
  const { language } = useTheme();
  const { db, addCustomDomain, deleteCustomDomain } = usePlatform();
  const { showToast } = useToast();

  const domains = db.domains.filter((d) => d.orgId === org.id);
  const [domainInput, setDomainInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<PendingDelete | null>(null);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await addCustomDomain(org.id, domainInput);
      setDomainInput('');
      showToast(
        t(
          language,
          'تم تسجيل طلب النطاق. تنبيه: هذا لا يحجز النطاق ولا يخدم متجرك بعد؛ رابطك الافتراضي بالأعلى هو العنوان العامل حتى تُفعَّل خدمة النطاقات.',
          'Domain request recorded. Note: this does not reserve the domain or serve your store yet; your default link above is the working address until the domain service is activated.'
        ),
        'success'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h2 className="text-lg font-bold">{t(language, 'رابط المتجر', 'Store Link')}</h2>
        <p className="text-xs text-stone-500">
          {t(language, 'هذا هو عنوان متجرك على الإنترنت الذي تشاركه مع عملائك.', 'This is your store\'s address on the internet to share with customers.')}
        </p>
      </div>
      <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-6 space-y-2">
        <div className="text-xs text-stone-500">{t(language, 'الرابط الافتراضي المجاني (العامل الآن)', 'Free Default Storefront URL (working now)')}</div>
        <div className="font-mono-num text-sm font-bold text-[#8A6508] dark:text-[#C9A227]">
          {storefrontUrl(store.slug, window.location.origin)}
        </div>
        <p className="text-xs text-stone-500">
          {t(language, 'شارك هذا الرابط مع عملائك؛ هو العنوان الذي يفتح متجرك فعلياً اليوم.', 'Share this link with your customers; it is the address that actually opens your store today.')}
        </p>
      </div>

      <form onSubmit={(e) => void handleAdd(e)} className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-6 space-y-4">
        <div>
          <h3 className="text-base font-bold">{t(language, 'طلب نطاق خاص (إعداد مستقبلي)', 'Custom Domain Request (future setup)')}</h3>
          <p className="text-xs text-amber-700 dark:text-amber-400 mt-1 leading-relaxed">
            {t(
              language,
              'خدمة النطاقات الخاصة غير مفعّلة بعد: تسجيل النطاق هنا مجرد طلب محفوظ لإعداد مستقبلي، لا يحجز النطاق لك ولا يجعل متجرك يفتح عليه. لا تغيّر سجلات DNS الآن، واستمر بمشاركة رابطك الافتراضي بالأعلى.',
              'The custom-domain service is not active yet: recording a domain here is only a saved request for future setup. It does not reserve the domain or make your store open on it. Do not change DNS records now; keep sharing your default link above.'
            )}
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <input
            type="text"
            value={domainInput}
            onChange={(e) => setDomainInput(e.target.value)}
            placeholder="shop.yourdomain.com"
            className="flex-1 min-w-[220px] rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3.5 py-2 text-sm font-mono-num"
          />
          <button type="submit" disabled={submitting} className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#C9A227] disabled:opacity-50 text-[#171512] text-sm font-semibold">
            <Plus className="w-4 h-4" />
            <span>{submitting ? t(language, 'جاري التسجيل...', 'Recording...') : t(language, 'تسجيل طلب النطاق', 'Record Domain Request')}</span>
          </button>
        </div>
      </form>

      {domains.length === 0 ? (
        <EmptyState
          icon={Globe}
          title={t(language, 'لا طلبات نطاق بعد', 'No domain requests yet')}
          description={t(language, 'متجرك يعمل بالرابط الافتراضي بالأعلى، وهذا يكفي تماماً. إن أردت نطاقك الخاص مستقبلاً، سجّل طلبه في الخانة بالأعلى وسيظهر هنا بانتظار تفعيل الخدمة.', 'Your store works with the default link above, and that is perfectly fine. If you want your own domain in the future, record the request above and it will appear here awaiting service activation.')}
        />
      ) : (
        <div className="space-y-3">
          {domains.map((dom) => (
            <div key={dom.id} className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-mono-num font-bold text-sm">
                  <Globe className="w-4 h-4 text-[#8A6508] dark:text-[#C9A227]" />
                  <span>{dom.domain}</span>
                </div>
                <span className="text-xs font-semibold text-amber-600">
                  {t(language, 'طلب مسجل — بانتظار تفعيل خدمة النطاقات (لا يخدم المتجر بعد)', 'Request recorded — awaiting domain service activation (not serving the store yet)')}
                </span>
              </div>
              <p className="text-xs text-stone-500 leading-relaxed">
                {t(
                  language,
                  'عند تفعيل الخدمة سنطلب منك إضافة سجلات DNS والتحقق منها. حتى ذلك الحين لا حاجة لأي إجراء، ورابطك الافتراضي هو العامل.',
                  'When the service is activated we will ask you to add and verify DNS records. Until then no action is needed, and your default link is the working one.'
                )}
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setPendingDelete({
                      title: dom.domain,
                      description: t(
                        language,
                        'سيُحذف طلب النطاق هذا نهائياً. رابط متجرك الافتراضي لن يتأثر.',
                        'This domain request will be permanently deleted. Your default store link is unaffected.'
                      ),
                      run: () => deleteCustomDomain(org.id, dom.id),
                      onDone: () =>
                        showToast(t(language, 'تم حذف طلب النطاق.', 'Domain request deleted.'), 'info'),
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-rose-200 dark:border-rose-800 text-rose-600 text-xs font-semibold"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{t(language, 'حذف الطلب', 'Delete request')}</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
      <ConfirmDeleteModal
        pending={pendingDelete}
        onClose={() => setPendingDelete(null)}
        onError={(msg) => showToast(msg, 'error')}
      />
    </div>
  );
};

export { ReportsSection } from './ReportsSection';

export const OrgSettingsSection: React.FC<{ org: Organization }> = ({ org }) => {
  const { language } = useTheme();
  const { db, updateOrganizationSettings } = usePlatform();
  const { showToast } = useToast();

  const [name, setName] = useState(org.name);
  // Stored as the profile label (labelAr); legacy free text resolves to
  // its profile so the list shows the matching activity.
  const [businessType, setBusinessType] = useState(
    () => resolveBusinessType(org.businessType).labelAr
  );
  const businessProfile = resolveBusinessType(businessType);
  const [currency, setCurrency] = useState(org.currency);
  const [defaultDeliveryFee, setDefaultDeliveryFee] = useState(String(org.defaultDeliveryFee));

  const orgAudit = db.auditLogs.filter((l) => l.orgId === org.id).slice(0, 15);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await updateOrganizationSettings(org.id, {
      name,
      businessType,
      currency,
      defaultDeliveryFee: Number(defaultDeliveryFee) || 0,
      });
      showToast(t(language, 'تم حفظ إعدادات المؤسسة.', 'Organization settings saved.'), 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر الحفظ', 'error');
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <form onSubmit={handleSave} className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-6 space-y-4">
        <div>
          <h2 className="text-lg font-bold">{t(language, 'الإعدادات العامة', 'General Settings')}</h2>
          <p className="text-xs text-stone-500 mt-0.5">
            {t(language, 'اسم مؤسستك ونشاطها وعملتها ورسوم التوصيل الافتراضية.', 'Your organization\'s name, business type, currency, and default delivery fee.')}
          </p>
        </div>
        <div>
          <label className="block text-xs font-medium mb-1">{t(language, 'اسم المؤسسة', 'Organization Name')}</label>
          <input type="text" required value={name} onChange={(e) => setName(e.target.value)} className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm" />
        </div>
        <div>
          <label className="block text-xs font-medium mb-1">{t(language, 'نوع النشاط', 'Business Type')}</label>
          <select
            value={businessType}
            onChange={(e) => setBusinessType(e.target.value)}
            className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm"
          >
            {BUSINESS_TYPE_PROFILES.map((profile) => (
              <option key={profile.id} value={profile.labelAr}>
                {t(language, profile.labelAr, profile.labelEn)}
              </option>
            ))}
          </select>
          <div className="mt-2 rounded-lg bg-[#FAF7F0] dark:bg-stone-800 border border-[#E5D9B8] dark:border-stone-700 px-3 py-2 text-[11px] leading-5 text-stone-600 dark:text-stone-300">
            <p>
              {t(
                language,
                `بهذا النوع يظهر قسمك للعميل باسم «${businessProfile.catalogAr}»، وكل عنصر فيه «${businessProfile.itemAr}».`,
                `With this type your catalog shows to customers as "${businessProfile.catalogEn}", and each entry is a "${businessProfile.itemEn}".`
              )}
            </p>
            <ul className="mt-1 space-y-0.5">
              <li>
                {businessProfile.barcode
                  ? t(language, '✓ حقل باركود في نموذج المنتج للبحث السريع.', '✓ Barcode field on the product form for quick lookup.')
                  : t(language, '— لا حقل باركود (لا تحتاجه الأصناف المحضّرة).', '— No barcode field (prepared items do not need one).')}
              </li>
              <li>
                {businessProfile.customOrder
                  ? t(language, '✓ طلب خاص: يكتب العميل نص الكيكة والمناسبة وتاريخ الاستلام.', '✓ Custom orders: customers add cake text, occasion, and pickup date.')
                  : t(language, '— لا نموذج طلب خاص.', '— No custom-order form.')}
              </li>
              <li>
                {businessProfile.appointments
                  ? t(language, '✓ حجز مواعيد الأطباء بدل بيع المنتجات.', '✓ Doctor appointment booking instead of selling products.')
                  : t(language, '— لا حجز مواعيد؛ البيع من القائمة كالمعتاد.', '— No appointment booking; selling from the catalog as usual.')}
              </li>
            </ul>
            <p className="mt-1 text-stone-500">
              {t(language, 'تغيير النوع لا يحذف منتجاتك أو طلباتك؛ يغيّر فقط ما يظهر في اللوحة والمتجر.', 'Changing the type deletes nothing; it only changes what the dashboard and store show.')}
            </p>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium mb-1">{t(language, 'العملة', 'Currency')}</label>
            <select value={currency} onChange={(e) => setCurrency(e.target.value)} className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm">
              <option value="SAR">SAR</option>
              <option value="AED">AED</option>
              <option value="KWD">KWD</option>
              <option value="USD">USD</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">{t(language, 'رسوم التوصيل الافتراضية', 'Default Delivery Fee')}</label>
            <input type="number" min="0" step="0.5" value={defaultDeliveryFee} onChange={(e) => setDefaultDeliveryFee(e.target.value)} className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm font-mono-num" />
          </div>
        </div>
        <button type="submit" className="px-5 py-2.5 rounded-lg bg-[#C9A227] text-[#171512] text-sm font-semibold">
          {t(language, 'حفظ الإعدادات', 'Save Settings')}
        </button>
      </form>

      <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-6 space-y-3">
        <div>
          <h3 className="text-base font-bold">{t(language, 'سجل التغييرات', 'Change Log')}</h3>
          <p className="text-xs text-stone-500 mt-0.5">
            {t(language, 'أهم التغييرات التي حدثت في مؤسستك، ومن قام بها ومتى. محفوظ في Firestore ويظهر على أي جهاز تدخل منه.', 'The main changes made in your organization, who made them, and when. Stored in Firestore and visible from any device you sign in on.')}
          </p>
        </div>
        {orgAudit.length === 0 ? (
          <p className="text-xs text-stone-500">{t(language, 'ستظهر التغييرات المهمة هنا تلقائياً عند حدوثها، مثل تعديل الإعدادات.', 'Important changes will appear here automatically as they happen, such as editing settings.')}</p>
        ) : (
          <div className="space-y-2.5 max-h-[300px] overflow-y-auto">
            {orgAudit.map((log) => (
              <div key={log.id} className="pb-2 border-b border-stone-100 dark:border-stone-800 last:border-0 text-xs">
                <div className="font-semibold">{log.action}</div>
                <div className="text-stone-500">
                  {log.actorName} · {log.target} · {formatDateTime(log.timestamp, language)}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
