import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import FoodCard from '../components/FoodCard.jsx';
import { Avatar, CategoryBadge, MethodBadge, StatusPill, UrgencyBadge } from '../components/Badges.jsx';
import { EmptyState, ErrorState, ListSkeleton, Spinner } from '../components/States.jsx';
import { Sparkline } from '../components/Charts.jsx';
import { disposalApi, listingApi, needApi, statsApi } from '../api/index.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useI18n } from '../i18n/index.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { countdown, distance, greetingKey, kg, minutesLeft, num, num1, timeAgo } from '../utils/format.js';
import { photoFor } from '../utils/image.js';

/**
 * One dashboard, six roles.
 *
 * Every role gets: a greeting, KPI cards with sparklines, a six-month chart,
 * a "needs attention" panel, active items and the top rescuers — with the KPIs
 * and action lists swappable per role.
 */
export default function Dashboard() {
  const { user } = useAuth();
  const { t } = useI18n();
  const toast = useToast();
  const role = user?.role || 'citizen';

  const [stats, setStats] = useState(null);
  const [statsError, setStatsError] = useState('');
  const [nearby, setNearby] = useState([]);
  const [mine, setMine] = useState([]);
  const [claims, setClaims] = useState([]);
  const [needs, setNeeds] = useState([]);
  const [disposals, setDisposals] = useState([]);
  const [leaderboard, setLeaderboard] = useState([]);
  const [loading, setLoading] = useState(true);
  const [actionId, setActionId] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setStatsError('');
    const isProviderLike = role === 'provider' || role === 'admin';
    const isClaimer = role === 'volunteer' || role === 'ngo' || role === 'admin';
    const wantsNeeds = ['volunteer', 'ngo', 'admin', 'citizen'].includes(role);

    const results = await Promise.allSettled([
      statsApi.monthly({ months: 6, scope: 'mine' }),
      listingApi.browse({ limit: 6, sort: 'expiring' }),
      isProviderLike ? listingApi.mine({ limit: 6, status: 'all' }) : Promise.resolve({ listings: [] }),
      isClaimer ? listingApi.claims({ status: 'active' }) : Promise.resolve({ listings: [] }),
      wantsNeeds && ['volunteer', 'ngo', 'admin'].includes(role) ? needApi.board({ limit: 5 }) : Promise.resolve({ needs: [] }),
      ['provider', 'volunteer', 'ngo', 'admin'].includes(role) ? disposalApi.list({ status: 'all' }) : Promise.resolve({ disposals: [] }),
      listingApi.browse({ limit: 1 }),
      import('../api/index.js').then((m) => m.authApi.leaderboard({ limit: 5 })),
    ]);

    const [statsRes, nearbyRes, mineRes, allRes, needsRes, disposalRes, , lbRes] = results;

    if (statsRes.status === 'fulfilled') setStats(statsRes.value);
    else setStatsError(statsRes.reason?.message || 'Statistics are unavailable right now.');

    if (nearbyRes.status === 'fulfilled') setNearby(nearbyRes.value.listings || []);
    if (mineRes.status === 'fulfilled') setMine(mineRes.value.listings || []);
    if (allRes.status === 'fulfilled') {
      // /listings/claims already returns only my pickups (or everything for an
      // admin), so no client-side filtering is needed.
      setClaims(allRes.value.listings || []);
    }
    if (needsRes.status === 'fulfilled') setNeeds(needsRes.value.needs || []);
    if (disposalRes.status === 'fulfilled') {
      const all = disposalRes.value.disposals || [];
      setDisposals(all.filter((d) => d.status !== 'completed'));
    }
    if (lbRes.status === 'fulfilled') setLeaderboard(lbRes.value.leaderboard || []);

    setLoading(false);
  }, [role, user?.id]);

  useEffect(() => {
    load();
  }, [load]);

  const series = stats?.series || [];
  const kpis = stats?.kpis || {};

  const spark = useMemo(
    () => ({
      posted: series.map((s) => s.foodPosted),
      collected: series.map((s) => s.collected),
      meals: series.map((s) => s.meals),
      co2e: series.map((s) => s.co2eAvoided),
    }),
    [series],
  );

  const activeClaims = claims.filter((c) => c.status === 'claimed');
  const awaitingCollection = mine.filter((l) => l.status === 'claimed');
  const pendingDisposals = disposals.slice(0, 4);

  const attention = useMemo(() => {
    const items = [];
    if (role === 'provider') {
      for (const l of awaitingCollection) {
        items.push({
          key: `collect-${l.id}`,
          tone: 'amber',
          icon: 'truck',
          title: `Pickup waiting: ${l.title}`,
          body: `${l.claimedBy?.name || 'A volunteer'} claimed ${num1(l.quantityKg)} kg · ${minutesLeft(l.claimMinutesLeft)}`,
          to: `/app/track/${l.id}`,
          cta: 'Track pickup',
        });
      }
      for (const d of pendingDisposals) {
        items.push({
          key: `disposal-${d.id}`,
          tone: d.status === 'overdue' ? 'rose' : 'slate',
          icon: 'recycle',
          title: `Disposal ${d.status}: ${d.listing?.title || 'expired food'}`,
          body: `${d.methodLabel} · ${kg(d.estimatedKg)} · due ${timeAgo(d.dueAt)}`.replace('due', 'due'),
          to: '/app/disposal',
          cta: d.status === 'overdue' ? 'Fix now' : 'Open plan',
        });
      }
    }
    if (role === 'volunteer' || role === 'ngo') {
      for (const c of activeClaims) {
        items.push({
          key: `claim-${c.id}`,
          tone: c.claimMinutesLeft != null && c.claimMinutesLeft < 20 ? 'rose' : 'amber',
          icon: 'nav',
          title: `Collect ${c.title}`,
          body: `${c.provider?.org || c.provider?.name || 'Provider'} · pick up in ${countdown(c.claimMinutesLeft)}`,
          to: `/app/navigate/${c.id}`,
          cta: 'Navigate',
        });
      }
      for (const n of needs.slice(0, 3)) {
        items.push({
          key: `need-${n.id}`,
          tone: n.urgency === 'urgent' ? 'rose' : n.urgency === 'priority' ? 'amber' : 'slate',
          icon: 'heart',
          title: `${n.urgency === 'urgent' ? 'Urgent need' : 'Need report'}: ${n.title}`,
          body: `${n.peopleCount} people${n.area ? ` · ${n.area}` : ''}${n.distanceKm != null ? ` · ${distance(n.distanceKm)}` : ''}`,
          to: `/app/needs/${n.id}`,
          cta: 'Review',
        });
      }
    }
    if (role === 'recipient') {
      items.push({
        key: 'reserve',
        tone: 'slate',
        icon: 'gift',
        title: 'Reserve today\'s portions',
        body: `${nearby.length} listings are live near you right now.`,
        to: '/app/browse',
        cta: 'Find food',
      });
    }
    if (role === 'citizen') {
      items.push({
        key: 'report',
        tone: 'slate',
        icon: 'camera',
        title: 'Report someone who needs food',
        body: 'A photo and a pin are enough — we blur the photo and alert nearby volunteers.',
        to: '/app/report-need',
        cta: 'Report a need',
      });
    }
    if (role === 'admin') {
      items.push({
        key: 'admin',
        tone: 'rose',
        icon: 'shield',
        title: 'Moderation queue',
        body: 'Flagged need reports and overdue disposals need a decision.',
        to: '/app/admin',
        cta: 'Open console',
      });
    }
    return items.slice(0, 5);
  }, [role, awaitingCollection, pendingDisposals, activeClaims, needs, nearby.length]);

  const doCollect = async (listing) => {
    setActionId(listing.id);
    try {
      await listingApi.collect(listing.id);
      toast.success(`"${listing.title}" marked collected. Reputation points awarded.`);
      await load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setActionId('');
    }
  };

  const greeting = t(`greeting.${greetingKey()}`);

  return (
    <div className="page">
      <section className="greeting" style={{ marginBottom: 'var(--s-5)' }}>
        <div style={{ position: 'relative', zIndex: 1 }}>
          <h1>{greeting}, {String(user?.name || '').split(' ')[0]} 👋</h1>
          <p>
            {role === 'provider' && 'Your surplus has a home — post it, track the pickup, and see the impact.'}
            {role === 'volunteer' && 'Food is waiting nearby. Claim a pickup and follow the route.'}
            {role === 'ngo' && 'Bulk rescues and feeding tasks are ready for your team.'}
            {role === 'recipient' && 'Reserve portions near you and show your code at the counter.'}
            {role === 'citizen' && 'Report a need or share surplus you know about.'}
            {role === 'admin' && 'Here is the whole platform at a glance.'}
          </p>
        </div>
        <div className="greeting-stats">
          <div className="greeting-stat">
            <strong>{num(user?.reputation ?? 0)}</strong>
            <span>Reputation</span>
          </div>
          <div className="greeting-stat">
            <strong>{kpis.kgRescued ? kg(kpis.kgRescued.value) : '—'}</strong>
            <span>Rescued this month</span>
          </div>
          <div className="greeting-stat">
            <strong>{kpis.meals ? num(kpis.meals.value) : '—'}</strong>
            <span>Meals</span>
          </div>
        </div>
      </section>

      {statsError && (
        <div className="notice notice-warn" style={{ marginBottom: 'var(--s-4)' }}>
          <Icon name="alert" size={16} />
          <div>{statsError}</div>
        </div>
      )}

      <div className="kpi-grid" style={{ marginBottom: 'var(--s-5)' }}>
        <KpiCard
          label={t('stats.posted')}
          value={kpis.foodPosted?.value}
          unit="listings"
          spark={spark.posted}
          icon="utensils"
          delta={kpis.foodPosted}
          loading={loading}
        />
        <KpiCard
          label={t('stats.collected')}
          value={kpis.collected?.value}
          unit="pickups"
          spark={spark.collected}
          icon="truck"
          tone="sky"
          delta={kpis.collected}
          loading={loading}
        />
        <KpiCard
          label={t('stats.rescueRate')}
          value={kpis.rescueRate?.value}
          unit="%"
          spark={series.map((s) => s.rescueRate)}
          icon="trending-up"
          tone="violet"
          delta={kpis.rescueRate}
          loading={loading}
          format={(v) => (v == null ? '—' : num1(v))}
        />
        <KpiCard
          label={t('stats.meals')}
          value={kpis.meals?.value}
          unit="meals"
          spark={spark.meals}
          icon="heart"
          tone="rose"
          delta={kpis.meals}
          loading={loading}
        />
        <KpiCard
          label={t('stats.co2e')}
          value={kpis.co2eAvoided?.value}
          unit="kg"
          spark={spark.co2e}
          icon="leaf"
          tone="amber"
          delta={kpis.co2eAvoided}
          loading={loading}
        />
      </div>

      <div className="grid grid-sidebar" style={{ marginBottom: 'var(--s-5)' }}>
        <div className="card">
          <div className="card-head">
            <div>
              <h2>Six-month trend</h2>
              <p className="tiny muted">Posted vs collected, in Asia/Kolkata months</p>
            </div>
            <Link to="/app/stats" className="btn btn-outline btn-sm">
              Full statistics <Icon name="arrow-right" size={13} />
            </Link>
          </div>
          <div className="card-body">
            {loading ? (
              <div className="loading-row"><Spinner /> Loading chart…</div>
            ) : series.length ? (
              <MiniBars series={series} />
            ) : (
              <EmptyState compact icon="chart" title="No history yet" description="Post your first listing to start the chart." />
            )}
          </div>
        </div>

        <div className="card">
          <div className="card-head">
            <h2>Needs attention</h2>
            <span className="badge badge-amber">{attention.length}</span>
          </div>
          <div className="card-body stack-sm">
            {loading && <ListSkeleton rows={3} />}
            {!loading && attention.length === 0 && (
              <EmptyState compact icon="check-circle" title="Nothing urgent" description="Everything on your plate is on track." />
            )}
            {!loading &&
              attention.map((a) => (
                <div className="panel" key={a.key} style={{ padding: 12 }}>
                  <div className="row" style={{ alignItems: 'flex-start', gap: 10 }}>
                    <span
                      className="kpi-icon"
                      style={
                        a.tone === 'rose'
                          ? { background: 'var(--rose-50)', color: 'var(--rose-600)', flex: 'none' }
                          : a.tone === 'amber'
                            ? { background: 'var(--amber-50)', color: 'var(--amber-600)', flex: 'none' }
                            : { flex: 'none' }
                      }
                    >
                      <Icon name={a.icon} size={14} />
                    </span>
                    <div className="grow" style={{ minWidth: 0 }}>
                      <div className="small strong clamp-2">{a.title}</div>
                      <div className="tiny muted clamp-2">{a.body}</div>
                      <Link to={a.to} className="btn btn-outline btn-sm" style={{ marginTop: 8 }}>
                        {a.cta}
                      </Link>
                    </div>
                  </div>
                </div>
              ))}
          </div>
        </div>
      </div>

      {(role === 'provider' || role === 'admin') && (
        <section style={{ marginBottom: 'var(--s-5)' }}>
          <div className="section-head">
            <div>
              <h2 className="h2">Your live listings</h2>
              <p className="small muted">Claimed pickups can be marked collected once the volunteer arrives.</p>
            </div>
            <div className="row-wrap">
              <Link to="/app/post" className="btn btn-primary btn-sm"><Icon name="plus" size={14} /> Post food</Link>
              <Link to="/app/my-listings" className="btn btn-outline btn-sm">All listings</Link>
            </div>
          </div>
          {loading && <ListSkeleton rows={3} />}
          {!loading && mine.length === 0 && (
            <div className="card">
              <EmptyState
                icon="plus"
                title="You have not posted any food yet"
                description="Post your first surplus listing — it takes about a minute and alerts volunteers within 5 km."
                action={<Link to="/app/post" className="btn btn-primary btn-sm">Post surplus food</Link>}
              />
            </div>
          )}
          {!loading && mine.length > 0 && (
            <div className="stack-sm">
              {mine.map((l) => (
                <div className="list-row" key={l.id}>
                  <img className="list-thumb" src={photoFor(l)} alt="" loading="lazy" />
                  <div className="grow" style={{ minWidth: 0 }}>
                    <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                      <Link to={`/app/food/${l.id}`} className="small strong truncate link-reset">{l.title}</Link>
                      <StatusPill status={l.status} />
                      {l.lastCall && <span className="badge badge-rose">Last call</span>}
                    </div>
                    <div className="tiny muted">
                      {num1(l.quantityKg)} kg · {l.availableServings} of {l.servings} portions left ·{' '}
                      {l.status === 'claimed'
                        ? `claimed by ${l.claimedBy?.name || 'volunteer'} · ${countdown(l.claimMinutesLeft)}`
                        : minutesLeft(l.minutesLeft)}
                    </div>
                  </div>
                  {l.permissions?.canCollect && (
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => doCollect(l)} disabled={actionId === l.id}>
                      {actionId === l.id ? <span className="spinner" /> : <Icon name="check" size={14} />} Mark collected
                    </button>
                  )}
                  {l.status === 'claimed' && l.permissions?.canTrack && (
                    <Link to={`/app/track/${l.id}`} className="btn btn-outline btn-sm">
                      <Icon name="map" size={14} /> Track
                    </Link>
                  )}
                  {l.status === 'available' && l.permissions?.canEdit && (
                    <Link to={`/app/post?edit=${l.id}`} className="btn btn-ghost btn-sm">
                      <Icon name="edit" size={14} /> Edit
                    </Link>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {(role === 'volunteer' || role === 'ngo') && activeClaims.length > 0 && (
        <section style={{ marginBottom: 'var(--s-5)' }}>
          <div className="section-head">
            <div>
              <h2 className="h2">Pickups to complete</h2>
              <p className="small muted">Follow the route, collect the food, and the provider marks it collected.</p>
            </div>
            <Link to="/app/claims" className="btn btn-outline btn-sm">All my pickups</Link>
          </div>
          <div className="grid grid-2">
            {activeClaims.map((c) => (
              <div className="card card-pad-sm" key={c.id}>
                <div className="row" style={{ alignItems: 'flex-start' }}>
                  <img className="list-thumb" src={photoFor(c)} alt="" />
                  <div className="grow" style={{ minWidth: 0 }}>
                    <div className="small strong clamp-1">{c.title}</div>
                    <div className="tiny muted clamp-1">{c.provider?.org || c.provider?.name} · {c.area}</div>
                    <div className="row" style={{ gap: 6, marginTop: 6 }}>
                      <span className="badge badge-amber"><Icon name="clock" size={10} /> {countdown(c.claimMinutesLeft)}</span>
                      <span className="badge badge-slate">{num1(c.quantityKg)} kg</span>
                    </div>
                  </div>
                </div>
                <Link to={`/app/navigate/${c.id}`} className="btn btn-primary btn-sm btn-block" style={{ marginTop: 10 }}>
                  <Icon name="nav" size={14} /> Navigate to pickup
                </Link>
              </div>
            ))}
          </div>
        </section>
      )}

      <div className="grid grid-sidebar">
        <section>
          <div className="section-head">
            <div>
              <h2 className="h2">Fresh near you</h2>
              <p className="small muted">Sorted by soonest deadline — these go fast.</p>
            </div>
            <Link to="/app/browse" className="btn btn-outline btn-sm">{t('common.viewAll')}</Link>
          </div>
          {loading && <div className="grid grid-auto"><div className="skeleton skeleton-card" /><div className="skeleton skeleton-card" /></div>}
          {!loading && nearby.length === 0 && (
            <div className="card"><EmptyState compact icon="food" title="No live food right now" description="New listings appear here the moment a kitchen posts them." /></div>
          )}
          {!loading && nearby.length > 0 && (
            <div className="grid grid-2">
              {nearby.slice(0, 4).map((l) => (
                <FoodCard
                  key={l.id}
                  listing={l}
                  action={
                    l.permissions?.canClaim ? (
                      <Link to={`/app/food/${l.id}`} className="btn btn-primary btn-sm">Claim</Link>
                    ) : l.permissions?.canReserve ? (
                      <Link to={`/app/food/${l.id}`} className="btn btn-secondary btn-sm">Reserve</Link>
                    ) : (
                      <Link to={`/app/food/${l.id}`} className="btn btn-outline btn-sm">View</Link>
                    )
                  }
                />
              ))}
            </div>
          )}
        </section>

        <aside className="stack">
          <div className="card">
            <div className="card-head">
              <h2>Top rescuers</h2>
              <Icon name="award" size={16} style={{ color: 'var(--amber-500)' }} />
            </div>
            <div className="card-body stack-sm">
              {leaderboard.length === 0 && <p className="small muted">Leaderboard will appear after the first pickups.</p>}
              {leaderboard.map((p) => (
                <div className="row" key={p.id || p.name} style={{ gap: 10 }}>
                  <span className="badge badge-slate" style={{ minWidth: 26, justifyContent: 'center' }}>{p.rank}</span>
                  <Avatar name={p.name} size="sm" tone={p.rank === 1 ? 'amber' : 'teal'} />
                  <div className="grow" style={{ minWidth: 0 }}>
                    <div className="small strong clamp-1">{p.name}</div>
                    <div className="tiny subtle">{p.organization || t(`role.${p.role}`)}</div>
                  </div>
                  <span className="small strong nowrap">{num(p.reputation)} pts</span>
                </div>
              ))}
              <Link to="/app/leaderboard" className="btn btn-ghost btn-sm btn-block">Full leaderboard</Link>
            </div>
          </div>

          {role !== 'recipient' && role !== 'citizen' && (
            <div className="card">
              <div className="card-head"><h2>Recently reported needs</h2></div>
              <div className="card-body stack-sm">
                {needs.length === 0 && <p className="small muted">No open need reports nearby.</p>}
                {needs.slice(0, 3).map((n) => (
                  <Link key={n.id} to={`/app/needs/${n.id}`} className="list-row link-reset" style={{ padding: 10 }}>
                    <span className="kpi-icon" style={{ flex: 'none' }}><Icon name={n.urgency === 'urgent' ? 'zap' : 'heart'} size={14} /></span>
                    <span className="grow" style={{ minWidth: 0 }}>
                      <span className="small strong clamp-1">{n.title}</span>
                      <span className="tiny muted">{n.peopleCount} people · {n.area || 'nearby'}</span>
                    </span>
                    <UrgencyBadge urgency={n.urgency} />
                  </Link>
                ))}
              </div>
            </div>
          )}

          {role === 'recipient' && (
            <div className="card">
              <div className="card-head"><h2>How reservations work</h2></div>
              <div className="card-body">
                <div className="steps">
                  {[
                    ['Reserve portions', 'Pick a listing and choose how many portions you need.'],
                    ['Get a 6-digit code', 'The code appears in Reservations and is also sent as a notification.'],
                    ['Show it at the counter', 'The kitchen verifies the code and hands over your food.'],
                  ].map(([title, body], i) => (
                    <div className="step" key={title}>
                      <span className="step-num">{i + 1}</span>
                      <div><h4>{title}</h4><p>{body}</p></div>
                    </div>
                  ))}
                </div>
                <Link to="/app/browse" className="btn btn-primary btn-sm btn-block" style={{ marginTop: 12 }}>Find food nearby</Link>
              </div>
            </div>
          )}

          {pendingDisposals.length > 0 && (
            <div className="card">
              <div className="card-head">
                <h2>Disposal plans</h2>
                <Link to="/app/disposal" className="btn btn-ghost btn-sm">Open</Link>
              </div>
              <div className="card-body stack-sm">
                {pendingDisposals.slice(0, 3).map((d) => (
                  <div key={d.id} className="panel" style={{ padding: 10 }}>
                    <div className="row-between" style={{ gap: 6 }}>
                      <span className="small strong clamp-1">{d.listing?.title || 'Expired food'}</span>
                      <StatusPill status={d.status} />
                    </div>
                    <div className="row-wrap" style={{ marginTop: 6, gap: 5 }}>
                      <MethodBadge method={d.method} label={d.methodLabel} />
                      <span className="tiny subtle">{kg(d.estimatedKg)}</span>
                      {d.status === 'overdue' && <span className="badge badge-rose">Overdue</span>}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}

function KpiCard({ label, value, unit, spark, icon, tone = '', delta, loading, format }) {
  const shown = loading ? null : format ? format(value) : value == null ? '—' : num(value);
  const pctChange = delta?.pct;
  const changeClass = pctChange == null ? 'flat' : pctChange > 0 ? 'up' : pctChange < 0 ? 'down' : 'flat';
  return (
    <div className="kpi">
      <div className="kpi-top">
        <span className="kpi-label">{label}</span>
        <span className={`kpi-icon ${tone}`}><Icon name={icon} size={14} /></span>
      </div>
      {loading ? (
        <div className="skeleton skeleton-text" style={{ width: '62%', height: 26 }} />
      ) : (
        <div className="kpi-value">
          {shown}
          {unit && <small>{unit}</small>}
        </div>
      )}
      <div className="kpi-foot">
        {pctChange != null && !loading ? (
          <span className={`kpi-delta ${changeClass}`}>
            <Icon name={pctChange >= 0 ? 'trending-up' : 'trending-down'} size={12} />
            {Math.abs(pctChange)}% vs last month
          </span>
        ) : (
          <span className="kpi-delta flat">{loading ? ' ' : 'No previous month'}</span>
        )}
        {spark && spark.length > 1 && <Sparkline values={spark} width={70} height={24} color={tone === 'rose' ? '#e11d48' : tone === 'amber' ? '#d97706' : '#0f766e'} />}
      </div>
    </div>
  );
}

/** Compact CSS/SVG bar chart for the dashboard (the full chart lives on /app/stats). */
function MiniBars({ series }) {
  const max = Math.max(1, ...series.map((s) => Math.max(s.foodPosted || 0, s.collected || 0)));
  return (
    <div>
      <div className="row" style={{ alignItems: 'flex-end', gap: 10, height: 150 }}>
        {series.map((s) => (
          <div key={s.month} className="grow" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, height: '100%', justifyContent: 'flex-end' }}>
            <div className="row" style={{ alignItems: 'flex-end', gap: 3, height: '100%', width: '100%', justifyContent: 'center' }}>
              <div
                title={`${s.month} posted: ${s.foodPosted}`}
                style={{
                  width: 12,
                  height: `${Math.max(2, ((s.foodPosted || 0) / max) * 100)}%`,
                  background: 'var(--brand-400)',
                  borderRadius: 3,
                  transition: 'height 400ms var(--ease)',
                }}
              />
              <div
                title={`${s.month} collected: ${s.collected}`}
                style={{
                  width: 12,
                  height: `${Math.max(2, ((s.collected || 0) / max) * 100)}%`,
                  background: 'var(--teal-700)',
                  borderRadius: 3,
                  transition: 'height 400ms var(--ease)',
                }}
              />
            </div>
            <span className="tiny subtle">{String(s.month).slice(5)}</span>
          </div>
        ))}
      </div>
      <div className="chart-legend" style={{ marginTop: 10 }}>
        <span><i style={{ background: 'var(--brand-400)' }} /> Posted</span>
        <span><i style={{ background: 'var(--teal-700)' }} /> Collected</span>
        <span className="muted" style={{ marginLeft: 'auto' }}>Rescue rate {num1(series[series.length - 1]?.rescueRate || 0)}%</span>
      </div>
    </div>
  );
}
