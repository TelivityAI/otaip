import { useEffect, useMemo, useState } from 'react';
import { api } from '../api/client';
import type {
  DiscoveredAgent,
  GateResultView,
  PlaygroundCatalog,
  PlaygroundSearchResult,
  PlaygroundAgentResult,
  PlaygroundAdapterResult,
  PlaygroundIntentInput,
} from '../api/types';
import Badge from '../components/Badge';
import JsonViewer from '../components/JsonViewer';

type Mode = 'search' | 'agent' | 'adapter';
type ResponseTab = 'gates' | 'formatted' | 'raw' | 'timeline';

interface HistoryEntry {
  id: number;
  at: string;
  mode: Mode;
  label: string;
  status: 'ok' | 'blocked' | 'error';
  duration_ms: number;
  request: unknown;
  response: unknown;
}

const PIPELINE_GATES: ReadonlyArray<{
  id: GateResultView['gate'];
  label: string;
  description: string;
}> = [
  { id: 'intent_lock', label: '1. Intent Lock', description: 'Blocks mid-flow drift from locked origin, destination, dates, pax, or cabin.' },
  { id: 'schema_in', label: '2. Schema In', description: 'Strict Zod parse of tool input before agent execution.' },
  { id: 'semantic_in', label: '3. Semantic In', description: 'Domain validation against airport, airline, fare-basis, and date rules.' },
  { id: 'cross_agent', label: '4. Cross-Agent', description: 'Verifies IDs and values match prior session outputs.' },
  { id: 'action_class', label: '5. Action Class', description: 'Mutations require zero warnings; irreversible actions require bound HMAC approval.' },
  { id: 'execute', label: 'Execute', description: 'Runs the contracted agent (sandboxed in playground for mutations).' },
  { id: 'schema_out', label: '6a. Schema Out', description: 'Zod parse + optional validateOutput cross-field check.' },
  { id: 'confidence', label: '6b. Confidence', description: 'Output confidence must meet the action-type floor (0.7 / 0.9 / 0.95).' },
];

export default function Playground() {
  const [mode, setMode] = useState<Mode>('agent');
  const [catalog, setCatalog] = useState<PlaygroundCatalog | null>(null);
  const [response, setResponse] = useState<unknown>(null);
  const [responseStatus, setResponseStatus] = useState<'idle' | 'loading' | 'ok' | 'blocked' | 'error'>('idle');
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [responseTab, setResponseTab] = useState<ResponseTab>('gates');
  const [duration, setDuration] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    api.catalog().then((c) => {
      if (!cancelled) setCatalog(c);
    }).catch(() => {});
    return () => { cancelled = true; };
  }, []);

  function pushHistory(entry: Omit<HistoryEntry, 'id' | 'at'>) {
    setHistory((h) => [
      { id: Date.now(), at: new Date().toISOString(), ...entry },
      ...h,
    ].slice(0, 10));
  }

  async function execute(
    label: string,
    request: unknown,
    run: () => Promise<{ output: unknown; duration_ms: number; status?: 'ok' | 'blocked' }>,
    defaultTab: ResponseTab,
  ) {
    setResponseStatus('loading');
    setResponse(null);
    setDuration(null);
    try {
      const { output, duration_ms, status = 'ok' } = await run();
      setResponse(output);
      setResponseStatus(status);
      setDuration(duration_ms);
      setResponseTab(defaultTab);
      pushHistory({ mode, label, status, duration_ms, request, response: output });
    } catch (err) {
      const detail = err instanceof Error
        ? { message: err.message, ...(typeof (err as { body?: unknown }).body === 'object' ? { body: (err as { body?: unknown }).body } : {}) }
        : { message: String(err) };
      setResponse(detail);
      setResponseStatus('error');
      setDuration(null);
      setResponseTab('raw');
      pushHistory({ mode, label, status: 'error', duration_ms: 0, request, response: detail });
    }
  }

  const hasGateResults =
    mode === 'agent' &&
    Boolean(response && typeof response === 'object' && 'gate_results' in (response as object));

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold text-slate-900">Playground</h1>
        <p className="mt-1 text-sm text-slate-600">
          Run {catalog?.executable_ids.length ?? 18} interactive playground agents (of {catalog?.agents.length ?? 77} pipeline-contracted agents) live through the 6-gate PipelineOrchestrator, or test searches and adapter operations.
        </p>
      </header>

      <div className="flex items-center gap-2">
        {(['agent', 'search', 'adapter'] as Mode[]).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => setMode(m)}
            className={`rounded-md px-3 py-1.5 text-sm font-medium ${
              mode === m
                ? 'bg-slate-900 text-white'
                : 'bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50'
            }`}
          >
            {m[0]?.toUpperCase()}{m.slice(1)}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[2fr_3fr]">
        <div className="space-y-6">
          <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
            {mode === 'search' && (
              <SearchPanel
                onExecute={(req) =>
                  execute(
                    `search ${req.origin}→${req.destination}`,
                    req,
                    async () => {
                      const r = await api.search(req);
                      return { output: r as unknown, duration_ms: r.duration_ms };
                    },
                    'formatted',
                  )
                }
              />
            )}
            {mode === 'agent' && (
              <AgentPanel
                catalog={catalog}
                onExecute={(agent_id, input, intent, label) =>
                  execute(
                    label,
                    { agent_id, input, intent },
                    async () => {
                      const r = await api.runAgent(agent_id, input, intent);
                      return {
                        output: r as unknown,
                        duration_ms: r.duration_ms,
                        status: r.ok ? 'ok' : 'blocked',
                      };
                    },
                    'gates',
                  )
                }
              />
            )}
            {mode === 'adapter' && (
              <AdapterPanel
                onExecute={(operation, input, label) =>
                  execute(
                    label,
                    { operation, input },
                    async () => {
                      const r = await api.runAdapter(operation, input);
                      return { output: r as unknown, duration_ms: r.duration_ms };
                    },
                    'raw',
                  )
                }
              />
            )}
          </section>

          <HistoryPanel
            history={history}
            onReplay={(entry) => {
              setMode(entry.mode);
              setResponse(entry.response);
              setResponseStatus(entry.status);
              setDuration(entry.duration_ms);
              if (entry.mode === 'agent') setResponseTab('gates');
            }}
          />
        </div>

        <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
          <header className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">Response</h2>
            <div className="flex items-center gap-2 text-xs">
              {duration !== null ? (
                <span className="font-mono text-slate-500">{duration}ms</span>
              ) : null}
              {responseStatus === 'loading' ? <Badge tone="blue">Running…</Badge> : null}
              {responseStatus === 'ok' ? <Badge tone="green">OK</Badge> : null}
              {responseStatus === 'blocked' ? <Badge tone="amber">Gate Blocked</Badge> : null}
              {responseStatus === 'error' ? <Badge tone="red">Error</Badge> : null}
            </div>
          </header>

          <div className="mt-3 flex gap-2 border-b border-slate-200 text-sm">
            {([
              { id: 'gates', label: '6-Gate Inspector' },
              { id: 'formatted', label: 'Formatted' },
              { id: 'raw', label: 'Raw' },
              { id: 'timeline', label: 'Timeline' },
            ] as ReadonlyArray<{ id: ResponseTab; label: string }>).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setResponseTab(tab.id)}
                className={`-mb-px border-b-2 px-2 py-1.5 ${
                  responseTab === tab.id
                    ? 'border-slate-900 text-slate-900'
                    : 'border-transparent text-slate-500 hover:text-slate-700'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="mt-3 min-h-[16rem]">
            {responseStatus === 'idle' ? (
              <p className="text-sm text-slate-500">
                Select a contracted agent and run it to inspect every pipeline gate live.
              </p>
            ) : responseTab === 'gates' ? (
              hasGateResults ? (
                <GateInspector result={response as PlaygroundAgentResult} />
              ) : (
                <p className="text-sm text-slate-500">
                  Gate traces are available in Agent mode. Run a contracted agent to inspect each gate.
                </p>
              )
            ) : responseTab === 'raw' || responseTab === 'formatted' ? (
              <>
                {responseTab === 'formatted' ? (
                  <FormattedResponse mode={mode} value={response} />
                ) : null}
                {responseTab === 'formatted' ? <div className="my-3 h-px bg-slate-100" /> : null}
                <JsonViewer value={response} />
              </>
            ) : (
              <Timeline mode={mode} duration={duration} />
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 6-Gate Pipeline Inspector
// ---------------------------------------------------------------------------

function GateInspector({ result }: { result: PlaygroundAgentResult }) {
  const byGate = new Map<GateResultView['gate'], GateResultView>();
  for (const g of result.gate_results) byGate.set(g.gate, g);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
        <span className="font-semibold text-slate-800">Agent {result.agent_id}</span>
        <Badge tone={result.action_type === 'query' ? 'blue' : result.action_type === 'mutation_reversible' ? 'amber' : 'red'}>
          {result.action_type}
        </Badge>
        {result.sandboxed ? <Badge tone="slate">sandboxed</Badge> : null}
        <Badge tone={result.ok ? 'green' : 'red'}>
          {result.ok ? 'ALL GATES PASSED' : `BLOCKED: ${result.reason ?? result.status}`}
        </Badge>
        {result.failure_class ? (
          <span className="font-mono text-slate-500">class={result.failure_class}</span>
        ) : null}
      </div>

      <div className="space-y-2">
        {PIPELINE_GATES.map((meta) => {
          const entry = byGate.get(meta.id);
          const state = !entry ? 'skipped' : entry.passed ? 'pass' : 'fail';
          const issues = entry?.issues ?? [];
          return (
            <div
              key={meta.id}
              className={`rounded-md border px-3 py-2.5 text-xs ${
                state === 'pass'
                  ? 'border-emerald-200 bg-emerald-50/50'
                  : state === 'fail'
                    ? 'border-red-200 bg-red-50/60'
                    : 'border-slate-200 bg-slate-50/50'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="font-semibold text-slate-900">{meta.label}</div>
                  <div className="text-[11px] text-slate-500">{meta.description}</div>
                </div>
                <Badge tone={state === 'pass' ? 'green' : state === 'fail' ? 'red' : 'slate'}>
                  {state === 'pass' ? 'PASS' : state === 'fail' ? 'FAIL' : 'SKIPPED'}
                </Badge>
              </div>
              {issues.length > 0 ? (
                <ul className="mt-2 space-y-1 border-t border-slate-200/70 pt-2">
                  {issues.map((iss, idx) => (
                    <li key={`${iss.code}-${idx}`} className="font-mono text-[11px] text-red-800">
                      <span className="font-semibold">{iss.code}</span>
                      {iss.path.length > 0 ? ` [${iss.path.join('.')}]` : ''}: {iss.message}
                      {iss.suggestion ? (
                        <div className="font-sans text-slate-600">Hint: {iss.suggestion}</div>
                      ) : null}
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          );
        })}
      </div>

      {result.output !== undefined ? (
        <details className="rounded-md border border-slate-200 bg-white p-3 text-xs">
          <summary className="cursor-pointer font-medium text-slate-700">Agent output JSON</summary>
          <div className="mt-2">
            <JsonViewer value={result.output} />
          </div>
        </details>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Search mode — typed form
// ---------------------------------------------------------------------------

interface SearchPanelProps {
  onExecute: (req: {
    origin: string;
    destination: string;
    date: string;
    passengers: number;
    cabinClass?: 'economy' | 'premium_economy' | 'business' | 'first';
  }) => Promise<void>;
}

function SearchPanel({ onExecute }: SearchPanelProps) {
  const [origin, setOrigin] = useState('JFK');
  const [destination, setDestination] = useState('LAX');
  const [date, setDate] = useState(twoWeeksOut());
  const [passengers, setPassengers] = useState(1);
  const [cabin, setCabin] = useState<'economy' | 'premium_economy' | 'business' | 'first'>('economy');
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await onExecute({ origin: origin.toUpperCase(), destination: destination.toUpperCase(), date, passengers, cabinClass: cabin });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <h3 className="text-sm font-semibold text-slate-900">Flight search</h3>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Origin (IATA)">
          <input value={origin} onChange={(e) => setOrigin(e.target.value)} maxLength={3} className={INPUT} />
        </Field>
        <Field label="Destination (IATA)">
          <input value={destination} onChange={(e) => setDestination(e.target.value)} maxLength={3} className={INPUT} />
        </Field>
        <Field label="Date">
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={INPUT} />
        </Field>
        <Field label="Passengers">
          <input
            type="number"
            min={1}
            max={9}
            value={passengers}
            onChange={(e) => setPassengers(Number(e.target.value))}
            className={INPUT}
          />
        </Field>
        <Field label="Cabin class">
          <select value={cabin} onChange={(e) => setCabin(e.target.value as typeof cabin)} className={INPUT}>
            <option value="economy">Economy</option>
            <option value="premium_economy">Premium economy</option>
            <option value="business">Business</option>
            <option value="first">First</option>
          </select>
        </Field>
      </div>
      <button type="submit" disabled={busy} className={BTN}>
        {busy ? 'Searching…' : 'Execute search'}
      </button>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Agent mode — picker + manifest JSON schema + locked intent + JSON editor
// ---------------------------------------------------------------------------

interface AgentPanelProps {
  catalog: PlaygroundCatalog | null;
  onExecute: (
    agent_id: string,
    input: unknown,
    intent: PlaygroundIntentInput | undefined,
    label: string,
  ) => Promise<void>;
}

function AgentPanel({ catalog, onExecute }: AgentPanelProps) {
  const [agentId, setAgentId] = useState('0.1');
  const [json, setJson] = useState('{\n  "code": "JFK",\n  "code_type": "iata"\n}');
  const [useCustomIntent, setUseCustomIntent] = useState(false);
  const [intentOrigin, setIntentOrigin] = useState('JFK');
  const [intentDest, setIntentDest] = useState('LAX');
  const [intentDate, setIntentDate] = useState(thirtyDaysOut());
  const [intentPax, setIntentPax] = useState(1);
  const [busy, setBusy] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);

  const selected = catalog?.agents.find((a) => a.id === agentId) ?? null;
  const schemaHint = catalog?.schemas[agentId];
  const executable = catalog?.executable_ids.includes(agentId) ?? false;

  useEffect(() => {
    if (schemaHint) setJson(JSON.stringify(schemaHint.example_input, null, 2));
  }, [schemaHint, agentId]);

  const grouped = useMemo<Array<[string, DiscoveredAgent[]]>>(() => {
    if (!catalog) return [];
    const map: Record<string, DiscoveredAgent[]> = {};
    for (const a of catalog.agents) (map[a.stage] ??= []).push(a);
    return Object.entries(map).sort(([a], [b]) => a.localeCompare(b));
  }, [catalog]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setParseError(null);
    let parsed: unknown;
    try {
      parsed = JSON.parse(json);
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'Invalid JSON');
      return;
    }
    const intent: PlaygroundIntentInput | undefined = useCustomIntent
      ? {
          origin: intentOrigin.toUpperCase(),
          destination: intentDest.toUpperCase(),
          outboundDate: intentDate,
          passengerCount: intentPax,
        }
      : undefined;
    setBusy(true);
    try {
      await onExecute(agentId, parsed, intent, `${agentId} ${selected?.name ?? ''}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-slate-900">Agent</h3>
        {schemaHint?.action_type ? (
          <Badge tone={schemaHint.action_type === 'query' ? 'blue' : schemaHint.action_type === 'mutation_reversible' ? 'amber' : 'red'}>
            {schemaHint.action_type}
          </Badge>
        ) : null}
      </div>
      <Field label="Agent (✓ = contracted & executable)">
        <select value={agentId} onChange={(e) => setAgentId(e.target.value)} className={INPUT}>
          {grouped.map(([stage, list]) => (
            <optgroup key={stage} label={stage}>
              {list.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.id} — {a.name}
                  {a.contract_status === 'stub' ? ' (stub)' : ''}
                  {catalog?.executable_ids.includes(a.id) ? ' ✓' : ''}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </Field>
      {selected ? (
        <div className="space-y-1 text-xs text-slate-500">
          {schemaHint?.description ? <p className="text-slate-700">{schemaHint.description}</p> : null}
          <span className="font-mono">{selected.source_path}</span>
        </div>
      ) : null}
      {!executable ? (
        <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
          This agent has a pipeline contract, but is not yet wired into the interactive playground runtime ({catalog?.executable_ids.length ?? 18} agents are currently executable here); submitting it returns 501.
        </div>
      ) : null}
      <Field label="Input JSON">
        <textarea
          value={json}
          onChange={(e) => setJson(e.target.value)}
          rows={10}
          className={`${INPUT} font-mono text-xs`}
          spellCheck={false}
        />
      </Field>

      <div className="rounded-md border border-slate-200 bg-slate-50 p-3 text-xs">
        <label className="flex items-center gap-2 font-medium text-slate-700">
          <input
            type="checkbox"
            checked={useCustomIntent}
            onChange={(e) => setUseCustomIntent(e.target.checked)}
          />
          Override Locked Session Intent (test intent_lock drift)
        </label>
        {useCustomIntent ? (
          <div className="mt-2 grid grid-cols-2 gap-2">
            <Field label="Origin">
              <input value={intentOrigin} onChange={(e) => setIntentOrigin(e.target.value)} maxLength={3} className={INPUT} />
            </Field>
            <Field label="Destination">
              <input value={intentDest} onChange={(e) => setIntentDest(e.target.value)} maxLength={3} className={INPUT} />
            </Field>
            <Field label="Outbound date">
              <input type="date" value={intentDate} onChange={(e) => setIntentDate(e.target.value)} className={INPUT} />
            </Field>
            <Field label="Passengers">
              <input type="number" min={1} max={9} value={intentPax} onChange={(e) => setIntentPax(Number(e.target.value))} className={INPUT} />
            </Field>
          </div>
        ) : null}
      </div>

      {schemaHint?.input_schema ? (
        <details className="rounded-md border border-slate-200 bg-white p-2.5 text-xs">
          <summary className="cursor-pointer font-medium text-slate-600">
            Manifest input JSON Schema
          </summary>
          <div className="mt-2 max-h-56 overflow-auto">
            <JsonViewer value={schemaHint.input_schema} />
          </div>
        </details>
      ) : null}

      {parseError ? <div className="text-xs text-red-700">{parseError}</div> : null}
      <button type="submit" disabled={busy} className={BTN}>
        {busy ? 'Running gates…' : 'Execute through 6 gates'}
      </button>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Adapter mode
// ---------------------------------------------------------------------------

interface AdapterPanelProps {
  onExecute: (
    operation: 'search' | 'price' | 'isAvailable',
    input: unknown,
    label: string,
  ) => Promise<void>;
}

function AdapterPanel({ onExecute }: AdapterPanelProps) {
  const [operation, setOperation] = useState<'search' | 'price' | 'isAvailable'>('isAvailable');
  const [json, setJson] = useState('{}');
  const [busy, setBusy] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);

  useEffect(() => {
    if (operation === 'isAvailable') setJson('{}');
    if (operation === 'search') {
      setJson(JSON.stringify({
        segments: [{ origin: 'JFK', destination: 'LAX', departure_date: twoWeeksOut() }],
        passengers: [{ type: 'ADT', count: 1 }],
        cabin_class: 'economy',
      }, null, 2));
    }
    if (operation === 'price') setJson(JSON.stringify({ offer_id: 'paste-an-offer-id-here', source: 'duffel', passengers: [{ type: 'ADT', count: 1 }] }, null, 2));
  }, [operation]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setParseError(null);
    let parsed: unknown = undefined;
    if (operation !== 'isAvailable') {
      try {
        parsed = JSON.parse(json);
      } catch (err) {
        setParseError(err instanceof Error ? err.message : 'Invalid JSON');
        return;
      }
    }
    setBusy(true);
    try {
      await onExecute(operation, parsed, `adapter.${operation}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <h3 className="text-sm font-semibold text-slate-900">Adapter</h3>
      <Field label="Operation">
        <select value={operation} onChange={(e) => setOperation(e.target.value as typeof operation)} className={INPUT}>
          <option value="isAvailable">isAvailable</option>
          <option value="search">search</option>
          <option value="price">price</option>
        </select>
      </Field>
      {operation !== 'isAvailable' ? (
        <Field label="Input JSON">
          <textarea
            value={json}
            onChange={(e) => setJson(e.target.value)}
            rows={8}
            className={`${INPUT} font-mono text-xs`}
            spellCheck={false}
          />
        </Field>
      ) : null}
      {parseError ? <div className="text-xs text-red-700">{parseError}</div> : null}
      <button type="submit" disabled={busy} className={BTN}>
        {busy ? 'Running…' : 'Execute'}
      </button>
    </form>
  );
}

// ---------------------------------------------------------------------------
// History
// ---------------------------------------------------------------------------

function HistoryPanel({
  history,
  onReplay,
}: {
  history: HistoryEntry[];
  onReplay: (entry: HistoryEntry) => void;
}) {
  if (history.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-slate-200 bg-white p-5 text-center text-xs text-slate-500">
        Request history (last 10) will appear here.
      </div>
    );
  }
  return (
    <section className="rounded-lg border border-slate-200 bg-white shadow-sm">
      <header className="border-b border-slate-200 px-4 py-2.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
        History
      </header>
      <ul className="divide-y divide-slate-100">
        {history.map((entry) => (
          <li key={entry.id}>
            <button
              type="button"
              onClick={() => onReplay(entry)}
              className="flex w-full items-center gap-3 px-4 py-2.5 text-left text-xs hover:bg-slate-50"
            >
              <span className="w-12 font-mono text-slate-500">{new Date(entry.at).toLocaleTimeString()}</span>
              <span className={`w-14 font-mono text-[10px] uppercase ${entry.status === 'ok' ? 'text-emerald-700' : entry.status === 'blocked' ? 'text-amber-700' : 'text-red-700'}`}>
                {entry.status}
              </span>
              <span className="w-14 font-mono text-slate-500">{entry.mode}</span>
              <span className="flex-1 truncate text-slate-700">{entry.label}</span>
              {entry.duration_ms > 0 ? (
                <span className="font-mono text-slate-400">{entry.duration_ms}ms</span>
              ) : null}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Formatted view + timeline
// ---------------------------------------------------------------------------

function FormattedResponse({ mode, value }: { mode: Mode; value: unknown }) {
  if (!value || typeof value !== 'object') return null;
  if (mode === 'search' && 'offers' in (value as object)) {
    const r = value as PlaygroundSearchResult;
    if (r.offers.length === 0) return <div className="text-sm text-slate-500">No offers returned.</div>;
    return (
      <div className="space-y-2">
        {r.offers.slice(0, 8).map((o) => {
          const seg = o.itinerary?.segments?.[0];
          return (
            <div key={o.offer_id} className="rounded-md border border-slate-200 px-3 py-2 text-sm">
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs text-slate-500">
                  {o.source} · {o.offer_id.slice(0, 14)}…
                </span>
                <span className="font-semibold tabular-nums">
                  {o.price.total} {o.price.currency}
                </span>
              </div>
              {seg ? (
                <div className="mt-1 text-xs text-slate-600">
                  {seg.carrier}{seg.flight_number} · {seg.origin} → {seg.destination} ·{' '}
                  {new Date(seg.departure_time).toLocaleTimeString()} →{' '}
                  {new Date(seg.arrival_time).toLocaleTimeString()} · {o.itinerary.connection_count} stop{o.itinerary.connection_count === 1 ? '' : 's'}
                </div>
              ) : null}
            </div>
          );
        })}
        {r.offers.length > 8 ? (
          <div className="text-xs text-slate-500">+ {r.offers.length - 8} more in raw view</div>
        ) : null}
      </div>
    );
  }
  if (mode === 'agent' && 'gate_results' in (value as object)) {
    const r = value as PlaygroundAgentResult;
    return (
      <div className="text-sm text-slate-600">
        Agent <span className="font-mono">{r.agent_id}</span> finished in {r.duration_ms}ms with status{' '}
        <span className="font-semibold">{r.status}</span> ({r.gate_results.filter((g) => g.passed).length}/{r.gate_results.length} gates passed).
      </div>
    );
  }
  if (mode === 'adapter' && 'operation' in (value as object)) {
    const r = value as PlaygroundAdapterResult;
    return (
      <div className="text-sm text-slate-600">
        Adapter operation <span className="font-mono">{r.operation}</span> returned in {r.duration_ms}ms.
      </div>
    );
  }
  return null;
}

function Timeline({ mode, duration }: { mode: Mode; duration: number | null }) {
  if (duration === null) return <div className="text-sm text-slate-500">No timing data yet.</div>;
  return (
    <div className="space-y-2 text-xs">
      <div className="flex items-center justify-between">
        <span className="text-slate-500">{mode} request</span>
        <span className="font-mono text-slate-700">{duration}ms</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-slate-100">
        <div
          className="h-full rounded-full bg-sky-500"
          style={{ width: `${Math.min(100, Math.max(2, (duration / 5000) * 100))}%` }}
        />
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Shared form bits
// ---------------------------------------------------------------------------

const INPUT =
  'block w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm shadow-sm focus:border-slate-500 focus:outline-none';

const BTN =
  'rounded-md bg-slate-900 px-4 py-1.5 text-sm font-medium text-white shadow-sm hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50';

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block text-xs">
      <span className="mb-1 block font-medium text-slate-600">{label}</span>
      {children}
    </label>
  );
}

function twoWeeksOut(): string {
  const d = new Date();
  d.setDate(d.getDate() + 14);
  return d.toISOString().slice(0, 10);
}

function thirtyDaysOut(): string {
  const d = new Date();
  d.setDate(d.getDate() + 30);
  return d.toISOString().slice(0, 10);
}
