import { useEffect } from 'preact/hooks';
import { TL } from './format.js';
import { Bell, Check, Download, Flame, Gift, Lock, Star } from './icons.jsx';
import { TopBar } from './ui.jsx';

const SEEN_KEY = 'kumbara.helpSeen';
export const helpSeen = () => localStorage.getItem(SEEN_KEY) === '1';
export const markHelpSeen = () => localStorage.setItem(SEEN_KEY, '1');

const MEDALS = [
  [25, 'Çeyrek Yol'],
  [50, 'Yarı Yol'],
  [75, 'Son Düzlük'],
  [100, 'Hedef Avcısı'],
];

function Row({ ico, tone, children, amount, plus }) {
  return (
    <div class="help-row">
      <div class={`help-ico ${tone}`}>{ico}</div>
      <div class="grow" style={{ fontSize: '15px', fontWeight: 800, lineHeight: 1.35 }}>{children}</div>
      {amount && <span class={`pill ${plus ? 'green' : 'red'}`} style={{ fontSize: '14px', whiteSpace: 'nowrap' }}>{amount}</span>}
    </div>
  );
}

function Steps({ items }) {
  return (
    <div class="stack" style={{ gap: '10px' }}>
      {items.map((text, i) => (
        <div class="row" style={{ alignItems: 'flex-start', gap: '10px' }}>
          <span class="help-num">{i + 1}</span>
          <span style={{ fontSize: '15px', fontWeight: 800, lineHeight: 1.4, paddingTop: '3px' }}>{text}</span>
        </div>
      ))}
    </div>
  );
}

/** Çocuğun "Nasıl çalışır?" ekranı: tutarları güncel ayarlardan okur. */
export function ChildHelp({ data, nav }) {
  const rules = data.streakRules || [];
  const last = rules[rules.length - 1];
  const half = data.selfReportHalf;
  const sample = data.words.find((w) => Math.round(w.amount / 2) % 100 === 0) || data.words[0];
  const cap = data.today.cap;
  useEffect(markHelpSeen, []);

  return (
    <div class="screen">
      <TopBar title="Nasıl çalışır?" onBack={nav.back} />

      <div class="hero">
        <div style={{ fontSize: '22px', fontWeight: 900, lineHeight: 1.25 }}>Bu kumbara senin.</div>
        <p style={{ fontSize: '16px', fontWeight: 700, lineHeight: 1.45 }}>
          Her gece içine para eklenir. Biriktirdiğinle istediğin bir şeyi alırsın: parfüm, oyuncak, kulaklık ya da başka bir şey.
        </p>
        <p style={{ fontSize: '16px', fontWeight: 900, lineHeight: 1.45 }}>
          Tek kural: argo kelimeler kumbaranı azaltır, temiz günler büyütür. Ne kadar az argo, o kadar çabuk hediye!
        </p>
      </div>

      <div class="card">
        <h2 class="h2">Paran nasıl artar?</h2>
        <div>
          <Row ico="₺" tone="green" amount={`+${TL(data.tomorrowAllowance)}`} plus>
            Her gece saat 00:01'de harçlığın eklenir. Sen uyurken bile!
          </Row>
          {rules.map((r) => (
            <Row ico={<Flame size={22} />} tone="orange" amount={`+${TL(r.amount)}`} plus>
              {r.days} gün hiç argo kullanmazsan seri bonusu
            </Row>
          ))}
          <Row ico="★" tone="green" amount={`+${TL(data.gradeHigh.amount)}`} plus>
            Sınavdan {data.gradeHigh.label.replace(/ not$/i, '')} not alırsan
          </Row>
          <Row ico="+" tone="green" amount="Bonus" plus>
            Annen ya da baban güzel bir şey yaptığını görünce
          </Row>
        </div>
        <p class="small">
          Ekrandaki ateş, kaç gündür argo kullanmadığını gösterir.
          {last ? ` ${last.days} günden sonra her ${last.days} temiz günde bir +${TL(last.amount)} daha kazanırsın.` : ''}
        </p>
      </div>

      <div class="card">
        <h2 class="h2">Paran nasıl azalır?</h2>
        <p class="small">Argo bir kelime kullanırsan annen ya da baban butona basar ve kumbarandan para düşer.</p>
        <div>
          {data.words.map((w) => (
            <Row ico="!" tone="red" amount={`−${TL(w.amount)}`}>
              {w.label}
              {w.id === 'other' && <span class="tiny" style={{ display: 'block' }}>Listede olmayan argolar</span>}
            </Row>
          ))}
          <Row ico="✎" tone="red" amount={`−${TL(data.gradeLow.amount)}`}>
            Sınavdan {data.gradeLow.label.replace(/ not$/i, '')} not alırsan
          </Row>
        </div>
        <div class="stack" style={{ gap: '6px' }}>
          <p class="small">Para düştüğünde telefonun titrer ve ne kadar düştüğünü söyler.</p>
          {cap != null && <p class="small">Bir günde en fazla {TL(cap)} kesilir.</p>}
          {!data.allowNegative && <p class="small">Kumbaran hiçbir zaman sıfırın altına düşmez.</p>}
        </div>
      </div>

      <div class="card" style={{ background: 'var(--orange-soft)' }}>
        <h2 class="h2" style={{ color: 'var(--orange-deep)' }}>Kendini yakala{half ? ', yarı fiyatına kurtul' : ''}</h2>
        <p class="small" style={{ color: 'var(--orange-deep)' }}>Ağzından bir kelime kaçtıysa, annen ya da baban butona basmadan sen söyle.</p>
        <Steps
          items={[
            <>Ana ekranda <b>“Ağzımdan kaçtı, kendim söylüyorum”</b> butonuna bas.</>,
            'Hangi kelimeyi söylediğini seç.',
            half
              ? <>Cezanın sadece <b>yarısını</b> ödersin. Örneğin {sample?.label} için {TL(sample?.amount ?? 0)} yerine {TL(Math.round((sample?.amount ?? 0) / 2))}.</>
              : 'Ceza aynı kalır ama dürüst olduğun kayda geçer.',
            ...(data.lockMinutes > 0 ? [<>Sonraki <b>{data.lockMinutes} dakika</b> o kelime için sana ceza verilemez.</>] : []),
          ]}
        />
        <p class="small" style={{ color: 'var(--orange-deep)' }}>
          O gün yine de temiz gün sayılmaz, ateş yeniden başlar. Ama dürüst olmak her zaman daha ucuzdur. Annen ya da baban senden önce bastıysa indirim olmaz.
        </p>
      </div>

      <div class="card">
        <h2 class="h2">Hedefin</h2>
        <div class="stack" style={{ gap: '8px' }}>
          <Row ico={<Gift size={22} />} tone="green">Ana ekrandaki hediye kutusuna dokun. Ne almak istediğini ve fiyatını yaz, istersen fotoğrafını ekle.</Row>
          <Row ico="%" tone="green">Yeşil çubuk hedefe ne kadar yaklaştığını, altındaki yazı “bu hızla kaç gün” kaldığını gösterir.</Row>
        </div>
        <p class="small">%25, %50, %75 ve %100'e geldiğinde kutlama ekranı açılır ve rozet kazanırsın:</p>
        <div class="grid2">
          {MEDALS.map(([p, name]) => (
            <div class="row" style={{ gap: '8px', background: 'var(--bg)', borderRadius: '14px', padding: '8px 10px' }}>
              <span class="help-ico gold" style={{ width: '32px', height: '32px' }}><Star size={16} color="var(--gold-text)" /></span>
              <span class="stack" style={{ gap: 0 }}>
                <span class="tiny">%{p}</span>
                <span style={{ fontSize: '14px', fontWeight: 900 }}>{name}</span>
              </span>
            </div>
          ))}
        </div>
        <p class="small">Hedefe ulaşınca annen ya da baban hediyeni alır ve fiyatı kumbarandan düşer. Sonra yeni bir hedef seçebilirsin.</p>
      </div>

      <div class="card">
        <h2 class="h2">Haksızlık olduysa itiraz et</h2>
        <Steps
          items={[
            <>Ana ekranda <b>Tümünü gör</b>'e basıp geçmişini aç.</>,
            <>Haksız bulduğun cezanın altındaki <b>“Haksız mı? İtiraz et”</b>e bas ve nedenini yaz.</>,
            'Annen ya da baban kabul ederse paran geri gelir.',
          ]}
        />
        <p class="small">İtiraz etmek için 7 günün var.</p>
        <button class="btn white small" onClick={() => nav.push('history')}>Geçmişimi aç</button>
      </div>

      <div class="card">
        <h2 class="h2">Telefonunda bir kez yap</h2>
        <div>
          <Row ico={<Bell size={22} />} tone="blue"><b>Bildirimleri aç.</b> Kumbaranda ne olursa anında görürsün.</Row>
          <Row ico={<Download size={22} />} tone="blue"><b>Ana ekrana ekle.</b> Kumbara, telefonundaki diğer uygulamalar gibi açılır.</Row>
          <Row ico={<Lock size={20} />} tone="grey">Ebeveyn bölümü yalnızca annenle babanın telefonunda açılır.</Row>
        </div>
      </div>

      <button class="btn green block" onClick={nav.back}>
        <Check size={22} /> Anladım
      </button>
    </div>
  );
}
