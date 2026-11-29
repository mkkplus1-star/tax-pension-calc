/* 연금 절세 계산기 — 화면 로직 */
(function () {
  'use strict';

  var P = window.PensionCalc;
  if (!P) return;

  var $ = function (id) { return document.getElementById(id); };
  var NAVER_BLOG = 'https://blog.naver.com/chemtechnote';

  /* 제휴 링크 설정: 도서 링크가 없으면 블로그 링크만 노출 */
  var AFF = {
    enabled: true,
    title: '마법의 연금 굴리기 (전면 개정판)',
    desc: '연금저축·IRP·ISA 절세 삼총사를 ETF로 자산배분 · 16,200원',
    url: 'https://link.coupang.com/a/i4JydbgkGy',
    cta: '쿠팡에서 보기',
    disclosure: '이 페이지는 쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.'
  };

  var state = {
    kind: 'worker',
    income: 50000000,
    taxMode: 'auto',
    tax: 0,
    pension: 0,
    irp: 0,
    isa: 0
  };

  /* ---------- 숫자 ---------- */
  function digitsOf(v) { return String(v == null ? '' : v).replace(/[^0-9]/g, ''); }

  function readMan(el, maxMan) {
    var d = digitsOf(el.value);
    var n = d ? parseInt(d, 10) : 0;
    if (n > maxMan) n = maxMan;
    return n * 10000;
  }

  function fmtMan(n) {
    if (!n) return '0원';
    if (n >= 10000) {
      var m = Math.round(n / 100) / 100;
      return m.toLocaleString('ko-KR', { maximumFractionDigits: 2 }) + '만원';
    }
    return Math.round(n).toLocaleString('ko-KR') + '원';
  }

  function fmtWon(n) {
    return Math.round(n).toLocaleString('ko-KR') + '원';
  }

  function manShort(n) {
    if (!n) return '0';
    var m = n / 10000;
    return (Math.round(m * 10) / 10).toString().replace(/\.0$/, '');
  }

  /* ---------- 자동 추정 ---------- */
  function renderAuto(r) {
    var est = r.estimate;
    if (!est) {
      $('autoTax').textContent = '직접 입력';
      $('autoDesc').textContent = '종합소득자는 결정세액을 직접 넣어야 합니다';
      $('autoBreak').innerHTML = '';
      return;
    }
    $('autoTax').textContent = Math.round(r.tax / 10000).toLocaleString('ko-KR') + '만원';
    $('autoTax').title = fmtWon(r.tax);
    $('autoDesc').textContent = r.creditNowIncome > 0
      ? '기납입 연금 공제를 반영한 값 · 반영 전 ' + fmtMan(r.taxBefore)
      : '1인 가구 · 4대보험 가입 기준 추정값';

    var rows = [
      ['근로소득공제', est.labor],
      ['국민연금 (4.75%)', est.pensionIns],
      ['건강보험 (3.595%)', est.healthIns],
      ['장기요양보험', est.ltcIns],
      ['고용보험 (0.9%)', est.empIns],
      ['기본공제 (본인)', est.baseDed],
      ['과세표준', est.taxBase],
      ['산출세액', est.computed],
      ['근로소득세액공제', -est.earnedCredit],
      ['표준세액공제', -est.standardCredit],
      ['결정세액 (소득세)', est.determined]
    ];
    var html = '<table><tbody>' + rows.map(function (row) {
      return '<tr><td>' + row[0] + '</td><td>' + (row[1] < 0 ? '−' : '') + fmtWon(Math.abs(row[1])) + '</td></tr>';
    }).join('') + '</tbody></table>' +
      '<p class="table-note" style="margin-top:8px">부양가족·주택자금·의료비 등 다른 공제는 반영하지 않은 근사치입니다. 4대보험료는 총급여에 요율을 곱해 계산했고, 국민연금 기준소득월액 상한은 적용하지 않았습니다.</p>';
    $('autoBreak').innerHTML = html;
  }

  /* ---------- 막대 ---------- */
  function meterRow(name, limit, paid, add, note) {
    var tot = limit || 1;
    var wPaid = Math.min(100, paid / tot * 100);
    var wAdd = Math.min(100 - wPaid, add / tot * 100);
    var val = manShort(paid) + (add > 0 ? ' + ' + manShort(add) : '') + ' / ' + manShort(limit) + '만원';
    return '<div class="meter">' +
      '<div class="meter-top"><span class="meter-name">' + name + '</span>' +
      '<span class="meter-val">' + val + '</span></div>' +
      '<div class="track" role="img" aria-label="' + name + ' ' + val + '">' +
      '<i class="paid" style="width:' + wPaid.toFixed(2) + '%"></i>' +
      '<i class="add" style="width:' + wAdd.toFixed(2) + '%"></i>' +
      '</div></div>' + (note ? '<p class="hint" style="margin:-8px 0 12px">' + note + '</p>' : '');
  }

  function renderMeters(r) {
    var html = '';
    html += meterRow('연금저축 (한도 600만원)', P.CFG.pensionLimit, r.pensionFilled, r.allocPension);
    html += meterRow('연금저축 + IRP 합산 (한도 900만원)', P.CFG.combinedLimit, r.baseFilled, r.optimal);
    html += meterRow('ISA 만기 전환 추가 한도 (최대 300만원)', P.CFG.isaMax, r.isaExtra, 0);
    if (r.isaExtra > 0) {
      html += meterRow('공제대상 합계 (한도 ' + manShort(P.CFG.combinedLimit + r.isaExtra) + '만원)',
        P.CFG.combinedLimit + r.isaExtra, r.deductibleNow, r.optimal);
    }
    $('meters').innerHTML = html;
  }

  /* ---------- 경고/안내 ---------- */
  function renderAlerts(r) {
    var out = [];
    var rate = r.rateInfo.label;

    if (r.kind === 'self' && r.tax <= 0) {
      out.push('<div class="alert info">종합소득자는 소득·경비 구조에 따라 세금이 크게 달라 자동 추정을 하지 않습니다. <b>예상 결정세액을 직접 입력</b>하면 최적 납입액이 계산됩니다.</div>');
    } else if (r.tax <= 0) {
      if (r.taxMode === 'auto' && r.creditNowIncome > 0) {
        out.push('<div class="alert warn"><b>이미 납입한 금액의 세액공제(' + fmtMan(r.creditNow) + ')가 예상 세금(' + fmtMan(r.taxBefore) + ')을 넘어 세금이 0원이 되었습니다.</b> 넘는 ' + fmtMan(r.creditNow - r.taxBefore * 1.1) + '은 돌려받지 못하므로 더 넣지 마세요. 내년 납입으로 넘기는 편이 낫습니다.</div>');
      } else {
        out.push('<div class="alert warn"><b>낼 세금이 0원이면 더 넣어도 환급은 없습니다.</b> 연금계좌 세액공제는 결정세액을 깎는 제도라 0원 아래로 내려가지 않습니다. 지금은 납입보다 현금 흐름을 먼저 보셔도 됩니다. (과세이연 효과는 남습니다.)</div>');
      }
    } else if (r.taxMode === 'manual' && r.creditNowIncome > r.tax + 1) {
      out.push('<div class="alert info"><b>기납입분의 세액공제(계산상 ' + fmtMan(r.creditNow) + ')가 입력한 결정세액(' + fmtMan(r.tax) + ')보다 큽니다.</b> 입력값이 기납입 공제를 반영한 결정세액이라면 추가 납입은 환급을 늘리지 못합니다. 반영 전 값이라면 실제 환급은 ' + fmtMan(r.tax * 1.1) + '(지방소득세 포함)까지입니다.</div>');
    } else if (r.limitedByTax && r.leftLimit > 0) {
      var waste = r.roomBase * r.rate * 1.1 - r.extraRefund;
      out.push('<div class="alert warn"><b>한도를 다 채워도 환급은 ' + fmtMan(r.tax * 1.1) + '까지만 됩니다.</b> 결정세액이 ' + fmtMan(r.tax) + '이라, 남은 한도 ' + fmtMan(r.leftLimit) + '을 더 넣어도 ' + fmtMan(waste) + '은 돌려받지 못합니다. 추천액까지만 넣는 편이 낫습니다.</div>');
    }

    if (r.roomBase === 0) {
      out.push('<div class="alert ok"><b>올해 공제 한도를 이미 다 채웠습니다.</b> 더 넣어도 세액공제는 늘지 않고, 운용수익에 대한 과세이연 효과만 생깁니다. 연간 납입한도(1,800만원)는 별도입니다.</div>');
    }

    if (r.isa === 0 && r.tax > 0 && r.creditNowIncome <= r.tax && r.roomBase > 0) {
      var gain = P.CFG.isaMax * r.rate * 1.1;
      out.push('<div class="alert info">올해 만기된 ISA가 있다면 <b>현금을 새로 넣지 않아도</b> 됩니다. 만기일부터 60일 안에 3,000만원을 연금계좌로 옮기면 그 돈이 납입액으로 인정되어 기본 900만원 한도가 채워지고, 추가 300만원까지 붙습니다. 공제율 ' + rate + ' 기준 <b>' + fmtMan(gain) + '</b>을 더 받는 셈입니다. <button type="button" class="ghost" id="isaSim" style="display:inline-block;width:auto;margin-left:6px;padding:5px 10px;font-size:12px">3,000만원 전환 가정</button></div>');
    } else if (r.isa > 0 && r.isaExtra > 0) {
      out.push('<div class="alert info"><b>ISA 전환 ' + fmtMan(r.isa) + '이 반영되어 있습니다.</b> 전환액이 그해 납입액으로 인정돼 기본 한도를 채우고, 전환액의 10%인 ' + fmtMan(r.isaExtra) + '이 추가 한도로 붙습니다. 추가 현금 납입 여지는 ' + fmtMan(r.roomBase) + '입니다.</div>');
    }

    if (r.optimal > 0 && r.allocIrp > 0 && r.roomPension > r.allocPension) {
      out.push('<div class="alert info">연금저축 한도(' + fmtMan(P.CFG.pensionLimit) + ')를 먼저 채우는 배분입니다. 연금저축은 일부 인출이 가능하지만 IRP는 법정 사유가 아니면 부분 인출이 안 됩니다.</div>');
    }

    $('alertBox').innerHTML = out.join('');
    var sim = $('isaSim');
    if (sim) sim.addEventListener('click', function () {
      state.isa = P.CFG.isaMax / 0.1; /* 3,000만원 전환 */
      $('isa').value = '3,000';
      render();
    });
  }

  /* ---------- 비교 ---------- */
  function renderCompare(r) {
    if (r.fullWaste <= 1 || r.roomBase <= 0) {
      $('cmpBlock').hidden = true;
      return;
    }
    $('cmpBlock').hidden = false;
    $('cmpRow').innerHTML =
      '<span class="k">추천대로 ' + fmtMan(r.optimal) + ' 납입</span><span class="v">환급 ' + fmtMan(r.extraRefund) + '</span>' +
      '<span class="k">한도 끝까지 ' + fmtMan(r.roomBase) + ' 납입</span><span class="v bad">환급 ' + fmtMan(r.fullRefund) + ' (손실 ' + fmtMan(r.fullWaste) + ')</span>' +
      '<span class="cmp-note">결정세액을 넘는 공제는 사라집니다. 한도를 채우는 것보다 낼 세금만큼만 넣는 게 유리합니다.</span>';
  }

  /* ---------- 결과 ---------- */
  function render() {
    var r = P.compute(state);

    /* 공제율 배지 */
    $('rateBadge').innerHTML = '<b>공제율 ' + r.rateInfo.label + '</b><span>소득세 ' + r.rateInfo.incomeLabel + ' + 지방소득세</span>';

    /* 최적 납입 */
    $('optMan').textContent = Math.round(r.optimal / 10000).toLocaleString('ko-KR');
    $('allocP').textContent = fmtMan(r.allocPension);
    $('allocI').textContent = fmtMan(r.allocIrp);
    $('alloc').style.display = r.optimal > 0 ? '' : 'none';

    var sub;
    if (r.kind === 'self' && r.tax <= 0) {
      sub = '결정세액을 입력하면 최적 납입액이 계산됩니다.';
    } else if (r.optimal > 0) {
      if (r.leftLimit > 0) {
        sub = '낼 세금(' + fmtMan(r.tax) + ') 안에서 환급되는 최대치입니다. 연금저축을 먼저 채우고 남은 금액을 IRP로 넣는 배분입니다.';
      } else {
        sub = '남은 한도를 모두 채우는 금액입니다. 공제율 ' + r.rateInfo.label + ' 기준 ' + fmtMan(r.creditAfter) + '까지 세액공제를 받습니다.';
      }
    } else if (r.roomBase === 0) {
      sub = '올해 공제 한도를 이미 다 채웠습니다. 추가로 넣어도 세액공제는 늘지 않습니다.';
    } else {
      sub = '낼 세금이 없어 추가 납입으로 돌려받을 금액이 없습니다.';
    }
    $('resSub').textContent = sub;

    /* 통계 */
    $('extraRefund').textContent = fmtMan(r.extraRefund);
    $('extraRefundSub').textContent = r.extraRefund > 0 ? fmtWon(r.extraRefund) : '소득세 + 지방소득세';
    $('creditAfter').textContent = fmtMan(r.creditAfter);
    $('creditAfterSub').textContent = r.creditAfter > r.tax * 1.1 + 1
      ? '실제 반영 ' + fmtMan(r.tax * 1.1)
      : '계산상 · ' + fmtWon(r.creditAfter);
    $('leftLimit').textContent = fmtMan(r.leftLimit);
    $('leftLimitSub').textContent = (r.limitedByTax && r.leftLimit > 0)
      ? '넣어도 환급되지 않는 한도'
      : '공제대상 기준';

    renderAuto(r);
    renderMeters(r);
    renderAlerts(r);
    renderCompare(r);

    if (window.__mbar) {
      $('mOpt').textContent = fmtMan(r.optimal);
      $('mExtra').textContent = fmtMan(r.extraRefund);
    }

    $('resNote').textContent = '계산은 ' + (r.kind === 'self' ? '종합소득금액 ' : '총급여 ') + fmtMan(r.income) +
      ' 기준이며, 납입액이 2026년 안에 처리된 것을 전제로 합니다. 실제 환급액은 다른 세액공제와 기납부세액에 따라 달라집니다.';

    window.__last = r;
  }

  /* ---------- 입력 이벤트 ---------- */
  function bindMoney(id, key, maxMan) {
    var el = $(id);
    el.addEventListener('input', function () {
      var d = digitsOf(el.value);
      var n = d ? parseInt(d, 10) : 0;
      if (n > maxMan) n = maxMan;
      var text = d ? n.toLocaleString('ko-KR') : '';
      if (el.value !== text) el.value = text;
      state[key] = n * 10000;
      render();
    });
    el.addEventListener('focus', function () { el.select(); });
  }

  bindMoney('income', 'income', 100000);
  bindMoney('tax', 'tax', 100000);
  bindMoney('pension', 'pension', 1800);
  bindMoney('irp', 'irp', 1800);
  bindMoney('isa', 'isa', 50000);

  document.querySelectorAll('[data-income]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var man = parseInt(btn.getAttribute('data-income'), 10);
      state.income = man * 10000;
      $('income').value = man.toLocaleString('ko-KR');
      render();
    });
  });

  document.querySelectorAll('[data-kind]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      state.kind = btn.getAttribute('data-kind');
      document.querySelectorAll('[data-kind]').forEach(function (b) {
        var on = b === btn;
        b.classList.toggle('on', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      var self = state.kind === 'self';
      $('incomeLabel').textContent = self ? '종합소득금액 (연간)' : '총급여 (비과세 제외)';
      $('kindHint').textContent = self
        ? '종합소득금액 4,500만원 이하 16.5% · 초과 13.2%'
        : '총급여 5,500만원 이하 16.5% · 초과 13.2%';
      document.querySelectorAll('[data-taxmode]').forEach(function (b) {
        if (b.getAttribute('data-taxmode') === 'auto') b.disabled = self;
      });
      if (self && state.taxMode === 'auto') setTaxMode('manual');
      render();
    });
  });

  function setTaxMode(mode) {
    state.taxMode = mode;
    document.querySelectorAll('[data-taxmode]').forEach(function (b) {
      var on = b.getAttribute('data-taxmode') === mode;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    var auto = mode === 'auto';
    $('autoBox').classList.toggle('hidden', !auto);
    $('manualBox').classList.toggle('hidden', auto);
    render();
  }

  document.querySelectorAll('[data-taxmode]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var mode = btn.getAttribute('data-taxmode');
      if (mode === 'auto' && state.kind === 'self') return;
      setTaxMode(mode);
      if (mode === 'manual' && !state.tax) {
        setTimeout(function () { $('tax').focus(); }, 30);
      }
    });
  });

  $('resetBtn').addEventListener('click', function () {
    state = { kind: 'worker', income: 50000000, taxMode: 'auto', tax: 0, pension: 0, irp: 0, isa: 0 };
    $('income').value = '5,000';
    $('tax').value = '0';
    $('pension').value = '0';
    $('irp').value = '0';
    $('isa').value = '0';
    document.querySelectorAll('[data-kind]').forEach(function (b) {
      var on = b.getAttribute('data-kind') === 'worker';
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    $('incomeLabel').textContent = '총급여 (비과세 제외)';
    $('kindHint').textContent = '총급여 5,500만원 이하 16.5% · 초과 13.2%';
    document.querySelectorAll('[data-taxmode]').forEach(function (b) {
      if (b.getAttribute('data-taxmode') === 'auto') b.disabled = false;
    });
    setTaxMode('auto');
  });

  /* ---------- 요약 복사 ---------- */
  function toast(msg) {
    var t = document.createElement('div');
    t.textContent = msg;
    t.style.cssText = 'position:fixed;left:50%;bottom:26px;transform:translateX(-50%);background:#0d2038;color:#fff;' +
      'padding:11px 18px;border-radius:999px;font-size:13px;font-weight:600;z-index:99;box-shadow:0 10px 30px -10px rgba(0,0,0,.5)';
    document.body.appendChild(t);
    setTimeout(function () { t.style.transition = 'opacity .3s'; t.style.opacity = '0'; }, 1600);
    setTimeout(function () { t.remove(); }, 2000);
  }

  $('copyBtn').addEventListener('click', function () {
    var r = window.__last;
    if (!r) return;
    var lines = [
      '[2026년 연금저축·IRP 세액공제 계산]',
      (r.kind === 'self' ? '종합소득금액 ' : '총급여 ') + fmtMan(r.income) + ' · 공제율 ' + r.rateInfo.label,
      '예상 결정세액 ' + fmtMan(r.tax) + (r.taxMode === 'auto' ? ' (자동 추정)' : ''),
      '기납입: 연금저축 ' + fmtMan(r.pension) + ' / IRP ' + fmtMan(r.irp) + ' / ISA 전환 ' + fmtMan(r.isa),
      '→ 최적 추가 납입 ' + fmtMan(r.optimal) + ' (연금저축 ' + fmtMan(r.allocPension) + ', IRP ' + fmtMan(r.allocIrp) + ')',
      '→ 추가 환급 ' + fmtMan(r.extraRefund) + ' / 납입 후 세액공제 ' + fmtMan(r.creditAfter),
      '→ 납입 후 남은 한도 ' + fmtMan(r.leftLimit),
      'https://mkkplus1-star.github.io/tax-pension-calc/'
    ];
    var text = lines.join('\n');
    var done = function () { toast('결과 요약을 복사했습니다'); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () { fallbackCopy(text, done); });
    } else {
      fallbackCopy(text, done);
    }
  });

  function fallbackCopy(text, cb) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.style.cssText = 'position:fixed;top:-1000px;left:0;opacity:0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); cb(); } catch (e) { toast('복사에 실패했습니다'); }
    ta.remove();
  }

  /* ---------- 제휴 ---------- */
  function renderAff() {
    var el = $('affBar');
    if (!AFF.enabled) { el.hidden = true; return; }
    el.hidden = false;
    el.innerHTML = '<div class="aff-in">' +
      '<div class="aff-txt"><b>' + AFF.title + '</b><span>' + AFF.desc + '</span></div>' +
      '<a class="aff-go" href="' + AFF.url + '" target="_blank" rel="noopener' + (AFF.disclosure ? ' sponsored' : '') + '">' + AFF.cta + ' →</a>' +
      '</div>' + (AFF.disclosure ? '<p class="aff-disc">' + AFF.disclosure + '</p>' : '');
  }

  /* ---------- 모바일 하단 요약 ---------- */
  window.__mbar = true;
  var resultsEl = document.querySelector('.results');
  var mbar = $('mbar');
  if ('IntersectionObserver' in window && resultsEl) {
    new IntersectionObserver(function (entries) {
      var visible = entries[0].isIntersecting;
      mbar.classList.toggle('on', !visible);
      mbar.setAttribute('aria-hidden', visible ? 'true' : 'false');
    }, { threshold: 0.06 }).observe(resultsEl);
  }
  $('mGo').addEventListener('click', function () {
    var top = $('calc').getBoundingClientRect().top + window.pageYOffset - 70;
    window.scrollTo({ top: top, behavior: 'smooth' });
  });

  renderAff();
  render();
})();
