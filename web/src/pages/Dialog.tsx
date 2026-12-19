import type { ComponentChildren } from "preact";
import { useEffect, useRef } from "preact/hooks";

export const Dialog = ({ title, onClose, children }: { title: string; onClose: () => void; children: ComponentChildren }) => {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  return (
    <dialog ref={dialog} class="sheet small" onClose={onClose} onClick={(event) => event.target === dialog.current && dialog.current?.close()}>
      <div class="stack pad">
        <div class="row between">
          <h2>{title}</h2>
          <button class="btn" onClick={() => dialog.current?.close()}>
            Tutup
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
};
