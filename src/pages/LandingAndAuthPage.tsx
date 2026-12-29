import React, { useRef, useState } from 'react';
import { AuthCredential } from 'firebase/auth';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  GitBranch,
  KeyRound,
  Languages,
  Lock,
  LogOut,
  MailCheck,
  Moon,
  Palette,
  ShieldAlert,
  ShieldCheck,
  Store,
  Sun,
  UserCheck,
  Users,
} from 'lucide-react';
import { useTheme } from '../contexts/ThemeContext';
import { usePlatform } from '../contexts/PlatformContext';
import { useToast } from '../contexts/ToastContext';
import { BrandMark } from '../components/common/BrandMark';
import { HelpCenterSection } from '../components/help/HelpCenter';
import { getFirebaseEnvStatus } from '../services/firebaseConfigStatus';
import { RoleInvitation } from '../types/metjar';
import { t } from '../utils/i18n';
import { storefrontPath } from '../utils/storefrontRouting';
import { isEmailAlreadyInUseError } from '../services/firebaseErrors';
import { generateId } from '../services/storageService';
import {
  PLAN_TERMS_AR,
  PLAN_TERMS_EN,
  SUBSCRIPTION_PLANS,
  organizationApplicationWhatsAppUrl,
  submitOrganizationApplication,
  validateOrganizationApplication,
  type ApplicationBusinessType,
  type OrganizationApplicationInput,
  type SubscriptionPlanId,
} from '../services/firestoreDataService';

interface LandingAndAuthPageProps {
  onOpenStorefront: (slug: string) => void;
}

interface PendingLinkState {
  email: string;
  pendingCredential: AuthCredential;
  message: string;
}

export const LandingAndAuthPage: React.FC<LandingAndAuthPageProps> = ({ onOpenStorefront }) => {
  const { language, toggleLanguage, theme, toggleTheme, isRtl } = useTheme();
  const {
    db,
    session,
    liveCatalogLoaded,
    authError,
    firebaseReady,
    pendingInvitations,
    signInUnifiedGoogle,
    signInUnifiedEmail,
    linkPendingGoogleUnified,
    registerInvitedAccount,
    registerCustomerAccount,
    requestPasswordReset,
    acceptInvitation,
    logout,
  } = usePlatform();
  const { showToast } = useToast();
  const fbStatus = getFirebaseEnvStatus();

  // Unified sign-in: one card for everyone (customer / employee /
  // organization manager / platform admin). No portal tabs; the role
  // is resolved from Firestore after sign-in and the app routes by it.
  const [inviteMode, setInviteMode] = useState(false);
  // New customer account, inside the same sign-in card.
  const [signupMode, setSignupMode] = useState(false);
  const [signupName, setSignupName] = useState('');
  const [signupEmail, setSignupEmail] = useState('');
  const [signupPassword, setSignupPassword] = useState('');
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  // Invited account registration (only for employee / organization_manager)
  const [inviteName, setInviteName] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [invitePassword, setInvitePassword] = useState('');

  // Pending credential linking (auth/account-exists-with-different-credential)
  const [pendingLink, setPendingLink] = useState<PendingLinkState | null>(null);
  const [linkConfirmPassword, setLinkConfirmPassword] = useState('');

  // Email verification notice
  const [verificationNotice, setVerificationNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Open-organization application, shown inside the same sign-in
  // card in the same place (no scrolling to a form below the page).
  const [applicationMode, setApplicationMode] = useState(false);
  const [applicationSent, setApplicationSent] = useState(false);
  const [applicationSaveFailed, setApplicationSaveFailed] = useState(false);
  const [applicationErrors, setApplicationErrors] = useState<Record<string, string>>({});
  const [application, setApplication] = useState<OrganizationApplicationInput>({
    fullName: '', email: '', phone: '', organizationName: '', storeName: '',
    businessType: 'restaurant', city: '', planId: 'starter', notes: '',
  });
  // Double-submit guard: a ref (not state) so a second submit in the
  // same tick is stopped too, plus one stable document id per form
  // attempt so any duplicate targets the same application document.
  const applicationSubmittingRef = useRef(false);
  const applicationIdRef = useRef(generateId('app'));

  const openApplication = (planId: SubscriptionPlanId, scrollToCard = false) => {
    applicationIdRef.current = generateId('app');
    setApplication((a) => ({ ...a, planId }));
    setApplicationErrors({});
    setApplicationSent(false);
    setApplicationSaveFailed(false);
    setSignupMode(false);
    setInviteMode(false);
    setApplicationMode(true);
    // From inside the card the form replaces the card content in the
    // same place with no scrolling at all. Only the header/pricing
    // buttons scroll up to the card that now holds the form.
    if (scrollToCard) {
      requestAnimationFrame(() =>
        document.getElementById('auth-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      );
    }
  };

  const handleSubmitApplication = async (e: React.FormEvent) => {
    e.preventDefault();
    if (applicationSubmittingRef.current || applicationSent) return;
    const errors = validateOrganizationApplication(application);
    setApplicationErrors(errors);
    if (Object.keys(errors).length > 0) return;
    applicationSubmittingRef.current = true;
    const whatsappUrl = organizationApplicationWhatsAppUrl(application);
    setBusy(true);
    let saved = true;
    try {
      await submitOrganizationApplication(application, applicationIdRef.current);
    } catch {
      // Firestore rules for applications may not be published yet; never
      // lose the customer — WhatsApp below still carries the full request.
      saved = false;
    } finally {
      applicationSubmittingRef.current = false;
      setBusy(false);
    }
    setApplicationSaveFailed(!saved);
    setApplicationSent(true);
    showToast(
      saved
        ? t(language, 'تم استلام طلبك، نحوّلك الآن إلى واتساب لإكمال فتح حسابك في موقعي الإلكتروني.', 'Request received; redirecting you to WhatsApp to finish opening your موقعي الإلكتروني account.')
        : t(language, 'تعذر حفظ الطلب في المنصة حالياً، لكن لا يضيع طلبك: نحوّلك إلى واتساب لإرساله مباشرة.', 'We could not save the request on the platform right now, but it is not lost: redirecting you to WhatsApp to send it directly.'),
      saved ? 'success' : 'error'
    );
    window.open(whatsappUrl, '_blank', 'noopener,noreferrer');
  };

  const activeStores = db.stores.filter((store) => {
    const org = db.organizations.find((o) => o.id === store.orgId);
    return org?.status === 'active';
  });
  // Admin-controlled in Firestore (platformSettings/global): when off,
  // the public store directory and its links are hidden for visitors.
  // Direct store links keep working either way.
  const showStoreDirectory = db.platformSettings.allowPublicStoreDirectory;

  const welcomeToast = (res: { session?: { name: string; role: string } }) => {
    if (!res.session) return;
    const roleAr =
      res.session.role === 'platform_admin'
        ? 'مدير منصة'
        : res.session.role === 'organization_manager'
          ? 'مدير مؤسسة'
          : res.session.role === 'employee'
            ? 'موظف'
            : 'عميل';
    showToast(
      t(
        language,
        `مرحباً ${res.session.name}، تم تسجيل دخولك (${roleAr}) وفتحنا لك مكانك تلقائياً.`,
        `Welcome ${res.session.name}, signed in and routed to your place automatically.`
      ),
      'success'
    );
  };

  const handleUnifiedGoogleSignIn = async () => {
    setBusy(true);
    setPendingLink(null);
    setVerificationNotice(null);
    try {
      const res = await signInUnifiedGoogle();
      if (res.status === 'needs_password_link' && res.pendingCredential) {
        setPendingLink({
          email: res.email || '',
          pendingCredential: res.pendingCredential,
          message:
            res.message ||
            t(
              language,
              'يوجد حساب مسجل بالبريد وكلمة المرور. أدخل كلمة المرور للتحقق وربط Google بأمان.',
              'Account exists with password. Enter password to verify and safely link Google.'
            ),
        });
        return;
      }
      welcomeToast(res);
    } catch (err) {
      showToast(err instanceof Error ? err.message : t(language, 'تعذر تسجيل الدخول عبر Google. حاول مرة أخرى.', 'Google sign-in failed.'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleUnifiedEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setVerificationNotice(null);
    try {
      const res = await signInUnifiedEmail(loginEmail, loginPassword);
      if (res.status === 'needs_email_verification') {
        setVerificationNotice(
          res.message ||
            t(language, 'تم إرسال رابط تأكيد البريد الإلكتروني. يرجى تأكيد بريدك ثم إعادة الدخول.', 'Verification email sent. Please verify and try again.')
        );
        return;
      }
      welcomeToast(res);
    } catch (err) {
      showToast(err instanceof Error ? err.message : t(language, 'تعذر تسجيل الدخول بالبريد. تحقق من بياناتك وحاول مجدداً.', 'Sign-in failed.'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const [resetBusy, setResetBusy] = useState(false);
  const handleForgotPassword = async () => {
    if (resetBusy || busy) return;
    if (!loginEmail.trim()) {
      showToast(
        t(language, 'أدخل بريدك الإلكتروني أولاً ثم اضغط «نسيت كلمة المرور؟».', 'Enter your email first, then tap "Forgot password?".'),
        'error'
      );
      return;
    }
    setResetBusy(true);
    setVerificationNotice(null);
    try {
      const res = await requestPasswordReset(loginEmail);
      // Honest conditional wording from the service: a link is sent
      // only if this address is registered; we never claim otherwise.
      setVerificationNotice(
        language === 'ar'
          ? res.message
          : 'If this email is registered with موقعي الإلكتروني, a password-reset link will arrive within a few minutes. Check your inbox and spam folder.'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : t(language, 'تعذر إرسال رابط إعادة تعيين كلمة المرور.', 'Could not send the password-reset link.'), 'error');
    } finally {
      setResetBusy(false);
    }
  };

  const handleCompletePendingLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingLink) return;
    setBusy(true);
    try {
      const res = await linkPendingGoogleUnified(
        pendingLink.email,
        linkConfirmPassword,
        pendingLink.pendingCredential
      );
      setPendingLink(null);
      setLinkConfirmPassword('');
      if (res.status === 'authenticated' && res.session) {
        showToast(
          t(language, 'تم التحقق من كلمة المرور وربط حساب Google بنجاح.', 'Password verified and Google account linked.'),
          'success'
        );
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : t(language, 'تعذر ربط الحساب.', 'Linking failed.'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleRegisterInvited = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setVerificationNotice(null);
    try {
      await registerInvitedAccount({
        email: inviteEmail,
        password: invitePassword,
        name: inviteName,
      });
      setVerificationNotice(
        t(
          language,
          'تم إنشاء بيانات الدخول وإرسال رابط التحقق إلى بريدك الإلكتروني. بعد تأكيد البريد، سجّل الدخول لقبول الدعوة المرتبطة بحسابك.',
          'Account credentials created and verification email sent. Verify your email, then sign in to accept your invitation.'
        )
      );
      setInviteMode(false);
      setLoginEmail(inviteEmail);
      setInvitePassword('');
    } catch (err) {
      const message = err instanceof Error ? err.message : '';
      // The message shown is Arabic; detection uses the preserved
      // Firebase code on the error.
      if (isEmailAlreadyInUseError(err)) {
        setInviteMode(false);
        setLoginEmail(inviteEmail);
        setInvitePassword('');
        showToast(
          t(
            language,
            'هذا البريد لديه حساب بالفعل، فلا حاجة لإنشاء حساب جديد. سجّل الدخول بكلمة مرورك الحالية أو عبر Google بنفس البريد.',
            'This email already has an account. Sign in with your current password or with Google using the same email.'
          ),
          'error'
        );
      } else {
        showToast(message || t(language, 'تعذر إنشاء الحساب المدعو.', 'Registration failed.'), 'error');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleRegisterCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setVerificationNotice(null);
    try {
      await registerCustomerAccount({
        email: signupEmail,
        password: signupPassword,
        name: signupName,
      });
      setVerificationNotice(
        t(
          language,
          'تم إنشاء حسابك وإرسال رابط تأكيد البريد إليك. أكّد بريدك من الرابط، ثم سجّل الدخول من نفس المكان وستفتح المنصة مكانك كعميل تلقائياً.',
          'Your account was created and a verification link was sent. Verify your email, then sign in from the same place and the platform opens your customer place automatically.'
        )
      );
      setSignupMode(false);
      setLoginEmail(signupEmail);
      setSignupPassword('');
    } catch (err) {
      if (isEmailAlreadyInUseError(err)) {
        setSignupMode(false);
        setLoginEmail(signupEmail);
        setSignupPassword('');
        showToast(
          t(
            language,
            'هذا البريد لديه حساب بالفعل، فلا حاجة لإنشاء حساب جديد. سجّل الدخول بكلمة مرورك الحالية أو عبر Google بنفس البريد.',
            'This email already has an account. Sign in with your current password or with Google using the same email.'
          ),
          'error'
        );
      } else {
        showToast(
          err instanceof Error ? err.message : t(language, 'تعذر إنشاء الحساب. حاول مجدداً.', 'Could not create the account. Try again.'),
          'error'
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const handleAcceptInvite = async (invite: RoleInvitation) => {
    setBusy(true);
    try {
      const nextSession = await acceptInvitation(invite);
      showToast(
        t(
          language,
          `تم تفعيل دورك بنجاح (${nextSession.role === 'platform_admin' ? 'مدير المنصة' : nextSession.role === 'organization_manager' ? 'مدير مؤسسة' : 'موظف'}).`,
          `Role activated (${nextSession.role}).`
        ),
        'success'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : t(language, 'تعذر قبول الدعوة.', 'Could not accept invitation.'), 'error');
    } finally {
      setBusy(false);
    }
  };


  // Open-organization form rendered inside the sign-in card itself,
  // in the same place, with a way back to sign-in.
  const renderApplicationForm = () => (
    <div className="space-y-4">
      <div>
        <h2 className="text-2xl font-extrabold text-[#171512] dark:text-white">
          {t(language, 'طلب فتح مؤسسة جديدة', 'Open a new organization')}
        </h2>
        <p className="mt-1 text-sm text-stone-500 dark:text-stone-400 leading-relaxed">
          {t(language, 'عبّئ البيانات واختر باقتك، وبعد الإرسال نحوّلك إلى واتساب لإكمال فتح حسابك في موقعي الإلكتروني. لا دفع الآن.', 'Fill in your details and pick your plan; after submitting we redirect you to WhatsApp to finish opening your موقعي الإلكتروني account. No payment now.')}
        </p>
      </div>
      {applicationSent ? (
        <div className="rounded-xl border border-[#C9A227]/60 bg-[#FAF7F0] dark:bg-stone-950 p-5 text-center">
          <CheckCircle2 className="w-10 h-10 text-[#C9A227] mx-auto mb-2" />
          <p className="font-bold">{applicationSaveFailed
            ? t(language, 'أكمل طلبك عبر واتساب', 'Finish your request on WhatsApp')
            : t(language, 'تم استلام طلبك بنجاح', 'Your request was received')}</p>
          <p className="text-sm text-stone-600 dark:text-stone-300 mt-1">{applicationSaveFailed
            ? t(language, 'تعذر حفظ الطلب في المنصة حالياً، لكن بياناتك جاهزة في رسالة واتساب؛ أرسلها ليصل طلبك مباشرة ولا يضيع.', 'The request could not be saved on the platform right now, but your details are ready in a WhatsApp message; send it so your request reaches us directly.')
            : t(language, 'حوّلناك إلى واتساب لإكمال فتح حسابك في موقعي الإلكتروني؛ إن لم تُفتح المحادثة اضغط الزر التالي.', 'We redirected you to WhatsApp to finish opening your موقعي الإلكتروني account; if the chat did not open, tap the button below.')}</p>
          <a href={organizationApplicationWhatsAppUrl(application)} target="_blank" rel="noopener noreferrer"
            className="mt-4 inline-block px-6 py-3 rounded-lg bg-[#25D366] hover:bg-[#1DA851] text-white font-bold text-sm">
            {t(language, 'إكمال الطلب عبر واتساب', 'Continue on WhatsApp')}
          </a>
        </div>
      ) : (
        <form onSubmit={handleSubmitApplication} className="grid grid-cols-1 sm:grid-cols-2 gap-3.5" noValidate>
          {([
            ['fullName', 'الاسم الكامل', 'Full name', 'text'],
            ['email', 'البريد الإلكتروني', 'Email', 'email'],
            ['phone', 'الجوال', 'Mobile', 'tel'],
            ['organizationName', 'اسم المؤسسة', 'Organization name', 'text'],
            ['storeName', 'اسم المتجر', 'Store name', 'text'],
            ['city', 'المدينة', 'City', 'text'],
          ] as const).map(([field, ar, en, type]) => (
            <label key={field} className="block">
              <span className="text-sm font-bold">{t(language, ar, en)}</span>
              <input type={type} value={application[field]}
                onChange={(e) => setApplication((a) => ({ ...a, [field]: e.target.value }))}
                className="mt-1 w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3.5 py-3 text-base outline-none focus:ring-2 focus:ring-[#C9A227]" />
              {applicationErrors[field] && <span className="text-xs text-rose-600 dark:text-rose-300 mt-1 block">{applicationErrors[field]}</span>}
            </label>
          ))}
          <label className="block">
            <span className="text-sm font-bold">{t(language, 'نوع النشاط', 'Business type')}</span>
            <select value={application.businessType}
              onChange={(e) => setApplication((a) => ({ ...a, businessType: e.target.value as ApplicationBusinessType }))}
              className="mt-1 w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3.5 py-3 text-base outline-none focus:ring-2 focus:ring-[#C9A227]">
              <option value="restaurant">{t(language, 'مطعم', 'Restaurant')}</option>
              <option value="cafe">{t(language, 'مقهى', 'Cafe')}</option>
              <option value="store">{t(language, 'متجر', 'Store')}</option>
              <option value="other">{t(language, 'أخرى', 'Other')}</option>
            </select>
          </label>
          <label className="block">
            <span className="text-sm font-bold">{t(language, 'الباقة', 'Plan')}</span>
            <select value={application.planId}
              onChange={(e) => setApplication((a) => ({ ...a, planId: e.target.value as SubscriptionPlanId }))}
              className="mt-1 w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3.5 py-3 text-base outline-none focus:ring-2 focus:ring-[#C9A227]">
              {SUBSCRIPTION_PLANS.map((plan) => (
                <option key={plan.id} value={plan.id}>
                  {(language === 'ar' ? plan.nameAr : plan.nameEn)} — {plan.monthlyPriceSar === null ? t(language, 'سعر مخصص', 'Custom price') : `${plan.monthlyPriceSar} ${t(language, 'ر.س/شهر', 'SAR/month')}`}
                </option>
              ))}
            </select>
          </label>
          <label className="block sm:col-span-2">
            <span className="text-sm font-bold">{t(language, 'ملاحظات (اختياري)', 'Notes (optional)')}</span>
            <textarea value={application.notes} rows={3}
              onChange={(e) => setApplication((a) => ({ ...a, notes: e.target.value }))}
              className="mt-1 w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3.5 py-3 text-base outline-none focus:ring-2 focus:ring-[#C9A227]" />
            {applicationErrors.notes && <span className="text-xs text-rose-600 dark:text-rose-300 mt-1 block">{applicationErrors.notes}</span>}
          </label>
          <button type="submit" disabled={busy}
            className="sm:col-span-2 py-3.5 rounded-xl bg-[#C9A227] hover:bg-[#A67F1A] disabled:opacity-60 text-[#171512] text-base font-extrabold transition-colors">
            {busy ? t(language, 'جارٍ الإرسال...', 'Sending...') : t(language, 'إرسال طلب فتح المؤسسة', 'Submit organization request')}
          </button>
        </form>
      )}
      <button
        type="button"
        onClick={() => setApplicationMode(false)}
        className="w-full text-center text-sm font-bold text-[#8A6508] dark:text-[#C9A227] hover:underline"
      >
        {t(language, 'عندي حساب بالفعل، رجوع للدخول', 'I already have an account, back to sign in')}
      </button>
    </div>
  );

  const DirArrow = isRtl ? ArrowLeft : ArrowRight;

  return (
    <div className="min-h-screen bg-[#FAF7F0] dark:bg-stone-950 text-[#171512] dark:text-stone-100">
      {/* Strict 3-Zone Top Bar */}
      <header className="sticky top-0 z-30 bg-white/95 dark:bg-stone-900/95 backdrop-blur border-b border-stone-200 dark:border-stone-800">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-3.5 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="flex items-center gap-2.5 text-lg font-bold tracking-tight text-[#171512] dark:text-white whitespace-nowrap shrink-0"
          >
            <BrandMark size={30} />
            <span>{t(language, 'موقعي الإلكتروني', 'موقعي الإلكتروني')}</span>
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-stone-600 dark:text-stone-300">
            <a href="#capabilities" className="hover:text-[#8A6508] dark:hover:text-[#C9A227] transition-colors whitespace-nowrap shrink-0">
              {t(language, 'القدرات', 'Capabilities')}
            </a>
            {showStoreDirectory && (
              <a href="#stores" className="hover:text-[#8A6508] dark:hover:text-[#C9A227] transition-colors whitespace-nowrap shrink-0">
                {t(language, 'المتاجر', 'Storefronts')}
              </a>
            )}
            <a href="#architecture" className="hover:text-[#8A6508] dark:hover:text-[#C9A227] transition-colors whitespace-nowrap shrink-0">
              {t(language, 'الأمان وFirebase', 'Security & Firebase')}
            </a>
            <a href="#help-center" className="hover:text-[#8A6508] dark:hover:text-[#C9A227] transition-colors whitespace-nowrap shrink-0">
              {t(language, 'مركز المساعدة', 'Help center')}
            </a>
          </nav>

          <div className="shrink-0 flex items-center gap-2">
            <button
              type="button"
              onClick={() => openApplication('starter', true)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#171512] hover:bg-[#24211C] text-[#C9A227] border-2 border-[#C9A227] text-xs sm:text-sm font-bold shadow-md transition-colors whitespace-nowrap shrink-0"
            >
              <span>{t(language, 'افتح حساب مؤسستك', 'Open your organization account')}</span>
            </button>
            <a
              href="#auth-panel"
              onClick={() => setApplicationMode(false)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#C9A227] hover:bg-[#A67F1A] text-[#171512] text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
            >
              <span>{session ? t(language, 'حسابي', 'My Account') : t(language, 'تسجيل الدخول', 'Sign In')}</span>
            </a>
          </div>
        </div>
      </header>

      {/* Unified sign-in: one card centered on the page (approved preview).
          No portal tabs — Google or account, and the platform routes by
          the Firestore-resolved role automatically. */}
      <section id="top" className="max-w-[1280px] mx-auto px-4 sm:px-6 pt-8 pb-12 lg:pt-12 lg:pb-16">
        <div className="flex items-center justify-end gap-2 mb-6">
          <button
            type="button"
            onClick={toggleLanguage}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 text-xs font-medium text-stone-700 dark:text-stone-200 hover:border-[#C9A227] transition-colors"
          >
            <Languages className="w-4 h-4" />
            <span>{language === 'ar' ? 'English (LTR)' : 'العربية (RTL)'}</span>
          </button>
          <button
            type="button"
            onClick={toggleTheme}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 text-xs font-medium text-stone-700 dark:text-stone-200 hover:border-[#C9A227] transition-colors"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            <span>{theme === 'dark' ? t(language, 'الوضع الفاتح', 'Light Mode') : t(language, 'الوضع الداكن', 'Dark Mode')}</span>
          </button>
        </div>

        <div className="max-w-3xl mx-auto text-center mb-8">
          <h1 className="text-3xl sm:text-4xl font-extrabold leading-snug text-[#171512] dark:text-white">
            {t(language, 'موقعي الإلكتروني — منصة متاجر إلكترونية للمطاعم والكافيهات والبقالة والمستشفيات في السعودية', 'موقعي الإلكتروني — an online store platform for restaurants, cafes, groceries and hospitals in Saudi Arabia')}
          </h1>
          <p className="mt-3 text-base sm:text-lg leading-relaxed text-stone-600 dark:text-stone-300">
            {t(language, 'أنشئ متجر نشاطك وأدر المنتجات والفروع والطلبات والعروض والموظفين والتقارير من مكان واحد، مع تجربة مجانية 15 يوماً وباقات تبدأ من 99 ريالاً شهرياً.', 'Create your business store and manage products, branches, orders, offers, staff and reports in one place, with a 15-day free trial and plans from SAR 99/month.')}
          </p>
        </div>

        <div
          id="auth-panel"
          className="max-w-[460px] mx-auto rounded-3xl border border-[#E8E0CF] dark:border-stone-800 bg-white dark:bg-stone-900 p-7 sm:p-8 shadow-[0_18px_45px_rgba(23,21,18,0.08)] space-y-5"
        >
          {authError && (
            <div className="rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 p-3 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{authError}</span>
            </div>
          )}

          {verificationNotice && (
            <div className="rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 p-3.5 text-xs text-emerald-800 dark:text-emerald-200 flex items-start gap-2">
              <MailCheck className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{verificationNotice}</span>
            </div>
          )}

          {session ? (
            <div className="space-y-5">
              <div className="flex items-start justify-between gap-3 pb-4 border-b border-stone-200 dark:border-stone-800">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-11 h-11 rounded-xl bg-[#C9A227]/15 text-[#C9A227] flex items-center justify-center shrink-0">
                    <UserCheck className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[#8A6508] dark:text-[#C9A227]">
                      {session.role === 'platform_admin'
                        ? t(language, 'أنت داخل كمدير منصة', 'Signed in as Platform Admin')
                        : session.role === 'organization_manager'
                          ? t(language, 'أنت داخل كمدير مؤسسة', 'Signed in as Organization Manager')
                          : session.role === 'employee'
                            ? t(language, 'أنت داخل كموظف', 'Signed in as Employee')
                            : t(language, 'أنت داخل كعميل', 'Signed in as Customer')}
                    </div>
                    <h2 className="text-base font-bold truncate">{session.name}</h2>
                    <p className="text-xs text-stone-500 font-mono-num truncate">{session.email}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void logout()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 text-xs font-semibold hover:border-rose-400 hover:text-rose-600 transition-colors"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>{t(language, 'خروج', 'Sign Out')}</span>
                </button>
              </div>

              {session.role === 'customer' && (
                <p className="text-xs text-stone-600 dark:text-stone-400 leading-relaxed">
                  {t(
                    language,
                    'يمكنك تصفح المتاجر أدناه وإتمام الطلبات ومتابعتها وعرض سجل طلباتك.',
                    'You can browse storefronts below, place orders, and view your order history.'
                  )}
                </p>
              )}

              {pendingInvitations.length > 0 && (
                <div className="rounded-xl border border-[#C9A227]/30 bg-[#C9A227]/5 p-4 space-y-3">
                  <div className="flex items-center gap-2 text-xs font-bold text-[#8A6508] dark:text-[#C9A227]">
                    <Users className="w-4 h-4" />
                    <span>
                      {t(
                        language,
                        `لديك ${pendingInvitations.length} دعوة معتمدة بانتظار التفعيل`,
                        `${pendingInvitations.length} Verified Role Invitation(s) Available`
                      )}
                    </span>
                  </div>
                  {pendingInvitations.map((inv) => (
                    <div
                      key={inv.id}
                      className="rounded-lg bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 p-3 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="text-xs">
                        <div className="font-bold text-[#171512] dark:text-white">
                          {inv.organizationName}
                        </div>
                        <div className="text-stone-500 mt-0.5">
                          {inv.targetRole === 'organization_manager'
                            ? t(language, 'الدور: مدير مؤسسة', 'Role: Organization Manager')
                            : t(language, 'الدور: موظف فرع', 'Role: Employee')}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleAcceptInvite(inv)}
                        className="px-3.5 py-2 rounded-lg bg-[#C9A227] hover:bg-[#A67F1A] text-[#171512] text-xs font-semibold transition-colors"
                      >
                        {t(language, 'قبول الدعوة وتفعيل الدور', 'Accept & Activate Role')}
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {showStoreDirectory && activeStores.length > 0 && (
                <a
                  href="#stores"
                  className="w-full py-2.5 px-4 rounded-lg bg-[#171512] hover:bg-[#8A6508] text-white text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
                >
                  <Store className="w-4 h-4" />
                  <span>{t(language, 'الانتقال إلى المتاجر النشطة', 'Browse Active Storefronts')}</span>
                </a>
              )}
            </div>
          ) : applicationMode ? (
            renderApplicationForm()
          ) : signupMode ? (
            <div className="space-y-4">
              <div>
                <h2 className="text-2xl font-extrabold text-[#171512] dark:text-white">
                  {t(language, 'إنشاء حساب جديد', 'Create a new account')}
                </h2>
                <p className="mt-1 text-sm text-stone-500 dark:text-stone-400 leading-relaxed">
                  {t(
                    language,
                    'حساب عميل للطلب من المتاجر ومتابعة طلباتك. نرسل رابط تأكيد إلى بريدك، وبعد تأكيده ادخل من نفس المكان.',
                    'A customer account to order from stores and track your orders. We send a verification link to your email; after verifying, sign in from the same place.'
                  )}
                </p>
              </div>
              <form onSubmit={(e) => void handleRegisterCustomer(e)} className="space-y-3">
                <div>
                  <label htmlFor="unified-signup-name" className="block text-sm font-bold mb-1.5">
                    {t(language, 'الاسم', 'Name')}
                  </label>
                  <input
                    id="unified-signup-name"
                    name="unified-signup-name"
                    autoComplete="section-unified-signup name"
                    type="text"
                    required
                    value={signupName}
                    onChange={(e) => setSignupName(e.target.value)}
                    className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3.5 py-3.5 text-base"
                  />
                </div>
                <div>
                  <label htmlFor="unified-signup-email" className="block text-sm font-bold mb-1.5">
                    {t(language, 'البريد الإلكتروني', 'Email Address')}
                  </label>
                  <input
                    id="unified-signup-email"
                    name="unified-signup-email"
                    autoComplete="section-unified-signup username"
                    type="email"
                    required
                    value={signupEmail}
                    onChange={(e) => setSignupEmail(e.target.value)}
                    placeholder="name@example.com"
                    className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3.5 py-3.5 text-base"
                  />
                </div>
                <div>
                  <label htmlFor="unified-signup-password" className="block text-sm font-bold mb-1.5">
                    {t(language, 'كلمة المرور (8 أحرف فأكثر)', 'Password (min 8 chars)')}
                  </label>
                  <input
                    id="unified-signup-password"
                    name="unified-signup-password"
                    autoComplete="section-unified-signup new-password"
                    type="password"
                    required
                    minLength={8}
                    value={signupPassword}
                    onChange={(e) => setSignupPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3.5 py-3.5 text-base"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy || !firebaseReady}
                  className="w-full py-3.5 px-4 rounded-xl bg-[#C9A227] hover:bg-[#A67F1A] disabled:opacity-50 text-[#171512] text-base font-extrabold transition-colors"
                >
                  {busy
                    ? t(language, 'جارٍ إنشاء حسابك...', 'Creating your account...')
                    : t(language, 'أنشئ حسابي', 'Create my account')}
                </button>
              </form>
              <button
                type="button"
                onClick={() => setSignupMode(false)}
                className="w-full text-center text-sm font-bold text-[#8A6508] dark:text-[#C9A227] hover:underline"
              >
                {t(language, 'عندي حساب بالفعل، رجوع للدخول', 'I already have an account, back to sign in')}
              </button>
            </div>
          ) : inviteMode ? (
            <div className="space-y-4">
              <div>
                <h2 className="text-2xl font-extrabold text-[#171512] dark:text-white">
                  {t(language, 'تفعيل دعوة', 'Activate Invitation')}
                </h2>
                <p className="mt-1 text-sm text-stone-500 dark:text-stone-400 leading-relaxed">
                  {t(
                    language,
                    'سجّل بنفس البريد الإلكتروني المرسل في الدعوة، ثم أكّد بريدك عبر الرابط المرسل، وبعدها ادخل من نفس مكان الدخول وستفتح لوحتك تلقائياً.',
                    'Register using the exact invited email, verify it, then sign in from the same place and your dashboard opens automatically.'
                  )}
                </p>
              </div>
              <form onSubmit={(e) => void handleRegisterInvited(e)} className="space-y-3">
                <div>
                  <label htmlFor="unified-invite-name" className="block text-xs font-bold mb-1">
                    {t(language, 'الاسم الكامل', 'Full Name')}
                  </label>
                  <input
                    id="unified-invite-name"
                    name="unified-invite-name"
                    autoComplete="section-unified-invite name"
                    type="text"
                    required
                    value={inviteName}
                    onChange={(e) => setInviteName(e.target.value)}
                    className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3.5 py-3 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="unified-invite-email" className="block text-xs font-bold mb-1">
                    {t(language, 'البريد الإلكتروني المدعو', 'Invited Email')}
                  </label>
                  <input
                    id="unified-invite-email"
                    name="unified-invite-email"
                    autoComplete="section-unified-invite username"
                    type="email"
                    required
                    value={inviteEmail}
                    onChange={(e) => setInviteEmail(e.target.value)}
                    placeholder="name@example.com"
                    className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3.5 py-3 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="unified-invite-password" className="block text-xs font-bold mb-1">
                    {t(language, 'تعيين كلمة مرور (8 أحرف فأكثر)', 'Create Password (min 8 chars)')}
                  </label>
                  <input
                    id="unified-invite-password"
                    name="unified-invite-password"
                    autoComplete="section-unified-invite new-password"
                    type="password"
                    required
                    minLength={8}
                    value={invitePassword}
                    onChange={(e) => setInvitePassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3.5 py-3 text-sm"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy || !firebaseReady}
                  className="w-full py-3.5 px-4 rounded-xl bg-[#171512] hover:bg-[#24211C] disabled:opacity-50 text-white text-base font-extrabold transition-colors"
                >
                  {t(language, 'إنشاء بيانات الدخول وإرسال رابط التحقق', 'Create Account & Send Verification')}
                </button>
              </form>
              <button
                type="button"
                onClick={() => setInviteMode(false)}
                className="w-full text-center text-sm font-bold text-[#8A6508] dark:text-[#C9A227] hover:underline"
              >
                {t(language, 'عندي حساب بالفعل، رجوع للدخول', 'I already have an account, back to sign in')}
              </button>
            </div>
          ) : (
            <div className="space-y-5">
              <div>
                <h2 className="text-[30px] leading-tight font-extrabold text-[#171512] dark:text-white">
                  {t(language, 'تسجيل الدخول', 'Sign In')}
                </h2>
                <p className="mt-2 text-sm text-stone-500 dark:text-stone-400 leading-relaxed">
                  {t(
                    language,
                    'مكان واحد للكل. ادخل، والمنصة تعرف نوع حسابك وتفتح لوحتك بنفسها.',
                    'One place for everyone. Sign in, and the platform knows your account type and opens your dashboard.'
                  )}
                </p>
              </div>

              {/* Pending Google <-> Email/Password link verification */}
              {pendingLink && (
                <form
                  onSubmit={(e) => void handleCompletePendingLink(e)}
                  className="rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 p-4 space-y-3"
                >
                  <div className="flex items-start gap-2 text-xs text-amber-900 dark:text-amber-200">
                    <KeyRound className="w-4 h-4 shrink-0 mt-0.5" />
                    <div>
                      <div className="font-bold">{t(language, 'تأكيد ربط حساب Google', 'Verify & Link Google Account')}</div>
                      <p className="mt-0.5">{pendingLink.message}</p>
                      {pendingLink.email && (
                        <p className="mt-1 font-mono-num font-semibold">{pendingLink.email}</p>
                      )}
                    </div>
                  </div>
                  <input
                    id="unified-link-password"
                    name="unified-link-password"
                    autoComplete="section-unified current-password"
                    type="password"
                    required
                    value={linkConfirmPassword}
                    onChange={(e) => setLinkConfirmPassword(e.target.value)}
                    placeholder={t(language, 'أدخل كلمة المرور الحالية للحساب', 'Enter existing account password')}
                    className="w-full rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm"
                  />
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setPendingLink(null)}
                      className="px-3 py-1.5 rounded-lg border border-stone-300 dark:border-stone-700 text-xs"
                    >
                      {t(language, 'إلغاء', 'Cancel')}
                    </button>
                    <button
                      type="submit"
                      disabled={busy}
                      className="px-4 py-1.5 rounded-lg bg-[#C9A227] text-[#171512] text-xs font-semibold"
                    >
                      {t(language, 'تحقق واربط Google', 'Verify & Link')}
                    </button>
                  </div>
                </form>
              )}

              <button
                type="button"
                disabled={busy || !firebaseReady}
                onClick={() => void handleUnifiedGoogleSignIn()}
                className="w-full py-4 px-4 rounded-xl bg-[#C9A227] hover:bg-[#A67F1A] disabled:opacity-50 text-[#171512] text-lg font-extrabold transition-colors flex items-center justify-center gap-2"
              >
                <ShieldCheck className="w-5 h-5" />
                <span>{t(language, 'الدخول بجوجل', 'Sign in with Google')}</span>
              </button>

              <div className="flex items-center gap-3 text-sm text-stone-500 dark:text-stone-400">
                <span className="flex-1 border-t border-stone-200 dark:border-stone-800" />
                <span>{t(language, 'أو بالحساب', 'or with your account')}</span>
                <span className="flex-1 border-t border-stone-200 dark:border-stone-800" />
              </div>

              <form onSubmit={(e) => void handleUnifiedEmailLogin(e)} className="space-y-3">
                <div>
                  <label htmlFor="unified-login-email" className="block text-sm font-bold mb-1.5">
                    {t(language, 'البريد الإلكتروني', 'Email Address')}
                  </label>
                  <input
                    id="unified-login-email"
                    name="unified-email"
                    autoComplete="section-unified username"
                    type="email"
                    required
                    value={loginEmail}
                    onChange={(e) => setLoginEmail(e.target.value)}
                    placeholder="name@example.com"
                    className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3.5 py-3.5 text-base"
                  />
                </div>
                <div>
                  <label htmlFor="unified-login-password" className="block text-sm font-bold mb-1.5">
                    {t(language, 'كلمة المرور', 'Password')}
                  </label>
                  <input
                    id="unified-login-password"
                    name="unified-password"
                    autoComplete="section-unified current-password"
                    type="password"
                    required
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3.5 py-3.5 text-base"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy || !firebaseReady}
                  className="w-full py-3.5 px-4 rounded-xl bg-[#171512] hover:bg-[#24211C] disabled:opacity-50 text-white text-base font-extrabold flex items-center justify-center gap-2 transition-colors"
                >
                  <Lock className="w-4 h-4" />
                  <span>{t(language, 'دخول', 'Sign In')}</span>
                </button>
                <button
                  type="button"
                  disabled={busy || resetBusy || !firebaseReady}
                  onClick={() => void handleForgotPassword()}
                  className="w-full text-center text-sm font-bold text-[#8A6508] dark:text-[#C9A227] hover:underline disabled:opacity-50"
                >
                  {resetBusy
                    ? t(language, 'جارٍ إرسال رابط الاستعادة...', 'Sending reset link...')
                    : t(language, 'نسيت كلمة المرور؟', 'Forgot password?')}
                </button>
              </form>

              <div className="rounded-xl bg-[#FAF7F0] dark:bg-stone-950 border border-dashed border-[#C9A227] p-3.5 text-sm leading-relaxed text-stone-700 dark:text-stone-300">
                {t(
                  language,
                  'بعد الدخول نفتح لك مكانك تلقائياً: عميل، أو موظف، أو مدير مؤسسة، أو مدير منصة. لا تحتاج تختار شيئاً.',
                  'After sign-in we open your place automatically: customer, employee, organization manager, or platform admin. You do not choose anything.'
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setSignupEmail(loginEmail);
                    setSignupMode(true);
                  }}
                  className="rounded-xl border-2 border-[#171512] dark:border-[#C9A227] px-4 py-3.5 text-center hover:bg-[#FAF7F0] dark:hover:bg-stone-950 transition-colors"
                >
                  <span className="block text-xs text-stone-500 dark:text-stone-400">
                    {t(language, 'ليس لديك حساب؟', 'No account yet?')}
                  </span>
                  <span className="block text-base font-extrabold text-[#171512] dark:text-white">
                    {t(language, 'أنشئ حساباً', 'Create an account')}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => openApplication('starter')}
                  className="rounded-xl bg-[#171512] hover:bg-[#24211C] px-4 py-3.5 text-center transition-colors"
                >
                  <span className="block text-xs text-stone-300">
                    {t(language, 'عندك نشاط تجاري؟', 'Have a business?')}
                  </span>
                  <span className="block text-base font-extrabold text-[#C9A227]">
                    {t(language, 'افتح مؤسستك', 'Open your organization')}
                  </span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => setInviteMode(true)}
                className="w-full text-center text-sm font-bold text-[#8A6508] dark:text-[#C9A227] hover:underline"
              >
                {t(language, 'عندي دعوة؟ فعّلها من هنا', 'Have an invitation? Activate it here')}
              </button>

              {!firebaseReady && (
                <div className="rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 p-3.5 text-xs text-amber-900 dark:text-amber-200 space-y-1.5">
                  <div className="font-bold flex items-center gap-1.5">
                    <ShieldAlert className="w-4 h-4 shrink-0" />
                    <span>{t(language, 'إعدادات Firebase البيئية غير مضافة بعد', 'Firebase Env Config Not Configured Yet')}</span>
                  </div>
                  <p className="leading-relaxed">
                    {t(
                      language,
                      'لتفعيل الدخول الحقيقي، أضف متغيرات VITE_FIREBASE_* في إعدادات البيئة الآمنة وفعّل مزودي Google وEmail/Password من لوحة Firebase.',
                      'To enable live sign-in, add VITE_FIREBASE_* variables in secure environment settings and enable Google + Email/Password providers.'
                    )}
                  </p>
                </div>
              )}
            </div>
          )}

          <div className="pt-4 border-t border-stone-200 dark:border-stone-800 text-xs text-stone-500 dark:text-stone-400 flex items-center justify-between gap-2">
            <span>{t(language, 'مشروع Firebase المعتمد:', 'Target Firebase Project:')}</span>
            <span className="font-mono-num font-semibold text-[#171512] dark:text-stone-200">
              {fbStatus.isConfigured ? 'Firebase Ready' : 'Env Pending'}
            </span>
          </div>
        </div>
      </section>


      {/* Subscription Plans */}
      <section id="pricing" className="max-w-[1280px] mx-auto px-4 sm:px-6 py-10">
        <div className="mb-6">
          <h2 className="text-xl sm:text-2xl font-bold text-[#171512] dark:text-white">
            {t(language, 'باقات الاشتراك في موقعي الإلكتروني', 'موقعي الإلكتروني Subscription Plans')}
          </h2>
          <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">
            {t(language, 'للمطاعم والمقاهي والسوبرماركت ومتاجر التجزئة. ابدأ بتجربة مجانية 15 يوماً، والأسعار شهرية قبل ضريبة القيمة المضافة إن انطبقت، والكاشير POS خدمة إضافية مدفوعة 40 ر.س شهرياً ليست مشمولة في أي باقة.', 'For restaurants, cafes, supermarkets and retail stores. Start with a 15-day free trial; monthly prices before VAT if applicable, with the POS cashier as a paid add-on at 40 SAR/month, not included in any plan.')}
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {SUBSCRIPTION_PLANS.map((plan) => {
            const featured = plan.id === 'business';
            return (
              <div key={plan.id} className={featured
                ? 'rounded-2xl bg-[#171512] text-white p-6 flex flex-col gap-4 border-2 border-[#C9A227] shadow-lg'
                : 'rounded-2xl bg-white dark:bg-stone-900 p-6 flex flex-col gap-4 border border-[#E8E0CF] dark:border-stone-800'}>
                <div>
                  <p className={featured ? 'text-xs font-semibold text-[#C9A227]/80' : 'text-xs font-semibold text-stone-500 dark:text-stone-400'}>
                    {language === 'ar' ? plan.taglineAr : plan.taglineEn}
                  </p>
                  <h3 className={featured ? 'text-lg font-bold text-[#C9A227]' : 'text-lg font-bold text-[#171512] dark:text-white'}>
                    {language === 'ar' ? plan.nameAr : plan.nameEn}
                  </h3>
                </div>
                <div>
                  {plan.monthlyPriceSar === null ? (
                    <span className="text-3xl font-extrabold">{t(language, 'سعر مخصص', 'Custom price')}</span>
                  ) : (
                    <>
                      <span className="text-3xl font-extrabold">{plan.monthlyPriceSar}</span>
                      <span className="text-sm opacity-70"> {t(language, 'ر.س / شهرياً', 'SAR / month')}</span>
                    </>
                  )}
                  <p className="mt-1 text-xs opacity-70">
                    {plan.extraBranchFeeSar === null
                      ? t(language, 'الفرع الإضافي حسب الاتفاق', 'Extra branch by agreement')
                      : t(language, `الفرع الإضافي ${plan.extraBranchFeeSar} ر.س شهرياً`, `Extra branch ${plan.extraBranchFeeSar} SAR/month`)}
                  </p>
                </div>
                <ul className="space-y-2 text-sm flex-1">
                  {(language === 'ar' ? plan.featuresAr : plan.featuresEn).map((f) => (
                    <li key={f} className="flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-[#C9A227] shrink-0" />{f}
                    </li>
                  ))}
                </ul>
                <button type="button" onClick={() => openApplication(plan.id, true)}
                  className="w-full py-2.5 rounded-lg bg-[#C9A227] hover:bg-[#A67F1A] text-[#171512] font-bold text-sm">
                  {t(language, 'افتح مؤسستك', 'Open your organization')}
                </button>
              </div>
            );
          })}
        </div>
        <div className="mt-6 rounded-2xl border border-[#E8E0CF] dark:border-stone-800 bg-white dark:bg-stone-900 p-5">
          <h3 className="font-bold text-[#171512] dark:text-white">{t(language, 'شروط الاشتراك', 'Subscription terms')}</h3>
          <ul className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1.5 text-sm text-stone-600 dark:text-stone-400">
            {(language === 'ar' ? PLAN_TERMS_AR : PLAN_TERMS_EN).map((term) => term.replace('40', String(db.platformSettings.posFeeSarMonthly ?? 40))).map((term) => (
              <li key={term} className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 mt-0.5 text-[#C9A227] shrink-0" />{term}
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Capabilities Grid */}
      <section id="capabilities" className="max-w-[1280px] mx-auto px-4 sm:px-6 py-10">
        <div className="mb-6">
          <h2 className="text-xl sm:text-2xl font-bold text-[#171512] dark:text-white">
            {t(language, 'القدرات الأساسية في موقعي الإلكتروني', 'Core Capabilities')}
          </h2>
          <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">
            {t(
              language,
              'كل مؤسسة تعمل داخل مساحة بيانات معزولة مع تحكم كامل في الفروع والهوية والطلبات.',
              'Each organization operates in an isolated workspace with full control over branches, branding, and orders.'
            )}
          </p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
          {[
            {
              icon: Building2,
              titleAr: 'عزل المؤسسات والمتاجر',
              titleEn: 'Tenant Isolation',
              descAr: 'كل متجر يبدأ فارغاً بمساحة بيانات مستقلة وفروع وعملاء ومنتجات خاصة به.',
              descEn: 'Every new store starts empty with isolated branches, products, customers, and staff.',
            },
            {
              icon: GitBranch,
              titleAr: 'تعدد الفروع والمزامنة',
              titleEn: 'Multi-Branch Sync',
              descAr: 'تحكم في توفر المنتج وسعره لكل فرع، أو زامن جميع المنتجات بضغطة واحدة.',
              descEn: 'Customize per-branch availability and pricing or sync all catalog items.',
            },
            {
              icon: Palette,
              titleAr: 'هوية ذكية من الشعار',
              titleEn: 'Smart Brand Palette',
              descAr: 'استخراج ألوان متناسقة من شعار المؤسسة مع الحفاظ التام على ملف الشعار الأصلي.',
              descEn: 'Extract harmonious palettes from uploaded logos while preserving the original asset.',
            },
            {
              icon: ShieldCheck,
              titleAr: 'أدوار وحماية Firebase',
              titleEn: 'Firebase Auth & RBAC',
              descAr: 'عزل تام للأدوار الأربعة عبر قواعد Firestore الأمنية مع ربط آمن لمزودي الدخول.',
              descEn: 'Four isolated roles protected by Firestore Security Rules and verified account linking.',
            },
          ].map((feat) => {
            const Icon = feat.icon;
            return (
              <div
                key={feat.titleEn}
                className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-5"
              >
                <div className="w-10 h-10 rounded-lg bg-[#C9A227]/10 text-[#8A6508] dark:text-[#C9A227] flex items-center justify-center mb-4">
                  <Icon className="w-5 h-5" />
                </div>
                <h3 className="text-base font-bold text-[#171512] dark:text-white">
                  {language === 'ar' ? feat.titleAr : feat.titleEn}
                </h3>
                <p className="mt-1.5 text-sm text-stone-600 dark:text-stone-400 leading-relaxed">
                  {language === 'ar' ? feat.descAr : feat.descEn}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Public Storefronts Directory (admin-gated via platformSettings) */}
      {showStoreDirectory && (
      <section id="stores" className="max-w-[1280px] mx-auto px-4 sm:px-6 py-10">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
          <div>
            <h2 className="text-xl sm:text-2xl font-bold text-[#171512] dark:text-white">
              {t(language, 'واجهات المتاجر النشطة', 'Active Storefronts')}
            </h2>
            <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">
              {t(
                language,
                'تصفح المتاجر والمنيو بحرية كزائر، وعند إتمام الطلب يطلب تسجيل الدخول بحساب Google.',
                'Browse any active storefront as a guest; Google Sign-In is prompted when placing an order.'
              )}
            </p>
          </div>
        </div>

        {activeStores.length === 0 ? (
          <div className="rounded-xl border border-dashed border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 p-8 text-center">
            <Store className="w-8 h-8 text-stone-400 mx-auto mb-3" />
            <p className="text-sm font-semibold text-[#171512] dark:text-white">
              {t(language, 'لا توجد متاجر منشأة بعد', 'No stores created yet')}
            </p>
            <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">
              {t(
                language,
                'التزاماً بسياسة البدء النظيف: يبدأ النظام فارغاً حتى ينشئ مدير المنصة أول مؤسسة ومتجر.',
                'Workspace starts completely empty until Platform Admin provisions the first organization.'
              )}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {activeStores.map((store) => {
              const orgBranches = db.branches.filter((b) => b.orgId === store.orgId && b.status === 'open');
              const orgProducts = db.products.filter((p) => p.orgId === store.orgId && p.isVisibleInStore);
              return (
                <div
                  key={store.id}
                  className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-5 flex flex-col justify-between gap-4"
                >
                  <div className="flex items-start gap-3.5">
                    {store.logoDataUrl ? (
                      <img
                        src={store.logoDataUrl}
                        alt={store.name}
                        referrerPolicy="no-referrer"
                        className="w-12 h-12 rounded-xl object-contain border border-stone-200 dark:border-stone-700 bg-white p-1 shrink-0"
                      />
                    ) : (
                      <div
                        className="w-12 h-12 rounded-xl flex items-center justify-center text-white font-bold text-lg shrink-0"
                        style={{ backgroundColor: store.palette.primary }}
                      >
                        {store.name.slice(0, 1)}
                      </div>
                    )}
                    <div className="min-w-0">
                      <h3 className="text-base font-bold text-[#171512] dark:text-white truncate">
                        {store.name}
                      </h3>
                      <p className="text-xs text-stone-500 dark:text-stone-400 font-mono-num truncate">
                        {storefrontPath(store.slug)}
                      </p>
                      <p className="mt-2 text-xs text-stone-600 dark:text-stone-400">
                        {orgBranches.length} {t(language, 'فرع متاح', 'open branches')}
                        {liveCatalogLoaded.has(`${store.orgId}:products`) && (
                          <>
                            {' '}· {orgProducts.length} {t(language, 'منتج', 'products')}
                          </>
                        )}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenStorefront(store.slug)}
                    className="w-full py-2.5 px-4 rounded-lg bg-[#171512] hover:bg-[#8A6508] text-white text-xs font-semibold transition-colors flex items-center justify-center gap-2"
                  >
                    <span>{t(language, 'فتح واجهة المتجر', 'Open Storefront')}</span>
                    <DirArrow className="w-4 h-4" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>
      )}

      <section id="solutions" className="max-w-[1280px] mx-auto px-4 sm:px-6 py-10">
        <h2 className="text-xl sm:text-2xl font-bold text-[#171512] dark:text-white">
          {t(language, 'حلول موقعي الإلكتروني حسب نشاطك', 'موقعي الإلكتروني solutions by business type')}
        </h2>
        <p className="mt-2 text-sm sm:text-base text-stone-600 dark:text-stone-400">
          {t(language, 'اختر نشاطك لتعرف كيف يخدمك موقعي الإلكتروني في المنيو والطلبات والفروع أو الأقسام والأطباء وحجز المواعيد.', 'Choose your business type to see how موقعي الإلكتروني supports menus, orders and branches, or departments, doctors and appointments.')}
        </p>
        <nav className="mt-5 grid grid-cols-2 lg:grid-cols-5 gap-3" aria-label={t(language, 'حلول حسب النشاط', 'Solutions by business type')}>
          {[
            ['restaurants/', 'منصة المطاعم', 'Restaurants'],
            ['cafes/', 'منصة الكافيهات', 'Cafes'],
            ['grocery/', 'البقالة والسوبرماركت', 'Grocery & supermarkets'],
            ['hospitals/', 'المستشفيات وحجز المواعيد', 'Hospitals & appointments'],
            ['pricing/', 'الباقات والأسعار', 'Plans & pricing'],
          ].map(([path, ar, en]) => (
            <a key={path} href={`${import.meta.env.BASE_URL}${path}`}
              className="rounded-xl border border-[#E8E0CF] dark:border-stone-800 bg-white dark:bg-stone-900 px-4 py-3 text-center text-sm font-bold text-[#8A6508] dark:text-[#C9A227] hover:border-[#C9A227]">
              {t(language, ar, en)}
            </a>
          ))}
        </nav>
        <div className="mt-8 grid grid-cols-1 md:grid-cols-2 gap-4">
          {[
            ['ما هو «موقعي الإلكتروني»؟', 'موقعي الإلكتروني منصة متاجر إلكترونية للمطاعم والكافيهات والبقالة والسوبرماركت والمستشفيات، تدير المنتجات والفروع والطلبات والعروض والموظفين والتقارير من لوحة واحدة.', 'What is موقعي الإلكتروني?', 'موقعي الإلكتروني is an online store platform for restaurants, cafes, groceries, supermarkets and hospitals, managing products, branches, orders, offers, staff and reports in one dashboard.'],
            ['كم تكلفة الاشتراك في موقعي الإلكتروني؟', 'تبدأ الباقات الشهرية من 99 ريالاً، ثم 249 و499 ريالاً، وباقة المؤسسات بسعر مخصص. الأسعار قبل ضريبة القيمة المضافة إن انطبقت.', 'How much does موقعي الإلكتروني cost?', 'Monthly plans start at SAR 99, then SAR 249 and SAR 499, with a custom enterprise plan. Prices are before VAT if applicable.'],
            ['هل توجد تجربة مجانية؟', 'نعم، تبدأ تجربة مجانية لمدة 15 يوماً عند اعتماد طلب فتح المؤسسة وإنشاء حسابها.', 'Is there a free trial?', 'Yes, a 15-day free trial starts when an organization application is approved and its account is created.'],
            ['هل يناسب موقعي الإلكتروني المستشفيات؟', 'نعم، في نشاط المستشفى تكون التصنيفات أقساماً طبية والمنتجات أطباء، وتظهر طلبات المواعيد والحجز داخل الطلبات من دون سلة شراء.', 'Does موقعي الإلكتروني suit hospitals?', 'Yes. For hospitals, categories become medical departments and products become doctors, with appointment requests inside orders and no shopping cart.'],
          ].map(([qAr, aAr, qEn, aEn]) => (
            <article key={qAr} className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-5">
              <h3 className="font-bold text-[#171512] dark:text-white">{t(language, qAr, qEn)}</h3>
              <p className="mt-2 text-sm leading-relaxed text-stone-600 dark:text-stone-400">{t(language, aAr, aEn)}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="max-w-[1280px] mx-auto px-4 sm:px-6 py-10">
        <HelpCenterSection id="help-center" context={t(language, 'الصفحة الرئيسية لموقعي الإلكتروني', 'موقعي الإلكتروني landing page')} />
      </section>

      {/* Architecture & Firebase Status */}
      <section id="architecture" className="max-w-[1280px] mx-auto px-4 sm:px-6 py-10 pb-16">
        <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-6 sm:p-8 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-bold text-[#171512] dark:text-white">
                {t(language, 'حالة الربط والأمان', 'Firebase Auth & Security Architecture')}
              </h2>
              <p className="mt-1 text-xs sm:text-sm text-stone-600 dark:text-stone-400">
                {t(
                  language,
                  'تم إعداد قواعد Firestore Security Rules وهيكل البيانات للأدوار الأربعة بدون استخدام localStorage للأدوار وبدون نشر تلقائي.',
                  'Firestore Security Rules and 4-role RBAC data model prepared without localStorage role trust or unauthorized deployment.'
                )}
              </p>
            </div>
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#171512] dark:text-stone-200">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span>{fbStatus.isConfigured ? t(language, 'إعدادات البيئة متوفرة', 'Env Configured') : t(language, 'بانتظار إعدادات البيئة اليدوية', 'Awaiting Manual Env Setup')}</span>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
