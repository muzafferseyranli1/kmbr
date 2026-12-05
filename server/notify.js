// Kural motorundaki olayları telefon bildirimine ve açık ekranlara (SSE) çevirir.
import { fmtTL } from './logic.js';

export function createNotifier({ core, push, sse, log = console }) {
  function alert(role, payload, { exceptParentId = null } = {}) {
    sse.send({ type: 'alert', ...payload }, (c) => c.role === role && (!exceptParentId || c.parentId !== exceptParentId));
    push.sendTo(role, { ...payload, url: '/' }, { exceptParentId }).catch((e) => log.warn('[push]', e.message));
  }

  // Ebeveyn butona bastığında çocuğa bildirim, "Geri al" süresi dolduktan sonra gider.
  function afterUndoWindow(txId, fn) {
    const ms = (core.settings().undoSeconds + 0.5) * 1000;
    setTimeout(() => {
      try {
        const t = core.txById(txId);
        if (t && !t.undone) fn(t);
      } catch (e) {
        log.warn('[notify]', e.message);
      }
    }, ms).unref?.();
  }

  return function onEvent(ev) {
    try {
      switch (ev.type) {
        case 'changed':
          sse.send({ type: 'changed' });
          break;
        case 'penalty':
          afterUndoWindow(ev.txId, (t) => {
            alert('child', {
              kind: 'penalty',
              tag: `tx-${t.id}`,
              title: `${t.label} · −${fmtTL(-t.amount)} TL`,
              body: `${t.parentName || 'Ebeveynin'} butona bastı. Kumbaran: ${fmtTL(core.balance())} TL. Haksızsa itiraz edebilirsin.`,
            });
          });
          break;
        case 'credit':
          afterUndoWindow(ev.txId, (t) => {
            alert('child', {
              kind: 'credit',
              tag: `tx-${t.id}`,
              title: `+${fmtTL(t.amount)} TL · ${t.label}`,
              body: `${t.parentName || 'Ebeveynin'} ekledi. Kumbaran: ${fmtTL(core.balance())} TL.`,
            });
            if (ev.bonus) {
              alert('parent', {
                kind: 'info',
                tag: `tx-${t.id}`,
                title: `${t.parentName || 'Ebeveyn'} bonus ekledi`,
                body: `${t.label} · +${fmtTL(t.amount)} TL`,
              }, { exceptParentId: ev.parentId });
            }
          });
          break;
        case 'self': {
          const t = core.txById(ev.txId);
          const lock = core.settings().lockMinutes;
          alert('parent', {
            kind: 'self',
            tag: `tx-${t.id}`,
            title: 'Kendini yakaladı',
            body: `${core.childName()} "${t.label}" dediğini kendisi söyledi, −${fmtTL(-t.amount)} TL.${lock ? ` ${t.label} butonu ${lock} dk kilitli.` : ''}`,
          });
          break;
        }
        case 'objection': {
          const t = core.txById(ev.txId);
          alert('parent', {
            kind: 'objection',
            tag: `obj-${t.id}`,
            title: 'Yeni itiraz',
            body: `${t.label} −${fmtTL(-t.amount)} TL: "${t.objectionReason}"`,
          });
          break;
        }
        case 'resolved': {
          const t = core.txById(ev.txId);
          const who = core.parentName(ev.parentId);
          alert('child', {
            kind: ev.approve ? 'credit' : 'info',
            tag: `obj-${t.id}`,
            title: 'İtirazın cevaplandı',
            body: ev.approve
              ? `${who} "${t.label}" itirazını onayladı, ${fmtTL(-t.amount)} TL geri yüklendi.`
              : `${who} "${t.label}" itirazını reddetti.`,
          });
          break;
        }
        case 'streak':
          alert('child', {
            kind: 'credit',
            tag: `streak-${ev.txId}`,
            title: `Seri bonusu! +${fmtTL(ev.amount)} TL`,
            body: `${ev.streak} gündür temizsin. Böyle devam!`,
          });
          break;
        case 'goal_reached':
          alert('child', { kind: 'credit', tag: `goal-${ev.goalId}`, title: 'Hedefine ulaştın!', body: `"${ev.name}" için yeterli parayı biriktirdin.` });
          alert('parent', {
            kind: 'info',
            tag: `goal-${ev.goalId}`,
            title: 'Hedefe ulaşıldı',
            body: `${core.childName()} "${ev.name}" için yeterli parayı biriktirdi. Hediyeyi alınca uygulamada "Hediye alındı"ya bas.`,
          });
          break;
        case 'purchase':
          alert('child', { kind: 'credit', tag: 'purchase', title: 'Hediyen alındı!', body: `"${ev.name}" için ${fmtTL(ev.price)} TL kumbaradan düştü. Yeni bir hedef belirleyebilirsin.` });
          break;
        case 'pin_fail':
          if (!core.settings().pinAlert) break;
          alert('parent', {
            kind: 'security',
            tag: `pin-${ev.deviceId}`,
            title: 'Yanlış PIN denemesi',
            body: ev.blocked
              ? `${ev.deviceName}: ${ev.fails}. yanlış deneme. Ebeveyn girişi bu cihazda kapatıldı.`
              : `${ev.deviceName}: ${ev.parentName} için ${ev.fails}. yanlış deneme.${ev.lockMinutes ? ` Giriş ${ev.lockMinutes} dk kilitlendi.` : ''}`,
          });
          break;
        case 'weekly':
          alert('parent', {
            kind: 'info',
            tag: 'weekly',
            title: 'Haftalık rapor hazır',
            body: `Bu hafta ${ev.count} argo (geçen hafta ${ev.lastWeek}).`,
          });
          break;
        default:
          break;
      }
    } catch (e) {
      log.warn('[notify]', e.message);
    }
  };
}
