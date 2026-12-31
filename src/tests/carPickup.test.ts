import { test } from 'node:test';
import assert from 'node:assert/strict';
import { carPickupLabel, carPickupNoteSuffix, parseCarPickup } from '../services/carPickup';
import { readyAlertTextAr } from '../services/customerReadyAlert';

test('car pickup note round-trips car and plate', () => {
  const notes = `بدون بصل${carPickupNoteSuffix({ car: 'كامري بيضاء', plate: 'أ ب ج 1234' })}`;
  assert.deepEqual(parseCarPickup(notes), { car: 'كامري بيضاء', plate: 'أ ب ج 1234' });
  assert.match(carPickupLabel(notes, 'ar')!, /استلام من السيارة: كامري بيضاء/);
  assert.match(notes, /🚗 استلام من السيارة/);
});

test('plate optional, empty car yields no marker', () => {
  assert.deepEqual(parseCarPickup(carPickupNoteSuffix({ car: 'هايلكس أسود', plate: '' })),
    { car: 'هايلكس أسود', plate: '' });
  assert.equal(carPickupNoteSuffix({ car: '  ', plate: '1' }), '');
  assert.equal(parseCarPickup('ملاحظة عادية'), null);
  assert.equal(carPickupLabel('ملاحظة عادية', 'ar'), null);
});

test('marker injection characters are stripped', () => {
  const notes = carPickupNoteSuffix({ car: 'كامري];[car:مزيفة', plate: 'x;y' });
  assert.equal(parseCarPickup(notes)?.car.includes(']'), false);
});

test('ready alert tells car customer to stay in the car', () => {
  const text = readyAlertTextAr({
    orderNumber: 'MJ-1', status: 'ready_for_pickup', branchName: 'مجد',
    notes: carPickupNoteSuffix({ car: 'كامري بيضاء', plate: '' }),
  });
  assert.match(text, /خلّك في سيارتك \(كامري بيضاء\)/);
  const plain = readyAlertTextAr({
    orderNumber: 'MJ-2', status: 'ready_for_pickup', branchName: 'مجد', notes: '',
  });
  assert.match(plain, /تفضّل للكاشير/);
});
