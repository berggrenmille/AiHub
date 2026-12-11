import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { Toast as Primitive } from "radix-ui";
import styles from "./Toast.module.css";

export interface ToastMessage {
  /** One line: what happened. "Archived 14 newsletters". */
  title: string;
  /** A second fact, if there is one. */
  detail?: string;
  /** One action on what happened, such as undo. Its label says what it does. */
  action?: { label: string; onClick(): void };
}

interface Shown extends ToastMessage {
  id: number;
}

const ToastContext = createContext<((message: ToastMessage) => void) | null>(null);

/** Holds the toasts and where they show, bottom right. F8 moves focus to them. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Shown[]>([]);
  const show = useCallback((message: ToastMessage) => setToasts((list) => [...list.slice(-2), { ...message, id: Date.now() + Math.random() }]), []);
  const remove = (id: number) => setToasts((list) => list.filter((toast) => toast.id !== id));
  return (
    <ToastContext.Provider value={show}>
      <Primitive.Provider duration={6000} label="Notification">
        {children}
        {toasts.map((toast) => (
          <Primitive.Root key={toast.id} className={styles.toast} onOpenChange={(open) => !open && remove(toast.id)}>
            <Primitive.Title className={styles.title}>{toast.title}</Primitive.Title>
            {toast.detail && <Primitive.Description className={styles.detail}>{toast.detail}</Primitive.Description>}
            {toast.action && (
              <Primitive.Action className={styles.action} altText={toast.action.label} onClick={toast.action.onClick}>
                {toast.action.label}
              </Primitive.Action>
            )}
          </Primitive.Root>
        ))}
        <Primitive.Viewport className={styles.viewport} />
      </Primitive.Provider>
    </ToastContext.Provider>
  );
}

/** Shows a short message in the corner for a few seconds. */
export function useToast(): (message: ToastMessage) => void {
  const show = useContext(ToastContext);
  return useMemo(() => show ?? (() => undefined), [show]);
}
