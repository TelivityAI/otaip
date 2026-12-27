#!/usr/bin/env tsx
/**
 * Generate `agents.manifest.json` — the single authoritative roster —
 * and `agents.graph.json` — a navigation graph of agents + workflow edges.
 *
 * OTAIP historically had four overlapping notions of "which agents exist":
 *   - `discoverAgents()` (filesystem walk, all 75)
 *   - `scripts/count-agents.ts` (counts, derived from discovery)
 *   - `docs/agents.md` (hand-maintained table)
 *   - the per-package `AgentContract` registry (the ~18 contracted agents)
 *
 * This script collapses them into one generated file. For each discovered
 * agent it records identity + stage + version + whether it has a pipeline
 * contract, and for contracted agents the action type, description, and the
 * input/output JSON Schemas (from the SAME `zodToJsonSchema` the tool catalog
 * uses). `has_contract` makes the two-tier model first-class and queryable —
 * the honest answer to "why can't I describe/eval every agent": some agents
 * have contracts and some don't, and now that's machine-readable instead of
 * inferred.
 *
 * `agents.graph.json` is derived from the same roster plus Orchestrator
 * workflow pipelines and agent-package workspace deps. It is for visual
 * navigation only — not a travel-domain knowledge graph.
 *
 * Requires a prior build (contracts import `@otaip/core`, which resolves to
 * its built `dist`). CI runs this after `pnpm -r run build` and fails if the
 * committed manifest is stale (see the freshness check in CI).
 *
 * Usage:
 *   pnpm gen:manifest            # write agents.manifest.json + agents.graph.json + docs/agent-map.html
 *   pnpm gen:manifest --check    # exit 1 if any generated file would change (CI)
 */

import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
// Import from core SOURCE (not the `@otaip/core` specifier): this script runs
// from the repo root, which is not a package that depends on `@otaip/core`, so
// the bare specifier doesn't resolve here. Contracts loaded below DO use the
// specifier — that resolves correctly relative to each agent package.
import {
  type JSONSchema,
  zodToJsonSchema,
} from '../packages/core/src/pipeline-validator/schema-bridge.js';
import type { AgentContract } from '../packages/core/src/pipeline-validator/types.js';
import {
  type DiscoveredAgent,
  discoverAgents,
} from '../packages/core/src/discovery/agent-discovery.js';
import { buildAgentGraph } from './agent-graph.js';
import { renderAgentMapHtml } from './generate-agent-map-html.js';

const MANIFEST_PATH = 'agents.manifest.json';
const GRAPH_PATH = 'agents.graph.json';
const MAP_HTML_PATH = 'docs/agent-map.html';

interface ManifestAgent {
  readonly id: string;
  readonly name: string;
  readonly stage: string;
  readonly version: string;
  readonly contract_status: 'active' | 'stub';
  readonly has_contract: boolean;
  readonly source_path: string;
  readonly action_type?: string;
  readonly description?: string;
  readonly input_schema?: JSONSchema;
  readonly output_schema?: JSONSchema;
}

interface Manifest {
  readonly generated_by: string;
  readonly total: number;
  readonly with_contract: number;
  readonly agents: readonly ManifestAgent[];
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

/** A contract is any exported object carrying the AgentContract shape. */
function isAgentContract(value: unknown): value is AgentContract {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v['agentId'] === 'string' &&
    typeof v['actionType'] === 'string' &&
    v['inputSchema'] !== undefined &&
    v['outputSchema'] !== undefined
  );
}

/**
 * Load the contract co-located with an agent (sibling `contract.ts`), if any.
 * Returns null when the agent has no contract file. Throws (fail loud) when a
 * contract file exists but can't be imported or doesn't match the agent id.
 */
async function loadContract(
  repo: string,
  agent: DiscoveredAgent,
): Promise<AgentContract | null> {
  const contractPath = join(repo, dirname(agent.source_path), 'contract.ts');
  if (!existsSync(contractPath)) return null;
  const mod = (await import(pathToFileURL(contractPath).href)) as Record<string, unknown>;
  const contracts = Object.values(mod).filter(isAgentContract);
  const match = contracts.find((c) => c.agentId === agent.id) ?? contracts[0];
  if (!match) {
    throw new Error(
      `${contractPath} exists but exports no AgentContract (agent ${agent.id}).`,
    );
  }
  if (match.agentId !== agent.id) {
    throw new Error(
      `${contractPath}: contract agentId '${match.agentId}' does not match discovered agent id '${agent.id}'.`,
    );
  }
  return match;
}

async function buildManifest(): Promise<Manifest> {
  const repo = repoRoot();
  const agents = discoverAgents();
  const entries: ManifestAgent[] = [];

  for (const agent of agents) {
    const contract = await loadContract(repo, agent);
    const base: ManifestAgent = {
      id: agent.id,
      name: agent.name,
      stage: agent.stage,
      version: agent.version,
      contract_status: agent.contract_status,
      has_contract: contract !== null,
      source_path: agent.source_path,
    };
    if (contract === null) {
      entries.push(base);
      continue;
    }
    entries.push({
      ...base,
      action_type: contract.actionType,
      ...(contract.description ? { description: contract.description } : {}),
      input_schema: zodToJsonSchema(contract.inputSchema),
      output_schema: zodToJsonSchema(contract.outputSchema),
    });
  }

  return {
    generated_by: 'scripts/generate-manifest.ts',
    total: entries.length,
    with_contract: entries.filter((a) => a.has_contract).length,
    agents: entries,
  };
}

function countDistributionAdapters(repo: string): number {
  const connectDir = join(repo, 'packages', 'connect', 'src', 'suppliers');
  const connectCount = existsSync(connectDir)
    ? readdirSync(connectDir, { withFileTypes: true }).filter(
        (d) =>
          d.isDirectory() &&
          !d.name.startsWith('_') &&
          existsSync(join(connectDir, d.name, 'index.ts')),
      ).length
    : 0;

  const standaloneDir = join(repo, 'packages', 'adapters');
  const standaloneCount = existsSync(standaloneDir)
    ? readdirSync(standaloneDir, { withFileTypes: true }).filter(
        (d) => d.isDirectory() && existsSync(join(standaloneDir, d.name, 'package.json')),
      ).length
    : 0;

  return connectCount + standaloneCount;
}

function verifyDocumentedCounts(
  repo: string,
  manifest: Manifest,
  adapterCount: number,
): string[] {
  const issues: string[] = [];
  const manifestPath = join(repo, MANIFEST_PATH);
  if (existsSync(manifestPath)) {
    const committed = JSON.parse(readFileSync(manifestPath, 'utf8')) as Partial<Manifest>;
    if (committed.total !== manifest.total) {
      issues.push(
        `${MANIFEST_PATH} total (${committed.total}) does not match discovered agents (${manifest.total})`,
      );
    }
    if (committed.with_contract !== manifest.with_contract) {
      issues.push(
        `${MANIFEST_PATH} with_contract (${committed.with_contract}) does not match discovered contracts (${manifest.with_contract})`,
      );
    }
  }
  if (manifest.with_contract !== manifest.total) {
    issues.push(
      `Expected 100% pipeline contract coverage (${manifest.total}/${manifest.total}), found ${manifest.with_contract}/${manifest.total}`,
    );
  }

  const readmePath = join(repo, 'README.md');
  if (!existsSync(readmePath)) {
    issues.push('README.md is missing');
    return issues;
  }
  const readme = readFileSync(readmePath, 'utf8');
  const stageCount = new Set(manifest.agents.map((a) => a.stage)).size;

  const headline = `**${manifest.total} agents. ${adapterCount} distribution adapters. ${manifest.with_contract} pipeline-contracted agents.`;
  if (!readme.includes(headline)) {
    issues.push(`README.md headline does not match expected: "${headline}"`);
  }
  const stageLine = `${manifest.total} agents across ${stageCount} operational stages.`;
  if (!readme.includes(stageLine)) {
    issues.push(`README.md agent-domains summary does not match expected: "${stageLine}"`);
  }
  const cliLine = `# List all ${manifest.total} agents`;
  if (!readme.includes(cliLine)) {
    issues.push(`README.md CLI example does not match expected: "${cliLine}"`);
  }
  const docsLine = `all ${manifest.total} agents`;
  if (!readme.includes(docsLine)) {
    issues.push(`README.md documentation link does not match expected: "${docsLine}"`);
  }

  const adapterStatusPath = join(repo, 'docs', 'architecture', 'ADAPTER_STATUS.md');
  if (existsSync(adapterStatusPath)) {
    const adapterStatus = readFileSync(adapterStatusPath, 'utf8');
    const standaloneDir = join(repo, 'packages', 'adapters');
    if (existsSync(standaloneDir)) {
      for (const entry of readdirSync(standaloneDir, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue;
        const pkgPath = join(standaloneDir, entry.name, 'package.json');
        if (!existsSync(pkgPath)) continue;
        const pkg = JSON.parse(readFileSync(pkgPath, 'utf8')) as { name?: string };
        if (pkg.name && !adapterStatus.includes(pkg.name)) {
          issues.push(
            `docs/architecture/ADAPTER_STATUS.md is missing standalone adapter package ${pkg.name}`,
          );
        }
      }
    }
  }

  return issues;
}

function checkOrWrite(path: string, contents: string, check: boolean): boolean {
  if (check) {
    const current = existsSync(path) ? readFileSync(path, 'utf8') : '';
    return current === contents;
  }
  writeFileSync(path, contents);
  return true;
}

async function main(): Promise<void> {
  const repo = repoRoot();
  const check = process.argv.includes('--check');
  const manifest = await buildManifest();
  const graph = buildAgentGraph(manifest.agents);

  const manifestJson = JSON.stringify(manifest, null, 2) + '\n';
  const graphJson = JSON.stringify(graph, null, 2) + '\n';
  const mapHtml = renderAgentMapHtml(graph);

  const manifestPath = join(repo, MANIFEST_PATH);
  const graphPath = join(repo, GRAPH_PATH);
  const mapPath = join(repo, MAP_HTML_PATH);

  const okManifest = checkOrWrite(manifestPath, manifestJson, check);
  const okGraph = checkOrWrite(graphPath, graphJson, check);
  const okMap = checkOrWrite(mapPath, mapHtml, check);

  if (check) {
    const stale: string[] = [];
    if (!okManifest) stale.push(MANIFEST_PATH);
    if (!okGraph) stale.push(GRAPH_PATH);
    if (!okMap) stale.push(MAP_HTML_PATH);
    const adapterCount = countDistributionAdapters(repo);
    const countIssues = verifyDocumentedCounts(repo, manifest, adapterCount);
    if (stale.length > 0 || countIssues.length > 0) {
      if (stale.length > 0) {
        console.error(
          `${stale.join(', ')} stale. Run \`pnpm gen:manifest\` and commit the result.`,
        );
      }
      for (const issue of countIssues) {
        console.error(`count drift: ${issue}`);
      }
      process.exit(1);
    }
    console.log(
      `${MANIFEST_PATH}, ${GRAPH_PATH}, and ${MAP_HTML_PATH} are up to date ` +
        `(${manifest.total} agents, ${manifest.with_contract} contracted, ${adapterCount} adapters, ${graph.total_edges} edges).`,
    );
    return;
  }

  console.log(
    `Wrote ${MANIFEST_PATH}: ${manifest.total} agents, ${manifest.with_contract} with contracts.`,
  );
  console.log(
    `Wrote ${GRAPH_PATH}: ${graph.total_nodes} nodes, ${graph.total_edges} edges.`,
  );
  console.log(`Wrote ${MAP_HTML_PATH}.`);
}

main().catch((err) => {
  console.error('generate-manifest failed:', err);
  process.exit(1);
});
