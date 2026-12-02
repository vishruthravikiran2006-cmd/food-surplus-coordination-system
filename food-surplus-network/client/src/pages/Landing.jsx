import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import { statsApi } from '../api/index.js';
import { compact, kg, num } from '../utils/format.js';
import { useAuth } from '../context/AuthContext.jsx';

const FEATURES = [
  { icon: 'map', title: 'Live map pickups', body: 'Claimed food becomes a full-screen OpenStreetMap route with live GPS, ETA and turn-by-turn directions.' },
  { icon: 'clock', title: 'Nobody chases anyone', body: 'A 60-second scheduler escalates, sends last calls, releases stale claims and locks food at the deadline.' },
  { icon: 'recycle', title: 'Food-recovery hierarchy', body: 'Unclaimed food goes to animal feed, biogas, compost or recycling — landfill only as a last resort.' },
  { icon: 'chart', title: 'Month-by-month proof', body: 'Rescue rate, meals, CO₂e avoided and a claim map in Asia/Kolkata months — exportable as CSV.' },
  { icon: 'chat', title: 'Annapurna assistant', body: 'An AI helper that answers from live data — nearby food, your claims, this month\'s numbers, how it all works.' },
  { icon: 'shield', title: 'Privacy by default', body: 'Need photos are blurred and stripped of metadata; phone numbers and tracking stay private to the two people involved.' },
];

const STEPS = [
  { title: 'A kitchen posts surplus', body: 'Photo, quantity, servings, preparation time and a map pin. Volunteers and NGOs within 5 km get an alert instantly.' },
  { title: 'Someone claims it', body: 'A volunteer or NGO claims the food and gets a pickup deadline, navigation and the provider\'s number.' },
  { title: 'Portions get reserved', body: 'Recipients reserve portions and show a 6-digit code at the counter — no queues, no confusion.' },
  { title: 'Unclaimed food is handled', body: 'If nobody comes, the scheduler escalates, sends a last call and then plans the most responsible disposal.' },
];

const HIERARCHY = [
  { rank: 1, title: 'Animal feed', body: 'Good-condition food, 2 kg or more — auto-creates a feeding task for volunteers.', pct: 100 },
  { rank: 2, title: 'Biogas', body: 'Spoiled wet food goes to a community digester instead of methane-emitting landfill.', pct: 78 },
  { rank: 3, title: 'Compost', body: 'Produce, bakery and cooked scraps become compost for urban gardens.', pct: 58 },
  { rank: 4, title: 'Recycle packaging', body: 'Packaged food is separated from its packaging, which is sent for recycling.', pct: 38 },
  { rank: 5, title: 'Landfill', body: 'Only when no safe recovery route exists. Always recorded with a reason.', pct: 18 },
];

const SDGS = [
  { no: 2, name: 'Zero hunger', colour: '#d3a029' },
  { no: 11, name: 'Sustainable cities', colour: '#f99d26' },
  { no: 12, name: 'Responsible consumption', colour: '#bf8b2e' },
  { no: 17, name: 'Partnerships for the goals', colour: '#19486a' },
];

export default function Landing() {
  const { isAuthenticated } = useAuth();
  const [impact, setImpact] = useState(null);
  const [impactError, setImpactError] = useState('');

  useEffect(() => {
    let alive = true;
    statsApi
      .public({ timeout: 12000 })
      .then((res) => {
        if (alive) setImpact(res);
      })
      .catch((err) => {
        if (alive) setImpactError(err.message || 'Live counters unavailable');
      });
    return () => {
      alive = false;
    };
  }, []);

  const counters = [
    { label: 'Food rescued', value: impact ? kg(impact.kgRescued) : '—' },
    { label: 'Meals shared', value: impact ? compact(impact.meals) : '—' },
    { label: 'CO₂e avoided', value: impact ? `${compact(impact.co2eAvoided)} kg` : '—' },
    { label: 'Pickups completed', value: impact ? num(impact.pickupsCompleted) : '—' },
    { label: 'Areas served', value: impact ? num(impact.areasServed) : '—' },
    { label: 'Live listings', value: impact ? num(impact.activeNow) : '—' },
  ];

  return (
    <div className="landing">
      <header className="landing-nav">
        <div className="container landing-nav-inner">
          <Link to="/" className="row link-reset" style={{ gap: 10 }}>
            <span className="brand-mark" aria-hidden="true">F</span>
            <span className="brand-text">
              <strong>Food Surplus Network</strong>
              <span>Rescue food · Feed people</span>
            </span>
          </Link>
          <nav className="links" aria-label="Sections">
            <a href="#impact">Impact</a>
            <a href="#how">How it works</a>
            <a href="#features">Features</a>
            <a href="#hierarchy">Unclaimed food</a>
            <a href="#sdg">SDGs</a>
          </nav>
          <div className="row" style={{ gap: 8, flex: 'none' }}>
            {isAuthenticated ? (
              <Link to="/app" className="btn btn-primary">Open dashboard</Link>
            ) : (
              <>
                <Link to="/login" className="btn btn-ghost">Sign in</Link>
                <Link to="/register" className="btn btn-primary">Get started</Link>
              </>
            )}
          </div>
        </div>
      </header>

      <section className="hero">
        <div className="container hero-grid">
          <div>
            <span className="badge badge-green" style={{ marginBottom: 14 }}>
              <span className="badge-dot" /> Live in Bengaluru · open to every kitchen
            </span>
            <h1>
              Good food should <span className="accent">never be thrown away</span> while someone is hungry.
            </h1>
            <p className="hero-lead">
              Food Surplus Network connects restaurants, PGs, hostels and canteens with NGOs, volunteers and
              neighbours within walking distance — with live maps, automatic follow-ups and a responsible
              plan for whatever nobody collects.
            </p>
            <div className="hero-cta">
              <Link to="/register" className="btn btn-primary btn-lg">
                Join the network <Icon name="arrow-right" size={17} />
              </Link>
              <Link to="/login" className="btn btn-outline btn-lg">
                Explore a demo account
              </Link>
            </div>
            <div className="hero-trust">
              {counters.slice(0, 3).map((c) => (
                <div key={c.label}>
                  <strong>{c.value}</strong>
                  <span>{c.label}</span>
                </div>
              ))}
            </div>
            {impactError && <p className="tiny subtle" style={{ marginTop: 10 }}>{impactError}</p>}
          </div>

          <div className="hero-art" aria-hidden="true">
            <div className="hero-art-card">
              <div className="hero-art-head">
                <span className="dots"><i /><i /><i /></span>
                <span className="tiny muted" style={{ marginLeft: 4 }}>foodsurplus · live pickups</span>
                <span className="badge badge-green" style={{ marginLeft: 'auto' }}>3 nearby</span>
              </div>
              <div className="hero-art-body">
                <div className="list-row" style={{ padding: 10 }}>
                  <img className="list-thumb" src="/images/food/cooked.jpg" alt="" />
                  <div className="grow" style={{ minWidth: 0 }}>
                    <div className="small strong truncate">Veg thali · 32 servings</div>
                    <div className="tiny muted">Spice Garden, Indiranagar · 1.2 km</div>
                    <div className="meter meter-green" style={{ marginTop: 6 }}><span style={{ width: '72%' }} /></div>
                  </div>
                  <span className="badge badge-green">Available</span>
                </div>
                <div className="list-row" style={{ padding: 10 }}>
                  <img className="list-thumb" src="/images/food/bakery.jpg" alt="" />
                  <div className="grow" style={{ minWidth: 0 }}>
                    <div className="small strong truncate">Fresh bread & buns · 18 servings</div>
                    <div className="tiny muted">Anand Bakery, HSR Layout · 2.4 km</div>
                    <div className="meter meter-amber" style={{ marginTop: 6 }}><span style={{ width: '34%' }} /></div>
                  </div>
                  <span className="badge badge-amber">Claimed</span>
                </div>
                <div className="panel" style={{ background: '#fff', padding: 10 }}>
                  <div className="row" style={{ gap: 8 }}>
                    <span className="kpi-icon" style={{ width: 26, height: 26 }}><Icon name="nav" size={14} /></span>
                    <div className="grow">
                      <div className="tiny strong">Volunteer en route · ETA 9 min</div>
                      <div className="tiny muted">Live GPS · 1.7 km to go</div>
                    </div>
                    <Icon name="chevron-right" size={15} style={{ color: 'var(--slate-400)' }} />
                  </div>
                </div>
              </div>
            </div>
            <div className="hero-live">
              <i /> 42 pickups in the last 24 h
            </div>
            <div className="hero-float">
              <Icon name="recycle" size={16} style={{ color: 'var(--teal-700)' }} />
              <span><b>0 kg</b> to landfill this week</span>
            </div>
          </div>
        </div>
      </section>

      <section className="section section-soft" id="impact">
        <div className="container">
          <div className="section-headline">
            <h2>Live impact, straight from the database</h2>
            <p>Every number below is computed from real listings, claims and disposals — no hard-coded demo figures.</p>
          </div>
          <div className="impact-strip">
            {counters.map((c) => (
              <div className="impact-stat" key={c.label}>
                <strong>{c.value}</strong>
                <span>{c.label}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="section" id="how">
        <div className="container">
          <div className="section-headline">
            <h2>How a rescue happens</h2>
            <p>Four steps, one afternoon, and a meal that would otherwise have been wasted.</p>
          </div>
          <div className="how-grid">
            {STEPS.map((s, i) => (
              <div className="how-card" key={s.title}>
                <div className="num">{i + 1}</div>
                <h3>{s.title}</h3>
                <p>{s.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="section section-soft" id="features">
        <div className="container">
          <div className="section-headline">
            <h2>Built for the messy reality of surplus food</h2>
            <p>Not a form with a map on top — the whole loop from posting to disposal is automated and auditable.</p>
          </div>
          <div className="feature-grid">
            {FEATURES.map((f) => (
              <article className="feature-card" key={f.title}>
                <span className="feature-icon"><Icon name={f.icon} size={19} /></span>
                <h3>{f.title}</h3>
                <p>{f.body}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="section" id="hierarchy">
        <div className="container grid-sidebar">
          <div>
            <span className="eyebrow">Responsible by default</span>
            <h2 className="h2" style={{ marginTop: 6 }}>When nobody claims the food</h2>
            <p className="muted" style={{ marginTop: 10, maxWidth: '62ch' }}>
              Expired food can never be reserved or claimed — the server locks it the moment the safe-to-eat
              window closes. Instead of a dead end, the platform plans a disposal that follows the food-recovery
              hierarchy and shows the provider exactly what to do.
            </p>
            <div className="hierarchy" style={{ marginTop: 'var(--s-5)' }}>
              {HIERARCHY.map((h) => (
                <div className={`hierarchy-row ${h.rank === 1 ? 'best' : ''}`} key={h.rank}>
                  <span className="hierarchy-rank">{h.rank}</span>
                  <div className="grow">
                    <h4>{h.title}</h4>
                    <p>{h.body}</p>
                  </div>
                  <span className="hierarchy-bar" aria-hidden="true"><span style={{ width: `${h.pct}%` }} /></span>
                </div>
              ))}
            </div>
          </div>
          <aside className="card card-pad stack" style={{ alignSelf: 'start' }}>
            <div className="row" style={{ gap: 10 }}>
              <span className="feature-icon" style={{ margin: 0 }}><Icon name="clock" size={18} /></span>
              <div>
                <h3 className="h3">The 60-second scheduler</h3>
                <p className="tiny muted">Runs entirely on the server. No manual steps.</p>
              </div>
            </div>
            <div className="steps">
              {[
                ['Halfway through the safe window', 'Alert radius widens to 20 km and every NGO and volunteer is notified.'],
                ['60 minutes before expiry', '"Last call" goes out to everyone nearby.'],
                ['Claim not collected in 90 min', 'The claim is released, food becomes available again and both sides are told.'],
                ['At the deadline', 'Listing is locked as expired and a disposal plan is created instantly.'],
                ['Disposal overdue', 'Provider gets a reminder, the plan turns "overdue" and admins are alerted.'],
              ].map(([title, body], i) => (
                <div className="step" key={title}>
                  <span className="step-num">{i + 1}</span>
                  <div>
                    <h4>{title}</h4>
                    <p>{body}</p>
                  </div>
                </div>
              ))}
            </div>
          </aside>
        </div>
      </section>

      <section className="section section-soft" id="sdg">
        <div className="container">
          <div className="section-headline">
            <h2>Aligned with the UN Sustainable Development Goals</h2>
            <p>Four goals, one platform — measured every month.</p>
          </div>
          <div className="sdg-row">
            {SDGS.map((s) => (
              <div className="sdg-badge" key={s.no}>
                <span className="sdg-no" style={{ background: s.colour }}>{s.no}</span>
                <div>
                  <strong>{s.name}</strong>
                  <span>SDG {s.no}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="section">
        <div className="container">
          <div className="cta-band">
            <div>
              <h2>One extra tray today is someone's dinner tonight.</h2>
              <p>Post your first surplus listing in under two minutes — or join as a volunteer and start collecting.</p>
            </div>
            <div className="row-wrap" style={{ position: 'relative', zIndex: 1 }}>
              <Link to="/register" className="btn btn-white btn-lg">
                Create a free account <Icon name="arrow-right" size={17} />
              </Link>
              <Link to="/login" className="btn btn-lg" style={{ background: 'rgba(255,255,255,0.14)', borderColor: 'rgba(255,255,255,0.3)', color: '#fff' }}>
                Try a demo login
              </Link>
            </div>
          </div>
        </div>
      </section>

      <footer className="landing-footer">
        <div className="container">
          <div className="footer-grid">
            <div>
              <div className="row" style={{ gap: 10 }}>
                <span className="brand-mark" aria-hidden="true">F</span>
                <strong style={{ color: '#fff', fontFamily: 'var(--font-display)' }}>Food Surplus Network</strong>
              </div>
              <p className="small" style={{ marginTop: 12, maxWidth: '38ch', color: 'var(--slate-400)' }}>
                A hyperlocal food-rescue platform for India. Built with React, Express and MongoDB.
                Maps © OpenStreetMap contributors.
              </p>
            </div>
            <div>
              <h4>Platform</h4>
              <ul>
                <li><Link to="/login">Sign in</Link></li>
                <li><Link to="/register">Create an account</Link></li>
                <li><a href="#features">Features</a></li>
                <li><a href="#hierarchy">Unclaimed food</a></li>
              </ul>
            </div>
            <div>
              <h4>For partners</h4>
              <ul>
                <li><a href="#how">Restaurants & PGs</a></li>
                <li><a href="#how">NGOs & volunteers</a></li>
                <li><a href="#sdg">SDG alignment</a></li>
                <li><Link to="/register">Hostels & canteens</Link></li>
              </ul>
            </div>
            <div>
              <h4>Transparency</h4>
              <ul>
                <li><a href="#impact">Live impact</a></li>
                <li><a href="#hierarchy">Disposal hierarchy</a></li>
                <li><span className="tiny">OpenStreetMap + OSRM routing</span></li>
                <li><span className="tiny">Data: Bengaluru, India</span></li>
              </ul>
            </div>
          </div>
          <div className="footer-bottom">
            <span>© {new Date().getFullYear()} Food Surplus Network · A student project that runs like production software.</span>
            <span>Map data © OpenStreetMap contributors · OSRM · Nominatim</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
