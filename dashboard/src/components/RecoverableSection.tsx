import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { RecoveryBoundary } from "./RecoveryBoundary";

export default function RecoverableSection({ title, anchor, retry, children }: {
  title: string;
  anchor?: string;
  retry: () => Promise<void>;
  children: ReactNode;
}) {
  const [attempt, setAttempt] = useState(0);
  const [retrying, setRetrying] = useState(false);

  async function restart() {
    setRetrying(true);
    try {
      await retry();
      setAttempt(value => value + 1);
    } catch {
      // Keep the recovery action available if obtaining new data fails.
    } finally {
      setRetrying(false);
    }
  }

  return <RecoveryBoundary key={attempt} fallback={
    <section id={anchor} className="card section-recovery" aria-label={title}>
      <h2>{title}</h2>
      <p role="status">Wystąpił błąd tej sekcji.</p>
      <Button type="button" variant="outline" disabled={retrying} onClick={() => { void restart(); }}>
        {retrying ? "Ponawianie…" : "Spróbuj ponownie"}
      </Button>
    </section>
  }>{children}</RecoveryBoundary>;
}
