import { useState } from 'react';
import { Cloud, Loader2, LogIn, UserPlus, X } from 'lucide-react';
import {
  apiLogin,
  apiRegister,
  SyncApiError,
  type AuthSession,
} from '../engine/syncClient';
import type { ProgressMap } from '../types/opening';

export interface AuthModalProps {
  open: boolean;
  localProgress: ProgressMap;
  onClose: () => void;
  onAuthenticated: (result: {
    session: AuthSession;
    mergedProgress: ProgressMap;
    syncedAt: string;
  }) => void;
}

export function AuthModal({
  open,
  localProgress,
  onClose,
  onAuthenticated,
}: AuthModalProps) {
  const [tab, setTab] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [confirmPassword, setConfirmPassword] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedUser = username.trim();
    if (trimmedUser.length < 3 || trimmedUser.length > 24) {
      setError('Логин должен содержать от 3 до 24 символов.');
      return;
    }
    if (password.length < 6) {
      setError('Пароль должен содержать минимум 6 символов.');
      return;
    }
    if (tab === 'register' && password !== confirmPassword) {
      setError('Пароли не совпадают.');
      return;
    }

    setSubmitting(true);
    try {
      const res =
        tab === 'login'
          ? await apiLogin(trimmedUser, password, localProgress)
          : await apiRegister(trimmedUser, password, localProgress);
      onAuthenticated(res);
      setPassword('');
      setConfirmPassword('');
      onClose();
    } catch (err) {
      if (err instanceof SyncApiError) {
        setError(err.message);
      } else {
        setError('Не удалось выполнить запрос. Попробуйте ещё раз.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div className="w-full max-w-md rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-2xl shadow-black/40">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent)] ring-1 ring-[var(--accent-border)]">
              <Cloud className="h-5 w-5" />
            </div>
            <div>
              <h2
                id="auth-modal-title"
                className="font-serif-title text-base font-bold text-[var(--text-primary)]"
              >
                Облачная синхронизация
              </h2>
              <p className="text-xs text-[var(--text-muted)]">Аккаунт GambitForge</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть окно"
            className="rounded-lg p-1.5 text-[var(--text-muted)] transition hover:bg-[var(--bg-surface-2)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-deep)] px-3 py-2 text-xs leading-relaxed text-[var(--text-muted)]">
          Прогресс FSRS и карта знаний будут автоматически синхронизироваться
          между телефоном и ПК.
        </p>

        {/* Вкладки Вход / Регистрация */}
        <div className="mt-4 grid grid-cols-2 gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-deep)] p-1">
          <button
            type="button"
            onClick={() => {
              setTab('login');
              setError(null);
            }}
            className={`inline-flex items-center justify-center gap-1.5 rounded-md py-2 text-xs font-semibold transition ${
              tab === 'login'
                ? 'bg-[var(--accent-soft)] text-[var(--accent)] ring-1 ring-[var(--accent-border)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            <LogIn className="h-3.5 w-3.5" />
            Вход
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('register');
              setError(null);
            }}
            className={`inline-flex items-center justify-center gap-1.5 rounded-md py-2 text-xs font-semibold transition ${
              tab === 'register'
                ? 'bg-[var(--success-soft)] text-[var(--success)] ring-1 ring-[var(--success-border)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            <UserPlus className="h-3.5 w-3.5" />
            Регистрация
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
          <div>
            <label
              htmlFor="auth-username"
              className="mb-1 block text-xs font-medium text-[var(--text-muted)]"
            >
              Логин
            </label>
            <input
              id="auth-username"
              type="text"
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Например, magnus_1800"
              className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-deep)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:border-[var(--accent-border)] focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="auth-password"
              className="mb-1 block text-xs font-medium text-[var(--text-muted)]"
            >
              Пароль
            </label>
            <input
              id="auth-password"
              type="password"
              autoComplete={
                tab === 'login' ? 'current-password' : 'new-password'
              }
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Минимум 6 символов"
              className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-deep)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:border-[var(--accent-border)] focus:outline-none"
            />
          </div>

          {tab === 'register' && (
            <div>
              <label
                htmlFor="auth-confirm"
                className="mb-1 block text-xs font-medium text-[var(--text-muted)]"
              >
                Повторите пароль
              </label>
              <input
                id="auth-confirm"
                type="password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Повторите пароль"
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-deep)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:border-[var(--accent-border)] focus:outline-none"
              />
            </div>
          )}

          {error && (
            <div className="rounded-lg border border-[var(--danger-border)] bg-[var(--danger-bg)]/12 px-3 py-2 text-xs text-[var(--danger-contrast)]">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[var(--accent)] px-4 py-2.5 text-sm font-semibold text-[var(--accent-contrast)] transition hover:bg-[var(--accent-hover)] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            {tab === 'login' ? 'Войти в аккаунт' : 'Создать аккаунт'}
          </button>
        </form>
      </div>
    </div>
  );
}
