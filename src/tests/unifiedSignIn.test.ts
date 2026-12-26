import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  isUnifiedLoginMethodAllowed,
  resolveEffectiveRole,
  resolveUnifiedDestination,
} from '../services/authService';

test('unified sign-in allows Google and account password for everyone', () => {
  assert.equal(isUnifiedLoginMethodAllowed('google'), true);
  assert.equal(isUnifiedLoginMethodAllowed('password'), true);
});

test('destination after unified sign-in follows the Firestore-resolved role', () => {
  // amoal platform admin -> platform dashboard
  assert.equal(resolveUnifiedDestination('platform_admin'), 'platform');
  // onlak organization manager -> his organization dashboard
  assert.equal(resolveUnifiedDestination('organization_manager'), 'organization');
  // employee -> organization workspace with his permissions
  assert.equal(resolveUnifiedDestination('employee'), 'organization');
  // customer -> storefronts / his orders
  assert.equal(resolveUnifiedDestination('customer'), 'customer');
});

test('no self-promotion: role comes from records, never from the sign-in choice', () => {
  // A profile merely claiming platform_admin without the locked record
  // falls back to customer; an active record always wins.
  assert.equal(
    resolveEffectiveRole({ hasActivePlatformAdminRecord: false, profileRole: 'platform_admin' }),
    'customer'
  );
  assert.equal(
    resolveEffectiveRole({ hasActivePlatformAdminRecord: true, profileRole: 'customer' }),
    'platform_admin'
  );
  assert.equal(
    resolveEffectiveRole({ hasActivePlatformAdminRecord: false, profileRole: 'employee' }),
    'employee'
  );
  assert.equal(
    resolveEffectiveRole({ hasActivePlatformAdminRecord: false, profileRole: 'organization_manager' }),
    'organization_manager'
  );
  assert.equal(
    resolveEffectiveRole({ hasActivePlatformAdminRecord: false, profileRole: undefined }),
    'customer'
  );
});

test('unified Google/email sign-in resolves role from Firestore with no portal gate', () => {
  const source = readFileSync(new URL('../services/authService.ts', import.meta.url), 'utf8');
  const googleBody = source.slice(
    source.indexOf('export async function signInUnifiedWithGoogle'),
    source.indexOf('export async function signInUnifiedWithEmail')
  );
  const emailBody = source.slice(
    source.indexOf('export async function signInUnifiedWithEmail'),
    source.indexOf('export async function completePendingCredentialLinkUnified')
  );
  for (const body of [googleBody, emailBody]) {
    assert.match(body, /resolveUserSessionFromFirestore/);
    // No portal-role rejection: any resolved role is routed, not refused.
    assert.doesNotMatch(body, /isResolvedRoleAuthorizedForPortal|portalRole/);
  }
  // Email sign-in still requires a verified email before access.
  assert.match(emailBody, /needs_email_verification/);
  // Google account-exists flow still offers safe password linking.
  assert.match(googleBody, /needs_password_link/);
});

test('app router sends each resolved role to its own dashboard', () => {
  const app = readFileSync(new URL('../App.tsx', import.meta.url), 'utf8');
  assert.match(app, /session\?\.role === 'platform_admin'[\s\S]*PlatformAdminDashboard/);
  assert.match(app, /session\.role === 'customer'[\s\S]*LandingAndAuthPage/);
  assert.match(app, /<OrgDashboard/);
});

test('landing sign-in is one centered card matching the approved preview', () => {
  const page = readFileSync(
    new URL('../pages/LandingAndAuthPage.tsx', import.meta.url),
    'utf8'
  );
  assert.match(page, /تسجيل الدخول/);
  assert.match(page, /مكان واحد للكل\. ادخل، والمنصة تعرف نوع حسابك وتفتح لوحتك بنفسها/);
  assert.match(page, /الدخول بجوجل/);
  assert.match(page, /أو بالحساب/);
  assert.match(page, /بعد الدخول نفتح لك مكانك تلقائياً: عميل، أو موظف، أو مدير مؤسسة، أو مدير منصة/);
  assert.match(page, /افتح حساب مؤسستك/);
  assert.match(page, /عندي دعوة؟ فعّلها من هنا/);
  assert.doesNotMatch(page, /portalTabs|handlePortalSwitch|بوابة العملاء|بوابة الموظفين|بوابة مدير/);
});

test('sign-in card itself offers create account and open organization', () => {
  const page = readFileSync(
    new URL('../pages/LandingAndAuthPage.tsx', import.meta.url),
    'utf8'
  );
  // Both options are visible inside the same card, below sign-in.
  assert.match(page, /ليس لديك حساب؟[\s\S]*أنشئ حساباً/);
  assert.match(page, /عندك نشاط تجاري؟[\s\S]*افتح مؤسستك/);
  // Create-account form lives in the card: name/email/password,
  // verification notice, and a way back to sign-in.
  assert.match(page, /إنشاء حساب جديد/);
  assert.match(page, /registerCustomerAccount/);
  assert.match(page, /تم إنشاء حسابك وإرسال رابط تأكيد البريد إليك/);
  assert.match(page, /عندي حساب بالفعل، رجوع للدخول/);
  // Open-organization goes to the existing application + plan choice.
  assert.match(page, /openApplication\('starter'\)/);
  assert.match(page, /طلب فتح مؤسسة جديدة/);
  // Customer sign-up can never self-promote: it only creates the
  // credential; the role is resolved from Firestore as customer.
  const ctx = readFileSync(
    new URL('../contexts/PlatformContext.tsx', import.meta.url),
    'utf8'
  );
  const signupBody = ctx.slice(
    ctx.indexOf('const registerCustomerAccount'),
    ctx.indexOf('const requestPasswordResetForPortal')
  );
  assert.match(signupBody, /registerInvitedUserWithEmail/);
  assert.doesNotMatch(signupBody, /platform_admin|organization_manager|employee/);
});

test('open organization form appears inside the sign-in card in the same place', () => {
  const page = readFileSync(
    new URL('../pages/LandingAndAuthPage.tsx', import.meta.url),
    'utf8'
  );
  // The form is a mode of the card itself, rendered in place with a
  // way back to sign-in; no form section below the page and no
  // scrolling to it from the card button.
  assert.match(page, /applicationMode \? \(\s*renderApplicationForm\(\)/);
  assert.match(page, /const renderApplicationForm/);
  assert.doesNotMatch(page, /open-organization|applicationOpen/);
  // Card button opens it without scrolling; only header/pricing
  // scroll up to the card that now holds the form.
  assert.match(page, /onClick=\{\(\) => openApplication\('starter'\)\}/);
  assert.match(page, /openApplication\('starter', true\)/);
  assert.match(page, /openApplication\(plan\.id, true\)/);
  // Full form fields and submit flow stay intact inside the card.
  for (const field of ['fullName', 'email', 'phone', 'organizationName', 'storeName', 'city', 'businessType', 'planId', 'notes']) {
    assert.match(page, new RegExp(field));
  }
  assert.match(page, /submitOrganizationApplication/);
  assert.match(page, /organizationApplicationWhatsAppUrl/);
});
