import { useMemo, useState } from 'react';
import { monthShort, num, num1 } from '../utils/format.js';

/* ---------------------------------------------------------------- helpers */
const PALETTE = ['#0f766e', '#14b8a6', '#f59e0b', '#2563eb', '#8b5cf6', '#e11d48', '#65a30d', '#0891b2'];

function niceMax(value) {
  const v = Math.max(1, Number(value) || 0);
  const pow = 10 ** Math.floor(Math.log10(v));
  const scaled = v / pow;
  const step = scaled <= 1 ? 1 : scaled <= 2 ? 2 : scaled <= 5 ? 5 : 10;
  return step * pow;
}

/* ------------------------------------------------------ grouped bar chart */
export function GroupedBarChart({ data, series, height = 260, onSelect, selected }) {
  const [hover, setHover] = useState(null);
  const width = 760;
  const pad = { top: 16, right: 12, bottom: 34, left: 44 };
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;
  const max = useMemo(
    () => niceMax(Math.max(1, ...data.flatMap((d) => series.map((s) => Number(d[s.key]) || 0)))),
    [data, series],
  );
  const groupW = innerW / Math.max(1, data.length);
  const barGap = 3;
  const barW = Math.max(4, (groupW * 0.66 - barGap * (series.length - 1)) / series.length);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => Math.round(max * t));

  return (
    <div className="chart-wrap">
      <svg viewBox={`0 0 ${width} ${height}`} className="chart-svg" role="img" aria-label="Monthly comparison chart">
        {ticks.map((t) => {
          const y = pad.top + innerH - (t / max) * innerH;
          return (
            <g key={t}>
              <line x1={pad.left} x2={width - pad.right} y1={y} y2={y} stroke="#e2e8f0" strokeWidth="1" />
              <text x={pad.left - 8} y={y + 4} textAnchor="end" fontSize="10" fill="#94a3b8">
                {num(t)}
              </text>
            </g>
          );
        })}
        {data.map((d, gi) => {
          const gx = pad.left + gi * groupW + groupW * 0.17;
          return (
            <g key={d.month}>
              {onSelect && (
                <rect
                  x={pad.left + gi * groupW}
                  y={pad.top}
                  width={groupW}
                  height={innerH}
                  fill={selected === d.month ? 'rgba(15,118,110,0.06)' : 'transparent'}
                  style={{ cursor: 'pointer' }}
                  onClick={() => onSelect(d.month)}
                />
              )}
              {series.map((s, si) => {
                const v = Number(d[s.key]) || 0;
                const h = Math.max(v > 0 ? 2 : 0, (v / max) * innerH);
                const x = gx + si * (barW + barGap);
                const y = pad.top + innerH - h;
                return (
                  <rect
                    key={s.key}
                    x={x}
                    y={y}
                    width={barW}
                    height={h}
                    rx="2.5"
                    fill={s.color}
                    className="chart-hoverable"
                    style={{ cursor: onSelect ? 'pointer' : 'default', transition: 'opacity 120ms' }}
                    onMouseEnter={() => setHover({ month: d.month, key: s.key, label: s.label, value: v, x: x + barW / 2, y })}
                    onMouseLeave={() => setHover(null)}
                    onClick={() => onSelect?.(d.month)}
                  >
                    <title>{`${monthShort(d.month)} · ${s.label}: ${num(v)}`}</title>
                  </rect>
                );
              })}
              <text
                x={pad.left + gi * groupW + groupW / 2}
                y={height - 12}
                textAnchor="middle"
                fontSize="10.5"
                fill={selected === d.month ? '#0f766e' : '#64748b'}
                fontWeight={selected === d.month ? 700 : 500}
              >
                {monthShort(d.month)}
              </text>
            </g>
          );
        })}
        <line x1={pad.left} x2={width - pad.right} y1={pad.top + innerH} y2={pad.top + innerH} stroke="#cbd5e1" />
        {hover && (
          <text x={hover.x} y={Math.max(12, hover.y - 6)} textAnchor="middle" fontSize="10" fill="#0f172a" fontWeight="700">
            {num(hover.value)}
          </text>
        )}
      </svg>
      <div className="chart-legend" style={{ marginTop: 6 }}>
        {series.map((s) => (
          <span key={s.key}>
            <i style={{ background: s.color }} /> {s.label}
          </span>
        ))}
      </div>
    </div>
  );
}

/* --------------------------------------------------------- line + area */
export function LineChart({ points, keys, height = 220, xKey = 'day', labelEvery = 5 }) {
  const width = 760;
  const pad = { top: 14, right: 12, bottom: 26, left: 40 };
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;
  const max = niceMax(Math.max(1, ...points.flatMap((p) => keys.map((k) => Number(p[k.key]) || 0))));
  const stepX = innerW / Math.max(1, points.length - 1);

  const buildPath = (k) =>
    points
      .map((p, i) => {
        const x = pad.left + i * stepX;
        const y = pad.top + innerH - ((Number(p[k.key]) || 0) / max) * innerH;
        return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');

  const buildArea = (k) =>
    `${buildPath(k)} L${(pad.left + (points.length - 1) * stepX).toFixed(1)},${pad.top + innerH} L${pad.left},${pad.top + innerH} Z`;

  return (
    <div className="chart-wrap">
      <svg viewBox={`0 0 ${width} ${height}`} className="chart-svg" role="img" aria-label="Daily activity line chart">
        <defs>
          {keys.map((k) => (
            <linearGradient key={k.key} id={`grad-${k.key}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={k.color} stopOpacity="0.28" />
              <stop offset="100%" stopColor={k.color} stopOpacity="0.02" />
            </linearGradient>
          ))}
        </defs>
        {[0, 0.5, 1].map((t) => {
          const y = pad.top + innerH - t * innerH;
          return (
            <g key={t}>
              <line x1={pad.left} x2={width - pad.right} y1={y} y2={y} stroke="#e2e8f0" />
              <text x={pad.left - 8} y={y + 4} textAnchor="end" fontSize="10" fill="#94a3b8">{num(Math.round(max * t))}</text>
            </g>
          );
        })}
        {keys.map((k) => (
          <g key={k.key}>
            <path d={buildArea(k.key)} fill={`url(#grad-${k.key})`} />
            <path d={buildPath(k.key)} fill="none" stroke={k.color} strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" />
          </g>
        ))}
        {points.map((p, i) => {
          const day = Number(String(p[xKey]).slice(-2));
          if (i % labelEvery !== 0 && i !== points.length - 1) return null;
          return (
            <text key={p[xKey]} x={pad.left + i * stepX} y={height - 8} textAnchor="middle" fontSize="10" fill="#94a3b8">
              {day}
            </text>
          );
        })}
        {points.map((p, i) => (
          <g key={`hit-${p[xKey]}`}>
            <rect
              x={pad.left + i * stepX - stepX / 2}
              y={pad.top}
              width={stepX}
              height={innerH}
              fill="transparent"
            >
              <title>{`Day ${Number(String(p[xKey]).slice(-2))}: ${keys.map((k) => `${k.label} ${num(p[k.key])}`).join(', ')}`}</title>
            </rect>
          </g>
        ))}
      </svg>
      <div className="chart-legend" style={{ marginTop: 6 }}>
        {keys.map((k) => (
          <span key={k.key}><i style={{ background: k.color }} /> {k.label}</span>
        ))}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ donut */
export function DonutChart({ slices, height = 190, unit = 'kg', centerLabel }) {
  const total = slices.reduce((s, x) => s + (Number(x.value) || 0), 0);
  const size = height;
  const r = size / 2 - 12;
  const cx = size / 2;
  const cy = size / 2;
  const stroke = 22;
  let acc = 0;

  const arcs = slices
    .filter((s) => Number(s.value) > 0)
    .map((s, i) => {
      const fraction = total > 0 ? Number(s.value) / total : 0;
      const dash = fraction * 2 * Math.PI * r;
      const arc = {
        ...s,
        color: s.color || PALETTE[i % PALETTE.length],
        dash,
        offset: acc,
        pct: Math.round(fraction * 100),
      };
      acc += dash;
      return arc;
    });

  if (!total) {
    return (
      <div className="donut-wrap">
        <div style={{ width: size, height: size, display: 'grid', placeItems: 'center' }}>
          <div className="tiny subtle">No data</div>
        </div>
      </div>
    );
  }

  return (
    <div className="donut-wrap">
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label="Distribution chart">
        <g transform={`rotate(-90 ${cx} ${cy})`}>
          {arcs.map((a) => (
            <circle
              key={a.label}
              cx={cx}
              cy={cy}
              r={r}
              fill="none"
              stroke={a.color}
              strokeWidth={stroke}
              strokeDasharray={`${a.dash} ${2 * Math.PI * r - a.dash}`}
              strokeDashoffset={-a.offset}
              strokeLinecap="butt"
            >
              <title>{`${a.label}: ${num1(a.value)} ${unit} (${a.pct}%)`}</title>
            </circle>
          ))}
        </g>
        <text x={cx} y={cy - 2} textAnchor="middle" fontSize="17" fontWeight="700" fill="#16212e">
          {centerLabel || num1(total)}
        </text>
        <text x={cx} y={cy + 15} textAnchor="middle" fontSize="10" fill="#8595a5">
          {unit}
        </text>
      </svg>
      <div className="donut-legend">
        {arcs.map((a) => (
          <div key={a.label}>
            <span className="k"><i style={{ background: a.color }} />{a.label}</span>
            <span className="strong">{num1(a.value)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/* -------------------------------------------------------- rank bar list */
export function RankBars({ rows, valueLabel = '', tone = '', max, emptyLabel = 'No data for this month' }) {
  if (!rows || !rows.length) return <div className="empty" style={{ padding: 'var(--s-5)' }}><p className="small muted">{emptyLabel}</p></div>;
  const top = max || Math.max(1, ...rows.map((r) => Number(r.value) || 0));
  return (
    <div>
      {rows.map((r, i) => (
        <div className="rank-row" key={`${r.label}-${i}`}>
          <div className="rank-head">
            <b className="clamp-1">{r.label}</b>
            <span className="muted nowrap">
              {r.display || num1(r.value)} {valueLabel}
            </span>
          </div>
          <div className={`rank-bar ${tone}`}>
            <span style={{ width: `${Math.max(2, ((Number(r.value) || 0) / top) * 100)}%` }} />
          </div>
        </div>
      ))}
    </div>
  );
}

/* ----------------------------------------------------------- sparkline */
export function Sparkline({ values, width = 92, height = 26, color = '#0f766e', filled = true }) {
  const data = (values || []).map((v) => Number(v) || 0);
  if (data.length < 2) return <svg width={width} height={height} aria-hidden="true" />;
  const max = Math.max(1, ...data);
  const min = Math.min(...data, 0);
  const span = max - min || 1;
  const stepX = width / (data.length - 1);
  const pts = data.map((v, i) => [i * stepX, height - 2 - ((v - min) / span) * (height - 4)]);
  const line = pts.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const area = `${line} L${width},${height} L0,${height} Z`;
  return (
    <svg width={width} height={height} aria-hidden="true" className="sparkline" style={{ overflow: 'visible' }}>
      {filled && <path d={area} fill={color} opacity="0.1" />}
      <path d={line} fill="none" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={pts[pts.length - 1][0]} cy={pts[pts.length - 1][1]} r="2.2" fill={color} />
    </svg>
  );
}

export { PALETTE };
