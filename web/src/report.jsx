import { useEffect, useState } from 'preact/hooks';
import { get } from './api.js';
import { TL, shortDate } from './format.js';
import { Back, Check, Chevron, Clock } from './icons.jsx';

export function Report({ data, fetchedAt }) {
  const [week, setWeek] = useState(0);
  const [r, setR] = useState(null);
  const [error, setError] = useState('');
  const [hover, setHover] = useState(null);

  useEffect(() => {
    let alive = true;
    get(`/report?week=${week}`)
      .then((x) => alive && (setR(x), setError('')))
      .catch((e) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, [week, fetchedAt]);

  const title = week === 0 ? 'Bu hafta' : week === 1 ? 'Geçen hafta' : `${week} hafta önce`;
  return (
    <div class="screen with-nav">
      <div class="topbar">
        <button class="icon-btn" aria-label="Önceki hafta" disabled={!r?.hasEarlier} style={{ opacity: r?.hasEarlier ? 1 : 0.35 }} onClick={() => setWeek((w) => w + 1)}><Back /></button>
        <div class="grow" style={{ textAlign: 'center' }}>
          <h1 class="h1">{title}</h1>
          {r && <div class="small">{shortDate(r.from)} – {shortDate(r.to)}</div>}
        </div>
        <button class="icon-btn" aria-label="Sonraki hafta" disabled={week === 0} style={{ opacity: week === 0 ? 0.35 : 1 }} onClick={() => setWeek((w) => Math.max(0, w - 1))}><Chevron /></button>
      </div>
      {error && <p class="error">{error}</p>}
      {!r ? <p class="sub" style={{ textAlign: 'center' }}>Yükleniyor…</p> : <ReportBody r={r} childName={data.childName} hover={hover} setHover={setHover} />}
    </div>
  );
}

function trend(count, last) {
  if (count === last) return { text: 'geçen haftayla aynı', cls: '' };
  const diff = count - last;
  return diff < 0 ? { text: `geçen haftadan ${-diff} az`, cls: 'plus' } : { text: `geçen haftadan ${diff} fazla`, cls: 'minus' };
}

function ReportBody({ r, childName, hover, setHover }) {
  const max = Math.max(1, ...r.days.map((d) => d.count));
  const t = r.hasEarlier ? trend(r.count, r.lastWeek) : { text: 'ilk hafta', cls: '' };
  const wordMax = Math.max(1, ...r.words.map((w) => w.count));
  const bucketMax = Math.max(1, ...r.buckets.map((b) => b.count));
  const cleanDays = r.days.filter((d) => d.status === 'clean').length;

  return (
    <>
      <div class="grid2">
        <div class="stat">
          <span class="small">Argo</span>
          <span class="v">{r.count}</span>
          <span class={`tiny ${t.cls}`}>{t.text}</span>
        </div>
        <div class="stat">
          <span class="small">Kendini yakaladı</span>
          <span class="v">{r.selfCount}</span>
          <span class="tiny">{r.count ? `argoların %${Math.round((r.selfCount * 100) / r.count)}'i` : '—'}</span>
        </div>
        <div class="stat">
          <span class="small">Kesinti</span>
          <span class="v minus">{TL(r.penalties)}</span>
        </div>
        <div class="stat">
          <span class="small">Kazanç</span>
          <span class="v plus">{TL(r.earnings)}</span>
        </div>
      </div>

      {r.count === 0 && cleanDays > 0 && (
        <div class="notice green"><Check size={20} /><span>Bu hafta hiç argo yok. {childName}'i tebrik etmeyi unutmayın!</span></div>
      )}

      <div class="card">
        <div class="h3">Günlere göre argo</div>
        <div class="chart" role="img" aria-label={r.days.map((d) => `${d.label}: ${d.status === 'future' ? 'gelecek' : d.count}`).join(', ')}>
          {r.days.map((d, i) => (
            <button
              class="col"
              aria-label={`${d.label}: ${d.count} argo`}
              onMouseEnter={() => setHover(i)}
              onMouseLeave={() => setHover(null)}
              onFocus={() => setHover(i)}
              onBlur={() => setHover(null)}
              onClick={() => setHover(hover === i ? null : i)}
            >
              {hover === i && d.status !== 'future' && (
                <span class="tip" style={{ bottom: `calc(${(d.count / max) * 100}% + 8px)` }}>
                  {d.label} · {d.count ? `${d.count} argo` : 'temiz gün'}
                </span>
              )}
              {d.status === 'future' ? <span class="future" /> : d.count > 0 ? (
                <span class="barv" style={{ height: `${(d.count / max) * 100}%`, opacity: hover == null || hover === i ? 1 : 0.55 }} />
              ) : d.status === 'clean' ? (
                <span style={{ color: 'var(--green)', marginBottom: '4px' }}><Check size={18} /></span>
              ) : null}
            </button>
          ))}
        </div>
        <div class="axis">{r.days.map((d) => <span>{d.label}</span>)}</div>
        <div class="tiny row" style={{ gap: '6px' }}><span style={{ color: 'var(--green)' }}><Check size={14} /></span> temiz gün · en yüksek gün: {max === 1 && r.count === 0 ? 0 : max}</div>
      </div>

      <div class="card">
        <div class="h3">Kelimeler</div>
        {r.words.map((w) => (
          <div class="hbar">
            <span class="small" style={{ fontWeight: 900, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{w.label}</span>
            <div class="t">{w.count > 0 && <div style={{ width: `${(w.count / wordMax) * 100}%` }} />}</div>
            <span class="tiny">{w.count}{w.self ? ` (${w.self} kendisi)` : ''}</span>
          </div>
        ))}
      </div>

      <div class="card">
        <div class="h3">Saatlere göre</div>
        {r.buckets.map((b) => (
          <div class="hbar" style={{ gridTemplateColumns: '96px minmax(0, 1fr) 112px' }}>
            <span class="small" style={{ fontWeight: 900, color: 'var(--text)' }}>{b.label}</span>
            <div class="t">{b.count > 0 && <div style={{ width: `${(b.count / bucketMax) * 100}%` }} />}</div>
            <span class="tiny">{b.count} · {b.range}</span>
          </div>
        ))}
        {r.peak && r.peak.count > 0 && (
          <div class="notice blue">
            <Clock size={20} />
            <span>En çok <b>{r.peak.label.toLocaleLowerCase('tr-TR')}</b> saatlerinde ({r.peak.range}). O saatlerde nazik bir hatırlatma işe yarayabilir.</span>
          </div>
        )}
      </div>

      <table class="sr-only">
        <caption>Günlere göre argo sayısı</caption>
        <tbody>{r.days.map((d) => <tr><th>{d.label}</th><td>{d.status === 'future' ? '-' : d.count}</td></tr>)}</tbody>
      </table>
    </>
  );
}
