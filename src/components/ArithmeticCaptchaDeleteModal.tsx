/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Edit2,
  RotateCcw,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';

export interface ArithmeticCaptchaChallenge {
  expression: string;
  answer: number;
}

export function generateArithmeticCaptcha(): ArithmeticCaptchaChallenge {
  const ops = ['+', '-', '×'] as const;
  const op = ops[Math.floor(Math.random() * ops.length)];
  if (op === '+') {
    const a = Math.floor(Math.random() * 15) + 6;
    const b = Math.floor(Math.random() * 14) + 4;
    return { expression: `${a} + ${b}`, answer: a + b };
  }
  if (op === '-') {
    const a = Math.floor(Math.random() * 16) + 14;
    const b = Math.floor(Math.random() * 11) + 2;
    return { expression: `${a} - ${b}`, answer: a - b };
  }
  const a = Math.floor(Math.random() * 7) + 3;
  const b = Math.floor(Math.random() * 6) + 2;
  return { expression: `${a} × ${b}`, answer: a * b };
}

interface ArithmeticCaptchaDeleteModalProps {
  isOpen: boolean;
  title: string;
  itemLabel: string;
  itemSublabel?: string;
  warningMessage?: string;
  confirmButtonLabel?: string;
  tone?: 'danger' | 'warning';
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
}

export default function ArithmeticCaptchaDeleteModal({
  isOpen,
  title,
  itemLabel,
  itemSublabel,
  warningMessage,
  confirmButtonLabel = 'Delete Permanently',
  tone = 'danger',
  onConfirm,
  onCancel,
}: ArithmeticCaptchaDeleteModalProps) {
  const [captcha, setCaptcha] = useState<ArithmeticCaptchaChallenge>(() =>
    generateArithmeticCaptcha()
  );
  const [answerInput, setAnswerInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setCaptcha(generateArithmeticCaptcha());
      setAnswerInput('');
      setError(null);
      setDeleting(false);
    }
  }, [isOpen, itemLabel, itemSublabel]);

  if (!isOpen) return null;

  const trimmed = answerInput.trim();
  const isStrictInt = /^-?\d+$/.test(trimmed);
  const parsed = isStrictInt ? Number(trimmed) : Number.NaN;
  const isSolved = Number.isFinite(parsed) && parsed === captcha.answer;

  const handleRefresh = () => {
    setCaptcha(generateArithmeticCaptcha());
    setAnswerInput('');
    setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSolved) {
      setError('Incorrect answer. Please solve the arithmetic CAPTCHA to confirm.');
      setCaptcha(generateArithmeticCaptcha());
      setAnswerInput('');
      return;
    }
    setDeleting(true);
    setError(null);
    try {
      await onConfirm();
    } catch (err: any) {
      setError(err?.message || 'Unable to complete action right now.');
      setDeleting(false);
    }
  };

  const isWarning = tone === 'warning';

  return (
    <div className="fixed inset-0 z-[60] bg-slate-900/55 backdrop-blur-[1px] flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden">
        <div
          className={`px-5 py-3.5 border-b flex items-center justify-between gap-2 ${
            isWarning
              ? 'bg-amber-50 border-amber-200'
              : 'bg-rose-50 border-rose-200'
          }`}
        >
          <div
            className={`flex items-center gap-2 font-bold text-sm ${
              isWarning ? 'text-amber-900' : 'text-rose-900'
            }`}
          >
            <ShieldAlert
              className={`w-4 h-4 shrink-0 ${
                isWarning ? 'text-amber-600' : 'text-rose-600'
              }`}
            />
            <span>{title}</span>
          </div>
          <button
            type="button"
            disabled={deleting}
            onClick={onCancel}
            className={`p-1 rounded-lg transition ${
              isWarning
                ? 'text-amber-700 hover:bg-amber-100'
                : 'text-rose-700 hover:bg-rose-100'
            }`}
            aria-label="Close confirmation"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs space-y-1">
            <p className="text-slate-500 font-medium">
              To prevent accidental changes, verify the record below:
            </p>
            <p className="font-bold text-slate-900 break-words">{itemLabel}</p>
            {itemSublabel && <p className="text-slate-600 break-words">{itemSublabel}</p>}
          </div>

          {warningMessage && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <span className="font-medium">{warningMessage}</span>
            </div>
          )}

          <div className="p-3.5 rounded-xl bg-rose-50/50 border border-rose-200 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-rose-800">
                Arithmetic CAPTCHA Verification
              </span>
              <button
                type="button"
                onClick={handleRefresh}
                disabled={deleting}
                className="text-[11px] font-semibold text-slate-600 hover:text-slate-900 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white border border-slate-200"
                title="Generate a new math problem"
              >
                <RotateCcw className="w-3 h-3" />
                <span>New Question</span>
              </button>
            </div>

            <div className="flex items-center justify-between gap-3">
              <div className="px-3.5 py-2 rounded-lg bg-white border border-rose-200 font-mono font-extrabold text-base text-rose-700 tracking-wide select-none">
                {captcha.expression} = ?
              </div>
              <input
                type="number"
                inputMode="numeric"
                value={answerInput}
                onChange={(e) => {
                  setAnswerInput(e.target.value);
                  if (error) setError(null);
                }}
                required
                autoFocus
                placeholder="Answer"
                className={`w-32 px-3 py-2 border rounded-lg text-sm font-bold text-slate-900 bg-white focus:outline-none focus:ring-2 ${
                  trimmed === ''
                    ? 'border-slate-300 focus:ring-rose-500'
                    : isSolved
                      ? 'border-emerald-400 focus:ring-emerald-500'
                      : 'border-rose-400 focus:ring-rose-500'
                }`}
              />
            </div>

            {trimmed !== '' && isSolved && (
              <p className="text-[11px] font-semibold text-emerald-700 flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>CAPTCHA verified — you may now confirm this action.</span>
              </p>
            )}
            {trimmed !== '' && !isSolved && !error && (
              <p className="text-[11px] font-medium text-rose-600">
                Enter the exact numeric result to unlock the confirmation button.
              </p>
            )}
            {error && (
              <p className="text-[11px] font-semibold text-rose-700 flex items-center gap-1">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>{error}</span>
              </p>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={deleting}
              onClick={onCancel}
              className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={deleting || !isSolved}
              className={`px-4 py-2 disabled:opacity-45 disabled:cursor-not-allowed text-white rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition ${
                isWarning
                  ? 'bg-amber-600 hover:bg-amber-700'
                  : 'bg-rose-600 hover:bg-rose-700'
              }`}
            >
              {isWarning ? (
                <Edit2 className="w-3.5 h-3.5" />
              ) : (
                <Trash2 className="w-3.5 h-3.5" />
              )}
              <span>{deleting ? 'Processing...' : confirmButtonLabel}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
