import { useCallback, useEffect, useMemo, useState } from 'react';
import Icon from '../components/Icon.jsx';
import PageHeader from '../components/PageHeader.jsx';
import MapView from '../components/MapView.jsx';
import { DonutChart, GroupedBarChart, LineChart, PALETTE, RankBars } from '../components/Charts.jsx';
import { EmptyState, ErrorState, Notice, Spinner } from '../components/States.jsx';
import { CategoryBadge } from '../components/Badges.jsx';
import { statsApi } from '../api/index.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { downloadBlob } from '../utils/image.js';
import { currentMonthKey, dateTime, kg, monthLabel, num, num1, pct, titleCase } from '../utils/format.js';

const RANGES = [3, 6, 12];
const SERIES = [
  { key: 'foodPosted', label: 'Posted', color: '#a7f3d0' },
  { key: 'claimed', label: 'Claimed', color: '#2dd4bf' },
  { key: 'collected', label: 'Collected', color: '#0f766e' },
  { key: 'expired', label: 'Expired', color: '#fb7185' },
];

const KPI_CARDS = [
  { key: 'foodPosted', label: 'Food posted', unit: 'listings', icon: 'utensils' },
  { key: 'claimed', label: 'Claimed', unit: 'listings', icon: 'truck', tone: 'sky' },
  { key: 'reserved', label: 'Portions reserved', unit: 'portions', icon: 'gift', tone: 'violet' },
  { key: 'collected', label: 'Collected', unit: 'listings', icon: 'check-circle' },
  { key: 'expired', label: 'Expired', unit: 'listings', icon: 'alert', tone: 'rose' },
  { key: 'disposed', label: 'Disposed', unit: 'plans', icon: 'recycle' },
  { key: 'rescueRate', label: 'Rescue rate', unit: '%', icon: 'trending-up', tone: 'violet', format: (v) => num1(v) },
  { key: 'avgTimeToClaimMin', label: 'Avg time to claim', unit: 'min', icon: 'clock', format: (v) => num(v) },
  { key: 'kgRescued', label: 'Food rescued', unit: 'kg', icon: 'scale', format: (v) => num1(v) },
  { key: 'meals', label: 'Meals equivalent', unit: 'meals', icon: 'heart', tone: 'rose' },
  { key: 'co2eAvoided', label: 'CO₂e avoided', unit: 'kg', icon: 'leaf', tone: 'amber', format: (v) => num1(v) },
  { key: 'needsReported', label: 'Needs reported', unit: 'reports', icon: 'flag', tone: 'sky' },
];

export default function Statistics() {
  const { user } = useAuth();
  const toast = useToast();
  const [months, setMonths] = useState(6);
  const [month, setMonth] = useState(currentMonthKey());
  const [scope, setScope] = useState('mine');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('overview');

  const canSeeAll = user?.role === 'admin' || user?.role === 'ngo';

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await statsApi.monthly({ months, month, scope });
      setData(res);
      if (!res.allowedScopes?.includes(scope)) setScope('mine');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [months, month, scope]);

  useEffect(() => {
    load();
  }, [load]);

  const kpis = data?.kpis || {};
  const series = data?.series || [];
  const daily = data?.daily || [];
  const claimMap = data?.claimMap || [];
  const claimed = data?.claimed || [];

  const monthOptions = useMemo(() => {
    const out = [];
    const now = new Date();
    for (let i = 0; i < 24; i += 1) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      out.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
    }
    return out;
  }, []);

  const categorySlices = useMemo(
    () => (data?.categories || []).map((c, i) => ({ label: titleCase(c.name), value: c.count, color: PALETTE[i % PALETTE.length] })),
    [data],
  );
  const methodSlices = useMemo(
    () => (data?.disposalMethods || []).map((m, i) => ({ label: m.label || titleCase(m.method), value: m.kg, color: PALETTE[(i + 3) % PALETTE.length] })),
    [data],
  );

  const exportCsv = () => {
    if (!data?.csv) {
      toast.error('The CSV is not ready yet — try again once the page has loaded.');
      return;
    }
    const blob = new Blob([data.csv], { type: 'text/csv;charset=utf-8' });
    downloadBlob(blob, `food-surplus-${scope}-${month}-${months}mo.csv`);
    toast.success('CSV downloaded.');
  };

  const markers = useMemo(
    () =>
      claimMap.map((c) => ({
        position: { lat: c.lat, lng: c.lng },
        tone: 'brand',
        label: `${num1(c.quantityKg)} kg`,
        popup: `<strong>${escapeHtml(c.title)}</strong><br/>${escapeHtml(c.providerOrg || c.providerName || '')}<br/>Claimed by ${escapeHtml(c.claimedByName || 'someone')} (${escapeHtml(c.claimedByRole || '')})<br/>${dateTime(c.claimedAt)}${c.area ? `<br/>${escapeHtml(c.area)}` : ''}`,
      })),
    [claimMap],
  );

  return (
    <div className="page">
      <PageHeader
        title="Statistics"
        description={`Month-by-month rescue numbers for ${monthLabel(month)} · grouped in the Asia/Kolkata time zone.`}
        actions={
          <>
            <button type="button" className="btn btn-outline" onClick={exportCsv} disabled={!data}>
              <Icon name="download" size={15} /> Export CSV
            </button>
            <button type="button" className="btn btn-ghost" onClick={load} disabled={loading}>
              <Icon name="refresh" size={15} /> Refresh
            </button>
          </>
        }
      />

      <div className="filter-bar" style={{ marginBottom: 'var(--s-4)' }}>
        <label className="small strong" htmlFor="month-select">Month</label>
        <select id="month-select" className="select" style={{ width: 'auto' }} value={month} onChange={(e) => setMonth(e.target.value)}>
          {monthOptions.map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}
        </select>
        <span className="divider" style={{ width: 1, height: 26, margin: '0 4px' }} />
        <div className="segmented" role="group" aria-label="Range">
          {RANGES.map((r) => (
            <button key={r} type="button" aria-pressed={months === r} onClick={() => setMonths(r)}>
              {r} months
            </button>
          ))}
        </div>
        {canSeeAll && (
          <>
            <span className="divider" style={{ width: 1, height: 26, margin: '0 4px' }} />
            <div className="segmented" role="group" aria-label="Scope">
              <button type="button" aria-pressed={scope === 'all'} onClick={() => setScope('all')}>Whole platform</button>
              <button type="button" aria-pressed={scope === 'mine'} onClick={() => setScope('mine')}>My data</button>
            </div>
          </>
        )}
        <span className="tiny subtle" style={{ marginLeft: 'auto' }}>
          {data?.scope === 'all' ? 'Platform-wide numbers' : 'Only your own activity'}
        </span>
      </div>

      {error && <ErrorState message={error} onRetry={load} />}
      {loading && !data && <div className="loading-row"><Spinner size="lg" /> Computing statistics…</div>}

      {data && (
        <>
          <div className="kpi-grid" style={{ marginBottom: 'var(--s-5)', opacity: loading ? 0.6 : 1, transition: 'opacity 150ms' }}>
            {KPI_CARDS.map((k) => {
              const entry = kpis[k.key] || {};
              const value = entry.value;
              const delta = entry.pct;
              return (
                <div className="kpi" key={k.key}>
                  <div className="kpi-top">
                    <span className="kpi-label">{k.label}</span>
                    <span className={`kpi-icon ${k.tone || ''}`}><Icon name={k.icon} size={14} /></span>
                  </div>
                  <div className="kpi-value">
                    {value == null ? '—' : k.format ? k.format(value) : num(value)}
                    <small>{k.unit}</small>
                  </div>
                  <div className="kpi-foot">
                    {delta == null ? (
                      <span className="kpi-delta flat">no previous month</span>
                    ) : (
                      <span className={`kpi-delta ${delta > 0 ? 'up' : delta < 0 ? 'down' : 'flat'}`}>
                        <Icon name={delta >= 0 ? 'trending-up' : 'trending-down'} size={12} />
                        {Math.abs(delta)}% vs {monthLabel(data.previousMonth)}
                      </span>
                    )}
                    <span className="tiny subtle" title={`Previous month: ${entry.previous ?? 0}`}>
                      prev {entry.previous == null ? '—' : k.format ? k.format(entry.previous) : num(entry.previous)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="tabs" role="tablist" aria-label="Statistics sections" style={{ marginBottom: 'var(--s-4)' }}>
            {[
              ['overview', 'Trends'],
              ['claims', 'Claim map & table'],
              ['rankings', 'Rankings'],
            ].map(([value, label]) => (
              <button key={value} type="button" role="tab" aria-selected={tab === value} className="tab" onClick={() => setTab(value)}>
                {label}
              </button>
            ))}
          </div>

          {tab === 'overview' && (
            <div className="stack">
              <div className="card">
                <div className="card-head">
                  <div>
                    <h2>Monthly comparison</h2>
                    <p className="tiny muted">Click any column to open that month. {monthLabel(month)} is highlighted.</p>
                  </div>
                  <div className="chart-legend">
                    {SERIES.map((s) => <span key={s.key}><i style={{ background: s.color }} /> {s.label}</span>)}
                  </div>
                </div>
                <div className="card-body">
                  <GroupedBarChart data={series} series={SERIES} selected={month} onSelect={(m) => setMonth(m)} height={280} />
                </div>
              </div>

              <div className="grid grid-2">
                <div className="card">
                  <div className="card-head">
                    <div>
                      <h2>Daily activity · {monthLabel(month)}</h2>
                      <p className="tiny muted">Posted, claimed and collected per day</p>
                    </div>
                  </div>
                  <div className="card-body">
                    <LineChart
                      points={daily}
                      keys={[
                        { key: 'posted', label: 'Posted', color: '#34d399' },
                        { key: 'claimed', label: 'Claimed', color: '#0e7490' },
                        { key: 'collected', label: 'Collected', color: '#0f766e' },
                      ]}
                      height={240}
                    />
                  </div>
                </div>

                <div className="card">
                  <div className="card-head">
                    <h2>Food categories</h2>
                    <span className="tiny muted">{monthLabel(month)}</span>
                  </div>
                  <div className="card-body">
                    <DonutChart slices={categorySlices} unit="listings" />
                    <p className="tiny subtle" style={{ marginTop: 10 }}>
                      Category mix drives the disposal hierarchy — cooked food can feed animals, dairy goes to biogas.
                    </p>
                  </div>
                </div>
              </div>

              <div className="grid grid-2">
                <div className="card">
                  <div className="card-head">
                    <h2>Disposal methods</h2>
                    <span className="tiny muted">kg handled</span>
                  </div>
                  <div className="card-body">
                    <DonutChart slices={methodSlices} unit="kg" />
                  </div>
                </div>

                <div className="card">
                  <div className="card-head">
                    <h2>Rescue efficiency</h2>
                  </div>
                  <div className="card-body stack">
                    <div className="row-between">
                      <span className="small muted">Rescue rate</span>
                      <span className="strong">{pct(kpis.rescueRate?.value)}</span>
                    </div>
                    <div className="meter meter-green">
                      <span style={{ width: `${Math.min(100, kpis.rescueRate?.value || 0)}%` }} />
                    </div>
                    <div className="grid grid-2" style={{ gap: 10, marginTop: 6 }}>
                      <div className="panel"><div className="tiny subtle">Collected</div><div className="strong">{num(kpis.collected?.value || 0)} listings</div></div>
                      <div className="panel"><div className="tiny subtle">Expired</div><div className="strong">{num(kpis.expired?.value || 0)} listings</div></div>
                      <div className="panel"><div className="tiny subtle">Avg time to claim</div><div className="strong">{num(kpis.avgTimeToClaimMin?.value || 0)} min</div></div>
                      <div className="panel"><div className="tiny subtle">Needs closed</div><div className="strong">{num(kpis.needsClosed?.value || 0)} of {num(kpis.needsReported?.value || 0)}</div></div>
                    </div>
                    <Notice type="info">
                      {kpis.expired?.value
                        ? `${num(kpis.expired.value)} listings expired this month. Each one produced a disposal plan instead of landfill by default.`
                        : 'No food expired this month — every listing found a home.'}
                    </Notice>
                  </div>
                </div>
              </div>
            </div>
          )}

          {tab === 'claims' && (
            <div className="stack">
              <div className="card">
                <div className="card-head">
                  <div>
                    <h2>Where food was claimed · {monthLabel(month)}</h2>
                    <p className="tiny muted">{claimMap.length} claimed listing{claimMap.length === 1 ? '' : 's'} with a map position</p>
                  </div>
                </div>
                {claimMap.length ? (
                  <MapView
                    markers={markers}
                    fitMarkers
                    height={430}
                    center={markers[0]?.position}
                  />
                ) : (
                  <EmptyState compact icon="map" title="No claims with a location this month" description="Once deliveries happen, pins appear here." />
                )}
              </div>

              <div className="card">
                <div className="card-head">
                  <h2>Claimed listings</h2>
                  <span className="badge badge-slate">{claimed.length} rows</span>
                </div>
                <div className="table-wrap">
                  {claimed.length ? (
                    <table className="table">
                      <thead>
                        <tr>
                          <th>Item</th>
                          <th>Category</th>
                          <th className="num">Kg</th>
                          <th>Provider</th>
                          <th>Claimed by</th>
                          <th>Claimed</th>
                          <th>Collected</th>
                        </tr>
                      </thead>
                      <tbody>
                        {claimed.map((c) => (
                          <tr key={c.id}>
                            <td>
                              <span className="strong">{c.title}</span>
                              {c.area && <span className="tiny subtle block">{c.area}</span>}
                            </td>
                            <td><CategoryBadge category={c.category} withIcon={false} /></td>
                            <td className="num">{num1(c.quantityKg)}</td>
                            <td className="small">{c.providerOrg || c.providerName || '—'}</td>
                            <td className="small">
                              {c.claimedByName || '—'}
                              {c.claimedByRole ? <span className="tiny subtle"> · {titleCase(c.claimedByRole)}</span> : null}
                            </td>
                            <td className="small nowrap">{dateTime(c.claimedAt)}</td>
                            <td className="small nowrap">{c.collectedAt ? dateTime(c.collectedAt) : <span className="badge badge-amber">pending</span>}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ) : (
                    <EmptyState compact icon="table" title="No claims recorded" description="Nothing was claimed in this month for the selected scope." />
                  )}
                </div>
              </div>
            </div>
          )}

          {tab === 'rankings' && (
            <div className="grid grid-2">
              <div className="card">
                <div className="card-head"><h2>Top providers</h2><span className="tiny muted">by kg posted</span></div>
                <div className="card-body">
                  <RankBars
                    rows={(data.topProviders || []).map((p) => ({ label: p.providerOrg || p.providerName || 'Kitchen', value: p.kg, display: num1(p.kg) }))}
                    valueLabel="kg"
                  />
                </div>
              </div>
              <div className="card">
                <div className="card-head"><h2>Top claimers</h2><span className="tiny muted">NGOs & volunteers, by kg</span></div>
                <div className="card-body">
                  <RankBars
                    rows={(data.topClaimers || []).map((p) => ({ label: `${p.claimedByName || 'Claimer'}${p.role ? ` · ${titleCase(p.role)}` : ''}`, value: p.kg, display: num1(p.kg) }))}
                    valueLabel="kg"
                    tone="alt"
                  />
                </div>
              </div>
              <div className="card">
                <div className="card-head"><h2>Top areas</h2><span className="tiny muted">by kg rescued</span></div>
                <div className="card-body">
                  <RankBars
                    rows={(data.topAreas || []).map((a) => ({ label: a.area || 'Unknown', value: a.kg, display: num1(a.kg) }))}
                    valueLabel="kg"
                    tone="alt2"
                  />
                </div>
              </div>
              <div className="card">
                <div className="card-head"><h2>Month-by-month table</h2></div>
                <div className="table-wrap">
                  <table className="table">
                    <thead>
                      <tr><th>Month</th><th className="num">Posted</th><th className="num">Collected</th><th className="num">Kg</th><th className="num">Rescue</th></tr>
                    </thead>
                    <tbody>
                      {series.map((s) => (
                        <tr key={s.month}>
                          <td><button type="button" className="btn btn-ghost btn-sm" onClick={() => setMonth(s.month)}>{monthLabel(s.month)}</button></td>
                          <td className="num">{num(s.foodPosted)}</td>
                          <td className="num">{num(s.collected)}</td>
                          <td className="num">{num1(s.kgRescued)}</td>
                          <td className="num">{pct(s.rescueRate)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="card-foot">
                  <button type="button" className="btn btn-outline btn-sm" onClick={exportCsv}>
                    <Icon name="download" size={13} /> Export these months as CSV
                  </button>
                </div>
              </div>
            </div>
          )}

          <p className="tiny subtle" style={{ marginTop: 'var(--s-5)' }}>
            Totals cover {months} month{months === 1 ? '' : 's'} ending {monthLabel(month)}. Meals assume 0.4 kg per meal;
            CO₂e uses 2.5 kg avoided per kg rescued. Last computed {data.month ? monthLabel(data.month) : ''}.
          </p>
        </>
      )}
    </div>
  );
}

function escapeHtml(str = '') {
  return String(str).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
