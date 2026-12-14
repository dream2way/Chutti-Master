'use client';

import { useEffect, useId, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';

export function ModalDialog({
  open,
  onClose,
  title,
  children,
  footer,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  function handleBackdropClick(event: React.MouseEvent<HTMLDialogElement>) {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (event.target !== dialog || event.detail === 0) return;
    const rect = dialog.getBoundingClientRect();
    const clickedOutside =
      event.clientX < rect.left ||
      event.clientX > rect.right ||
      event.clientY < rect.top ||
      event.clientY > rect.bottom;
    if (clickedOutside) {
      onClose();
    }
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={handleBackdropClick}
      className="cm-modal"
    >
      <div className="flex items-center justify-between gap-4 border-b border-[var(--line)] px-5 py-4">
        <h1 id={titleId} className="text-base font-bold">
          {title}
        </h1>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close dialog"
          className="grid h-10 w-10 place-items-center rounded-xl border border-[var(--line)] bg-[var(--bg)] text-[var(--text)] hover:bg-[var(--blue-soft)] cursor-pointer"
        >
          <X size={16} />
        </button>
      </div>
      <div className="max-h-[60dvh] overflow-y-auto px-5 py-4 text-sm">{children}</div>
      {footer ? (
        <div className="flex flex-wrap justify-end gap-2 border-t border-[var(--line)] px-5 py-3">
          {footer}
        </div>
      ) : null}
    </dialog>
  );
}
