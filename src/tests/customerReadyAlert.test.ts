import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  detectReadyTransitions, loyaltyCardModel, readyAlertTextAr,
} from '../services/customerReadyAlert';
import { DEFAULT_POS_SETTINGS, loyaltyNoteSuffix } from '../services/posPhase3';
import type { OrderStatus } from '../types/metjar';

const prev = (entries: Array<[string, OrderStatus]>) => new Map(entries);

test('ready alert rings only on a live transition to ready', () => {
  assert.deepEqual(
    detectReadyTransitions(prev([['a', 'preparing']]), [{ id: 'a', status: 'ready_for_pickup' }]),
    ['a']
  );
  assert.deepEqual(
    detectReadyTransitions(prev([['a', 'preparing']]), [{ id: 'a', status: 'out_for_delivery' }]),
    ['a']
  );
});

test('ready alert never rings on first load, already-ready, or new orders', () => {
  assert.deepEqual(detectReadyTransitions(null, [{ id: 'a', status: 'ready_for_pickup' }]), []);
  assert.deepEqual(
    detectReadyTransitions(prev([['a', 'ready_for_pickup']]), [{ id: 'a', status: 'ready_for_pickup' }]),
    []
  );
  assert.deepEqual(
    detectReadyTransitions(prev([['a', 'preparing']]), [{ id: 'b', status: 'ready_for_pickup' }]),
    []
  );
  assert.deepEqual(
    detectReadyTransitions(prev([['a', 'new']]), [{ id: 'a', status: 'preparing' }]),
    []
  );
});

test('ready alert text names order and branch in Arabic', () => {
  assert.match(
    readyAlertTextAr({ orderNumber: 'MJ-1', status: 'ready_for_pickup', branchName: 'مجد' }),
    /MJ-1.*جاهز للاستلام.*مجد/
  );
  assert.match(
    readyAlertTextAr({ orderNumber: 'MJ-2', status: 'out_for_delivery', branchName: 'مجد' }),
    /خرج للتوصيل/
  );
});

const settings = {
  ...DEFAULT_POS_SETTINGS,
  loyaltyEnabled: true,
  loyaltyRedeemSarPerPoint: 0.05,
  loyaltyMinRedeemPoints: 100,
};
const order = (status: OrderStatus, points: number, phone = '05550144466') => ({
  status,
  customerPhone: phone,
  notes: loyaltyNoteSuffix({ pointsEarned: points }),
});

test('loyalty card shows balance, value, pending and QR payload', () => {
  const card = loyaltyCardModel([order('completed', 80), order('preparing', 30)], settings);
  assert.ok(card);
  assert.equal(card.balance, 80);
  assert.equal(card.pendingEarn, 30);
  assert.equal(card.valueSar, 4);
  assert.equal(card.pointsToRedeem, 20);
  assert.equal(card.qrPayload, '05550144466');
});

test('loyalty card hidden when loyalty off or no phone yet', () => {
  assert.equal(loyaltyCardModel([order('completed', 80)], DEFAULT_POS_SETTINGS), null);
  assert.equal(loyaltyCardModel([order('completed', 80, '')], settings), null);
  assert.equal(loyaltyCardModel([], settings), null);
});
