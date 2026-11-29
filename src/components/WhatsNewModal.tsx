import { Sparkles, X } from 'lucide-react';
import { APP_CHANGELOG, APP_VERSION } from '../data/appChangelog';

export interface WhatsNewModalProps {
  open: boolean;
  onClose: () => void;
}

export function WhatsNewModal({ open, onClose }: WhatsNewModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Что нового в GambitForge"
    >
      <div className="flex max-h-[85dvh] w-full max-w-lg flex-col rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-5 py-4">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[var(--accent)]" />
            <h2 className="font-serif-title text-base font-bold text-[var(--text-primary)]">
              Что нового · v{APP_VERSION}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть список изменений"
            className="rounded-lg p-1.5 text-[var(--text-muted)] transition hover:bg-[var(--bg-surface-2)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 overflow-y-auto px-5 py-4">
          {APP_CHANGELOG.map((entry, idx) => (
            <section
              key={entry.version}
              className={`rounded-xl border p-3.5 ${
                idx === 0
                  ? 'border-[var(--accent-border)] bg-[var(--accent-soft)]/40'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-deep)]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-xs font-bold text-[var(--accent)]">
                  {entry.shortVersion} ({entry.version})
                </span>
                <span className="text-[11px] text-[var(--text-muted)]">
                  {entry.date}
                </span>
              </div>
              <h3 className="mt-1 text-sm font-semibold text-[var(--text-primary)]">
                {entry.title}
              </h3>
              <ul className="mt-2 space-y-1 text-xs leading-relaxed text-[var(--text-muted)]">
                {entry.highlights.map((item, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent)]" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>

        <div className="border-t border-[var(--border-subtle)] px-5 py-3 text-right">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-[var(--accent)] px-4 py-1.5 text-xs font-semibold text-[var(--accent-contrast)] transition hover:bg-[var(--accent-hover)]"
          >
            Понятно
          </button>
        </div>
      </div>
    </div>
  );
}
