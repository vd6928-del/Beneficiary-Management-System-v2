/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { Response } from 'express';

export type SystemChangeKind =
  | 'init'
  | 'schema'
  | 'column'
  | 'dropdown'
  | 'location'
  | 'custom_form'
  | 'deploy';

export interface SystemVersionPayload {
  schemaVersion: number;
  appVersion: string;
  buildId: string;
  lastChangeKind: SystemChangeKind;
  lastChangeSummary: string;
  changedTopics: string[];
  updatedAt: string;
}

const sseClients = new Set<Response>();
let keepaliveTimer: ReturnType<typeof setInterval> | null = null;

function ensureKeepaliveTimer(): void {
  if (keepaliveTimer) return;
  keepaliveTimer = setInterval(() => {
    if (sseClients.size === 0) {
      if (keepaliveTimer) {
        clearInterval(keepaliveTimer);
        keepaliveTimer = null;
      }
      return;
    }
    for (const res of Array.from(sseClients)) {
      try {
        if (res.writableEnded || res.destroyed) {
          sseClients.delete(res);
          continue;
        }
        res.write(': ping\n\n');
      } catch {
        sseClients.delete(res);
      }
    }
  }, 25000);
  if (typeof keepaliveTimer.unref === 'function') {
    keepaliveTimer.unref();
  }
}

export function writeSseVersionEvent(res: Response, payload: SystemVersionPayload): void {
  if (res.writableEnded || res.destroyed) return;
  const serialized = JSON.stringify(payload);
  res.write(`event: version\ndata: ${serialized}\n\n`);
}

export function registerSseClient(res: Response, onClose?: () => void): () => void {
  sseClients.add(res);
  ensureKeepaliveTimer();

  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    sseClients.delete(res);
    onClose?.();
    if (sseClients.size === 0 && keepaliveTimer) {
      clearInterval(keepaliveTimer);
      keepaliveTimer = null;
    }
  };

  res.on('close', cleanup);
  res.on('error', cleanup);
  return cleanup;
}

export function broadcastSystemVersionEvent(payload: SystemVersionPayload): number {
  let delivered = 0;
  for (const res of Array.from(sseClients)) {
    try {
      if (res.writableEnded || res.destroyed) {
        sseClients.delete(res);
        continue;
      }
      writeSseVersionEvent(res, payload);
      delivered += 1;
    } catch {
      sseClients.delete(res);
    }
  }
  return delivered;
}

export function getCurrentSseClientCount(): number {
  return sseClients.size;
}
