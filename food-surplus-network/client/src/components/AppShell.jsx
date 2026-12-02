import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import Icon from './Icon.jsx';
import ChatWidget from './ChatWidget.jsx';
import { RoleBadge, Avatar } from './Badges.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useI18n, LANGUAGES } from '../i18n/index.jsx';
import { useNotifications } from '../context/NotificationsContext.jsx';
import { timeAgo } from '../utils/format.js';

/**
 * App shell: grouped sidebar, top bar (language, bell, user menu) and a mobile
 * drawer. Navigation is filtered by role, but the server is always the real
 * gatekeeper for permissions.
 */
const NAV = [
  {
    group: 'nav.group.main',
    items: [
      { to: '/app', label: 'nav.dashboard', icon: 'layout', end: true, roles: '*' },
      { to: '/app/browse', label: 'nav.browse', icon: 'food', roles: '*' },
      { to: '/app/map', label: 'nav.map', icon: 'map', roles: '*' },
    ],
  },
  {
    group: 'nav.group.food',
    items: [
      { to: '/app/post', label: 'nav.post', icon: 'plus', roles: ['provider', 'admin'] },
      { to: '/app/my-listings', label: 'nav.myListings', icon: 'utensils', roles: ['provider', 'admin'] },
      { to: '/app/reservations', label: 'nav.reservations', icon: 'gift', roles: ['recipient', 'provider', 'admin'] },
      { to: '/app/verify', label: 'nav.verifyCode', icon: 'key', roles: ['provider', 'admin'] },
      { to: '/app/claims', label: 'nav.claims', icon: 'truck', roles: ['volunteer', 'ngo', 'admin'] },
      { to: '/app/needs', label: 'nav.needs', icon: 'heart', roles: ['volunteer', 'ngo', 'admin'] },
      { to: '/app/report-need', label: 'nav.reportNeed', icon: 'camera', roles: ['citizen', 'volunteer', 'ngo', 'admin'] },
      { to: '/app/my-needs', label: 'nav.myNeeds', icon: 'flag', roles: ['citizen', 'volunteer', 'ngo', 'recipient'] },
    ],
  },
  {
    group: 'nav.group.community',
    items: [
      { to: '/app/stats', label: 'nav.stats', icon: 'chart', roles: '*' },
      { to: '/app/community', label: 'nav.community', icon: 'paw', roles: '*' },
      { to: '/app/leaderboard', label: 'nav.leaderboard', icon: 'award', roles: '*' },
    ],
  },
  {
    group: 'nav.group.operations',
    items: [
      { to: '/app/disposal', label: 'nav.disposal', icon: 'recycle', roles: ['provider', 'volunteer', 'ngo', 'admin'] },
      { to: '/app/admin', label: 'nav.admin', icon: 'shield', roles: ['admin'], end: true },
      { to: '/app/admin/users', label: 'nav.users', icon: 'users', roles: ['admin'] },
    ],
  },
  {
    group: 'nav.group.account',
    items: [
      { to: '/app/notifications', label: 'nav.notifications', icon: 'bell', roles: '*' },
      { to: '/app/profile', label: 'nav.profile', icon: 'user', roles: '*' },
    ],
  },
];

const TITLES = {
  '/app': 'nav.dashboard',
  '/app/browse': 'nav.browse',
  '/app/map': 'nav.map',
  '/app/post': 'nav.post',
  '/app/my-listings': 'nav.myListings',
  '/app/reservations': 'nav.reservations',
  '/app/verify': 'nav.verifyCode',
  '/app/claims': 'nav.claims',
  '/app/needs': 'nav.needs',
  '/app/report-need': 'nav.reportNeed',
  '/app/my-needs': 'nav.myNeeds',
  '/app/stats': 'nav.stats',
  '/app/community': 'nav.community',
  '/app/leaderboard': 'nav.leaderboard',
  '/app/disposal': 'nav.disposal',
  '/app/admin': 'nav.admin',
  '/app/admin/users': 'nav.users',
  '/app/notifications': 'nav.notifications',
  '/app/profile': 'nav.profile',
};

export default function AppShell({ children }) {
  const { user, logout } = useAuth();
  const { t, lang, setLang } = useI18n();
  const { unread, items, load, markRead, markAllRead, loading } = useNotifications();
  const [drawer, setDrawer] = useState(false);
  const [bellOpen, setBellOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const bellRef = useRef(null);
  const menuRef = useRef(null);

  // Close the drawer/menus on navigation.
  useEffect(() => {
    setDrawer(false);
    setBellOpen(false);
    setMenuOpen(false);
  }, [location.pathname]);

  // Click-away + Escape handling for the dropdowns.
  useEffect(() => {
    if (!bellOpen && !menuOpen) return undefined;
    const onClick = (e) => {
      if (bellOpen && bellRef.current && !bellRef.current.contains(e.target)) setBellOpen(false);
      if (menuOpen && menuRef.current && !menuRef.current.contains(e.target)) setMenuOpen(false);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') {
        setBellOpen(false);
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [bellOpen, menuOpen]);

  const groups = useMemo(
    () =>
      NAV.map((group) => ({
        ...group,
        items: group.items.filter((item) => item.roles === '*' || (user && item.roles.includes(user.role))),
      })).filter((g) => g.items.length > 0),
    [user],
  );

  const titleKey = useMemo(() => {
    if (location.pathname.startsWith('/app/food/')) return 'nav.browse';
    if (location.pathname.startsWith('/app/navigate/')) return 'nav.navigate';
    if (location.pathname.startsWith('/app/track/')) return 'nav.trackPickup';
    if (location.pathname.startsWith('/app/needs/')) return 'nav.needs';
    if (location.pathname.startsWith('/app/post')) return 'nav.post';
    return TITLES[location.pathname] || 'nav.dashboard';
  }, [location.pathname]);

  const openBell = () => {
    setBellOpen((v) => !v);
    if (!bellOpen) load();
  };

  const doLogout = () => {
    logout();
    navigate('/', { replace: true });
  };

  return (
    <div className="shell">
      <a className="skip-link" href="#main-content">
        Skip to main content
      </a>

      {drawer && <div className="drawer-backdrop" onClick={() => setDrawer(false)} role="presentation" />}

      <aside className={`sidebar ${drawer ? 'open' : ''}`} aria-label="Main navigation">
        <div className="sidebar-brand">
          <Link to="/app" className="row link-reset" style={{ gap: 10 }}>
            <span className="brand-mark" aria-hidden="true">F</span>
            <span className="brand-text">
              <strong>{t('brand.name')}</strong>
              <span>{t('brand.tagline')}</span>
            </span>
          </Link>
          <button
            type="button"
            className="icon-btn sidebar-close"
            style={{ marginLeft: 'auto' }}
            onClick={() => setDrawer(false)}
            aria-label="Close navigation"
          >
            <Icon name="x" size={18} />
          </button>
        </div>

        <nav className="sidebar-nav">
          {groups.map((group) => (
            <div className="nav-group" key={group.group}>
              <div className="nav-group-label">{t(group.group)}</div>
              {group.items.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
                >
                  <Icon name={item.icon} size={17} />
                  <span className="grow truncate">{t(item.label)}</span>
                  {item.to === '/app/notifications' && unread > 0 && (
                    <span className="nav-count">{unread > 99 ? '99+' : unread}</span>
                  )}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>

        <div className="sidebar-foot">
          <div className="panel" style={{ padding: 10, marginBottom: 8, background: 'var(--brand-50)', borderColor: 'var(--brand-100)' }}>
            <div className="row" style={{ gap: 8 }}>
              <span className="kpi-icon" style={{ width: 26, height: 26 }}>
                <Icon name="sparkles" size={14} />
              </span>
              <div style={{ minWidth: 0 }}>
                <div className="small strong">Need help?</div>
                <div className="tiny subtle">Tap the chat button — Annapurna answers from live data.</div>
              </div>
            </div>
          </div>
          <button type="button" className="sidebar-user" onClick={() => navigate('/app/profile')}>
            <Avatar name={user?.name} size="sm" tone="teal" />
            <span className="who grow">
              <strong className="truncate">{user?.name}</strong>
              <span>{t(`role.${user?.role}`)} · {user?.reputation ?? 0} pts</span>
            </span>
            <Icon name="chevron-right" size={14} style={{ color: 'var(--slate-400)' }} />
          </button>
        </div>
      </aside>

      <div className="main">
        <header className="topbar">
          <button
            type="button"
            className="icon-btn menu-btn"
            onClick={() => setDrawer(true)}
            aria-label="Open navigation menu"
            aria-expanded={drawer}
          >
            <Icon name="menu" size={20} />
          </button>
          <h1 className="truncate">{t(titleKey)}</h1>

          <div className="topbar-actions">
            <label className="sr-only" htmlFor="lang-select">Language</label>
            <select
              id="lang-select"
              className="select lang-select"
              value={lang}
              onChange={(e) => setLang(e.target.value)}
              aria-label="Choose language"
            >
              {LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>{l.label}</option>
              ))}
            </select>

            <div className="dropdown-wrap" ref={bellRef}>
              <button
                type="button"
                className="icon-btn"
                onClick={openBell}
                aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`}
                aria-expanded={bellOpen}
                aria-haspopup="true"
              >
                <Icon name="bell" size={19} />
                {unread > 0 && <span className="dot">{unread > 9 ? '9+' : unread}</span>}
              </button>
              {bellOpen && (
                <div className="dropdown" role="menu">
                  <div className="dropdown-head">
                    <strong className="small">Notifications</strong>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={markAllRead} disabled={!unread}>
                      Mark all read
                    </button>
                  </div>
                  <div className="dropdown-list">
                    {loading && <div className="loading-row" style={{ padding: 16 }}><span className="spinner" /><span className="small">Loading…</span></div>}
                    {!loading && items.length === 0 && (
                      <div className="empty" style={{ padding: 'var(--s-5)' }}>
                        <div className="empty-icon" style={{ width: 40, height: 40 }}><Icon name="bell" size={18} /></div>
                        <p className="small">You are all caught up.</p>
                      </div>
                    )}
                    {!loading &&
                      items.slice(0, 12).map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          className={`notif ${n.read ? '' : 'unread'}`}
                          onClick={() => {
                            markRead(n.id);
                            setBellOpen(false);
                            if (n.link) navigate(n.link);
                          }}
                        >
                          <span className="notif-icon">
                            <Icon
                              name={
                                n.type?.includes('need')
                                  ? 'heart'
                                  : n.type?.includes('disposal')
                                    ? 'recycle'
                                    : n.type?.includes('collected')
                                      ? 'check-circle'
                                      : n.type?.includes('reservation')
                                        ? 'gift'
                                        : 'bell'
                              }
                              size={14}
                            />
                          </span>
                          <span className="grow" style={{ minWidth: 0 }}>
                            <strong className="clamp-1">{n.title}</strong>
                            <p className="clamp-2">{n.message}</p>
                            <time>{timeAgo(n.createdAt)}</time>
                          </span>
                        </button>
                      ))}
                  </div>
                  <div className="card-foot" style={{ padding: 8 }}>
                    <Link to="/app/notifications" className="btn btn-ghost btn-sm btn-block">
                      View all notifications
                    </Link>
                  </div>
                </div>
              )}
            </div>

            <div className="dropdown-wrap" ref={menuRef}>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setMenuOpen((v) => !v)}
                aria-label="Account menu"
                aria-expanded={menuOpen}
                aria-haspopup="true"
                style={{ width: 'auto', gap: 8, padding: '0 6px' }}
              >
                <Avatar name={user?.name} size="sm" tone="teal" />
                <Icon name="chevron-down" size={14} />
              </button>
              {menuOpen && (
                <div className="dropdown" style={{ width: 240 }} role="menu">
                  <div style={{ padding: '12px 14px', borderBottom: '1px solid var(--border)' }}>
                    <div className="strong small truncate">{user?.name}</div>
                    <div className="tiny subtle truncate">{user?.email}</div>
                    <div style={{ marginTop: 6 }}><RoleBadge role={user?.role} /></div>
                  </div>
                  <Link to="/app/profile" className="notif" role="menuitem">
                    <span className="notif-icon"><Icon name="user" size={14} /></span>
                    <span className="grow"><strong style={{ fontWeight: 600 }}>{t('nav.profile')}</strong></span>
                  </Link>
                  <button type="button" className="notif" onClick={doLogout} role="menuitem" style={{ borderBottom: 0 }}>
                    <span className="notif-icon" style={{ background: 'var(--rose-50)', color: 'var(--rose-600)' }}>
                      <Icon name="logout" size={14} />
                    </span>
                    <span className="grow"><strong style={{ fontWeight: 600 }}>{t('nav.signout')}</strong></span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        <main id="main-content" className="grow">
          {children}
        </main>
      </div>

      <ChatWidget />
    </div>
  );
}
