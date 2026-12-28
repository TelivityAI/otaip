#!/usr/bin/env tsx
/**
 * Extract all `TODO: DOMAIN_QUESTION` markers across `packages/` into a
 * categorized `docs/DOMAIN_QUESTIONS.md` index for industry contributors.
 *
 * Usage:
 *   pnpm gen:domain-questions            # write docs/DOMAIN_QUESTIONS.md
 *   pnpm gen:domain-questions --check    # exit 1 if docs/DOMAIN_QUESTIONS.md is stale
 */

import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

type DomainCategory = 'ATPCO' | 'BSP' | 'NDC' | 'GDS' | 'Lodging' | 'Other';

const CATEGORY_ORDER: readonly DomainCategory[] = [
  'ATPCO',
  'BSP',
  'NDC',
  'GDS',
  'Lodging',
  'Other',
];

const CATEGORY_DESCRIPTIONS: Readonly<Record<DomainCategory, string>> = {
  ATPCO: 'Fare rules (Categories 1–33), fare construction (NUC/IROE/TPM/MPM), taxes, and penalties.',
  BSP: 'BSP HOT / ARC IAR reconciliation, settlement, commission recall, ADM/ACM, and remittance rules.',
  NDC: 'IATA NDC / ONE Order / AIDM XML & JSON flows, Offer/Order servicing, and carrier schema profiles.',
  GDS: 'GDS commands, PNR structure, queue workflows, TTL policies, married segments, and passive status codes.',
  Lodging: 'Hotel, activity, and transfer mapping, cancellation rules, rates, and bedbank integrations.',
  Other: 'Cross-cutting domain questions (e.g. MCT, IRROPS/EU261, US DOT, or payment finality).',
};

const SKIP_DIRS = new Set(['node_modules', 'dist', 'data', '.git']);
const SCAN_EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.mjs', '.json']);
const MARKER_REGEX = /(?:\/\/|^\s*\*)\s*TODO:\s*DOMAIN_QUESTION\s*:?\s*(.*)$/;
const OUTPUT_PATH = 'docs/DOMAIN_QUESTIONS.md';

interface DomainQuestionEntry {
  readonly category: DomainCategory;
  readonly file: string;
  readonly line: number;
  readonly question: string;
}

function repoRoot(): string {
  let cur = dirname(fileURLToPath(import.meta.url));
  for (let i = 0; i < 8; i++) {
    if (existsSync(join(cur, 'pnpm-workspace.yaml'))) return cur;
    const parent = dirname(cur);
    if (parent === cur) break;
    cur = parent;
  }
  return resolve(dirname(fileURLToPath(import.meta.url)), '..');
}

function walkFiles(dir: string, out: string[]): void {
  const entries = readdirSync(dir, { withFileTypes: true }).sort((a, b) =>
    a.name.localeCompare(b.name),
  );
  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      walkFiles(join(dir, entry.name), out);
    } else if (entry.isFile()) {
      const dot = entry.name.lastIndexOf('.');
      const ext = dot >= 0 ? entry.name.slice(dot) : '';
      if (SCAN_EXTENSIONS.has(ext)) {
        out.push(join(dir, entry.name));
      }
    }
  }
}

function classify(relPath: string, rawQuestion: string): { category: DomainCategory; question: string } {
  // Explicit bracket tag wins (e.g. "[NDC] ...", "[GDS] ...")
  const tagMatch = rawQuestion.match(/^\[(ATPCO|BSP|NDC|GDS|Lodging|Other)\]\s*(.*)$/i);
  if (tagMatch) {
    const rawTag = tagMatch[1]!.toLowerCase();
    const matched = CATEGORY_ORDER.find((c) => c.toLowerCase() === rawTag) ?? 'Other';
    return { category: matched, question: tagMatch[2]!.trim() };
  }

  const haystack = `${relPath} ${rawQuestion}`.toLowerCase();

  if (
    relPath.includes('adapters/hotelbeds') ||
    relPath.includes('agents/lodging') ||
    /\b(hotel|lodging|resort fee|hotelbeds|haip|transfer|activity|bedbank|checkrate|pms)\b/.test(
      haystack,
    )
  ) {
    return { category: 'Lodging', question: rawQuestion };
  }

  if (
    relPath.includes('agents/reconciliation') ||
    /\b(bsp|hot file|arc|iar|adm|acm|remittance|commission recall|icers?|dish)\b/.test(haystack)
  ) {
    return { category: 'BSP', question: rawQuestion };
  }

  if (
    relPath.includes('adapters/duffel') ||
    relPath.includes('aidm-xml') ||
    relPath.includes('suppliers/verteil') ||
    relPath.includes('suppliers/accelya') ||
    relPath.includes('suppliers/airgateway') ||
    /\b(ndc|one order|aidm|ordercreate|orderchange|ordercancel|orderview|orderreshop|duffel|verteil|accelya|flx|airgateway)\b/.test(
      haystack,
    )
  ) {
    return { category: 'NDC', question: rawQuestion };
  }

  if (
    relPath.includes('agents/pricing') ||
    /\b(atpco|cat\s*\d+|category\s*\d+|fare basis|fare construction|nuc|iroe|roe|tpm|mpm|hip|bhc|ctm|tax carryforward|tax code|residual|partial refund|penalty|waiver|dq-w\d+|advance purchase|min stay|max stay|blackout)\b/.test(
      haystack,
    )
  ) {
    return { category: 'ATPCO', question: rawQuestion };
  }

  if (
    relPath.includes('pnr-builder') ||
    relPath.includes('queue-management') ||
    relPath.includes('gds-ndc-router') ||
    relPath.includes('adm-prevention') ||
    relPath.includes('ttl-policy') ||
    relPath.includes('suppliers/sabre') ||
    relPath.includes('suppliers/amadeus') ||
    relPath.includes('suppliers/travelport') ||
    relPath.includes('suppliers/trippro') ||
    /\b(gds|pnr|amadeus|sabre|travelport|trippro|galileo|apollo|worldspan|queue|ttl|ssr|osi|passive segment|married segment|status code|cryptic)\b/.test(
      haystack,
    )
  ) {
    return { category: 'GDS', question: rawQuestion };
  }

  return { category: 'Other', question: rawQuestion };
}

function cleanQuestionText(raw: string): string {
  return raw
    .replace(/\s*\*\/\s*$/, '')
    .replace(/\s+$/, '')
    .trim();
}

function escapeTableCell(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/\|/g, '\\|');
}

function extractEntries(repo: string): DomainQuestionEntry[] {
  const packagesDir = join(repo, 'packages');
  const files: string[] = [];
  walkFiles(packagesDir, files);

  const entries: DomainQuestionEntry[] = [];

  for (const absPath of files) {
    const relPath = relative(repo, absPath).replace(/\\/g, '/');
    const content = readFileSync(absPath, 'utf8');
    const lines = content.split(/\r?\n/);

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]!;
      const match = line.match(MARKER_REGEX);
      if (!match) continue;
      const cleaned = cleanQuestionText(match[1] ?? '');
      if (!cleaned) continue;
      const { category, question } = classify(relPath, cleaned);
      entries.push({
        category,
        file: relPath,
        line: i + 1,
        question,
      });
    }
  }

  return entries;
}

function renderMarkdown(entries: readonly DomainQuestionEntry[]): string {
  const byCategory = new Map<DomainCategory, DomainQuestionEntry[]>();
  for (const cat of CATEGORY_ORDER) byCategory.set(cat, []);
  for (const entry of entries) {
    byCategory.get(entry.category)!.push(entry);
  }

  const lines: string[] = [
    '# Domain Questions Index',
    '',
    'This index is generated automatically from `TODO: DOMAIN_QUESTION` markers across `packages/`.',
    'OTAIP never invents travel-industry domain logic: when authoritative rules are missing from `docs/knowledge-base/`, code surfaces a `TODO: DOMAIN_QUESTION` marker instead of guessing.',
    '',
    'Regenerate with:',
    '',
    '```bash',
    'pnpm gen:domain-questions',
    '```',
    '',
    '## Summary',
    '',
    '| Category | Open Questions | Scope |',
    '|---|---:|---|',
  ];

  for (const cat of CATEGORY_ORDER) {
    const count = byCategory.get(cat)!.length;
    lines.push(`| [${cat}](#${cat.toLowerCase()}) | ${count} | ${CATEGORY_DESCRIPTIONS[cat]} |`);
  }
  lines.push(`| **Total** | **${entries.length}** | All \`TODO: DOMAIN_QUESTION\` markers under \`packages/\` |`);
  lines.push('');

  for (const cat of CATEGORY_ORDER) {
    const items = byCategory.get(cat)!;
    lines.push(`## ${cat}`);
    lines.push('');
    lines.push(CATEGORY_DESCRIPTIONS[cat]);
    lines.push('');

    if (items.length === 0) {
      lines.push('_No open markers in this category._');
      lines.push('');
      continue;
    }

    lines.push('| Location | Question |');
    lines.push('|---|---|');
    for (const item of items) {
      const link = `[\`${item.file}:${item.line}\`](../${item.file}#L${item.line})`;
      lines.push(`| ${link} | ${escapeTableCell(item.question)} |`);
    }
    lines.push('');
  }

  lines.push('## Contributing Resolutions');
  lines.push('');
  lines.push(
    'To resolve an item, open a pull request or GitHub Discussion on [TelivityAI/otaip](https://github.com/TelivityAI/otaip) citing an authoritative specification (IATA, ATPCO, DOT/EU regulation, or vendor public API documentation), update `docs/knowledge-base/`, remove the resolved `TODO: DOMAIN_QUESTION` marker, and run `pnpm gen:domain-questions`.',
  );
  lines.push('');

  return lines.join('\n');
}

function main(): void {
  const repo = repoRoot();
  const check = process.argv.includes('--check');
  const entries = extractEntries(repo);
  const markdown = renderMarkdown(entries);
  const outPath = join(repo, OUTPUT_PATH);

  if (check) {
    const current = existsSync(outPath) ? readFileSync(outPath, 'utf8') : '';
    if (current !== markdown) {
      console.error(
        `${OUTPUT_PATH} is stale. Run \`pnpm gen:domain-questions\` and commit the result.`,
      );
      process.exit(1);
    }
    console.log(`${OUTPUT_PATH} is up to date (${entries.length} markers).`);
    return;
  }

  writeFileSync(outPath, markdown, 'utf8');
  console.log(`Wrote ${OUTPUT_PATH}: ${entries.length} markers.`);
  for (const cat of CATEGORY_ORDER) {
    const count = entries.filter((e) => e.category === cat).length;
    console.log(`  ${cat}: ${count}`);
  }
}

main();
