import test from 'node:test';
import assert from 'node:assert/strict';
import { checkSaudiPhone, checkEmailInstant, totalBreakdown, recordRecentlyViewed, readRecentlyViewed, colorBalance, countUpValue, SECURITY_AUDIT_20 } from '../services/purchaseUx';

test('instant phone validation', () => {
  assert.equal(checkSaudiPhone('0550144466').ok, true);
  assert.equal(checkSaudiPhone('+966550144466').ok, true);
  assert.equal(checkSaudiPhone('123').ok, false);
  assert.equal(checkEmailInstant('a@b.com').ok, true);
  assert.equal(checkEmailInstant('a@b').ok, false);
});
test('full total from the start, no surprise fees', () => {
  const b = totalBreakdown(100, 10, 15);
  assert.equal(b.total, 105);
  assert.match(b.linesAr.join(' '), /لا رسوم إضافية/);
  assert.equal(totalBreakdown(50, 999, 0).total, 0);
});
test('recently viewed per store, deduped and capped', () => {
  const mem = new Map<string,string>();
  const st = { getItem: (k:string)=>mem.get(k)??null, setItem:(k:string,v:string)=>{mem.set(k,v);} };
  recordRecentlyViewed('borost','p1',st); recordRecentlyViewed('borost','p2',st); recordRecentlyViewed('borost','p1',st);
  assert.deepEqual(readRecentlyViewed('borost',st), ['p1','p2']);
  assert.deepEqual(readRecentlyViewed('other',st), []);
});
test('60-30-10 and live count-up', () => {
  assert.deepEqual(colorBalance('#171512','#C9A227').shares, [60,30,10]);
  assert.equal(countUpValue(0,100,1), 100);
  assert.ok(countUpValue(0,100,0.5) > 50);
});
test('security audit has 20 honest items', () => {
  assert.equal(SECURITY_AUDIT_20.length, 20);
  assert.ok(SECURITY_AUDIT_20.some(i=>i.status==='open'));
});
