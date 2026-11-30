import { Component, type ErrorInfo, type ReactNode } from 'react';

interface AppErrorBoundaryProps {
  children: ReactNode;
}

interface AppErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
  errorStack: string;
}

const TRANSIENT_UI_KEYS = [
  'gambitforge_active_session_v1',
  'gambitforge_training_prefs_v1',
  'gambitforge_seen_version_v1',
];

export class AppErrorBoundary extends Component<
  AppErrorBoundaryProps,
  AppErrorBoundaryState
> {
  constructor(props: AppErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      errorMessage: '',
      errorStack: '',
    };
  }

  static getDerivedStateFromError(error: Error): AppErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'Неизвестная ошибка рендера',
      errorStack: error?.stack || '',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('GambitForge UI error:', error, info.componentStack);
  }

  handleReload = (): void => {
    window.location.reload();
  };

  handleResetTransientCache = (): void => {
    try {
      for (const key of TRANSIENT_UI_KEYS) {
        window.localStorage.removeItem(key);
      }
    } catch {
      // Ignore storage errors
    }
    window.location.reload();
  };

  render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="flex min-h-dvh items-center justify-center bg-[var(--bg-canvas)] px-4 py-8 text-[var(--text-primary)]">
        <div className="w-full max-w-md rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-6 shadow-2xl">
          <div className="mb-2 inline-flex items-center rounded-md bg-[var(--danger-soft)] px-2.5 py-1 text-xs font-semibold text-[var(--danger)]">
            Сбой отображения
          </div>
          <h1 className="font-serif-title text-lg font-bold text-[var(--text-primary)]">
            Произошла ошибка интерфейса
          </h1>
          <p className="mt-2 text-xs leading-relaxed text-[var(--text-secondary)]">
            Попробуйте обновить страницу или сбросить временный кэш текущей
            сессии. Ваш прогресс FSRS и учётная запись при этом сохраняются.
          </p>

          <details className="mt-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-deep)] p-3 text-xs">
            <summary className="cursor-pointer font-semibold text-[var(--text-muted)] select-none">
              Технические детали
            </summary>
            <pre className="mt-2 max-h-40 overflow-auto font-mono text-[11px] whitespace-pre-wrap text-[var(--danger)]">
              {this.state.errorMessage}
              {this.state.errorStack ? `\n\n${this.state.errorStack}` : ''}
            </pre>
          </details>

          <div className="mt-5 flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              onClick={this.handleReload}
              className="flex-1 rounded-xl bg-[var(--accent)] px-4 py-2.5 text-xs font-semibold text-[var(--accent-contrast)] transition hover:bg-[var(--accent-hover)]"
            >
              Обновить страницу
            </button>
            <button
              type="button"
              onClick={this.handleResetTransientCache}
              className="flex-1 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-2)] px-4 py-2.5 text-xs font-semibold text-[var(--text-primary)] transition hover:border-[var(--accent-border)]"
            >
              Сбросить временный кэш сессии
            </button>
          </div>
        </div>
      </div>
    );
  }
}
