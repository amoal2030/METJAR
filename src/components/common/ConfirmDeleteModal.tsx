import React, { useState } from 'react';
import { Modal } from './Modal';
import { HoldToConfirmButton } from './Motion';
import { useTheme } from '../../contexts/ThemeContext';
import { t } from '../../utils/i18n';

export interface PendingDelete {
  /** What is being deleted, e.g. the product/branch name. */
  title: string;
  /** Honest consequence text shown before confirming. */
  description: string;
  /** Performs the delete; throw to keep the dialog open with the error. */
  run: () => Promise<void>;
  /** Toast/message after success (handled by the caller). */
  onDone?: () => void;
  /** Confirm button label; defaults to the single-item wording. */
  confirmLabel?: string;
  /** Busy label while the delete runs. */
  busyLabel?: string;
}

/**
 * Confirmation gate for destructive actions (branch/product/category/
 * offer/banner/option-group deletes). Nothing is deleted until the
 * manager explicitly confirms; errors keep the dialog open.
 */
export const ConfirmDeleteModal: React.FC<{
  pending: PendingDelete | null;
  onClose: () => void;
  onError: (message: string) => void;
}> = ({ pending, onClose, onError }) => {
  const { language } = useTheme();
  const [busy, setBusy] = useState(false);

  if (!pending) return null;

  const confirm = async () => {
    setBusy(true);
    try {
      await pending.run();
      pending.onDone?.();
      onClose();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={t(language, `حذف «${pending.title}»؟`, `Delete "${pending.title}"?`)}
    >
      <div className="space-y-4">
        <p className="text-sm text-stone-600 dark:text-stone-300 leading-relaxed">
          {pending.description}
        </p>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-stone-200 dark:border-stone-700 text-sm disabled:opacity-50"
          >
            {t(language, 'إلغاء', 'Cancel')}
          </button>
          <HoldToConfirmButton
            busy={busy}
            busyLabel={pending.busyLabel ?? t(language, 'جاري الحذف...', 'Deleting...')}
            holdLabel={t(language, 'استمر بالضغط…', 'Keep holding…')}
            label={pending.confirmLabel ?? t(language, 'اضغط مطولاً للحذف نهائياً', 'Hold to delete permanently')}
            onConfirm={() => void confirm()}
            className="px-5 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-sm font-semibold"
          />
        </div>
      </div>
    </Modal>
  );
};
