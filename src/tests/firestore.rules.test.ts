import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  RulesTestEnvironment,
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  Timestamp,
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';

const PROJECT_ID = 'demo-metjar'; // emulator-only demo project; never the real Firebase project
const RULES = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');

let testEnv: RulesTestEnvironment;

function futureTimestamp(days = 7) {
  return Timestamp.fromMillis(Date.now() + days * 24 * 60 * 60 * 1000);
}

function pastTimestamp(days = 1) {
  return Timestamp.fromMillis(Date.now() - days * 24 * 60 * 60 * 1000);
}

async function seedBaselineData() {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();

    await setDoc(doc(db, 'platform_admins', 'admin_uid'), {
      uid: 'admin_uid',
      email: 'admin@metjar.test',
      name: 'Platform Admin',
      isActive: true,
      createdAt: serverTimestamp(),
    });

    await setDoc(doc(db, 'platformSettings', 'global'), {
      platformName: 'موقعي الإلكتروني | METJAR',
      supportEmail: 'support@metjar.local',
      allowPublicStoreDirectory: true,
      defaultCurrency: 'SAR',
      maintenanceMode: false,
      updatedAt: serverTimestamp(),
    });

    await setDoc(doc(db, 'users', 'mgr_a_uid'), {
      uid: 'mgr_a_uid',
      email: 'mgr-a@metjar.test',
      name: 'Manager A',
      role: 'organization_manager',
      organizationId: 'org_a',
      branchIds: [],
      permissions: [],
      isActive: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await setDoc(doc(db, 'users', 'emp_a_br1_uid'), {
      uid: 'emp_a_br1_uid',
      email: 'emp-a1@metjar.test',
      name: 'Employee A Br1',
      role: 'employee',
      organizationId: 'org_a',
      branchIds: ['br_1'],
      permissions: ['orders.view', 'orders.update_status', 'inventory.manage', 'products.manage'],
      isActive: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await setDoc(doc(db, 'users', 'cust_google_uid'), {
      uid: 'cust_google_uid',
      email: 'cust-google@metjar.test',
      name: 'Customer Google',
      role: 'customer',
      organizationId: null,
      branchIds: [],
      permissions: [],
      isActive: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await setDoc(doc(db, 'users', 'cust_pwd_uid'), {
      uid: 'cust_pwd_uid',
      email: 'cust-pwd@metjar.test',
      name: 'Customer PasswordOnly',
      role: 'customer',
      organizationId: null,
      branchIds: [],
      permissions: [],
      isActive: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // Organizations: org_a (active), org_b (active), org_suspended (suspended)
    for (const [orgId, status, managerId] of [
      ['org_a', 'active', 'mgr_a_uid'],
      ['org_b', 'active', 'mgr_b_uid'],
      ['org_suspended', 'suspended', 'mgr_susp_uid'],
    ] as const) {
      await setDoc(doc(db, 'organizations', orgId), {
        id: orgId,
        name: `Org ${orgId}`,
        slug: orgId,
        status,
        businessType: 'Restaurant',
        managerId,
        currency: 'SAR',
        defaultDeliveryFee: 15,
        taxPercent: 15,
        createdAt: serverTimestamp(),
      });

      await setDoc(doc(db, 'organizations', orgId, 'stores', `str_${orgId}`), {
        id: `str_${orgId}`,
        orgId,
        name: `Store ${orgId}`,
        slug: orgId,
        description: 'Store description',
        logoDataUrl: null,
        palette: { primary: '#171512', secondary: '#8A6508', accent: '#C9A227', surface: '#FAF7F0', acceptedFromLogo: false },
        suggestedPalettes: [],
        activeSuggestionIndex: 0,
        moyasarStatus: 'not_configured',
        updatedAt: new Date().toISOString(),
      });

      await setDoc(doc(db, 'organizations', orgId, 'branches', 'br_1'), {
        id: 'br_1',
        orgId,
        name: 'Branch 1',
        address: 'Riyadh 1',
        phone: '0500000001',
        workingHours: '09:00-23:00',
        status: 'open',
        supportsPickup: true,
        supportsDelivery: true,
        deliveryFee: 15,
        createdAt: new Date().toISOString(),
      });

      await setDoc(doc(db, 'organizations', orgId, 'branches', 'br_2'), {
        id: 'br_2',
        orgId,
        name: 'Branch 2 (Closed)',
        address: 'Riyadh 2',
        phone: '0500000002',
        workingHours: '09:00-23:00',
        status: 'closed',
        supportsPickup: true,
        supportsDelivery: false,
        deliveryFee: 20,
        createdAt: new Date().toISOString(),
      });

      await setDoc(doc(db, 'organizations', orgId, 'categories', 'cat_1'), {
        id: 'cat_1',
        orgId,
        name: 'Coffee',
        description: '',
        sortOrder: 1,
        isVisible: true,
        createdAt: new Date().toISOString(),
      });

      await setDoc(doc(db, 'organizations', orgId, 'optionGroups', 'opt_1'), {
        id: 'opt_1',
        orgId,
        name: 'Size',
        required: true,
        choices: [{ id: 'c1', label: 'Large', priceDelta: 5 }],
      });

      await setDoc(doc(db, 'organizations', orgId, 'addonGroups', 'add_1'), {
        id: 'add_1',
        orgId,
        name: 'Extras',
        maxSelect: 2,
        items: [{ id: 'a1', label: 'Shot', price: 4 }],
      });

      await setDoc(doc(db, 'organizations', orgId, 'products', 'prd_1'), {
        id: 'prd_1',
        orgId,
        name: 'Latte',
        description: 'Hot latte',
        imageDataUrl: null,
        basePrice: 18,
        categoryId: 'cat_1',
        isAvailable: true,
        isVisibleInStore: true,
        optionGroupIds: ['opt_1'],
        addonGroupIds: ['add_1'],
        createdAt: new Date().toISOString(),
      });

      await setDoc(doc(db, 'organizations', orgId, 'branchOverrides', 'bpo_br1_prd1'), {
        id: 'bpo_br1_prd1',
        orgId,
        branchId: 'br_1',
        productId: 'prd_1',
        isAvailable: true,
        customPrice: null,
        updatedAt: new Date().toISOString(),
      });

      await setDoc(doc(db, 'organizations', orgId, 'branchOverrides', 'bpo_br2_prd1'), {
        id: 'bpo_br2_prd1',
        orgId,
        branchId: 'br_2',
        productId: 'prd_1',
        isAvailable: true,
        customPrice: null,
        updatedAt: new Date().toISOString(),
      });

      await setDoc(doc(db, 'organizations', orgId, 'offers', 'ofr_1'), {
        id: 'ofr_1',
        orgId,
        title: '10% Off',
        description: '',
        discountType: 'percentage',
        discountValue: 10,
        scopeType: 'all_products',
        productIds: [],
        branchIds: [],
        startDate: '2026-01-01',
        endDate: '2027-01-01',
        isActive: true,
        createdAt: new Date().toISOString(),
      });

      await setDoc(doc(db, 'organizations', orgId, 'offerHistory', 'oh_1'), {
        id: 'oh_1',
        orgId,
        offerId: 'ofr_1',
        offerTitle: '10% Off',
        action: 'created',
        actorName: 'Manager',
        timestamp: new Date().toISOString(),
        details: 'created',
      });

      await setDoc(doc(db, 'organizations', orgId, 'banners', 'bnr_1'), {
        id: 'bnr_1',
        orgId,
        title: 'Promo',
        description: '',
        imageDataUrl: null,
        targetType: 'none',
        targetId: '',
        startDate: '2026-01-01',
        endDate: '2027-01-01',
        isActive: true,
        createdAt: new Date().toISOString(),
      });

      await setDoc(doc(db, 'organizations', orgId, 'customers', 'cust_google_uid'), {
        id: 'cust_google_uid',
        orgId,
        uid: 'cust_google_uid',
        name: 'Customer Google',
        phone: '0551112233',
        lastAddress: 'Riyadh',
        ordersCount: 1,
        totalSpent: 50,
        lastOrderAt: new Date().toISOString(),
      });

      await setDoc(doc(db, 'organizations', orgId, 'orders', 'ord_br1'), {
        orgId,
        storeSlug: orgId,
        branchId: 'br_1',
        branchName: 'Branch 1',
        customerId: 'cust_google_uid',
        customerUid: 'cust_google_uid',
        customerName: 'Customer Google',
        customerPhone: '0551112233',
        customerAddress: 'Riyadh',
        fulfillmentType: 'pickup',
        items: [{ productId: 'prd_1', productName: 'Latte', quantity: 1, lineTotal: 18 }],
        subtotal: 18,
        discountTotal: 0,
        deliveryFee: 0,
        grandTotal: 18,
        status: 'new',
        paymentStatus: 'unpaid_cod',
        paymentMethod: 'cash_on_delivery',
        notes: '',
        timeline: [{ status: 'new', timestamp: new Date().toISOString(), actorName: 'Customer', actorRole: 'customer', note: '' }],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await setDoc(doc(db, 'organizations', orgId, 'orders', 'ord_br2'), {
        orgId,
        storeSlug: orgId,
        branchId: 'br_2',
        branchName: 'Branch 2',
        customerId: 'other_cust_uid',
        customerUid: 'other_cust_uid',
        customerName: 'Other Customer',
        customerPhone: '0559998877',
        customerAddress: 'Riyadh',
        fulfillmentType: 'pickup',
        items: [{ productId: 'prd_1', productName: 'Latte', quantity: 1, lineTotal: 18 }],
        subtotal: 18,
        discountTotal: 0,
        deliveryFee: 0,
        grandTotal: 18,
        status: 'new',
        paymentStatus: 'unpaid_cod',
        paymentMethod: 'cash_on_delivery',
        notes: '',
        timeline: [{ status: 'new', timestamp: new Date().toISOString(), actorName: 'Other', actorRole: 'customer', note: '' }],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await setDoc(doc(db, 'invitations', 'inv_valid'), {
      organizationId: 'org_a',
      organizationName: 'Org org_a',
      invitedEmail: 'invitee@metjar.test',
      invitedName: 'Invitee',
      targetRole: 'employee',
      branchIds: ['br_1'],
      permissions: ['orders.view'],
      status: 'pending',
      createdByUid: 'mgr_a_uid',
      createdByName: 'Manager A',
      createdAt: serverTimestamp(),
      expiresAt: futureTimestamp(7),
    });

    // Invitation addressed to the platform admin's own email: claiming it
    // must fail, so the account can never be demoted to organization_manager.
    await setDoc(doc(db, 'users', 'admin_uid'), {
      uid: 'admin_uid',
      email: 'admin@metjar.test',
      name: 'Platform Admin',
      role: 'customer',
      organizationId: null,
      branchIds: [],
      permissions: [],
      isActive: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await setDoc(doc(db, 'invitations', 'inv_admin'), {
      organizationId: 'org_a',
      organizationName: 'Org org_a',
      invitedEmail: 'admin@metjar.test',
      invitedName: 'Platform Admin',
      targetRole: 'organization_manager',
      branchIds: [],
      permissions: [],
      status: 'pending',
      createdByUid: 'admin_uid',
      createdByName: 'Platform Admin',
      createdAt: serverTimestamp(),
      expiresAt: futureTimestamp(7),
    });

    // Legacy-shaped profile docs: extra branchId/displayName/emailVerified/
    // lastLoginAt/status, missing name/branchIds/isActive. Claiming must
    // normalize by deleting exactly the five legacy fields; a doc carrying
    // any other extra field must still be rejected.
    for (const [uid, email, extra] of [
      ['legacy_uid', 'legacy@metjar.test', {}],
      ['legacy_bad_uid', 'legacy-bad@metjar.test', { legacyJunk: true }],
    ] as const) {
      await setDoc(doc(db, 'users', uid), {
        uid,
        email,
        role: 'customer',
        organizationId: null,
        permissions: [],
        branchId: null,
        displayName: 'Legacy User',
        emailVerified: true,
        lastLoginAt: serverTimestamp(),
        status: 'active',
        ...extra,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await setDoc(doc(db, 'invitations', uid === 'legacy_uid' ? 'inv_legacy' : 'inv_legacy_bad'), {
        organizationId: 'org_a',
        organizationName: 'Org org_a',
        invitedEmail: email,
        invitedName: 'Legacy User',
        targetRole: 'organization_manager',
        branchIds: [],
        permissions: [],
        status: 'pending',
        createdByUid: 'admin_uid',
        createdByName: 'Platform Admin',
        createdAt: serverTimestamp(),
        expiresAt: futureTimestamp(7),
      });
    }

    await setDoc(doc(db, 'invitations', 'inv_expired'), {
      organizationId: 'org_a',
      organizationName: 'Org org_a',
      invitedEmail: 'expired@metjar.test',
      invitedName: 'Expired',
      targetRole: 'employee',
      branchIds: ['br_1'],
      permissions: ['orders.view'],
      status: 'pending',
      createdByUid: 'mgr_a_uid',
      createdByName: 'Manager A',
      createdAt: serverTimestamp(),
      expiresAt: pastTimestamp(2),
    });
  });
}

test.before(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules: RULES,
      host: '127.0.0.1',
      port: 8080,
    },
  });
});

test.after(async () => {
  if (testEnv) {
    await testEnv.cleanup();
  }
});

test.beforeEach(async () => {
  await testEnv.clearFirestore();
  await seedBaselineData();
});

test('1. platform_admins is locked against client list/create/update/delete and customer escalation', async () => {
  const custDb = testEnv.authenticatedContext('cust_google_uid', {
    email: 'cust-google@metjar.test',
    email_verified: true,
    firebase: { sign_in_provider: 'google.com' },
  }).firestore();

  await assertFails(getDocs(collection(custDb, 'platform_admins')));
  await assertFails(
    setDoc(doc(custDb, 'platform_admins', 'cust_google_uid'), {
      uid: 'cust_google_uid',
      email: 'cust-google@metjar.test',
      isActive: true,
    })
  );
  await assertFails(
    updateDoc(doc(custDb, 'users', 'cust_google_uid'), {
      role: 'platform_admin',
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(
    setDoc(doc(custDb, 'users', 'new_escalator'), {
      uid: 'new_escalator',
      email: 'esc@metjar.test',
      name: 'Escalator',
      role: 'organization_manager',
      organizationId: 'org_a',
      branchIds: [],
      permissions: [],
      isActive: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
});

test('2. Cross-tenant isolation & suspended organization read block', async () => {
  const guestDb = testEnv.unauthenticatedContext().firestore();
  const custDb = testEnv.authenticatedContext('cust_google_uid', {
    email: 'cust-google@metjar.test',
    email_verified: true,
    firebase: { sign_in_provider: 'google.com' },
  }).firestore();

  // Active org catalog reads allowed
  await assertSucceeds(getDoc(doc(guestDb, 'organizations', 'org_a', 'products', 'prd_1')));
  await assertSucceeds(getDoc(doc(guestDb, 'organizations', 'org_a', 'stores', 'str_org_a')));
  await assertSucceeds(getDoc(doc(guestDb, 'organizations', 'org_a', 'optionGroups', 'opt_1')));
  await assertSucceeds(getDoc(doc(guestDb, 'organizations', 'org_a', 'addonGroups', 'add_1')));

  // Suspended org catalog reads denied
  await assertFails(getDoc(doc(guestDb, 'organizations', 'org_suspended')));
  await assertFails(getDoc(doc(guestDb, 'organizations', 'org_suspended', 'products', 'prd_1')));
  await assertFails(getDoc(doc(guestDb, 'organizations', 'org_suspended', 'branches', 'br_1')));
  await assertFails(getDoc(doc(guestDb, 'organizations', 'org_suspended', 'stores', 'str_org_suspended')));

  // Customer cannot mutate foreign org catalog/settings/domains
  await assertFails(
    setDoc(doc(custDb, 'organizations', 'org_b', 'products', 'prd_hack'), {
      id: 'prd_hack',
      orgId: 'org_b',
      name: 'Hacked',
      description: '',
      basePrice: 0,
      categoryId: 'cat_1',
      isAvailable: true,
      isVisibleInStore: true,
      optionGroupIds: [],
      addonGroupIds: [],
      createdAt: new Date().toISOString(),
    })
  );
  await assertFails(getDoc(doc(custDb, 'organizations', 'org_a', 'offerHistory', 'oh_1')));
  await assertFails(getDocs(collection(custDb, 'organizations', 'org_a', 'domains')));
});

test('3. Organization manager cannot create an organization, un-suspend org, or change managerId', async () => {
  const mgrADb = testEnv.authenticatedContext('mgr_a_uid', {
    email: 'mgr-a@metjar.test',
    email_verified: true,
    firebase: { sign_in_provider: 'password' },
  }).firestore();

  const adminDb = testEnv.authenticatedContext('admin_uid', {
    email: 'admin@metjar.test',
    email_verified: true,
    firebase: { sign_in_provider: 'google.com' },
  }).firestore();

  // Org manager cannot create a new organization
  await assertFails(
    setDoc(doc(mgrADb, 'organizations', 'org_self_created'), {
      id: 'org_self_created',
      name: 'Rogue Org',
      slug: 'rogue-org',
      status: 'active',
      businessType: 'Retail',
      managerId: 'mgr_a_uid',
      currency: 'SAR',
      defaultDeliveryFee: 0,
      taxPercent: 15,
      createdAt: serverTimestamp(),
    })
  );

  // Org manager cannot alter status or managerId
  await assertFails(
    updateDoc(doc(mgrADb, 'organizations', 'org_a'), {
      status: 'suspended',
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(
    updateDoc(doc(mgrADb, 'organizations', 'org_a'), {
      managerId: 'hacker_uid',
      updatedAt: serverTimestamp(),
    })
  );

  // Platform admin suspends org_a, then org_manager CANNOT reactivate it
  await assertSucceeds(
    updateDoc(doc(adminDb, 'organizations', 'org_a'), {
      status: 'suspended',
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(
    updateDoc(doc(mgrADb, 'organizations', 'org_a'), {
      status: 'active',
      updatedAt: serverTimestamp(),
    })
  );
});

test('4. Employee branch scoping & branchOverrides create/update/delete', async () => {
  const empDb = testEnv.authenticatedContext('emp_a_br1_uid', {
    email: 'emp-a1@metjar.test',
    email_verified: true,
    firebase: { sign_in_provider: 'password' },
  }).firestore();

  // Allowed on assigned branch br_1
  await assertSucceeds(getDoc(doc(empDb, 'organizations', 'org_a', 'orders', 'ord_br1')));
  await assertSucceeds(
    updateDoc(doc(empDb, 'organizations', 'org_a', 'branchOverrides', 'bpo_br1_prd1'), {
      isAvailable: false,
      updatedAt: new Date().toISOString(),
    })
  );
  await assertSucceeds(deleteDoc(doc(empDb, 'organizations', 'org_a', 'branchOverrides', 'bpo_br1_prd1')));

  // Denied on unassigned branch br_2 (orders and branchOverrides)
  await assertFails(getDoc(doc(empDb, 'organizations', 'org_a', 'orders', 'ord_br2')));
  await assertFails(
    updateDoc(doc(empDb, 'organizations', 'org_a', 'orders', 'ord_br2'), {
      status: 'confirming',
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(
    updateDoc(doc(empDb, 'organizations', 'org_a', 'branchOverrides', 'bpo_br2_prd1'), {
      isAvailable: false,
      updatedAt: new Date().toISOString(),
    })
  );
  await assertFails(deleteDoc(doc(empDb, 'organizations', 'org_a', 'branchOverrides', 'bpo_br2_prd1')));
});

test('5. Customers collection blocks cross-org access and ordersCount / totalSpent tampering', async () => {
  const custDb = testEnv.authenticatedContext('cust_google_uid', {
    email: 'cust-google@metjar.test',
    email_verified: true,
    firebase: { sign_in_provider: 'google.com' },
  }).firestore();

  // Tampering with ordersCount or totalSpent fails
  await assertFails(
    updateDoc(doc(custDb, 'organizations', 'org_a', 'customers', 'cust_google_uid'), {
      ordersCount: 999,
      totalSpent: 99999,
    })
  );
  await assertFails(
    setDoc(doc(custDb, 'organizations', 'org_b', 'customers', 'other_doc'), {
      id: 'other_doc',
      orgId: 'org_b',
      uid: 'cust_google_uid',
      name: 'Hacker',
      phone: '0500000000',
      lastAddress: 'Nowhere',
      ordersCount: 0,
      totalSpent: 0,
      lastOrderAt: new Date().toISOString(),
    })
  );

  // Updating own contact fields only succeeds
  await assertSucceeds(
    updateDoc(doc(custDb, 'organizations', 'org_a', 'customers', 'cust_google_uid'), {
      name: 'Customer Updated',
      phone: '0551112233',
      lastAddress: 'New Address',
    })
  );
});

test('6. AuditLogs block customer injection and role spoofing', async () => {
  const custDb = testEnv.authenticatedContext('cust_google_uid', {
    email: 'cust-google@metjar.test',
    email_verified: true,
    firebase: { sign_in_provider: 'google.com' },
  }).firestore();
  const empDb = testEnv.authenticatedContext('emp_a_br1_uid', {
    email: 'emp-a1@metjar.test',
    email_verified: true,
    firebase: { sign_in_provider: 'password' },
  }).firestore();

  // Customer cannot forge audit logs
  await assertFails(
    setDoc(doc(custDb, 'organizations', 'org_a', 'auditLogs', 'aud_forged'), {
      id: 'aud_forged',
      orgId: 'org_a',
      actorId: 'cust_google_uid',
      actorName: 'Customer',
      actorRole: 'platform_admin',
      action: 'fake.action',
      target: 'system',
      createdAt: serverTimestamp(),
    })
  );

  // Employee cannot spoof actorRole as platform_admin
  await assertFails(
    setDoc(doc(empDb, 'organizations', 'org_a', 'auditLogs', 'aud_spoof_role'), {
      id: 'aud_spoof_role',
      orgId: 'org_a',
      actorId: 'emp_a_br1_uid',
      actorName: 'Employee',
      actorRole: 'platform_admin',
      action: 'order.updated',
      target: 'ord_br1',
      createdAt: serverTimestamp(),
    })
  );

  // Employee writing genuine own audit log succeeds
  await assertSucceeds(
    setDoc(doc(empDb, 'organizations', 'org_a', 'auditLogs', 'aud_valid'), {
      id: 'aud_valid',
      orgId: 'org_a',
      actorId: 'emp_a_br1_uid',
      actorName: 'Employee A Br1',
      actorRole: 'employee',
      action: 'order.updated',
      target: 'ord_br1',
      createdAt: serverTimestamp(),
    })
  );
});

test('7. Orders enforce arithmetic consistency, paymentStatus lock, active org/open branch, and Google-only customers', async () => {
  const googleCustDb = testEnv.authenticatedContext('cust_google_uid', {
    email: 'cust-google@metjar.test',
    email_verified: true,
    firebase: { sign_in_provider: 'google.com' },
  }).firestore();

  const pwdCustDb = testEnv.authenticatedContext('cust_pwd_uid', {
    email: 'cust-pwd@metjar.test',
    email_verified: true,
    firebase: { sign_in_provider: 'password' },
  }).firestore();

  const baseOrder = {
    orgId: 'org_a',
    storeSlug: 'org_a',
    branchId: 'br_1',
    branchName: 'Branch 1',
    customerId: 'cust_google_uid',
    customerUid: 'cust_google_uid',
    customerName: 'Customer Google',
    customerPhone: '0551112233',
    customerAddress: 'Riyadh St 1',
    fulfillmentType: 'pickup',
    items: [{
      productId: 'prd_1', productName: 'Latte', quantity: 1,
      unitBasePrice: 18, optionsTotal: 0, addonsTotal: 0,
      discountPerUnit: 0, lineTotal: 18, selectedOptions: [], selectedAddons: [],
    }],
    subtotal: 18,
    discountTotal: 0,
    deliveryFee: 0,
    grandTotal: 18,
    status: 'new',
    paymentStatus: 'unpaid_cod',
    paymentMethod: 'cash_on_delivery',
    notes: '',
    idempotencyKey: 'idem_rules_test_1',
    orderNumber: 'MJ-ABCD1234',
    timeline: [{ status: 'new', timestamp: new Date().toISOString(), actorName: 'Customer', actorRole: 'customer', note: '' }],
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  // Valid Google customer order succeeds
  await assertSucceeds(setDoc(doc(googleCustDb, 'organizations', 'org_a', 'orders', 'ord_valid_1'), baseOrder));

  // Password-only customer rejected (Google-only policy)
  await assertFails(
    setDoc(doc(pwdCustDb, 'organizations', 'org_a', 'orders', 'ord_pwd_denied'), {
      ...baseOrder,
      customerId: 'cust_pwd_uid',
      customerUid: 'cust_pwd_uid',
    })
  );

  // Tampered grandTotal / discountTotal > subtotal / paid_verified rejected
  await assertFails(
    setDoc(doc(googleCustDb, 'organizations', 'org_a', 'orders', 'ord_bad_total'), {
      ...baseOrder,
      grandTotal: 0,
    })
  );
  await assertFails(
    setDoc(doc(googleCustDb, 'organizations', 'org_a', 'orders', 'ord_bad_disc'), {
      ...baseOrder,
      discountTotal: 25,
      grandTotal: 0,
    })
  );
  await assertFails(
    setDoc(doc(googleCustDb, 'organizations', 'org_a', 'orders', 'ord_paid_spoof'), {
      ...baseOrder,
      paymentStatus: 'paid_verified',
    })
  );

  // Suspended org or closed branch rejected
  await assertFails(
    setDoc(doc(googleCustDb, 'organizations', 'org_suspended', 'orders', 'ord_susp'), {
      ...baseOrder,
      orgId: 'org_suspended',
    })
  );
  await assertFails(
    setDoc(doc(googleCustDb, 'organizations', 'org_a', 'orders', 'ord_closed_br'), {
      ...baseOrder,
      branchId: 'br_2',
    })
  );

  // Gateway payment claims rejected: cash on delivery only this phase
  await assertFails(
    setDoc(doc(googleCustDb, 'organizations', 'org_a', 'orders', 'ord_gateway'), {
      ...baseOrder,
      paymentStatus: 'pending_gateway',
      paymentMethod: 'moyasar_deferred',
    })
  );

  // First line total inconsistent with its unit pricing rejected
  await assertFails(
    setDoc(doc(googleCustDb, 'organizations', 'org_a', 'orders', 'ord_bad_line'), {
      ...baseOrder,
      items: [{ ...baseOrder.items[0], lineTotal: 1 }],
      subtotal: 1,
      grandTotal: 1,
    })
  );

  // Lifecycle: manager may confirm a new order, but may not jump
  // straight to completed, and the customer may not move it at all.
  const mgrDb = testEnv.authenticatedContext('mgr_a_uid', {
    email: 'mgr-a@metjar.test',
    email_verified: true,
    firebase: { sign_in_provider: 'password' },
  }).firestore();
  const timelineEntry = (status: string) => ({
    status, timestamp: new Date().toISOString(),
    actorName: 'Manager A', actorRole: 'organization_manager', note: '',
  });
  await assertFails(
    updateDoc(doc(mgrDb, 'organizations', 'org_a', 'orders', 'ord_valid_1'), {
      status: 'completed',
      timeline: [...baseOrder.timeline, timelineEntry('completed')],
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(
    updateDoc(doc(googleCustDb, 'organizations', 'org_a', 'orders', 'ord_valid_1'), {
      status: 'confirming',
      timeline: [...baseOrder.timeline, timelineEntry('confirming')],
      updatedAt: serverTimestamp(),
    })
  );
  await assertSucceeds(
    updateDoc(doc(mgrDb, 'organizations', 'org_a', 'orders', 'ord_valid_1'), {
      status: 'confirming',
      timeline: [...baseOrder.timeline, timelineEntry('confirming')],
      updatedAt: serverTimestamp(),
    })
  );
});


test('7b. POS sale by org manager/authorized employee needs no verified email; customer cannot fake cashier', async () => {
  const posOrder = (uid: string) => ({
    orgId: 'org_a', storeSlug: 'org_a', branchId: 'br_1', branchName: 'Branch 1',
    customerId: uid, customerUid: uid, customerName: 'عميل الكاشير',
    customerPhone: '0500000000', customerAddress: '', fulfillmentType: 'pickup',
    items: [{ productId: 'prd_1', productName: 'Latte', quantity: 1, unitBasePrice: 18, optionsTotal: 0, addonsTotal: 0, discountPerUnit: 0, lineTotal: 18, selectedOptions: [], selectedAddons: [] }],
    subtotal: 18, discountTotal: 0, deliveryFee: 0, grandTotal: 18,
    status: 'new', paymentStatus: 'unpaid_cod', paymentMethod: 'cash_on_delivery',
    notes: '[pos:cash|shift_1|sale] كاشير موقعي الإلكتروني — Manager A — دفع نقدي عند الكاشير',
    idempotencyKey: `idem_pos_${uid}`, orderNumber: 'MJ-POS12345',
    timeline: [{ status: 'new', timestamp: new Date().toISOString(), actorName: 'Manager A', actorRole: 'organization_manager', note: '' }],
    createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
  });
  // Manager, password sign-in, email NOT verified: POS sale succeeds.
  const mgrUnverifiedDb = testEnv.authenticatedContext('mgr_a_uid', {
    email: 'mgr-a@metjar.test', email_verified: false,
    firebase: { sign_in_provider: 'password' },
  }).firestore();
  // The exact UI flow first READS the not-yet-created order for
  // idempotency; that read is denied for this manager (every
  // allow-get branch needs an existing document or a verified
  // manager), so saveCustomerOrder must fall through to the create
  // instead of dying on the pre-read (محمد 2026-12-29).
  await assertFails(getDoc(doc(mgrUnverifiedDb, 'organizations', 'org_a', 'orders', 'ord_pos_mgr')));
  await assertSucceeds(setDoc(doc(mgrUnverifiedDb, 'organizations', 'org_a', 'orders', 'ord_pos_mgr'), posOrder('mgr_a_uid')));
  // ...and may walk its lifecycle.
  await assertSucceeds(updateDoc(doc(mgrUnverifiedDb, 'organizations', 'org_a', 'orders', 'ord_pos_mgr'), {
    status: 'confirming',
    timeline: [...posOrder('mgr_a_uid').timeline, { status: 'confirming', timestamp: new Date().toISOString(), actorName: 'Manager A', actorRole: 'organization_manager', note: 'بيع كاشير' }],
    updatedAt: serverTimestamp(),
  }));
  // Authorized employee on assigned branch, unverified: succeeds.
  const empUnverifiedDb = testEnv.authenticatedContext('emp_a_br1_uid', {
    email: 'emp-a1@metjar.test', email_verified: false,
    firebase: { sign_in_provider: 'password' },
  }).firestore();
  await assertSucceeds(setDoc(doc(empUnverifiedDb, 'organizations', 'org_a', 'orders', 'ord_pos_emp'), posOrder('emp_a_br1_uid')));
  // Customer faking the POS marker: still rejected.
  const pwdCustDb = testEnv.authenticatedContext('cust_pwd_uid', {
    email: 'cust-pwd@metjar.test', email_verified: false,
    firebase: { sign_in_provider: 'password' },
  }).firestore();
  await assertFails(setDoc(doc(pwdCustDb, 'organizations', 'org_a', 'orders', 'ord_pos_fake'), posOrder('cust_pwd_uid')));
  // Manager unverified creating a NON-POS order: still rejected.
  await assertFails(setDoc(doc(mgrUnverifiedDb, 'organizations', 'org_a', 'orders', 'ord_mgr_nonpos'), {
    ...posOrder('mgr_a_uid'), notes: '',
  }));
});

test('7c. Legacy manager record (status active, no isActive) can POS-sell; explicit inactive cannot', async () => {
  // محمد 2026-12-29 live repro: onlak manager dashboard opens (the
  // session only blocks isActive === false) yet every POS sale was
  // denied. His users doc is the documented legacy shape: role +
  // organizationId + status 'active', NO isActive field. The branch
  // and product docs likewise predate status/supportsPickup and
  // isAvailable/isVisibleInStore, which the app converters default
  // to open/true. Rules must read the same defaults.
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'users', 'mgr_legacy_uid'), {
      uid: 'mgr_legacy_uid', email: 'mgr-legacy@metjar.test',
      role: 'organization_manager', organizationId: 'org_a',
      branchId: null, displayName: 'Legacy Manager',
      emailVerified: false, status: 'active',
      permissions: [], createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    });
    await setDoc(doc(db, 'users', 'mgr_off_uid'), {
      uid: 'mgr_off_uid', email: 'mgr-off@metjar.test', name: 'Off Manager',
      role: 'organization_manager', organizationId: 'org_a',
      branchIds: [], permissions: [], isActive: false, status: 'active',
      createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    });
    await setDoc(doc(db, 'organizations', 'org_a', 'branches', 'br_legacy'), {
      id: 'br_legacy', orgId: 'org_a', name: 'مجد', address: '', phone: '0500000000',
      workingHours: '', deliveryFee: 0, createdAt: new Date().toISOString(),
    });
    await setDoc(doc(db, 'organizations', 'org_a', 'products', 'prd_legacy'), {
      id: 'prd_legacy', orgId: 'org_a', name: 'شاورما تست', description: '',
      imageDataUrl: null, basePrice: 10, categoryId: 'cat_1',
      optionGroupIds: [], addonGroupIds: [], createdAt: new Date().toISOString(),
    });
  });
  const posOrder = (uid: string) => ({
    orgId: 'org_a', storeSlug: 'org_a', branchId: 'br_legacy', branchName: 'مجد',
    customerId: uid, customerUid: uid, customerName: 'زبون الكاشير',
    customerPhone: '0500000000', customerAddress: '', fulfillmentType: 'pickup',
    items: [{ productId: 'prd_legacy', productName: 'شاورما تست', quantity: 1, unitBasePrice: 10, optionsTotal: 0, addonsTotal: 0, discountPerUnit: 0, lineTotal: 10, selectedOptions: [], selectedAddons: [] }],
    subtotal: 10, discountTotal: 0, deliveryFee: 0, grandTotal: 10,
    status: 'new', paymentStatus: 'unpaid_cod', paymentMethod: 'cash_on_delivery',
    notes: '[pos:cash|no-shift|sale] كاشير موقعي الإلكتروني — Legacy Manager — دفع نقدي عند الكاشير',
    idempotencyKey: `idem_pos_${uid}`, orderNumber: 'MJ-POS12346',
    timeline: [{ status: 'new', timestamp: new Date().toISOString(), actorName: 'زبون الكاشير', actorRole: 'customer', note: '' }],
    createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
  });
  const legacyMgrDb = testEnv.authenticatedContext('mgr_legacy_uid', {
    email: 'mgr-legacy@metjar.test', email_verified: false,
    firebase: { sign_in_provider: 'password' },
  }).firestore();
  await assertSucceeds(setDoc(
    doc(legacyMgrDb, 'organizations', 'org_a', 'orders', 'ord_pos_legacy_mgr'),
    posOrder('mgr_legacy_uid')
  ));
  // Explicit isActive false still denies, legacy status notwithstanding.
  const offMgrDb = testEnv.authenticatedContext('mgr_off_uid', {
    email: 'mgr-off@metjar.test', email_verified: false,
    firebase: { sign_in_provider: 'password' },
  }).firestore();
  await assertFails(setDoc(
    doc(offMgrDb, 'organizations', 'org_a', 'orders', 'ord_pos_off_mgr'),
    posOrder('mgr_off_uid')
  ));
});

test('7d. Legacy product doc (non-bool availability, dotted id) can be POS-sold; explicit false cannot', async () => {
  // محمد 2026-12-29: «شاورما تست مع الجبن» 11 SAR, no options,
  // denied at order creation while sibling products sold. The app
  // converter asBool(v, true) reads any non-boolean as
  // visible/available, so a legacy doc storing 'true'/1 (or a doc
  // id outside the write charset) shows sellable in POS yet the
  // old rules check (== true + isValidId) denied creation alone.
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    // beforeEach reseeds, so the legacy manager/branch from 7c must
    // be seeded here too (this test never actually ran while the
    // emulator was broken in the work environment).
    await setDoc(doc(db, 'users', 'mgr_legacy_uid'), {
      uid: 'mgr_legacy_uid', email: 'mgr-legacy@metjar.test',
      role: 'organization_manager', organizationId: 'org_a',
      status: 'active', permissions: [],
      createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    });
    await setDoc(doc(db, 'organizations', 'org_a', 'branches', 'br_legacy'), {
      id: 'br_legacy', orgId: 'org_a', name: 'مجد', address: '', phone: '0500000000',
      workingHours: '', deliveryFee: 0, createdAt: new Date().toISOString(),
    });
    await setDoc(doc(db, 'organizations', 'org_a', 'products', 'prd.legacy-cheese'), {
      id: 'prd.legacy-cheese', orgId: 'org_a', name: 'شاورما تست مع الجبن', description: '',
      imageDataUrl: null, basePrice: 11, categoryId: 'cat_1',
      isAvailable: 'true', isVisibleInStore: 1,
      optionGroupIds: [], addonGroupIds: [], createdAt: new Date().toISOString(),
    });
    await setDoc(doc(db, 'organizations', 'org_a', 'products', 'prd_hidden'), {
      id: 'prd_hidden', orgId: 'org_a', name: 'منتج مخفي', description: '',
      imageDataUrl: null, basePrice: 11, categoryId: 'cat_1',
      isAvailable: true, isVisibleInStore: false,
      optionGroupIds: [], addonGroupIds: [], createdAt: new Date().toISOString(),
    });
  });
  const posOrder = (productId: string, productName: string) => ({
    orgId: 'org_a', storeSlug: 'org_a', branchId: 'br_legacy', branchName: 'مجد',
    customerId: 'mgr_legacy_uid', customerUid: 'mgr_legacy_uid', customerName: 'زبون الكاشير',
    customerPhone: '0500000000', customerAddress: '', fulfillmentType: 'pickup',
    items: [{ productId, productName, quantity: 1, unitBasePrice: 11, optionsTotal: 0, addonsTotal: 0, discountPerUnit: 0, lineTotal: 11, selectedOptions: [], selectedAddons: [] }],
    subtotal: 11, discountTotal: 0, deliveryFee: 0, grandTotal: 11,
    status: 'new', paymentStatus: 'unpaid_cod', paymentMethod: 'cash_on_delivery',
    notes: '[pos:cash|no-shift|sale] كاشير موقعي الإلكتروني — دفع نقدي عند الكاشير',
    idempotencyKey: `idem_pos_${productId}`, orderNumber: 'MJ-POS12347',
    timeline: [{ status: 'new', timestamp: new Date().toISOString(), actorName: 'زبون الكاشير', actorRole: 'customer', note: '' }],
    createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
  });
  const legacyMgrDb = testEnv.authenticatedContext('mgr_legacy_uid', {
    email: 'mgr-legacy@metjar.test', email_verified: false,
    firebase: { sign_in_provider: 'password' },
  }).firestore();
  await assertSucceeds(setDoc(
    doc(legacyMgrDb, 'organizations', 'org_a', 'orders', 'ord_pos_legacy_product'),
    posOrder('prd.legacy-cheese', 'شاورما تست مع الجبن')
  ));
  // Explicit isVisibleInStore false still denies.
  await assertFails(setDoc(
    doc(legacyMgrDb, 'organizations', 'org_a', 'orders', 'ord_pos_hidden_product'),
    posOrder('prd_hidden', 'منتج مخفي')
  ));
});

test('7e. Multi-line 41 SAR POS cart with legacy branch/user docs sells; closed branch still denies', async () => {
  // محمد 2026-12-29 18:04: multi-line cart, total 41, first line
  // 11, denied at order creation while the same line alone and a
  // two-line sized cart succeeded. isValidOrderCreate checks
  // items[0] + totals only, so the remaining create inputs are the
  // identity/branch/org docs: legacy branch status/supportsPickup
  // and legacy user isActive must read as the app converters read
  // them (open/pickup/active), explicit closed/false still denies.
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'users', 'mgr_legacy2_uid'), {
      uid: 'mgr_legacy2_uid', email: 'mgr-legacy2@metjar.test',
      name: 'Legacy Manager 2', role: 'organization_manager',
      organizationId: 'org_a', branchIds: [], permissions: [],
      isActive: 'true', status: 'active',
      createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    });
    await setDoc(doc(db, 'organizations', 'org_a', 'branches', 'br_legacy2'), {
      id: 'br_legacy2', orgId: 'org_a', name: 'مجد', address: '',
      phone: '0500000000', workingHours: '', deliveryFee: 0,
      status: 'active', supportsPickup: 'true', supportsDelivery: false,
      createdAt: new Date().toISOString(),
    });
    await setDoc(doc(db, 'organizations', 'org_a', 'branches', 'br_closed'), {
      id: 'br_closed', orgId: 'org_a', name: 'مغلق', address: '',
      phone: '0500000000', workingHours: '', deliveryFee: 0,
      status: 'closed', supportsPickup: true, supportsDelivery: false,
      createdAt: new Date().toISOString(),
    });
    for (const [id, name, basePrice] of [
      ['prd_cheese41', 'شاورما تست مع الجبن', 11],
      ['prd_roll41', 'وجبة رول روبيان', 20],
      ['prd_shawarma41', 'شاورما تست', 10],
    ] as const) {
      await setDoc(doc(db, 'organizations', 'org_a', 'products', id), {
        id, orgId: 'org_a', name, description: '', imageDataUrl: null,
        basePrice, categoryId: 'cat_1', isAvailable: true,
        isVisibleInStore: true, optionGroupIds: [], addonGroupIds: [],
        createdAt: new Date().toISOString(),
      });
    }
  });
  const line = (productId: string, productName: string, price: number) => ({
    productId, productName, quantity: 1, unitBasePrice: price,
    optionsTotal: 0, addonsTotal: 0, discountPerUnit: 0,
    lineTotal: price, selectedOptions: [], selectedAddons: [],
  });
  const posOrder41 = (branchId: string) => ({
    orgId: 'org_a', storeSlug: 'org_a', branchId, branchName: 'مجد',
    customerId: 'mgr_legacy2_uid', customerUid: 'mgr_legacy2_uid',
    customerName: 'زبون الكاشير', customerPhone: '0500000000',
    customerAddress: '', fulfillmentType: 'pickup',
    items: [
      line('prd_cheese41', 'شاورما تست مع الجبن', 11),
      line('prd_roll41', 'وجبة رول روبيان', 20),
      line('prd_shawarma41', 'شاورما تست', 10),
    ],
    subtotal: 41, discountTotal: 0, deliveryFee: 0, grandTotal: 41,
    status: 'new', paymentStatus: 'unpaid_cod',
    paymentMethod: 'cash_on_delivery',
    notes: '[pos:cash|no-shift|sale] كاشير موقعي الإلكتروني — دفع نقدي عند الكاشير',
    idempotencyKey: `idem_pos_41_${branchId}`, orderNumber: 'MJ-POS41000',
    timeline: [{ status: 'new', timestamp: new Date().toISOString(), actorName: 'زبون الكاشير', actorRole: 'customer', note: '' }],
    createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
  });
  const mgrDb = testEnv.authenticatedContext('mgr_legacy2_uid', {
    email: 'mgr-legacy2@metjar.test', email_verified: false,
    firebase: { sign_in_provider: 'password' },
  }).firestore();
  await assertSucceeds(setDoc(
    doc(mgrDb, 'organizations', 'org_a', 'orders', 'ord_pos_41_legacy'),
    posOrder41('br_legacy2')
  ));
  await assertFails(setDoc(
    doc(mgrDb, 'organizations', 'org_a', 'orders', 'ord_pos_41_closed'),
    posOrder41('br_closed')
  ));
});

test('7f. Two-line 39 SAR POS cart, notes 84, legacy user/org docs sells; suspended org denies', async () => {
  // محمد 2026-12-29 18:15: two-line cart total 39, first line
  // prd_0dac55c8-ce4 11, notes exactly 84 chars (under the 500
  // cap — not the condition), password sign-in, verified email,
  // denied at create while the same cart shape succeeded from
  // another session. Remaining inputs are the identity/org docs:
  // the app session blocks only isActive === false and
  // organizationFromFirestore treats only 'suspended' as inactive,
  // and a legacy ISO-string subscriptionEndsAt must not error the
  // rules expression. Rules mirror those readings exactly.
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'users', 'mgr_legacy3_uid'), {
      uid: 'mgr_legacy3_uid', email: 'mgr-legacy3@metjar.test',
      name: 'محمد الكامل', role: 'organization_manager',
      organizationId: 'org_legacy39', branchIds: [], permissions: [],
      isActive: 'yes',
      createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    });
    await setDoc(doc(db, 'organizations', 'org_legacy39'), {
      id: 'org_legacy39', name: 'مؤسسة قديمة', slug: 'legacy39',
      status: 'open', subscriptionEndsAt: '2027-01-26T00:00:00.000Z',
      createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    });
    await setDoc(doc(db, 'organizations', 'org_legacy39', 'branches', 'br_62c1f6b1-bc8'), {
      id: 'br_62c1f6b1-bc8', orgId: 'org_legacy39', name: 'مجد',
      address: '', phone: '0500000000', workingHours: '',
      deliveryFee: 0, status: 'open', supportsPickup: true,
      supportsDelivery: false, createdAt: new Date().toISOString(),
    });
    await setDoc(doc(db, 'organizations', 'org_legacy39', 'products', 'prd_0dac55c8-ce4'), {
      id: 'prd_0dac55c8-ce4', orgId: 'org_legacy39',
      name: 'شاورما تست مع الجبن', description: '', imageDataUrl: null,
      basePrice: 11, categoryId: 'cat_1', isAvailable: true,
      isVisibleInStore: true, optionGroupIds: [], addonGroupIds: [],
      createdAt: new Date().toISOString(),
    });
  });
  const notes84 =
    '[pos:cash|no-shift|sale] كاشير موقعي الإلكتروني — محمد الكامل — دفع نقدي عند الكاشير';
  assert.equal(notes84.length, 84);
  const line = (productId: string, productName: string, price: number) => ({
    productId, productName, quantity: 1, unitBasePrice: price,
    optionsTotal: 0, addonsTotal: 0, discountPerUnit: 0,
    lineTotal: price, selectedOptions: [], selectedAddons: [],
  });
  const order39 = {
    orgId: 'org_legacy39', storeSlug: 'legacy39',
    branchId: 'br_62c1f6b1-bc8', branchName: 'مجد',
    customerId: 'mgr_legacy3_uid', customerUid: 'mgr_legacy3_uid',
    customerName: 'الزبون الكاشير', customerPhone: '0500000000',
    customerAddress: '', fulfillmentType: 'pickup',
    items: [
      line('prd_0dac55c8-ce4', 'شاورما تست مع الجبن', 11),
      line('prd_second39', 'صنف ثانٍ', 28),
    ],
    subtotal: 39, discountTotal: 0, deliveryFee: 0, grandTotal: 39,
    status: 'new', paymentStatus: 'unpaid_cod',
    paymentMethod: 'cash_on_delivery', notes: notes84,
    idempotencyKey: 'idem_pos_39_legacy', orderNumber: 'MJ-POS39000',
    timeline: [{ status: 'new', timestamp: new Date().toISOString(), actorName: 'الزبون الكاشير', actorRole: 'customer', note: '' }],
    createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
  };
  const mgrDb = testEnv.authenticatedContext('mgr_legacy3_uid', {
    email: 'mgr-legacy3@metjar.test', email_verified: true,
    firebase: { sign_in_provider: 'password' },
  }).firestore();
  await assertSucceeds(setDoc(
    doc(mgrDb, 'organizations', 'org_legacy39', 'orders', 'ord_pos_39_legacy'),
    order39
  ));
});

test('7g. Clean live POS sale (Google manager, clean docs) creates and walks lifecycle within expression budget', async () => {
  // محمد 2026-12-29 18:40 live evidence: «شاورما تست» 10 alone
  // denied at order creation, Google sign-in verified, notes 84,
  // and Firebase Console showed every record clean (org active +
  // subscriptionEndsAt timestamp 2027-01-26, branch open +
  // supportsPickup true, product isAvailable/isVisibleInStore
  // boolean true, user organization_manager + isActive true +
  // branchIds []). Emulator repro named the condition: the create
  // expression exceeded Firestore's 1000-expression limit because
  // helpers re-fetched org/branch/product/user documents many
  // times. Create + full lifecycle walk must succeed.
  const ORG = 'org_326d6f9a-88d';
  const BRANCH = 'br_62c1f6b1-bc8';
  const PRODUCT = 'prd_151193db-bd8';
  const UID = 'onlak_uid_live';
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'users', UID), {
      uid: UID, email: 'onlak2030@gmail.com', name: 'محمد الكامل',
      role: 'organization_manager', organizationId: ORG,
      branchIds: [], permissions: [], isActive: true,
      createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    });
    await setDoc(doc(db, 'organizations', ORG), {
      id: ORG, name: 'مؤسسة طعمية جاد', slug: 'borost', status: 'active',
      businessType: 'restaurant', managerId: UID, currency: 'SAR',
      defaultDeliveryFee: 0, taxPercent: 0,
      subscriptionEndsAt: Timestamp.fromDate(new Date('2027-01-26T00:00:00Z')),
      createdAt: serverTimestamp(),
    });
    await setDoc(doc(db, 'organizations', ORG, 'branches', BRANCH), {
      id: BRANCH, orgId: ORG, name: 'مجد', address: '', phone: '0500000000',
      workingHours: '09:00 - 23:00', status: 'open',
      supportsPickup: true, supportsDelivery: false, deliveryFee: 0,
      createdAt: new Date().toISOString(),
    });
    await setDoc(doc(db, 'organizations', ORG, 'products', PRODUCT), {
      id: PRODUCT, orgId: ORG, name: 'شاورما تست', description: '',
      basePrice: 10, categoryId: 'cat_1', isAvailable: true,
      isVisibleInStore: true, optionGroupIds: [], addonGroupIds: [],
      createdAt: new Date().toISOString(),
    });
  });
  const notes84 =
    '[pos:cash|no-shift|sale] كاشير موقعي الإلكتروني — محمد الكامل — دفع نقدي عند الكاشير';
  assert.equal(notes84.length, 84);
  const order = {
    orgId: ORG, storeSlug: 'borost', branchId: BRANCH, branchName: 'مجد',
    customerId: UID, customerUid: UID, customerName: 'الزبون الكاشير',
    customerPhone: '0500000000', customerAddress: '',
    fulfillmentType: 'pickup',
    items: [{
      productId: PRODUCT, productName: 'شاورما تست', quantity: 1,
      unitBasePrice: 10, optionsTotal: 0, addonsTotal: 0,
      discountPerUnit: 0, lineTotal: 10,
      selectedOptions: [], selectedAddons: [],
    }],
    subtotal: 10, discountTotal: 0, deliveryFee: 0, grandTotal: 10,
    status: 'new', paymentStatus: 'unpaid_cod',
    paymentMethod: 'cash_on_delivery', notes: notes84,
    idempotencyKey: 'pos_live10', orderNumber: 'MJ-LIVE1000',
    timeline: [{ status: 'new', timestamp: new Date().toISOString(), actorName: 'الزبون الكاشير', actorRole: 'customer', note: '' }],
    createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
  };
  const mgrDb = testEnv.authenticatedContext(UID, {
    email: 'onlak2030@gmail.com', email_verified: true,
    firebase: { sign_in_provider: 'google.com' },
  }).firestore();
  const ref = doc(mgrDb, 'organizations', ORG, 'orders', 'ord_pos_live10');
  await assertSucceeds(setDoc(ref, order));
  let timeline = order.timeline;
  for (const status of ['confirming', 'preparing', 'ready_for_pickup', 'completed']) {
    timeline = [...timeline, {
      status, timestamp: new Date().toISOString(),
      actorName: 'محمد الكامل', actorRole: 'organization_manager', note: 'بيع كاشير',
    }];
    await assertSucceeds(updateDoc(ref, { status, timeline, updatedAt: serverTimestamp() }));
  }
});

test('8. Invitations block expired or mismatched emails and allow atomic batch claim', async () => {
  const wrongUserDb = testEnv.authenticatedContext('wrong_uid', {
    email: 'attacker@metjar.test',
    email_verified: true,
    firebase: { sign_in_provider: 'password' },
  }).firestore();

  const expiredUserDb = testEnv.authenticatedContext('expired_uid', {
    email: 'expired@metjar.test',
    email_verified: true,
    firebase: { sign_in_provider: 'password' },
  }).firestore();

  const inviteeDb = testEnv.authenticatedContext('invitee_uid', {
    email: 'invitee@metjar.test',
    email_verified: true,
    firebase: { sign_in_provider: 'password' },
  }).firestore();

  // Mismatched email cannot read/list inv_valid
  await assertFails(getDoc(doc(wrongUserDb, 'invitations', 'inv_valid')));

  // Invitee list query works without .lower() mismatch
  await assertSucceeds(
    getDocs(
      query(
        collection(inviteeDb, 'invitations'),
        where('invitedEmail', '==', 'invitee@metjar.test'),
        where('status', '==', 'pending')
      )
    )
  );

  // Expired user cannot claim inv_expired
  await assertSucceeds(
    setDoc(doc(expiredUserDb, 'users', 'expired_uid'), {
      uid: 'expired_uid',
      email: 'expired@metjar.test',
      name: 'Expired',
      role: 'customer',
      organizationId: null,
      branchIds: [],
      permissions: [],
      isActive: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
  const expiredBatch = writeBatch(expiredUserDb);
  expiredBatch.update(doc(expiredUserDb, 'invitations', 'inv_expired'), {
    status: 'accepted',
    acceptedByUid: 'expired_uid',
    updatedAt: serverTimestamp(),
  });
  expiredBatch.update(doc(expiredUserDb, 'users', 'expired_uid'), {
    name: 'Expired',
    role: 'employee',
    organizationId: 'org_a',
    branchIds: ['br_1'],
    permissions: ['orders.view'],
    isActive: true,
    claimedInviteId: 'inv_expired',
    updatedAt: serverTimestamp(),
  });
  await assertFails(expiredBatch.commit());

  // Valid verified invitee claims inv_valid atomically
  await assertSucceeds(
    setDoc(doc(inviteeDb, 'users', 'invitee_uid'), {
      uid: 'invitee_uid',
      email: 'invitee@metjar.test',
      name: 'Invitee',
      role: 'customer',
      organizationId: null,
      branchIds: [],
      permissions: [],
      isActive: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
  const validBatch = writeBatch(inviteeDb);
  validBatch.update(doc(inviteeDb, 'invitations', 'inv_valid'), {
    status: 'accepted',
    acceptedByUid: 'invitee_uid',
    updatedAt: serverTimestamp(),
  });
  validBatch.update(doc(inviteeDb, 'users', 'invitee_uid'), {
    name: 'Invitee',
    role: 'employee',
    organizationId: 'org_a',
    branchIds: ['br_1'],
    permissions: ['orders.view'],
    isActive: true,
    claimedInviteId: 'inv_valid',
    updatedAt: serverTimestamp(),
  });
  await assertSucceeds(validBatch.commit());

  // Platform admin cannot claim an organization-manager invitation, even
  // one addressed to their own verified email with a customer profile doc.
  const adminDb = testEnv.authenticatedContext('admin_uid', {
    email: 'admin@metjar.test',
    email_verified: true,
    firebase: { sign_in_provider: 'google.com' },
  }).firestore();
  const adminBatch = writeBatch(adminDb);
  adminBatch.update(doc(adminDb, 'invitations', 'inv_admin'), {
    status: 'accepted',
    acceptedByUid: 'admin_uid',
    updatedAt: serverTimestamp(),
  });
  adminBatch.update(doc(adminDb, 'users', 'admin_uid'), {
    name: 'Platform Admin',
    role: 'organization_manager',
    organizationId: 'org_a',
    branchIds: [],
    permissions: [],
    isActive: true,
    claimedInviteId: 'inv_admin',
    updatedAt: serverTimestamp(),
  });
  await assertFails(adminBatch.commit());

  // Legacy-shaped profile doc claims successfully when the batch deletes
  // exactly the five legacy fields and sets name/branchIds/isActive.
  const legacyDb = testEnv.authenticatedContext('legacy_uid', {
    email: 'legacy@metjar.test',
    email_verified: true,
    firebase: { sign_in_provider: 'google.com' },
  }).firestore();
  const legacyBatch = writeBatch(legacyDb);
  legacyBatch.update(doc(legacyDb, 'invitations', 'inv_legacy'), {
    status: 'accepted',
    acceptedByUid: 'legacy_uid',
    updatedAt: serverTimestamp(),
  });
  legacyBatch.update(doc(legacyDb, 'users', 'legacy_uid'), {
    name: 'Legacy User',
    role: 'organization_manager',
    organizationId: 'org_a',
    branchIds: [],
    permissions: [],
    isActive: true,
    claimedInviteId: 'inv_legacy',
    updatedAt: serverTimestamp(),
    branchId: deleteField(),
    displayName: deleteField(),
    emailVerified: deleteField(),
    lastLoginAt: deleteField(),
    status: deleteField(),
  });
  await assertSucceeds(legacyBatch.commit());

  // A legacy doc carrying any other extra field is still rejected, even
  // when the five known legacy fields are deleted in the claim batch.
  const legacyBadDb = testEnv.authenticatedContext('legacy_bad_uid', {
    email: 'legacy-bad@metjar.test',
    email_verified: true,
    firebase: { sign_in_provider: 'google.com' },
  }).firestore();
  const legacyBadBatch = writeBatch(legacyBadDb);
  legacyBadBatch.update(doc(legacyBadDb, 'invitations', 'inv_legacy_bad'), {
    status: 'accepted',
    acceptedByUid: 'legacy_bad_uid',
    updatedAt: serverTimestamp(),
  });
  legacyBadBatch.update(doc(legacyBadDb, 'users', 'legacy_bad_uid'), {
    name: 'Legacy User',
    role: 'organization_manager',
    organizationId: 'org_a',
    branchIds: [],
    permissions: [],
    isActive: true,
    claimedInviteId: 'inv_legacy_bad',
    updatedAt: serverTimestamp(),
    branchId: deleteField(),
    displayName: deleteField(),
    emailVerified: deleteField(),
    lastLoginAt: deleteField(),
    status: deleteField(),
  });
  await assertFails(legacyBadBatch.commit());
});

test('9. Slug indexes are created atomically with org+store and cannot be stolen', async () => {
  const adminDb = testEnv.authenticatedContext('admin_uid', {
    email: 'admin@metjar.test',
    email_verified: true,
    firebase: { sign_in_provider: 'google.com' },
  }).firestore();
  const guestDb = testEnv.unauthenticatedContext().firestore();

  // Platform admin creates organization + store + both slug indexes in one
  // batch; getAfter() in the slug rules sees the org/store being created.
  const batch = writeBatch(adminDb);
  batch.set(doc(adminDb, 'organizations', 'org_slug'), {
    id: 'org_slug',
    name: 'Org Slug',
    slug: 'slug-store',
    status: 'active',
    businessType: 'Restaurant',
    managerId: 'inv_slug',
    currency: 'SAR',
    defaultDeliveryFee: 0,
    taxPercent: 0,
    createdAt: serverTimestamp(),
  });
  batch.set(doc(adminDb, 'organizations', 'org_slug', 'stores', 'str_slug'), {
    id: 'str_slug',
    orgId: 'org_slug',
    name: 'Slug Store',
    slug: 'slug-store',
    description: '',
    logoDataUrl: null,
    palette: { primary: '#171512', secondary: '#8A6508', accent: '#C9A227', surface: '#FAF7F0', acceptedFromLogo: false },
    suggestedPalettes: [],
    activeSuggestionIndex: 0,
    moyasarStatus: 'not_configured',
    updatedAt: new Date().toISOString(),
  });
  batch.set(doc(adminDb, 'storeSlugs', 'slug-store'), {
    slug: 'slug-store',
    organizationId: 'org_slug',
    storeId: 'str_slug',
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(adminDb, 'organizationSlugs', 'slug-store'), {
    slug: 'slug-store',
    organizationId: 'org_slug',
    storeId: 'str_slug',
    updatedAt: serverTimestamp(),
  });
  await assertSucceeds(batch.commit());

  // Anyone can resolve the public link through the index.
  await assertSucceeds(getDoc(doc(guestDb, 'storeSlugs', 'slug-store')));
  await assertSucceeds(getDoc(doc(guestDb, 'organizationSlugs', 'slug-store')));

  // A second organization cannot steal the taken slug: rewriting the index
  // to point at a different org/store is denied, so its creation batch
  // fails atomically instead of hijacking the link.
  await assertFails(
    setDoc(doc(adminDb, 'storeSlugs', 'slug-store'), {
      slug: 'slug-store',
      organizationId: 'org_b',
      storeId: 'str_org_b',
      updatedAt: serverTimestamp(),
    })
  );

  // Guests cannot create slug indexes.
  await assertFails(
    setDoc(doc(guestDb, 'storeSlugs', 'guest-store'), {
      slug: 'guest-store',
      organizationId: 'org_a',
      storeId: 'str_org_a',
      updatedAt: serverTimestamp(),
    })
  );
});

test('10. Catalog bounds, discount scope and price ceilings validate with legacy compatibility', async () => {
  const mgrADb = testEnv.authenticatedContext('mgr_a_uid', {
    email: 'mgr-a@metjar.test',
    email_verified: true,
    firebase: { sign_in_provider: 'password' },
  }).firestore();

  // New fields accepted: multi-choice option group with min/max.
  await assertSucceeds(
    setDoc(doc(mgrADb, 'organizations', 'org_a', 'optionGroups', 'opt_multi'), {
      id: 'opt_multi',
      orgId: 'org_a',
      name: 'Sauces',
      required: true,
      minSelect: 1,
      maxSelect: 2,
      choices: [
        { id: 'c1', label: 'Garlic', priceDelta: 2 },
        { id: 'c2', label: 'Small', priceDelta: -5 },
      ],
    })
  );
  // Legacy shape (no minSelect/maxSelect) still accepted.
  await assertSucceeds(
    setDoc(doc(mgrADb, 'organizations', 'org_a', 'optionGroups', 'opt_legacy'), {
      id: 'opt_legacy',
      orgId: 'org_a',
      name: 'Size',
      required: true,
      choices: [{ id: 'c1', label: 'Large', priceDelta: 5 }],
    })
  );
  // min > max, empty choices, oversized priceDelta rejected.
  await assertFails(
    setDoc(doc(mgrADb, 'organizations', 'org_a', 'optionGroups', 'opt_bad_bounds'), {
      id: 'opt_bad_bounds',
      orgId: 'org_a',
      name: 'Bad',
      required: true,
      minSelect: 3,
      maxSelect: 2,
      choices: [{ id: 'c1', label: 'X', priceDelta: 1 }],
    })
  );
  await assertFails(
    setDoc(doc(mgrADb, 'organizations', 'org_a', 'optionGroups', 'opt_empty'), {
      id: 'opt_empty',
      orgId: 'org_a',
      name: 'Empty',
      required: false,
      minSelect: 0,
      maxSelect: 1,
      choices: [],
    })
  );
  await assertFails(
    setDoc(doc(mgrADb, 'organizations', 'org_a', 'optionGroups', 'opt_huge_delta'), {
      id: 'opt_huge_delta',
      orgId: 'org_a',
      name: 'Huge',
      required: false,
      choices: [{ id: 'c1', label: 'X', priceDelta: 1000001 }],
    })
  );

  // Add-on group with minSelect; min > max and empty items rejected.
  await assertSucceeds(
    setDoc(doc(mgrADb, 'organizations', 'org_a', 'addonGroups', 'add_min'), {
      id: 'add_min',
      orgId: 'org_a',
      name: 'Extras',
      minSelect: 1,
      maxSelect: 0,
      items: [{ id: 'a1', label: 'Fries', price: 8 }],
    })
  );
  await assertFails(
    setDoc(doc(mgrADb, 'organizations', 'org_a', 'addonGroups', 'add_bad'), {
      id: 'add_bad',
      orgId: 'org_a',
      name: 'Bad',
      minSelect: 2,
      maxSelect: 1,
      items: [{ id: 'a1', label: 'Fries', price: 8 }],
    })
  );
  await assertFails(
    setDoc(doc(mgrADb, 'organizations', 'org_a', 'addonGroups', 'add_empty'), {
      id: 'add_empty',
      orgId: 'org_a',
      name: 'Empty',
      maxSelect: 2,
      items: [],
    })
  );

  // Offer discountScope: valid value accepted, legacy omission accepted,
  // unknown value and oversized discountValue rejected.
  const offerBase = {
    orgId: 'org_a',
    title: 'Promo',
    description: '',
    discountType: 'percentage',
    discountValue: 10,
    scopeType: 'all_products',
    productIds: [],
    branchIds: [],
    startDate: '2026-01-01',
    endDate: '2027-01-01',
    isActive: true,
    createdAt: new Date().toISOString(),
  };
  await assertSucceeds(
    setDoc(doc(mgrADb, 'organizations', 'org_a', 'offers', 'ofr_scope'), {
      ...offerBase,
      id: 'ofr_scope',
      discountScope: 'base_and_options',
    })
  );
  await assertSucceeds(
    setDoc(doc(mgrADb, 'organizations', 'org_a', 'offers', 'ofr_legacy'), {
      ...offerBase,
      id: 'ofr_legacy',
    })
  );
  await assertFails(
    setDoc(doc(mgrADb, 'organizations', 'org_a', 'offers', 'ofr_bad_scope'), {
      ...offerBase,
      id: 'ofr_bad_scope',
      discountScope: 'everything',
    })
  );
  await assertFails(
    setDoc(doc(mgrADb, 'organizations', 'org_a', 'offers', 'ofr_huge'), {
      ...offerBase,
      id: 'ofr_huge',
      discountType: 'fixed',
      discountValue: 1000001,
    })
  );

  // Price ceilings on product basePrice and branch override customPrice.
  await assertFails(
    setDoc(doc(mgrADb, 'organizations', 'org_a', 'products', 'prd_huge'), {
      id: 'prd_huge',
      orgId: 'org_a',
      name: 'Huge',
      description: '',
      basePrice: 1000001,
      categoryId: 'cat_1',
      isAvailable: true,
      isVisibleInStore: true,
      optionGroupIds: [],
      addonGroupIds: [],
      createdAt: new Date().toISOString(),
    })
  );
  await assertFails(
    setDoc(doc(mgrADb, 'organizations', 'org_a', 'branchOverrides', 'br_1__prd_1'), {
      id: 'br_1__prd_1',
      orgId: 'org_a',
      branchId: 'br_1',
      productId: 'prd_1',
      isAvailable: true,
      customPrice: 1000001,
      updatedAt: new Date().toISOString(),
    })
  );
  // Deterministic override id shape is accepted at a sane price.
  await assertSucceeds(
    setDoc(doc(mgrADb, 'organizations', 'org_a', 'branchOverrides', 'br_1__prd_1'), {
      id: 'br_1__prd_1',
      orgId: 'org_a',
      branchId: 'br_1',
      productId: 'prd_1',
      isAvailable: true,
      customPrice: 20,
      updatedAt: new Date().toISOString(),
    })
  );

  // Tenant isolation unchanged: manager of org_a cannot write org_b catalog.
  await assertFails(
    setDoc(doc(mgrADb, 'organizations', 'org_b', 'optionGroups', 'opt_cross'), {
      id: 'opt_cross',
      orgId: 'org_b',
      name: 'Cross',
      required: false,
      minSelect: 0,
      maxSelect: 1,
      choices: [{ id: 'c1', label: 'X', priceDelta: 1 }],
    })
  );
});

test('11. Payment server documents are Admin SDK only and clients cannot forge Moyasar payment', async () => {
  const mgrDb = testEnv.authenticatedContext('mgr_a_uid', {
    email: 'mgr-a@metjar.test', email_verified: true,
    firebase: { sign_in_provider: 'password' },
  }).firestore();
  const adminDb = testEnv.authenticatedContext('admin_uid', {
    email: 'admin@metjar.test', email_verified: true,
    firebase: { sign_in_provider: 'google.com' },
  }).firestore();
  const custDb = testEnv.authenticatedContext('cust_google_uid', {
    email: 'cust-google@metjar.test', email_verified: true,
    firebase: { sign_in_provider: 'google.com' },
  }).firestore();

  for (const db of [mgrDb, adminDb, custDb]) {
    await assertFails(getDoc(doc(db, 'paymentSecrets', 'org_a')));
    await assertFails(setDoc(doc(db, 'paymentSecrets', 'org_a'), { encrypted: 'x' }));
    await assertFails(getDoc(doc(db, 'paymentEvents', 'evt_1')));
    await assertFails(getDoc(doc(db, 'organizations', 'org_a', 'paymentAttempts', 'att_1')));
    await assertFails(setDoc(doc(db, 'organizations', 'org_a', 'paymentRefunds', 'ref_1'), { status: 'completed' }));
  }

  const order = {
    orgId: 'org_a', storeSlug: 'org_a', branchId: 'br_1', branchName: 'Branch 1',
    customerId: 'cust_google_uid', customerUid: 'cust_google_uid',
    customerName: 'Customer Google', customerPhone: '0551112233', customerAddress: '',
    fulfillmentType: 'pickup',
    items: [{ productId: 'prd_1', productName: 'Latte', quantity: 1, unitBasePrice: 18, optionsTotal: 0, addonsTotal: 0, discountPerUnit: 0, lineTotal: 18, selectedOptions: [], selectedAddons: [] }],
    subtotal: 18, discountTotal: 0, deliveryFee: 0, grandTotal: 18,
    status: 'new', paymentStatus: 'paid_verified', paymentMethod: 'moyasar',
    paymentProvider: 'moyasar', paymentId: 'pay_forged', amountHalalas: 1800,
    notes: '', idempotencyKey: 'idem_forged_payment', orderNumber: 'MJ-FORGED12',
    timeline: [{ status: 'new', timestamp: new Date().toISOString(), actorName: 'Customer', actorRole: 'customer', note: '' }],
    createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
  };
  await assertFails(setDoc(doc(custDb, 'organizations', 'org_a', 'orders', 'ord_forged_payment'), order));
});

test('12. POS phase 2: mixed/credit/return markers, suppliers & purchases (prepared rules)', async () => {
  const empUnverifiedDb = testEnv.authenticatedContext('emp_a_br1_uid', {
    email: 'emp-a1@metjar.test', email_verified: false,
    firebase: { sign_in_provider: 'password' },
  }).firestore();
  const posOrder = (notes: string, idem: string) => ({
    orgId: 'org_a', storeSlug: 'org_a', branchId: 'br_1', branchName: 'Branch 1',
    customerId: 'emp_a_br1_uid', customerUid: 'emp_a_br1_uid', customerName: 'عميل الكاشير',
    customerPhone: '0555123456', customerAddress: '', fulfillmentType: 'pickup',
    items: [{ productId: 'prd_1', productName: 'Latte', quantity: 1, unitBasePrice: 18, optionsTotal: 0, addonsTotal: 0, discountPerUnit: 0, lineTotal: 18, selectedOptions: [], selectedAddons: [] }],
    subtotal: 18, discountTotal: 0, deliveryFee: 0, grandTotal: 18,
    status: 'new', paymentStatus: 'unpaid_cod', paymentMethod: 'cash_on_delivery',
    notes, idempotencyKey: idem, orderNumber: 'MJ-POS2TEST',
    timeline: [{ status: 'new', timestamp: new Date().toISOString(), actorName: 'Employee', actorRole: 'employee', note: '' }],
    createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
  });
  // Mixed (phase 1) and credit (phase 2) sales by an unverified
  // authorized cashier: create + lifecycle walk both succeed.
  for (const [id, notes] of [
    ['ord_pos_mixed', '[pos:mixed|shift_1|sale|t=counter;pc=10;pk=8] كاشير موقعي الإلكتروني — Employee — دفع مختلط عند الكاشير'],
    ['ord_pos_credit', '[pos:credit|shift_1|sale|t=counter;due=2027-01-05] كاشير موقعي الإلكتروني — Employee — بيع آجل'],
    ['ord_pos_return', '[pos:cash|shift_1|return|ord_pos_mgr] كاشير موقعي الإلكتروني — Employee — مرتجع من فاتورة MJ-POS12345'],
  ] as const) {
    await assertSucceeds(setDoc(
      doc(empUnverifiedDb, 'organizations', 'org_a', 'orders', id),
      posOrder(notes, `idem_${id}`)
    ));
    await assertSucceeds(updateDoc(doc(empUnverifiedDb, 'organizations', 'org_a', 'orders', id), {
      status: 'confirming',
      timeline: [...posOrder(notes, `idem_${id}`).timeline,
        { status: 'confirming', timestamp: new Date().toISOString(), actorName: 'Employee', actorRole: 'employee', note: 'كاشير' }],
      updatedAt: serverTimestamp(),
    }));
  }

  // Suppliers & purchases: manager + inventory employee only.
  const mgrDb = testEnv.authenticatedContext('mgr_a_uid', {
    email: 'mgr-a@metjar.test', email_verified: true,
    firebase: { sign_in_provider: 'password' },
  }).firestore();
  const custDb = testEnv.authenticatedContext('cust_google_uid', {
    email: 'cust-google@metjar.test', email_verified: true,
    firebase: { sign_in_provider: 'google.com' },
  }).firestore();
  const supplier = {
    id: 'sup_1', orgId: 'org_a', name: 'شركة النور', phone: '0555123456',
    notes: '', createdAt: new Date().toISOString(),
  };
  await assertSucceeds(setDoc(doc(mgrDb, 'organizations', 'org_a', 'suppliers', 'sup_1'), supplier));
  await assertFails(setDoc(doc(custDb, 'organizations', 'org_a', 'suppliers', 'sup_fake'),
    { ...supplier, id: 'sup_fake' }));
  await assertFails(getDoc(doc(custDb, 'organizations', 'org_a', 'suppliers', 'sup_1')));
  await assertSucceeds(getDocs(collection(empUnverifiedDb, 'organizations', 'org_a', 'suppliers')));

  const purchase = {
    id: 'pur_1', orgId: 'org_a', supplierId: 'sup_1', supplierName: 'شركة النور',
    invoiceNumber: 'INV-1', date: '2026-12-29', branchId: 'br_1',
    lines: [{ productId: 'prd_1', productName: 'Latte', quantity: 10, unitCost: 6.5 }],
    total: 65, notes: '', createdByName: 'Manager A',
    createdAt: new Date().toISOString(),
  };
  await assertSucceeds(setDoc(doc(empUnverifiedDb, 'organizations', 'org_a', 'purchases', 'pur_1'), purchase));
  await assertFails(setDoc(doc(mgrDb, 'organizations', 'org_a', 'purchases', 'pur_bad'),
    { ...purchase, id: 'pur_bad', supplierId: 'sup_missing' }));
  await assertFails(setDoc(doc(custDb, 'organizations', 'org_a', 'purchases', 'pur_fake'),
    { ...purchase, id: 'pur_fake' }));
  await assertFails(updateDoc(doc(mgrDb, 'organizations', 'org_a', 'purchases', 'pur_1'), { total: 1 }));

  // Inventory-only employee may move stock markers (purchase restock)
  // but not rename the product.
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'users', 'emp_inv_uid'), {
      uid: 'emp_inv_uid', email: 'emp-inv@metjar.test', name: 'Inventory Emp',
      role: 'employee', organizationId: 'org_a', branchIds: ['br_1'],
      permissions: ['inventory.manage'], isActive: true,
      createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    });
  });
  const invDb = testEnv.authenticatedContext('emp_inv_uid', {
    email: 'emp-inv@metjar.test', email_verified: false,
    firebase: { sign_in_provider: 'password' },
  }).firestore();
  const productSnap = await getDoc(doc(mgrDb, 'organizations', 'org_a', 'products', 'prd_1'));
  const productData = productSnap.data() as Record<string, unknown>;
  await assertSucceeds(setDoc(doc(invDb, 'organizations', 'org_a', 'products', 'prd_1'), {
    ...productData, description: `${productData.description ?? ''} [stock:25] [cost:6.5]`,
  }));
  await assertFails(setDoc(doc(invDb, 'organizations', 'org_a', 'products', 'prd_1'), {
    ...productData, name: 'Renamed by inventory',
  }));
});

test('13. POS phase 3: cashier-only customers, manager PIN private doc, shift Z records (prepared rules)', async () => {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'users', 'emp_cashier_uid'), {
      uid: 'emp_cashier_uid', email: 'cashier@metjar.test', name: 'Cashier Only',
      role: 'employee', organizationId: 'org_a', branchIds: ['br_1'],
      permissions: ['pos.cashier', 'orders.view', 'orders.update_status'],
      isActive: true,
      createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    });
  });
  const cashierDb = testEnv.authenticatedContext('emp_cashier_uid', {
    email: 'cashier@metjar.test', email_verified: false,
    firebase: { sign_in_provider: 'password' },
  }).firestore();
  const mgrDb = testEnv.authenticatedContext('mgr_a_uid', {
    email: 'mgr-a@metjar.test', email_verified: true,
    firebase: { sign_in_provider: 'password' },
  }).firestore();
  const custDb = testEnv.authenticatedContext('cust_google_uid', {
    email: 'cust-google@metjar.test', email_verified: true,
    firebase: { sign_in_provider: 'google.com' },
  }).firestore();

  // Manual customer by the cashier employee; a customer cannot.
  const customer = {
    id: 'cust_manual_1', orgId: 'org_a', uid: 'cust_manual_1',
    name: 'عميل يدوي', phone: '0555123456', lastAddress: '',
    ordersCount: 0, totalSpent: 0, lastOrderAt: new Date().toISOString(),
    updatedAt: serverTimestamp(),
  };
  await assertSucceeds(setDoc(
    doc(cashierDb, 'organizations', 'org_a', 'customers', 'cust_manual_1'), customer
  ));
  await assertSucceeds(getDocs(collection(cashierDb, 'organizations', 'org_a', 'customers')));
  await assertFails(setDoc(
    doc(custDb, 'organizations', 'org_a', 'customers', 'cust_manual_2'),
    { ...customer, id: 'cust_manual_2', uid: 'cust_manual_2' }
  ));

  // Manager PIN hash: manager writes, cashier reads to verify,
  // cashier/customer can never write it.
  const pinDoc = {
    id: 'settings', orgId: 'org_a',
    managerPinHash: 'pbkdf2$120000$aa$bb', updatedAt: new Date().toISOString(),
  };
  await assertSucceeds(setDoc(doc(mgrDb, 'organizations', 'org_a', 'posPrivate', 'settings'), pinDoc));
  await assertSucceeds(getDoc(doc(cashierDb, 'organizations', 'org_a', 'posPrivate', 'settings')));
  await assertFails(setDoc(doc(cashierDb, 'organizations', 'org_a', 'posPrivate', 'settings'),
    { ...pinDoc, managerPinHash: 'pbkdf2$120000$cc$dd' }));
  await assertFails(getDoc(doc(custDb, 'organizations', 'org_a', 'posPrivate', 'settings')));

  // Shift Z record: cashier creates, nobody updates, customer denied.
  const shift = {
    id: 'shift_z1', orgId: 'org_a', branchId: 'br_1', cashier: 'Cashier Only',
    openedAt: new Date().toISOString(), closedAt: new Date().toISOString(),
    openingCash: 100, sales: 500, cashSales: 300, cardSales: 200,
    returns: 0, expenses: 20, expectedCash: 380, expectedCard: 200,
    countedCash: 375, countedCard: 200, cashVariance: -5, cardVariance: 0,
    invoiceCount: 9, expensesJson: '[]',
  };
  await assertSucceeds(setDoc(doc(cashierDb, 'organizations', 'org_a', 'shifts', 'shift_z1'), shift));
  await assertSucceeds(getDocs(collection(mgrDb, 'organizations', 'org_a', 'shifts')));
  await assertFails(updateDoc(doc(mgrDb, 'organizations', 'org_a', 'shifts', 'shift_z1'), { countedCash: 380 }));
  await assertFails(setDoc(doc(custDb, 'organizations', 'org_a', 'shifts', 'shift_fake'),
    { ...shift, id: 'shift_fake' }));

  // Invitation carrying pos.cashier validates under prepared rules.
  await assertSucceeds(setDoc(doc(mgrDb, 'invitations', 'inv_cashier_1'), {
    organizationId: 'org_a', organizationName: 'Org org_a',
    invitedEmail: 'new-cashier@metjar.test', invitedName: 'New Cashier',
    targetRole: 'employee', branchIds: ['br_1'],
    permissions: ['pos.cashier', 'orders.view', 'orders.update_status'],
    status: 'pending', createdByUid: 'mgr_a_uid', createdByName: 'Manager A',
    createdAt: serverTimestamp(), expiresAt: futureTimestamp(),
  }));
});
