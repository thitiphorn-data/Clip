// Reads the English error texts of Hugging Face's free GPU service.

import { AppError } from '../errors.js';

/** "1 day, 3:12:05" or "23:12:05" to milliseconds */
export function readWait(text) {
  const match = /(?:(\d+) days?, )?(\d+):(\d\d):(\d\d)/.exec(text ?? '');
  if (!match) return null;
  const [, days = 0, hours, minutes, seconds] = match.map((part) => (part === undefined ? 0 : part));
  return ((Number(days) * 24 + Number(hours)) * 3600 + Number(minutes) * 60 + Number(seconds)) * 1000;
}

export function readServiceError({ error, title } = {}, now = Date.now()) {
  const text = `${title ?? ''} ${error ?? ''}`.trim();
  const quota = /\((\d+)s requested vs\.? (-?\d+)s left\)/i.exec(text);
  if (quota || /quota exceeded|exceeded your .*(quota|limit)|runs limit|reached its GPU limit/i.test(text)) {
    const wait = readWait(/try again in (.+)/i.exec(text)?.[1]);
    return new AppError('quota', {
      detail: text,
      retryAt: wait === null ? null : now + wait,
      needed: quota ? Number(quota[1]) : null,
      left: quota ? Number(quota[2]) : null,
    });
  }
  if (/larger than the maximum allowed|illegal duration/i.test(text)) return new AppError('quota', { detail: text });
  if (/no gpu (was|is) available|queue timeout|too busy|queue is full|expired zerogpu|task aborted/i.test(text)) return new AppError('busy', { detail: text });
  if (/nsfw|safety|inappropriate|not allowed|moderation/i.test(text)) return new AppError('refused', { detail: text });
  return new AppError('service', { detail: text || 'no message' });
}
