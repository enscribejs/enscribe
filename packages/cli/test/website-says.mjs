// What a website's build says, every word of it, for a test that asks that nothing went wrong (delivery-modes.md,
// "Diagnostics"; website.md, "What a site says of itself"): what it says of the whole site, on the site's record, and
// what it says of each page, on the page's run (the menu's among them), in that order.
import { buildStaticWebsite } from '../src/static-website.js';

/**
 * Build a website as buildStaticWebsite does, and gather what it says.
 * @param {object} opts - buildStaticWebsite's
 * @returns {object} buildStaticWebsite's result, `messages`: every message, and `said`: the words of each
 */
export function buildWebsiteSaying(opts) {
  const runs = [];
  const result = buildStaticWebsite({ ...opts, onRun: (file) => { runs.push(file); opts.onRun?.(file); } });
  const messages = [...result.record.messages, ...runs.flatMap((file) => file.messages)];
  return { ...result, messages, said: messages.map((m) => m.reason) };
}
