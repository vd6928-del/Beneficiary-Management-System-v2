/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { Lock, ShieldCheck } from 'lucide-react';

interface CaptchaLockIndicatorProps {
  /** 'shield' (default) renders ShieldCheck; 'lock' renders Lock */
  variant?: 'shield' | 'lock';
  /** 'xs' for compact icon-only table row buttons; 'sm' (default) for labeled buttons */
  size?: 'xs' | 'sm';
  title?: string;
  className?: string;
}

/**
 * Small, unobtrusive visual indicator placed on buttons and toggles
 * whose action requires solving an Arithmetic CAPTCHA modal.
 */
export default function CaptchaLockIndicator({
  variant = 'shield',
  size = 'sm',
  title = 'Arithmetic CAPTCHA Protected',
  className = '',
}: CaptchaLockIndicatorProps) {
  const Icon = variant === 'lock' ? Lock : ShieldCheck;
  const sizeClass = size === 'xs' ? 'w-2.5 h-2.5' : 'w-3 h-3';

  return (
    <span
      className={`inline-flex items-center shrink-0 pointer-events-none ${className}`}
      title={title}
      aria-label={title}
    >
      <Icon className={`${sizeClass} opacity-85`} aria-hidden="true" />
    </span>
  );
}
