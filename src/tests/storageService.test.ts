import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  createEmptyDatabaseState,
  loadDatabaseState,
  saveDatabaseState,
} from '../services/storageService';
import type { CustomerRecord, Order } from '../types/metjar';

// Regression guard for the phantom order (MJ-1001 / 20 SAR) that showed
// in an org manager's dashboard: orders/customers were saved to and
// loaded from the localStorage catalog cache, while only the platform
// admin subscribed to them in Firestore. They must now behave like
// accounts: never cached, live subscriptions only.

const CACHE_KEY = 'metjar_catalog_cache_v2';

function installFakeLocalStorage() {
  const backing = new Map<string, string>();
  const localStorage = {
    getItem: (k: string) => backing.get(k) ?? null,
    setItem: (k: string, v: string) => void backing.set(k, v),
    removeItem: (k: string) => void backing.delete(k),
  };
  (globalThis as { window?: unknown }).window = { localStorage };
  return backing;
}

const phantomOrder = {
  id: 'ord_phantom',
  orderNumber: 'MJ-1001',
  orgId: 'org_1',
  grandTotal: 20,
} as unknown as Order;

const cachedCustomer = {
  id: 'cust_1',
  orgId: 'org_1',
  name: 'Cached Customer',
} as unknown as CustomerRecord;

test('loadDatabaseState never resurrects orders/customers from cache', () => {
  const backing = installFakeLocalStorage();
  backing.set(
    CACHE_KEY,
    JSON.stringify({
      ...createEmptyDatabaseState(),
      orders: [phantomOrder],
      customers: [cachedCustomer],
      accounts: [{ id: 'acc_1' }],
    })
  );
  const loaded = loadDatabaseState();
  assert.deepEqual(loaded.orders, []);
  assert.deepEqual(loaded.customers, []);
  assert.deepEqual(loaded.accounts, []);
});

test('saveDatabaseState never writes orders/customers to cache', () => {
  const backing = installFakeLocalStorage();
  saveDatabaseState({
    ...createEmptyDatabaseState(),
    orders: [phantomOrder],
    customers: [cachedCustomer],
  });
  const raw = backing.get(CACHE_KEY);
  assert.ok(raw, 'cache was not written');
  const parsed = JSON.parse(raw) as { orders: unknown[]; customers: unknown[] };
  assert.deepEqual(parsed.orders, []);
  assert.deepEqual(parsed.customers, []);
  // And a reload of that cache stays empty.
  const loaded = loadDatabaseState();
  assert.deepEqual(loaded.orders, []);
  assert.deepEqual(loaded.customers, []);
});

test('PlatformContext subscribes org manager (own org) to orders/customers', () => {
  const source = readFileSync(
    new URL('../contexts/PlatformContext.tsx', import.meta.url),
    'utf8'
  );
  assert.match(
    source,
    /session\?\.role === 'organization_manager' && session\.orgId === orgId/
  );
  // Employee orders only with orders.view, branch-constrained; no
  // customers subscription is offered to employees/customers/guests.
  assert.match(source, /session\.permissions\.includes\('orders\.view'\)/);
  assert.match(source, /session\.branchIds\s*\n\s*\)/);
  // Orders/customers pruned to existing orgs for every role.
  assert.match(source, /orders: prev\.orders\.filter\(\(x\) => ids\.has\(x\.orgId\)\)/);
  assert.match(
    source,
    /customers: prev\.customers\.filter\(\(x\) => ids\.has\(x\.orgId\)\)/
  );
});

test('LandingAndAuthPage clears login fields and separates portal autofill', () => {
  const source = readFileSync(
    new URL('../pages/LandingAndAuthPage.tsx', import.meta.url),
    'utf8'
  );
  const switchBody = source.slice(
    source.indexOf('const handlePortalSwitch'),
    source.indexOf('const handleCustomerGoogleSignIn')
  );
  assert.match(switchBody, /setLoginEmail\(''\)/);
  assert.match(switchBody, /setLoginPassword\(''\)/);
  // Distinct id/name/autoComplete section per portal.
  assert.match(source, /id=\{`\$\{portalRole\}-login-email`\}/);
  assert.match(source, /autoComplete=\{`section-\$\{portalRole\} username`\}/);
  assert.match(source, /autoComplete=\{`section-\$\{portalRole\} current-password`\}/);
  assert.match(source, /id="platform-admin-login-email"/);
  assert.match(source, /name="platform-admin-email"/);
  assert.match(source, /autoComplete="section-platform-admin username"/);
  assert.match(source, /autoComplete="section-platform-admin current-password"/);
});
