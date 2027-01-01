import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

// Regression guard for the invisible delete confirmation (2026-12-21):
// clicking delete on a product dimmed the dashboard but showed no
// dialog. The dashboard <main> retains a transform from its
// page-enter animation, so a fixed overlay rendered inside it is
// positioned against the tall page, not the viewport, and the dialog
// centers far below the visible screen. Modals must render through a
// portal on document.body, and the enter animation must end at
// transform:none so no ancestor traps fixed descendants again.
test('Modal renders through a portal on document.body', () => {
  const source = readFileSync(
    new URL('../components/common/Modal.tsx', import.meta.url),
    'utf8'
  );
  assert.match(source, /createPortal\(/, 'Modal must use createPortal');
  assert.match(source, /document\.body/, 'Modal portal must target document.body');
  assert.match(
    source,
    /fixed inset-0 z-\[100\]/,
    'Modal overlay must cover the viewport above sidebar/header'
  );
});

test('page-enter animation ends without a retained transform', () => {
  const css = readFileSync(new URL('../index.css', import.meta.url), 'utf8');
  const keyframes = css.match(/@keyframes metjar-page-enter \{([\s\S]*?)\n\}/);
  assert.ok(keyframes, 'metjar-page-enter keyframes not found; update this guard');
  assert.match(keyframes[1], /to \{[^}]*transform: none/);
  assert.doesNotMatch(keyframes[1], /to \{[^}]*translateY\(0\)/);
});

test('delete confirmations share the portalled Modal', () => {
  const source = readFileSync(
    new URL('../components/common/ConfirmDeleteModal.tsx', import.meta.url),
    'utf8'
  );
  assert.match(source, /from '\.\/Modal'/);
  assert.match(source, /<Modal/);
  // Cancel and confirm buttons must both stay wired.
  assert.match(source, /onClick=\{onClose\}/);
  assert.match(source, /onConfirm=\{\(\) => void confirm\(\)\}/);
});
