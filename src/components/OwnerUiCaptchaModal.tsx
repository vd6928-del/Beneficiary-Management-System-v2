/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { RefreshCw, ShieldAlert, ShieldCheck, X } from 'lucide-react';

interface CaptchaChallenge {
  question: string;
  answer: number;
}

function createArithmeticChallenge(): CaptchaChallenge {
  const mode = Math.floor(Math.random() * 3);
  if (mode === 0) {
    const a = 11 + Math.floor(Math.random() * 29);
    const b = 4 + Math.floor(Math.random() * 19);
    return { question: `${a} + ${b}`, answer: a + b };
  }
  if (mode === 1) {
    const b = 5 + Math.floor(Math.random() * 15);
    const a = b + 6 + Math.floor(Math.random() * 24);
    return { question: `${a} - ${b}`, answer: a - b };
  }
  const a = 3 + Math.floor(Math.random() * 8);
  const b = 3 + Math.floor(Math.random() * 8);
  return { question: `${a} × ${b}`, answer: a * b };
}

interface OwnerUiCaptchaModalProps {
  open: boolean;
  title: string;
  summary: string;
  busy?: boolean;
  onCancel: () => void;
  onConfirmed: () => Promise<void> | void;
}

export default function OwnerUiCaptchaModal({
  open,
  title,
  summary,
  busy = false,
  onCancel,
  onConfirmed,
}: OwnerUiCaptchaModalProps) {
  const [challenge, setChallenge] = useState<CaptchaChallenge>(() =>
    createArithmeticChallenge()
  );
  const [userAnswer, setUserAnswer] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setChallenge(createArithmeticChallenge());
      setUserAnswer('');
      setErrorMsg(null);
    }
  }, [open, summary]);

  if (!open) return null;

  const handleRefresh = () => {
    setChallenge(createArithmeticChallenge());
    setUserAnswer('');
    setErrorMsg(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = userAnswer.trim();
    if (!trimmed) {
      setErrorMsg('Please enter the arithmetic answer before applying this change.');
      return;
    }
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed) || parsed !== challenge.answer) {
      setErrorMsg('Incorrect arithmetic answer. Please solve the challenge again.');
      setChallenge(createArithmeticChallenge());
      setUserAnswer('');
      return;
    }
    setErrorMsg(null);
    await onConfirmed();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="owner-ui-captcha-title"
    >
      <div className="w-full max-w-md bg-white rounded-xl border border-slate-200 shadow-2xl overflow-hidden">
        <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <ShieldCheck className="w-4 h-4 text-amber-300 shrink-0" />
            <h3 id="owner-ui-captcha-title" className="text-sm font-bold truncate">
              Owner Security Verification
            </h3>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="p-1 rounded hover:bg-white/10 text-slate-300 hover:text-white transition disabled:opacity-50"
            aria-label="Close security modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="p-5 space-y-4">
          <div className="space-y-1">
            <div className="text-xs font-bold text-slate-900">{title}</div>
            <div className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
              {summary}
            </div>
          </div>

          <div className="rounded-lg border border-blue-200 bg-blue-50/70 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-blue-900">
                Arithmetic CAPTCHA Challenge
              </span>
              <button
                type="button"
                disabled={busy}
                onClick={handleRefresh}
                className="px-2 py-1 rounded border border-blue-300 bg-white hover:bg-blue-50 text-[11px] font-semibold text-blue-800 inline-flex items-center gap-1 transition whitespace-nowrap shrink-0"
              >
                <RefreshCw className="w-3 h-3" />
                <span>Refresh Challenge</span>
              </button>
            </div>

            <div className="flex items-center justify-between gap-3">
              <div className="px-4 py-2 rounded-lg bg-white border border-blue-200 font-mono text-lg font-bold text-slate-900 tabular-nums tracking-wider shrink-0">
                {challenge.question} = ?
              </div>
              <input
                type="text"
                inputMode="numeric"
                autoFocus
                disabled={busy}
                value={userAnswer}
                onChange={(e) => {
                  setUserAnswer(e.target.value);
                  if (errorMsg) setErrorMsg(null);
                }}
                placeholder="Enter answer"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm font-mono font-bold text-slate-900 tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-500/40"
              />
            </div>
          </div>

          {errorMsg && (
            <div className="px-3 py-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={busy}
              onClick={onCancel}
              className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition whitespace-nowrap shrink-0"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-xs font-semibold transition whitespace-nowrap shrink-0"
            >
              {busy ? 'Applying...' : 'Verify & Apply'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
