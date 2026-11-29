'use client';

import { useEffect, useState, useTransition } from 'react';
import {
  enqueueTaskAction,
  cancelTaskAction,
  enqueueJobAction,
  cancelJobAction,
  sendMessageAction,
  setLendingAction,
  transferCreditsAction,
} from './actions.js';

const STATUS_LABELS = {
  registered: 'Registered',
  connected: 'Connected',
  executing: 'Executing task',
  offline: 'Offline',
};

const WORKLOAD_LABELS = {
  python: 'Python function',
  shell: 'Shell command',
  http: 'HTTP request',
};

const DASHBOARD_SECTIONS = [
  { id: 'overview', label: 'City hall' },
  { id: 'work', label: 'City works' },
  { id: 'devices', label: 'Citizens' },
  { id: 'neighbourhood', label: 'Neighbourhood' },
  { id: 'districts', label: 'Districts' },
  { id: 'wallet', label: 'Treasury' },
  { id: 'benefits', label: 'Benefits' },
  { id: 'comms', label: 'Town hall' },
  { id: 'terminal', label: 'Dispatch' },
  { id: 'apps', label: 'Install' },
];

const DESKTOP_RELEASES = {
  windows: {
    label: 'Windows x64',
    asset: 'primal-space-windows-x64.exe',
  },
  macIntel: {
    label: 'macOS Intel',
    asset: 'primal-space-macos-x64',
  },
  macArm: {
    label: 'macOS Apple Silicon',
    asset: 'primal-space-macos-arm64',
  },
  linux: {
    label: 'Linux x64',
    asset: 'primal-space-linux-x64',
  },
};

const DESKTOP_RELEASE_BASE = 'https://github.com/mahithpaulin/primal-space-cli/releases/latest/download';
const ANDROID_RELEASE_BASE = 'https://github.com/mahithpaulin/primalspace-android/releases/latest/download';

function formatMb(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '—';
  const mb = Number(value);
  return mb >= 1024 ? `${(mb / 1024).toFixed(1)} GB` : `${Math.round(mb)} MB`;
}

function formatPct(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '—';
  return `${Math.round(Number(value))}%`;
}

function formatAge(iso) {
  if (!iso) return 'never';
  const seconds = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 1000));
  if (seconds < 60) return `${seconds}s ago`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ${seconds % 60}s ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  return `${Math.floor(seconds / 86400)}d ago`;
}

function formatTime(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleString();
}

function shortId(id) {
  return id ? id.slice(0, 8) : '—';
}

function preview(value, limit = 160) {
  if (value === null || value === undefined) return '—';
  let text;
  try {
    text = JSON.stringify(value);
  } catch {
    text = String(value);
  }
  return text.length > limit ? `${text.slice(0, limit)}…` : text;
}

function StatusPill({ status }) {
  return (
    <span className={`pill status-${status}`}>
      <span className="dot" />
      {STATUS_LABELS[status] || status}
    </span>
  );
}

function StatCard({ label, value, detail }) {
  return (
    <div className="stat">
      <div className="stat-label">{label}</div>
      <div className="stat-value">{value}</div>
      {detail ? <div className="stat-detail">{detail}</div> : null}
    </div>
  );
}

function DeviceCard({ device, pending, onCancel, onTarget }) {
  const metrics = device.metrics || {};
  const worker = device.worker || {};
  const ramTotal = metrics.ram_total_mb;
  const ramAvailable = metrics.ram_available_mb;
  const ramUsed =
    ramTotal !== null && ramTotal !== undefined && ramAvailable !== null && ramAvailable !== undefined
      ? Math.max(0, ramTotal - ramAvailable)
      : null;
  const ramPct = ramTotal ? Math.min(100, Math.max(0, (ramUsed / ramTotal) * 100)) : 0;
  const canTarget = ['connected', 'executing'].includes(device.status);

  return (
    <article className="device-card">
      <div className="device-head">
        <div>
          <h3>
            {device.profile?.avatar ? <span className="avatar">{device.profile.avatar}</span> : null}
            {device.name}
          </h3>
          <p className="muted">
            {[device.manufacturer, device.model].filter(Boolean).join(' ') || 'Unknown device'}
          </p>
        </div>
        <StatusPill status={device.status} />
      </div>

      <dl className="device-grid">
        <div>
          <dt>Platform</dt>
          <dd>
            {device.cli_version || device.android_version
              ? device.cli_version || `Android ${device.android_version}`
              : '—'}
            {device.profile?.status ? <span className="muted"> · {device.profile.status}</span> : null}
          </dd>
        </div>
        <div>
          <dt>CPU</dt>
          <dd>
            {device.cpu_arch || '—'} · {device.cpu_cores ?? '—'} cores ·{' '}
            {metrics.cpu_usage_pct !== null && metrics.cpu_usage_pct !== undefined
              ? `${formatPct(metrics.cpu_usage_pct)} used`
              : `load ${formatPct(metrics.cpu_load_pct)}`}
          </dd>
        </div>
        <div>
          <dt>RAM</dt>
          <dd>
            {ramUsed !== null ? `${formatMb(ramUsed)} / ${formatMb(ramTotal)}` : formatMb(ramTotal)}
            <span className="muted"> ({formatPct(metrics.ram_used_pct)})</span>
          </dd>
        </div>
        <div>
          <dt>Battery</dt>
          <dd>
            {formatPct(metrics.battery_pct)}
            {metrics.charging === true ? ' · charging' : metrics.charging === false ? ' · discharging' : ''}
          </dd>
        </div>
        <div>
          <dt>Workloads</dt>
          <dd>{(device.workloads || []).join(', ') || '—'}</dd>
        </div>
        <div>
          <dt>Last heartbeat</dt>
          <dd title={formatTime(device.last_heartbeat)}>{formatAge(device.last_heartbeat)}</dd>
        </div>
        <div>
          <dt>Worker</dt>
          <dd>
            {worker.status || 'stopped'}
            {worker.compute_enabled ? ' · enabled' : ' · compute disabled'}
          </dd>
        </div>
      </dl>

      <div className="ram-bar" aria-label="RAM utilization">
        <span style={{ width: `${ramPct}%` }} />
      </div>

      <div className="device-actions">
        <button type="button" className="ghost" disabled={!canTarget} onClick={() => onTarget(device.id)}>
          Message device
        </button>
        {worker.current_task_id ? (
          <button
            type="button"
            className="danger"
            disabled={pending}
            onClick={() => onCancel(worker.current_task_id)}
          >
            Cancel {shortId(worker.current_task_id)}
          </button>
        ) : null}
        <span className="muted small">
          {device.status === 'offline' ? 'Offline · waiting for heartbeat' : 'Compute requires local opt-in'}
        </span>
      </div>
    </article>
  );
}

function TaskTable({ tasks, pending, onCancel }) {
  if (!tasks.length) {
    return <p className="muted empty">No standalone tasks yet. Launch one above; any compatible worker can claim it.</p>;
  }
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Task</th>
            <th>Workload</th>
            <th>Device</th>
            <th>Status</th>
            <th>Duration</th>
            <th>Result</th>
            <th>Output</th>
            <th>Created</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {tasks.map((task) => (
            <tr key={task.id}>
              <td className="mono">{shortId(task.id)}</td>
              <td>{WORKLOAD_LABELS[task.workload] || task.workload}</td>
              <td>{task.device_name || shortId(task.device_id)}</td>
              <td>
                <span className={`task-status task-${task.status}`}>{task.status}</span>
              </td>
              <td>{task.duration_ms !== null && task.duration_ms !== undefined ? `${(task.duration_ms / 1000).toFixed(2)}s` : '—'}</td>
              <td className="mono" title={preview(task.result_value, 2000)}>{preview(task.result_value)}</td>
              <td className="mono output-cell" title={task.stdout || ''}>{task.stdout || '—'}</td>
              <td className="muted">{formatTime(task.created_at)}</td>
              <td>
                {['pending', 'claimed', 'executing'].includes(task.status) ? (
                  <button type="button" className="ghost small" disabled={pending} onClick={() => onCancel(task.id)}>
                    Cancel
                  </button>
                ) : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const JOB_STATUS = {
  pending: 'Queued',
  running: 'Running',
  completed: 'Completed',
  failed: 'Failed',
  cancelling: 'Cancelling',
  cancelled: 'Cancelled',
};

const SHARD_COLORS = {
  pending: 'var(--muted)',
  claimed: 'var(--warn)',
  executing: 'var(--exec)',
  completed: 'var(--good)',
  failed: 'var(--bad)',
  cancelled: 'var(--muted)',
};

function JobCard({ job, pending, onCancel }) {
  const progress = job.progress || { total: 0, completed: 0, failed: 0 };
  const total = Math.max(1, progress.total);
  const done = progress.completed + progress.failed + progress.cancelled;
  const pct = Math.round((done / total) * 100);
  const active = ['pending', 'running', 'cancelling'].includes(job.status);
  const summary = job.summary || {};
  return (
    <article className="job-card">
      <div className="job-head">
        <div>
          <h3>{WORKLOAD_LABELS[job.workload] || job.workload} job</h3>
          <p className="muted small">
            {shortId(job.id)} · {job.shard_count} shard{job.shard_count === 1 ? '' : 's'}
            {job.item_count ? ` · ${job.item_count} items` : ''} · reduce {job.reduce} · {formatAge(job.created_at)}
          </p>
        </div>
        <div className="job-actions">
          <span className={`pill status-${job.status === 'completed' ? 'connected' : job.status === 'failed' ? 'offline' : 'executing'}`}>
            <span className="dot" />
            {JOB_STATUS[job.status] || job.status}
          </span>
          {active ? (
            <button type="button" className="ghost small" disabled={pending} onClick={() => onCancel(job.id)}>
              Cancel
            </button>
          ) : null}
        </div>
      </div>
      {summary.command ? <p className="mono small muted">$ {summary.command}</p> : null}
      {summary.url ? <p className="mono small muted">{summary.method} {summary.url}</p> : null}
      <div className="progress" aria-label={`${pct}% complete`}>
        <div className="progress-bar" style={{ width: `${pct}%` }} />
      </div>
      <div className="job-meta">
        <span className="muted small">
          {progress.completed}/{progress.total} shards done
          {progress.executing || progress.claimed ? ` · ${progress.executing + progress.claimed} running` : ''}
          {progress.failed ? ` · ${progress.failed} failed` : ''}
        </span>
        <span className="muted small" title={preview(job.aggregate?.value ?? job.aggregate?.partial_value, 2000)}>
          {job.aggregate && (job.aggregate.value !== null || job.aggregate.partial_value !== null)
            ? `result ${preview(job.aggregate.value ?? job.aggregate.partial_value, 80)}`
            : 'aggregating…'}
        </span>
      </div>
      <div className="shard-grid">
        {job.shards.map((shard) => (
          <span
            key={shard.id}
            className="shard-chip"
            style={{ borderColor: SHARD_COLORS[shard.status] || 'var(--border)', color: SHARD_COLORS[shard.status] || 'var(--muted)' }}
            title={`shard ${shard.index} · ${shard.status}${shard.device_name ? ` · ${shard.device_name}` : ''}${shard.attempts ? ` · attempts ${shard.attempts}` : ''}`}
          >
            {shard.index + 1}
          </span>
        ))}
      </div>
    </article>
  );
}

function LendingPanel({ devices, pending, onToggle }) {
  if (!devices.length) return <p className="muted empty">No devices to lend from yet.</p>;
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Device</th>
            <th>Active compute</th>
            <th>CPU offered</th>
            <th>Per hour</th>
            <th>Units/hour</th>
            <th>Units banked</th>
            <th>Units earned</th>
            <th>Used this hour</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {devices.map((device) => {
            const lending = device.lending || {};
            const credits = device.credits || {};
            return (
              <tr key={device.id}>
                <td>{device.name}</td>
                <td>
                  <span className={`pill status-${lending.enabled ? 'connected' : 'offline'}`}>
                    <span className="dot" />
                    {lending.enabled ? 'Lending' : 'Idle'}
                  </span>
                </td>
                <td>{lending.cpu_pct ?? 20}%</td>
                <td>{lending.minutes_per_hour ?? 30} min</td>
                <td>{lending.units_per_hour ?? 1}</td>
                <td className="mono">{credits.units ?? 0}</td>
                <td className="mono">{credits.total_units ?? 0}</td>
                <td className="mono">{(credits.minutes_used ?? 0).toFixed(1)} min</td>
                <td>
                  <button
                    type="button"
                    className="ghost small"
                    disabled={pending}
                    onClick={() => onToggle(device.id, !lending.enabled)}
                  >
                    {lending.enabled ? 'Stop lending' : 'Start lending'}
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function CurrencyPanel({ devices, summary, transfers, pending, onTransfer }) {
  const wallets = devices.map((device) => ({
    id: device.id,
    name: device.name,
    avatar: device.profile?.avatar || '',
    status: device.profile?.status || '',
    balance: device.wallet?.balance ?? 0,
    earned: device.wallet?.earned_total ?? 0,
    spent: device.wallet?.spent_total ?? 0,
    caps: device.caps || {},
  }));
  const [from, setFrom] = useState(wallets[0]?.id || '');
  const [to, setTo] = useState(wallets[1]?.id || '');
  const [amount, setAmount] = useState('1');
  const [note, setNote] = useState('');

  const capText = (caps) => {
    const parts = [];
    if (caps.day_minutes) parts.push(`${caps.day_used}/${caps.day_minutes}m day`);
    if (caps.week_minutes) parts.push(`${caps.week_used}/${caps.week_minutes}m week`);
    if (caps.month_minutes) parts.push(`${caps.month_used}/${caps.month_minutes}m month`);
    return parts.join(' · ') || 'no caps';
  };

  return (
    <div className="currency-grid">
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Wallet</th>
              <th>Balance</th>
              <th>Earned</th>
              <th>Sent</th>
              <th>Compute caps</th>
            </tr>
          </thead>
          <tbody>
            {wallets.map((wallet) => (
              <tr key={wallet.id}>
                <td>
                  <span className="wallet-name">
                    {wallet.avatar ? <span className="avatar">{wallet.avatar}</span> : null}
                    {wallet.name}
                  </span>
                  {wallet.status ? <span className="muted small block">{wallet.status}</span> : null}
                </td>
                <td className="mono">{wallet.balance.toFixed(3)} CU</td>
                <td className="mono">{wallet.earned.toFixed(3)}</td>
                <td className="mono">{wallet.spent.toFixed(3)}</td>
                <td className="muted small">{capText(wallet.caps)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="currency-side">
        <div className="stat-row">
          <StatCard label="Total balance" value={`${(summary?.total_balance ?? 0).toFixed(3)} CU`} detail="spendable across devices" />
          <StatCard label="Minted" value={`${(summary?.total_earned ?? 0).toFixed(3)} CU`} detail="earned by lending" />
          <StatCard label="Transferred" value={`${(summary?.total_transferred ?? 0).toFixed(3)} CU`} detail={`${summary?.transfer_count ?? 0} transfers`} />
        </div>

        <div className="compose">
          <select className="task-input" value={from} onChange={(event) => setFrom(event.target.value)} aria-label="From wallet">
            {wallets.map((wallet) => (
              <option key={wallet.id} value={wallet.id}>{wallet.name}</option>
            ))}
          </select>
          <select className="task-input" value={to} onChange={(event) => setTo(event.target.value)} aria-label="To wallet">
            {wallets.map((wallet) => (
              <option key={wallet.id} value={wallet.id}>{wallet.name}</option>
            ))}
          </select>
          <input
            className="task-input task-input-small"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            aria-label="Amount"
            inputMode="decimal"
          />
          <input
            className="task-input"
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="note"
            aria-label="Transfer note"
          />
          <button
            type="button"
            className="primary"
            disabled={pending || !from || !to || from === to}
            onClick={() => onTransfer({ from, to, amount: Number(amount), note })}
          >
            Send CU
          </button>
        </div>

        {transfers.length ? (
          <ul className="message-list">
            {transfers.slice(0, 8).map((transfer) => (
              <li key={transfer.id} className="message">
                <div className="message-head">
                  <span className="mono small">
                    {transfer.from_name || transfer.from} → {transfer.to_name || transfer.to}: {transfer.amount} CU
                  </span>
                  <span className="muted small">{formatAge(transfer.created_at)}</span>
                </div>
                {transfer.note ? <p className="message-body">{transfer.note}</p> : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted empty">No transfers yet. Compute units are currency — move them between devices.</p>
        )}
      </div>
    </div>
  );
}

function MessageFeed({ messages, devices }) {
  if (!messages.length) return <p className="muted empty">No messages yet. Say hello to a device.</p>;
  const name = (id) => {
    if (!id) return 'all devices';
    if (id === 'operator') return 'Operator';
    return devices.find((device) => device.id === id)?.name || shortId(id);
  };
  return (
    <ul className="message-list">
      {messages.map((message) => (
        <li key={message.id} className="message">
          <div className="message-head">
            <span className="mono small">{name(message.from)} → {name(message.to)}</span>
            <span className="muted small">{formatAge(message.created_at)}</span>
          </div>
          <p className="message-body">{message.body}</p>
        </li>
      ))}
    </ul>
  );
}


function AgentPanel({ devices, groups }) {
  const agents = devices.filter((device) => device.agent?.enabled || device.agent?.connected);
  return (
    <div className="agent-panel">
      <div className="agent-block">
        <h3>Primal agents</h3>
        {agents.length === 0 ? (
          <p className="muted empty">No agent connected yet. Sign in with ChatGPT on a device to start one.</p>
        ) : (
          <ul className="message-list">
            {agents.map((device) => (
              <li key={device.id} className="message">
                <div className="message-head">
                  <span className="mono small">{device.agent?.name || device.name}</span>
                  <span className="muted small">
                    {device.agent?.connected ? 'chatgpt connected' : 'not signed in'} · {device.agent?.model || 'no model'}
                    {device.agent?.account ? ` · ${device.agent.account}` : ''}
                  </span>
                </div>
                <p className="message-body">on {device.name} · {device.status}</p>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="agent-block">
        <h3>Group chats</h3>
        {groups.length === 0 ? (
          <p className="muted empty">No group chats yet.</p>
        ) : (
          <ul className="message-list">
            {groups.map((group) => (
              <li key={group.id} className="message">
                <div className="message-head">
                  <span className="mono small">{group.name}</span>
                  <span className="muted small">{group.members.length} member(s)</span>
                </div>
                <p className="message-body">{group.members.map((member) => member.name).join(', ')}</p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}


function NeighbourhoodPanel({ citizens, viewerAddress }) {
  if (!citizens.length) {
    return <p className="muted empty">No certified citizens yet. A device becomes a citizen after it accepts the charter.</p>;
  }
  return (
    <ul className="citizen-list">
      {citizens.map((citizen, index) => (
        <li key={citizen.device_id} className="citizen-row">
          <span className="citizen-rank">{String(index + 1).padStart(2, '0')}</span>
          <div className="citizen-main">
            <span className="mono">{citizen.address || 'unassigned'}</span>
            <span className="muted small">
              {citizen.name} · {citizen.status} · {citizen.connections} connection(s)
              {citizen.districts?.length ? ` · ${citizen.districts.map((d) => d.name).join(', ')}` : ''}
            </span>
          </div>
          <span className="muted small">
            units {citizen.compute_units ?? 0} · {Number(citizen.balance ?? 0).toFixed(3)} CU
          </span>
          {viewerAddress && citizen.address === viewerAddress ? <span className="muted small">you</span> : null}
        </li>
      ))}
    </ul>
  );
}

function DistrictsPanel({ districts, citizens, target, onTarget, onJoin, onLeave, onCreate, busy }) {
  return (
    <div className="district-panel">
      <div className="district-create">
        <select
          className="task-input"
          value={target || ''}
          onChange={(event) => onTarget(event.target.value)}
          aria-label="Citizen acting in the district"
        >
          <option value="">Select citizen</option>
          {citizens.map((citizen) => (
            <option key={citizen.device_id} value={citizen.device_id}>
              {citizen.address || citizen.name}
            </option>
          ))}
        </select>
        <input
          className="task-input task-wide"
          placeholder="Found a new district"
          aria-label="New district name"
          onKeyDown={(event) => {
            if (event.key === 'Enter' && event.target.value.trim()) {
              onCreate(event.target.value);
              event.target.value = '';
            }
          }}
        />
      </div>
      {districts.length === 0 ? (
        <p className="muted empty">No districts yet. Found the first one.</p>
      ) : (
        <ul className="citizen-list">
          {districts.map((district) => (
            <li key={district.id} className="citizen-row">
              <div className="citizen-main">
                <span className="mono">{district.name}</span>
                <span className="muted small">
                  {district.kind} · {district.member_count} member(s) · {district.post_count} post(s)
                  {district.description ? ` · ${district.description}` : ''}
                </span>
              </div>
              <button type="button" className="ghost small" disabled={busy || !target} onClick={() => onJoin(district.id)}>
                Join
              </button>
              <button type="button" className="ghost small" disabled={busy || !target} onClick={() => onLeave(district.id)}>
                Leave
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function BenefitsPanel({ benefits, citizens, target, onTarget, onRedeem, busy }) {
  const selected = citizens.find((citizen) => citizen.device_id === target) || null;
  const owned = new Set((selected?.redeemed || []).map((item) => item.id));
  return (
    <div className="benefits-panel">
      <div className="section-head">
        <h2>City perks</h2>
        <span className="muted small">
          {selected
            ? `${selected.address || selected.name} · ${Number(selected.balance ?? 0).toFixed(3)} CU`
            : 'pick a citizen to redeem for'}
        </span>
      </div>
      <select
        className="task-input"
        value={target || ''}
        onChange={(event) => onTarget(event.target.value)}
        aria-label="Citizen for redemption"
      >
        <option value="">Select citizen</option>
        {citizens.map((citizen) => (
          <option key={citizen.device_id} value={citizen.device_id}>
            {citizen.address || citizen.name} · {Number(citizen.balance ?? 0).toFixed(3)} CU
          </option>
        ))}
      </select>
      <div className="benefit-grid">
        {benefits.map((benefit) => (
          <article key={benefit.id} className="benefit-card">
            <div className="install-head">
              <h3>{benefit.label}</h3>
              <span className="muted small">{benefit.cost} CU</span>
            </div>
            <p className="muted">{benefit.description}</p>
            <button
              type="button"
              className="ghost small"
              disabled={busy || !selected || owned.has(benefit.id) || Number(selected.balance ?? 0) < benefit.cost}
              onClick={() => onRedeem(benefit.id)}
            >
              {owned.has(benefit.id) ? 'Owned' : 'Redeem'}
            </button>
          </article>
        ))}
      </div>
    </div>
  );
}

function InstallPanel() {
  return (
    <div className="install-grid">
      <article className="install-card">
        <div className="install-head">
          <h3>Desktop app</h3>
          <span className="muted small">Windows · macOS · Linux</span>
        </div>
        <p className="muted">
          One binary runs the worker, the heartbeat and the windowed console: Compute tab with
          settled numbers, group chats, job history and the Primal agent.
        </p>
        <div className="install-links">
          {Object.entries(DESKTOP_RELEASES).map(([key, item]) => (
            <a key={key} href={`${DESKTOP_RELEASE_BASE}/${item.asset}`}>
              {item.label}
            </a>
          ))}
        </div>
        <p className="muted small">
          Verify each download with the .sha256 file published next to it ·{' '}
          <a href="https://github.com/mahithpaulin/primal-space-cli/releases/latest">
            all desktop releases
          </a>
        </p>
      </article>

      <article className="install-card">
        <div className="install-head">
          <h3>Android app</h3>
          <span className="muted small">native worker + messaging</span>
        </div>
        <p className="muted">
          Modular pages for Home, Compute, Work, Chats, Agent and Settings, with WhatsApp-style
          group chats and credits settled by the monitor.
        </p>
        <div className="install-links">
          <a href={`${ANDROID_RELEASE_BASE}/primalspace.apk`}>Download APK</a>
        </div>
        <p className="muted small">
          <a href="https://github.com/mahithpaulin/primalspace-android/releases/latest">
            all Android releases
          </a>
        </p>
      </article>

      <article className="install-card">
        <div className="install-head">
          <h3>Command line</h3>
          <span className="muted small">Termux · Linux · WSL</span>
        </div>
        <p className="muted">
          The same worker and heartbeat without the window. Install from source, then run
          <code> primal init --enrollment-key YOUR_KEY</code> and <code>primal desktop</code> when
          you want the console.
        </p>
        <div className="install-links">
          <a href="https://github.com/mahithpaulin/primal-space-cli#desktop-app-windows-macos-linux">
            Install guide
          </a>
          <a href="https://github.com/mahithpaulin/primal-space-cli">Source</a>
        </div>
        <p className="muted small">The operator enrollment key is required to join the network.</p>
      </article>
    </div>
  );
}



function CoreConsole({ devices }) {
  const [input, setInput] = useState('uname -a');
  const [kind, setKind] = useState('auto');
  const [job, setJob] = useState(null);
  const [request, setRequest] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const jobId = job?.id || null;
  const finished = job ? ['completed', 'failed', 'cancelled'].includes(job.status) : false;

  useEffect(() => {
    if (!jobId || finished) return undefined;
    let cancelled = false;
    const poll = async () => {
      try {
        const response = await fetch(`/api/v1/core/run?job_id=${encodeURIComponent(jobId)}`, {
          cache: 'no-store',
        });
        if (!response.ok) return;
        const payload = await response.json();
        if (!cancelled && payload.job) setJob(payload.job);
      } catch {
        // transient error; the next tick retries
      }
    };
    const interval = setInterval(poll, 1500);
    poll();
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [jobId, finished]);

  async function run() {
    if (!input.trim()) {
      setError('Type a command first.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const response = await fetch('/api/v1/core/run', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ input, kind }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(payload.error || 'Could not run the request.');
        return;
      }
      setRequest(payload.request || null);
      setJob(payload.job || null);
    } catch (requestError) {
      setError(requestError.message || 'Could not run the request.');
    } finally {
      setBusy(false);
    }
  }

  const readyNodes = devices.filter((device) => device.status === 'connected' || device.status === 'executing');
  const detected = request?.kind || null;

  return (
    <div className="core-console">
      <div className="core-head">
        <h3>Compute core console</h3>
        <span className="muted small">
          one request · compiled once · executed on every node in parallel
        </span>
      </div>
      <div className="core-input">
        <select className="task-input" value={kind} onChange={(event) => setKind(event.target.value)} aria-label="Request type">
          <option value="auto">Auto</option>
          <option value="shell">Shell</option>
          <option value="python">Python</option>
          <option value="http">HTTP</option>
        </select>
        <input
          className="task-input task-wide mono"
          value={input}
          onChange={(event) => setInput(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') run();
          }}
          placeholder="uname -a"
          aria-label="Core request"
          spellCheck={false}
        />
        <button type="button" className="primary" disabled={busy} onClick={run}>
          Run on all nodes
        </button>
      </div>
      <p className="muted small">
        {readyNodes.length} node(s) ready. Auto detects a URL, Python (def main) or a shell command.
        {detected ? ` Last request ran as ${detected}` : ''}
        {request?.fingerprint ? ` · core ${request.fingerprint}` : ''}
      </p>
      {error ? <div className="notice error">{error}</div> : null}
      {job ? (
        <div className="core-results">
          <div className="core-results-head">
            <span className="mono small">job {job.id.slice(0, 8)}</span>
            <span className="muted small">
              {job.status} · {job.progress?.completed ?? 0}/{job.shard_count} shard(s)
            </span>
          </div>
          <ul className="terminal-list">
            {(job.shards || []).map((shard) => (
              <li key={shard.id} className="terminal-entry">
                <div className="terminal-head">
                  <span className="mono small">
                    node {shard.index} · {shard.device_name || 'waiting for a node'}
                  </span>
                  <span className="muted small">
                    {shard.status}
                    {shard.duration_ms !== null && shard.duration_ms !== undefined ? ` · ${shard.duration_ms}ms` : ''}
                    {shard.error ? ` · ${shard.error}` : ''}
                  </span>
                </div>
                {shard.stdout ? <pre className="terminal-output">{shard.stdout}</pre> : null}
                {shard.value !== null && shard.value !== undefined && !shard.stdout ? (
                  <pre className="terminal-output">{JSON.stringify(shard.value, null, 2)}</pre>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

function TerminalPanel({ devices, deviceId, onSelect, command, setCommand, onRun, commands, busy, onCancel }) {
  const enabled = devices.filter((device) => device.terminal?.enabled);
  if (!enabled.length) {
    return (
      <div className="empty-card">
        <h3>No node allows a remote terminal yet</h3>
        <p className="muted">
          Enable it on a node you control: run <code>primal terminal enable</code> on the CLI or desktop
          app. Commands execute on that node, and every command and output stays in this log.
        </p>
      </div>
    );
  }
  const selected = enabled.find((device) => device.id === deviceId) || enabled[0];
  return (
    <div className="terminal-panel">
      <div className="terminal-bar">
        <select
          className="task-input"
          value={selected.id}
          onChange={(event) => onSelect(event.target.value)}
          aria-label="Terminal device"
        >
          {enabled.map((device) => (
            <option key={device.id} value={device.id}>
              {device.name} ({device.status})
            </option>
          ))}
        </select>
        <span className="muted small">
          {selected.terminal?.shell || 'shell'} · {selected.terminal?.host || 'node'} · opt-in
        </span>
      </div>
      <div className="terminal-input">
        <input
          className="task-input task-wide mono"
          value={command}
          onChange={(event) => setCommand(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') onRun(selected.id);
          }}
          placeholder="uname -a"
          aria-label="Terminal command"
          spellCheck={false}
        />
        <button type="button" className="primary" disabled={busy} onClick={() => onRun(selected.id)}>
          Run
        </button>
      </div>
      {commands.length === 0 ? (
        <p className="muted empty">No commands yet. Output appears here after the node runs them.</p>
      ) : (
        <ul className="terminal-list">
          {commands.map((item) => (
            <li key={item.id} className="terminal-entry">
              <div className="terminal-head">
                <code className="mono">$ {item.command}</code>
                <span className="muted small">
                  {item.status}
                  {item.exit_code !== null && item.exit_code !== undefined ? ` · exit ${item.exit_code}` : ''}
                  {' · '}{formatAge(item.created_at)}
                </span>
                {['pending', 'delivered', 'running'].includes(item.status) ? (
                  <button type="button" className="ghost small" disabled={busy} onClick={() => onCancel(item.id)}>
                    Cancel
                  </button>
                ) : null}
              </div>
              {item.output ? <pre className="terminal-output">{item.output}</pre> : null}
              {item.error ? <p className="muted small">{item.error}</p> : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function Dashboard({ initialDevices, initialTasks, initialJobs = [], initialMessages = [], initialGroups = [], initialSummary, initialCurrency }) {
  const [devices, setDevices] = useState(initialDevices);
  const [tasks, setTasks] = useState(initialTasks);
  const [jobs, setJobs] = useState(initialJobs);
  const [messages, setMessages] = useState(initialMessages);
  const [groups] = useState(initialGroups);
  const [currency, setCurrency] = useState(initialCurrency || { summary: {}, transfers: [] });
  const [treasury, setTreasury] = useState({ presence: 0, work: 0, spent: 0, citizens: 0 });
  const [summary, setSummary] = useState(initialSummary);
  const [notice, setNotice] = useState(null);
  const [error, setError] = useState(null);
  const [section, setSection] = useState('overview');

  const [workload, setWorkload] = useState('python');
  const [target, setTarget] = useState('any');
  const [shards, setShards] = useState(4);
  const [reduce, setReduce] = useState('concat');
  const [code, setCode] = useState('def main(items):\n    return items');
  const [command, setCommand] = useState('echo "$PRIMAL_ITEMS"');
  const [method, setMethod] = useState('GET');
  const [url, setUrl] = useState('https://api.github.com/repos/mahithpaulin/primalspace-android');
  const [items, setItems] = useState('');

  const [composeTo, setComposeTo] = useState('');
  const [composeBody, setComposeBody] = useState('');

  const [citizens, setCitizens] = useState([]);
  const [districts, setDistricts] = useState([]);
  const [benefits, setBenefits] = useState([]);
  const [benefitCitizens, setBenefitCitizens] = useState([]);
  const [benefitTarget, setBenefitTarget] = useState('');
  const [neighbourhood, setNeighbourhood] = useState([]);

  const [terminalDevice, setTerminalDevice] = useState('');
  const [terminalCommand, setTerminalCommand] = useState('uname -a');
  const [terminalCommands, setTerminalCommands] = useState([]);
  const [terminalBusy, setTerminalBusy] = useState(false);

  const [lastUpdated, setLastUpdated] = useState(Date.now());
  const [pending, startTransition] = useTransition();

  async function refresh() {
    try {
      const [devicesResponse, tasksResponse, jobsResponse, messagesResponse, creditsResponse] = await Promise.all([
        fetch('/api/v1/devices', { cache: 'no-store' }),
        fetch('/api/v1/tasks?limit=50', { cache: 'no-store' }),
        fetch('/api/v1/jobs?limit=30', { cache: 'no-store' }),
        fetch('/api/v1/messages?limit=30', { cache: 'no-store' }),
        fetch('/api/v1/credits?limit=30', { cache: 'no-store' }),
      ]);
      if (!devicesResponse.ok || !tasksResponse.ok) throw new Error('Monitor API unavailable');
      const devicesPayload = await devicesResponse.json();
      const tasksPayload = await tasksResponse.json();
      const jobsPayload = jobsResponse.ok ? await jobsResponse.json() : { jobs: [] };
      const messagesPayload = messagesResponse.ok ? await messagesResponse.json() : { messages: [] };
      const currencyPayload = creditsResponse.ok ? await creditsResponse.json() : { summary: {}, transfers: [] };
      setDevices(devicesPayload.devices || []);
      setSummary(devicesPayload.summary || {});
      setTasks(tasksPayload.tasks || []);
      setJobs(jobsPayload.jobs || []);
      setMessages(messagesPayload.messages || []);
      setCurrency(currencyPayload);
      refreshCity();
      refreshDistricts();
      refreshNeighbourhood();
      setLastUpdated(Date.now());
      setError(null);
    } catch (fetchError) {
      setError(fetchError.message);
    }
  }

  async function refreshCity() {
    try {
      const [citizensResponse, treasuryResponse, benefitsResponse] = await Promise.all([
        fetch('/api/v1/city/request?view=citizens', { cache: 'no-store' }),
        fetch('/api/v1/treasury', { cache: 'no-store' }),
        fetch('/api/v1/benefits', { cache: 'no-store' }),
      ]);
      if (citizensResponse.ok) {
        const payload = await citizensResponse.json();
        setCitizens(payload.citizens || []);
      }
      if (treasuryResponse.ok) {
        const payload = await treasuryResponse.json();
        setTreasury(payload.treasury || {});
      }
      if (benefitsResponse.ok) {
        const payload = await benefitsResponse.json();
        setBenefits(payload.benefits || []);
        setBenefitCitizens(payload.citizens || []);
      }
    } catch {
      // transient city hall error; the next refresh retries
    }
  }

  async function refreshDistricts() {
    try {
      const response = await fetch('/api/v1/districts?device_id=operator', { cache: 'no-store' });
      if (!response.ok) return;
      const payload = await response.json();
      setDistricts(payload.districts || []);
    } catch {
      // transient error
    }
  }

  async function refreshNeighbourhood() {
    try {
      const response = await fetch('/api/v1/neighbourhood?device_id=operator', { cache: 'no-store' });
      if (!response.ok) return;
      const payload = await response.json();
      setNeighbourhood(payload.citizens || []);
    } catch {
      // transient error
    }
  }

  async function districtAction(action, payload) {
    setTerminalBusy(true);
    try {
      const response = await fetch('/api/v1/districts', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action, device_id: benefitTarget || undefined, ...payload }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        setNotice(result.error || 'District action failed.');
        return;
      }
      setNotice(`${action} ok`);
      refreshDistricts();
    } finally {
      setTerminalBusy(false);
    }
  }

  async function redeemBenefit(benefitId) {
    setTerminalBusy(true);
    try {
      if (!benefitTarget) {
        setNotice('Pick a citizen to redeem for first.');
        return;
      }
      const response = await fetch('/api/v1/benefits', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ device_id: benefitTarget, benefit_id: benefitId }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        setNotice(result.error === 'insufficient_balance' ? 'Not enough CU for that perk yet.' : result.error || 'Redeem failed.');
        return;
      }
      setNotice(`Redeemed ${benefitId}`);
      refreshCity();
    } finally {
      setTerminalBusy(false);
    }
  }

  async function refreshTerminal(deviceId) {
    if (!deviceId) return;
    try {
      const response = await fetch(`/api/v1/terminal?device_id=${encodeURIComponent(deviceId)}`, {
        cache: 'no-store',
      });
      if (!response.ok) return;
      const payload = await response.json();
      setTerminalCommands(payload.commands || []);
    } catch {
      // transient monitor error; the next poll retries
    }
  }

  useEffect(() => {
    if (section !== 'terminal') return undefined;
    const enabled = devices.filter((device) => device.terminal?.enabled);
    const target = enabled.find((device) => device.id === terminalDevice) || enabled[0];
    if (!target) return undefined;
    if (target.id !== terminalDevice) setTerminalDevice(target.id);
    refreshTerminal(target.id);
    const interval = setInterval(() => refreshTerminal(target.id), 3000);
    return () => clearInterval(interval);
  }, [section, terminalDevice, devices]);

  useEffect(() => {
    let cancelled = false;
    const poll = async () => {
      if (cancelled) return;
      await refresh();
    };
    poll();
    const interval = setInterval(poll, 5000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, []);

  function friendlyError(error) {
    const text = error || 'Request failed.';
    if (text.includes('items_required_for_sharding')) {
      return 'Add a JSON items array to split this job across shards.';
    }
    if (text.includes('insufficient_balance')) return 'That wallet does not have enough CU.';
    if (text.includes('unsupported_workload')) return 'No compatible device supports that workload.';
    return text;
  }

  function buildParams() {
    let parsedItems;
    if (items.trim()) {
      try {
        parsedItems = JSON.parse(items);
      } catch {
        return { error: 'Items must be valid JSON.' };
      }
      if (!Array.isArray(parsedItems)) return { error: 'Items must be a JSON array.' };
    }
    if (workload === 'python') {
      return { params: { code, ...(parsedItems ? { items: parsedItems } : {}) } };
    }
    if (workload === 'shell') {
      return { params: { command, ...(parsedItems ? { items: parsedItems } : {}) } };
    }
    return { params: { method, url } };
  }

  function runTask() {
    const built = buildParams();
    if (built.error) {
      setNotice(built.error);
      return;
    }
    startTransition(async () => {
      const result =
        target === 'distributed'
          ? await enqueueJobAction({ workload, params: built.params, shards: Number(shards) || 1, reduce })
          : await enqueueTaskAction({
              workload,
              params: built.params,
              deviceId: target === 'any' ? null : target,
            });
      setNotice(result.ok ? result.message : result.error);
      if (result.ok) refresh();
    });
  }

  function toggleLending(deviceId, enabled) {
    startTransition(async () => {
      const result = await setLendingAction({ deviceId, enabled });
      setNotice(result.ok ? result.message : friendlyError(result.error));
      if (result.ok) refresh();
    });
  }

  function sendTransfer({ from, to, amount, note }) {
    if (!Number.isFinite(amount) || amount <= 0) {
      setNotice('Enter a transfer amount greater than zero.');
      return;
    }
    startTransition(async () => {
      const result = await transferCreditsAction({ from, to, amount, note });
      setNotice(result.ok ? result.message : result.error);
      if (result.ok) refresh();
    });
  }

  async function runTerminal(deviceId) {
    if (!terminalCommand.trim()) {
      setNotice('Enter a command first.');
      return;
    }
    setTerminalBusy(true);
    try {
      const response = await fetch('/api/v1/terminal', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ device_id: deviceId, command: terminalCommand }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        setNotice(friendlyTerminalError(payload.error || 'Command failed.'));
        return;
      }
      setTerminalCommand('');
      setNotice('Command queued. The node runs it on its next poll.');
      refreshTerminal(deviceId);
    } catch (requestError) {
      setNotice(requestError.message || 'Command failed.');
    } finally {
      setTerminalBusy(false);
    }
  }

  async function cancelTerminal(commandId) {
    setTerminalBusy(true);
    try {
      const response = await fetch('/api/v1/terminal', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'cancel', command_id: commandId }),
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        setNotice(friendlyTerminalError(payload.error || 'Could not cancel.'));
      }
      if (terminalDevice) refreshTerminal(terminalDevice);
    } finally {
      setTerminalBusy(false);
    }
  }

  function friendlyTerminalError(text) {
    if (text.includes('terminal_disabled')) return 'That node has not enabled the remote terminal.';
    if (text.includes('terminal_queue_full')) return 'Too many pending commands on that node.';
    if (text.includes('command_too_long')) return 'Commands are limited to 2000 characters.';
    if (text.includes('command_required')) return 'Enter a command first.';
    return text;
  }

  function sendMessage() {
    if (!composeBody.trim()) {
      setNotice('Message body is empty.');
      return;
    }
    startTransition(async () => {
      const result = await sendMessageAction({ to: composeTo || null, body: composeBody });
      setNotice(result.ok ? result.message : result.error);
      if (result.ok) {
        setComposeBody('');
        refresh();
      }
    });
  }

  function cancelJob(jobId) {
    startTransition(async () => {
      const result = await cancelJobAction({ jobId });
      setNotice(result.ok ? result.message : result.error);
      if (result.ok) refresh();
    });
  }

  function cancelTask(taskId) {
    startTransition(async () => {
      const result = await cancelTaskAction({ taskId });
      setNotice(result.ok ? result.message : result.error);
      if (result.ok) refresh();
    });
  }

  const connected = summary?.connected ?? 0;
  const offline = summary?.offline ?? 0;
  const registeredOnly = summary?.registered_only ?? 0;
  const compatibleDevices = devices.filter((device) => (device.workloads || []).includes(workload));

  return (
    <main className="shell">
      <header className="topbar">
        <div>
          <div className="brand">
            <span className="brand-mark" />
            PRIMAL SPACE
          </div>
          <p className="muted">Operator console · arbitrary tasks across your devices</p>
        </div>
        <div className="topbar-right">
          <span className={`live ${error ? 'live-error' : ''}`}>
            <span className="dot" />
            {error ? 'API error' : 'live'}
          </span>
          <span className="muted small">updated {formatAge(new Date(lastUpdated).toISOString())}</span>
          <button type="button" className="ghost" onClick={() => setSection('apps')}>
            Get the app
          </button>
          <button type="button" className="ghost" onClick={refresh}>
            Refresh
          </button>
        </div>
      </header>

      <nav className="section-tabs" aria-label="Console sections">
        {DASHBOARD_SECTIONS.map((item) => (
          <button
            key={item.id}
            type="button"
            className={section === item.id ? 'section-tab active' : 'section-tab'}
            aria-current={section === item.id ? 'page' : undefined}
            onClick={() => setSection(item.id)}
          >
            {item.label}
          </button>
        ))}
      </nav>

      {notice ? (
        <div className="notice" role="status">
          {notice}
          <button type="button" className="ghost small" onClick={() => setNotice(null)}>
            Dismiss
          </button>
        </div>
      ) : null}
      {error ? <div className="notice error">Monitor API error: {error}</div> : null}

      {section === 'overview' ? (
        <section className="stats" aria-label="Overview">
          <StatCard label="Registered nodes" value={summary?.total_registered ?? devices.length} detail={`${registeredOnly} awaiting heartbeat`} />
          <StatCard label="Connected" value={connected} detail="heartbeat fresh" />
          <StatCard label="Offline" value={offline} detail={`expires after ${summary?.offline_after_seconds ?? 90}s`} />
          <StatCard label="Certified citizens" value={citizens.filter((citizen) => citizen.state === 'certified').length} detail={`${citizens.length} registered`} />
          <StatCard label="Lending nodes" value={summary?.active_workers ?? 0} detail="compute opted in" />
          <StatCard label="Available RAM" value={formatMb(summary?.total_available_ram_mb)} detail="connected nodes" />
          <StatCard label="Active work" value={summary?.active_tasks ?? 0} detail={`${summary?.executing ?? 0} executing`} />
          <StatCard label="Treasury" value={`${(currency.summary?.total_balance ?? 0).toFixed(2)} CU`} detail="spendable credit" />
        </section>
      ) : null}

      {section === 'work' ? (
        <>
      <section className="section">
        <div className="section-head">
          <h2>Launch a task</h2>
          <span className="muted small">run on one device, any device, or split into parallel shards</span>
        </div>
        <div className="task-form">
          <label className="muted small" htmlFor="task-workload">Workload</label>
          <select
            id="task-workload"
            className="task-input"
            value={workload}
            onChange={(event) => {
              const next = event.target.value;
              setWorkload(next);
              if (next === 'http' && target === 'distributed') {
                setTarget('any');
                return;
              }
              if (
                target !== 'any' &&
                target !== 'distributed' &&
                !devices.some((device) => device.id === target && (device.workloads || []).includes(next))
              ) {
                setTarget('any');
              }
            }}
          >
            <option value="python">Python function</option>
            <option value="shell">Shell command</option>
            <option value="http">HTTP request</option>
          </select>

          <label className="muted small" htmlFor="task-target">Target</label>
          <select
            id="task-target"
            className="task-input"
            value={target}
            onChange={(event) => setTarget(event.target.value)}
          >
            <option value="any">Any compatible device</option>
            {workload === 'http' ? null : <option value="distributed">Distribute across devices</option>}
            {compatibleDevices.map((device) => (
              <option key={device.id} value={device.id}>
                {device.name} ({device.status})
              </option>
            ))}
          </select>

          {target === 'distributed' ? (
            <>
              <label className="muted small" htmlFor="task-shards">Shards</label>
              <input
                id="task-shards"
                className="task-input task-input-small"
                type="number"
                min="1"
                max="64"
                value={shards}
                onChange={(event) => setShards(event.target.value)}
              />
              <label className="muted small" htmlFor="task-reduce">Reduce</label>
              <select
                id="task-reduce"
                className="task-input"
                value={reduce}
                onChange={(event) => setReduce(event.target.value)}
              >
                <option value="concat">concat (merge lists)</option>
                <option value="sum">sum (numbers)</option>
                <option value="count">count (items)</option>
                <option value="first">first shard</option>
                <option value="sum:field">sum of one field (e.g. sum:total)</option>
              </select>
            </>
          ) : null}

          {workload === 'python' ? (
            <textarea
              className="python-code task-code"
              value={code}
              onChange={(event) => setCode(event.target.value)}
              spellCheck={false}
              aria-label="Python code"
            />
          ) : null}
          {workload === 'shell' ? (
            <input
              className="task-input task-wide"
              value={command}
              onChange={(event) => setCommand(event.target.value)}
              aria-label="Shell command"
            />
          ) : null}
          {workload === 'http' ? (
            <>
              <select className="task-input" value={method} onChange={(event) => setMethod(event.target.value)} aria-label="HTTP method">
                {['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD'].map((item) => (
                  <option key={item} value={item}>{item}</option>
                ))}
              </select>
              <input
                className="task-input task-wide"
                value={url}
                onChange={(event) => setUrl(event.target.value)}
                aria-label="URL"
              />
            </>
          ) : null}

          {workload === 'http' ? null : (
            <input
              className="task-input task-wide"
              value={items}
              onChange={(event) => setItems(event.target.value)}
              placeholder='Items JSON array (optional, e.g. ["a","b","c"])'
              aria-label="Items JSON"
            />
          )}

          <button type="button" className="primary" disabled={pending} onClick={runTask}>
            {target === 'distributed' ? 'Run distributed job' : 'Run task'}
          </button>
        </div>
        <p className="muted small">
          Python: define <code>main(items)</code> and return JSON. Shell: <code>$PRIMAL_ITEMS</code> holds the shard slice. HTTP: devices fetch the URL.
        </p>
      </section>

      <section className="section">
        <div className="section-head">
          <h2>Job history</h2>
          <span className="muted small">distributed work and recent outcomes</span>
        </div>
        {jobs.length ? (
          <div className="job-list">
            {jobs.map((job) => (
              <JobCard key={job.id} job={job} pending={pending} onCancel={cancelJob} />
            ))}
          </div>
        ) : (
          <p className="muted empty">No jobs yet. Add items and choose “Distribute across devices”.</p>
        )}
      </section>
        </>
      ) : null}

      {section === 'devices' ? (
        <>
      <section className="section">
        <div className="section-head">
          <h2>Citizens</h2>
          <span className="muted small">address · certification · treasury balance</span>
        </div>
        {citizens.length ? (
          <ul className="citizen-list">
            {citizens.map((citizen) => (
              <li key={citizen.device_id} className="citizen-row">
                <div className="citizen-main">
                  <span className="mono">{citizen.address || 'unassigned'}</span>
                  <span className="muted small">
                    {citizen.name} · {citizen.state} · {citizen.compute_units ?? 0} units · {citizen.ram_mb ?? 0} MB
                  </span>
                </div>
                <span className="muted small">
                  {Number(citizen.balance ?? 0).toFixed(3)} CU · spent {Number(citizen.spent_total ?? 0).toFixed(3)}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted empty">No citizens certified yet. A device accepts the charter to become one.</p>
        )}
      </section>

      <section className="section">
        <div className="section-head">
          <h2>Devices</h2>
          <span className="muted small">capabilities are advertised in each heartbeat</span>
        </div>
        {devices.length ? (
          <div className="device-list">
            {devices.map((device) => (
              <DeviceCard
                key={device.id}
                device={device}
                pending={pending}
                onCancel={cancelTask}
                onTarget={(deviceId) => {
                  setComposeTo(deviceId);
                  setSection('comms');
                }}
              />
            ))}
          </div>
        ) : (
          <div className="empty-card">
            <h3>No devices registered yet</h3>
            <p className="muted">
              On the phone: <code>primal init --server &lt;this-url&gt;</code> then <code>primal connect</code>.
            </p>
          </div>
        )}
      </section>
        </>
      ) : null}

      {section === 'neighbourhood' ? (
        <section className="section">
          <div className="section-head">
            <h2>Neighbourhood</h2>
            <span className="muted small">citizens ranked by how connected they are to the city</span>
          </div>
          <NeighbourhoodPanel citizens={neighbourhood} viewerAddress={null} />
        </section>
      ) : null}

      {section === 'districts' ? (
        <section className="section">
          <div className="section-head">
            <h2>Districts</h2>
            <span className="muted small">member-run forums, guilds and announcement boards</span>
          </div>
          <DistrictsPanel
            districts={districts}
            citizens={citizens}
            target={benefitTarget}
            onTarget={setBenefitTarget}
            onJoin={(id) => districtAction('join', { district_id: id })}
            onLeave={(id) => districtAction('leave', { district_id: id })}
            onCreate={(name) => districtAction('create', { name })}
            busy={terminalBusy}
          />
        </section>
      ) : null}

      {section === 'benefits' ? (
        <section className="section">
          <BenefitsPanel
            benefits={benefits}
            citizens={benefitCitizens}
            target={benefitTarget}
            onTarget={setBenefitTarget}
            onRedeem={redeemBenefit}
            busy={terminalBusy}
          />
        </section>
      ) : null}

      {section === 'wallet' ? (
        <>
      <section className="section">
        <div className="section-head">
          <h2>Treasury</h2>
          <span className="muted small">
            presence {Number(treasury.presence ?? 0).toFixed(3)} CU · work {Number(treasury.work ?? 0).toFixed(3)} CU · spent{' '}
            {Number(treasury.spent ?? 0).toFixed(3)} CU
          </span>
        </div>
        <CurrencyPanel
          devices={devices}
          summary={currency.summary}
          transfers={currency.transfers || []}
          pending={pending}
          onTransfer={sendTransfer}
        />
      </section>


      <section className="section">
        <div className="section-head">
          <h2>Compute lending</h2>
          <span className="muted small">active compute · one unit per hour of compute lent</span>
        </div>
        <LendingPanel devices={devices} pending={pending} onToggle={toggleLending} />
      </section>
        </>
      ) : null}

      {section === 'comms' ? (
        <>
      <section className="section">
        <div className="section-head">
          <h2>Agents & group chats</h2>
          <span className="muted small">chatgpt plan usage · agents join group chats</span>
        </div>
        <AgentPanel devices={devices} groups={groups} />
      </section>

      <section className="section">
        <div className="section-head">
          <h2>Messages</h2>
          <span className="muted small">device ↔ device and operator ↔ device</span>
        </div>
        <div className="compose">
          <select className="task-input" value={composeTo} onChange={(event) => setComposeTo(event.target.value)} aria-label="Message target">
            <option value="">All devices</option>
            {devices.map((device) => (
              <option key={device.id} value={device.id}>{device.name}</option>
            ))}
          </select>
          <input
            className="task-input task-wide"
            value={composeBody}
            onChange={(event) => setComposeBody(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') sendMessage();
            }}
            placeholder="Message body"
            aria-label="Message body"
          />
          <button type="button" className="primary" disabled={pending} onClick={sendMessage}>
            Send
          </button>
        </div>
        <MessageFeed messages={messages} devices={devices} />
      </section>
        </>
      ) : null}

      {section === 'terminal' ? (
        <section className="section">
        <div className="section-head">
          <h2>Remote terminal</h2>
          <span className="muted small">runs on your nodes · opt-in · every command is logged</span>
        </div>
        <CoreConsole devices={devices} />
        <TerminalPanel
          devices={devices}
          deviceId={terminalDevice}
          onSelect={setTerminalDevice}
          command={terminalCommand}
          setCommand={setTerminalCommand}
          onRun={runTerminal}
          commands={terminalCommands}
          busy={terminalBusy}
          onCancel={cancelTerminal}
        />
        </section>
      ) : null}

      {section === 'work' ? (
        <section className="section">
        <div className="section-head">
          <h2>Standalone tasks</h2>
          <span className="muted small">python · shell · http</span>
        </div>
        <TaskTable tasks={tasks.filter((task) => !task.job_id)} pending={pending} onCancel={cancelTask} />
      </section>
      ) : null}

      {section === 'apps' ? (
        <section className="section">
        <div className="section-head">
          <h2>Install PrimalSpace</h2>
          <span className="muted small">desktop · android · command line</span>
        </div>
        <InstallPanel />
        </section>
      ) : null}

      <footer className="footer">
        <span>Primal Space Monitor · Vercel + Neon state</span>
        <span className="muted">
          API: register · heartbeat · devices · tasks · jobs · messages · peers
        </span>
      </footer>
    </main>
  );
}
