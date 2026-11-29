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
      <div className="w-full max-w-md rounded-2xl border border-[#ece0cc]/12 bg-[#1c1a17] p-6 shadow-2xl shadow-black/70">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#d4a253]/14 text-[#d4a253] ring-1 ring-[#d4a253]/30">
              <Cloud className="h-5 w-5" />
            </div>
            <div>
              <h2
                id="auth-modal-title"
                className="font-serif-title text-base font-bold text-[#f2ece1]"
              >
                Облачная синхронизация
              </h2>
              <p className="text-xs text-[#a89e8e]">Аккаунт GambitForge</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть окно"
            className="rounded-lg p-1.5 text-[#a89e8e] transition hover:bg-[#25221d] hover:text-[#f2ece1]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-3 rounded-lg border border-[#ece0cc]/10 bg-[#161411] px-3 py-2 text-xs leading-relaxed text-[#a89e8e]">
          Прогресс FSRS и карта знаний будут автоматически синхронизироваться
          между телефоном и ПК.
        </p>

        {/* Вкладки Вход / Регистрация */}
        <div className="mt-4 grid grid-cols-2 gap-1 rounded-lg border border-[#ece0cc]/10 bg-[#161411] p-1">
          <button
            type="button"
            onClick={() => {
              setTab('login');
              setError(null);
            }}
            className={`inline-flex items-center justify-center gap-1.5 rounded-md py-2 text-xs font-semibold transition ${
              tab === 'login'
                ? 'bg-[#d4a253]/18 text-[#d4a253] ring-1 ring-[#d4a253]/35'
                : 'text-[#a89e8e] hover:text-[#f2ece1]'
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
                ? 'bg-[#528c62]/20 text-[#67a978] ring-1 ring-[#528c62]/35'
                : 'text-[#a89e8e] hover:text-[#f2ece1]'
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
              className="mb-1 block text-xs font-medium text-[#a89e8e]"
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
              className="w-full rounded-lg border border-[#ece0cc]/12 bg-[#161411] px-3 py-2 text-sm text-[#f2ece1] placeholder-[#a89e8e]/60 focus:border-[#d4a253]/60 focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="auth-password"
              className="mb-1 block text-xs font-medium text-[#a89e8e]"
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
              className="w-full rounded-lg border border-[#ece0cc]/12 bg-[#161411] px-3 py-2 text-sm text-[#f2ece1] placeholder-[#a89e8e]/60 focus:border-[#d4a253]/60 focus:outline-none"
            />
          </div>

          {tab === 'register' && (
            <div>
              <label
                htmlFor="auth-confirm"
                className="mb-1 block text-xs font-medium text-[#a89e8e]"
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
                className="w-full rounded-lg border border-[#ece0cc]/12 bg-[#161411] px-3 py-2 text-sm text-[#f2ece1] placeholder-[#a89e8e]/60 focus:border-[#d4a253]/60 focus:outline-none"
              />
            </div>
          )}

          {error && (
            <div className="rounded-lg border border-[#c95353]/40 bg-[#c95353]/12 px-3 py-2 text-xs text-[#f2ece1]">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#d4a253] px-4 py-2.5 text-sm font-semibold text-[#131210] transition hover:bg-[#e0b268] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            {tab === 'login' ? 'Войти в аккаунт' : 'Создать аккаунт'}
          </button>
        </form>
      </div>
    </div>
  );
}
