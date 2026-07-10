#!/usr/bin/env node
/**
 * check-landing-parity.mjs
 * Verifies forge and draft variants in landingContent.ts have equal array
 * lengths for every top-level array field.  Run with: node scripts/check-landing-parity.mjs
 */

import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const src = readFileSync(
  resolve(__dirname, '../src/content/landingContent.ts'),
  'utf8',
);

// ── split source into the two variant sections ──────────────────────────────
const FORGE_MARKER  = 'const forge: LandingContent = {';
const DRAFT_MARKER  = 'const draft: LandingContent = {';
const EXPORT_MARKER = 'export const landingContent';

const forgeSection = src.slice(src.indexOf(FORGE_MARKER),  src.indexOf(DRAFT_MARKER));
const draftSection = src.slice(src.indexOf(DRAFT_MARKER),  src.indexOf(EXPORT_MARKER));

/**
 * Extract the full text of `fieldName: [...]` from a section.
 * Handles nested brackets and quoted strings correctly.
 */
function extractArray(section, fieldName) {
  const token    = `${fieldName}: [`;
  const startIdx = section.indexOf(token);
  if (startIdx === -1) return null;

  let depth  = 0;
  let inStr  = false;
  let strCh  = '';
  let result = '';

  for (let i = startIdx + token.length - 1; i < section.length; i++) {
    const ch = section[i];
    result += ch;

    if (inStr) {
      if (ch === '\\') { i++; result += section[i] ?? ''; continue; }
      if (ch === strCh) inStr = false;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') { inStr = true; strCh = ch; continue; }
    if      (ch === '[' || ch === '{') depth++;
    else if (ch === ']' || ch === '}') { depth--; if (depth === 0) return result; }
  }
  return null;
}

/**
 * Count top-level items in an array text.
 * - Object items (`{…}`): counted when a `{` is encountered at depth 1.
 * - String items (`'…'`): counted when a quote is opened at depth 1.
 */
function countItems(arrayText) {
  if (!arrayText) return -1;
  let depth = 0;
  let inStr = false;
  let strCh = '';
  let count = 0;

  for (let i = 0; i < arrayText.length; i++) {
    const ch = arrayText[i];

    if (inStr) {
      if (ch === '\\') { i++; continue; }
      if (ch === strCh) inStr = false;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') {
      if (depth === 1) count++;   // top-level string item (e.g. techCapabilities)
      inStr = true;
      strCh = ch;
      continue;
    }
    if (ch === '[' || ch === '{') {
      if (ch === '{' && depth === 1) count++;  // top-level object item
      depth++;
    } else if (ch === ']' || ch === '}') {
      depth--;
    }
  }
  return count;
}

// ── fields to check ──────────────────────────────────────────────────────────
const FIELDS = [
  'heroSubFeatures',
  'heroStats',
  'typewriterLines',
  'features',
  'comparisons',
  'testimonials',
  'techCapabilities',
  'faqs',
  'howItWorksSteps',
  'techStack',
];

// ── run checks ───────────────────────────────────────────────────────────────
let allPass = true;
console.log('Array-length parity: forge vs draft\n');
console.log(`${'Field'.padEnd(22)} ${'forge'.padStart(6)} ${'draft'.padStart(6)} ${'result'.padStart(8)}`);
console.log('─'.repeat(46));

for (const field of FIELDS) {
  const fa = extractArray(forgeSection, field);
  const da = extractArray(draftSection, field);
  const fc = countItems(fa);
  const dc = countItems(da);
  const ok = fc > 0 && fc === dc;
  if (!ok) allPass = false;
  const tag = ok ? 'PASS' : 'FAIL ⚠';
  console.log(`${field.padEnd(22)} ${String(fc).padStart(6)} ${String(dc).padStart(6)} ${tag.padStart(8)}`);
}

console.log('─'.repeat(46));
if (allPass) {
  console.log('\nAll arrays: PASS — no hook-in-loop length drift.\n');
} else {
  console.error('\nSome arrays: FAIL — lengths diverged. Fix before shipping.\n');
  process.exit(1);
}
