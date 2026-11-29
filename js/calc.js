/*!
 * 연금저축·IRP·ISA 세액공제 계산 로직
 * 기준: 2026년 귀속 소득세법 제59조의3, 조세특례제한법 제91조의18
 * - 연금저축 세액공제 한도 600만원 (IRP·DC 추가납입 포함 900만원)
 * - 공제율: 총급여 5,500만원 이하 15%, 초과 12% (지방소득세 10% 별도 → 16.5% / 13.2%)
 * - ISA 만기 후 60일 내 연금계좌 전환액의 10%, 최대 300만원 추가 한도
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PensionCalc = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var CFG = {
    pensionLimit: 6000000,
    combinedLimit: 9000000,
    isaRate: 0.10,
    isaMax: 3000000,
    workerThreshold: 55000000,
    selfThreshold: 45000000,
    incomeRateLow: 0.15,
    incomeRateHigh: 0.12,
    localRate: 0.10
  };

  /* ---------- 근로소득 기반 결정세액 추정 (1인 가구·4대보험) ---------- */

  function laborDeduction(gross) {
    var d;
    if (gross <= 5000000) d = gross * 0.70;
    else if (gross <= 15000000) d = 3500000 + (gross - 5000000) * 0.40;
    else if (gross <= 45000000) d = 7500000 + (gross - 15000000) * 0.15;
    else if (gross <= 100000000) d = 12000000 + (gross - 45000000) * 0.05;
    else d = 14750000 + (gross - 100000000) * 0.02;
    return Math.min(d, 20000000, gross);
  }

  function progressiveTax(base) {
    if (base <= 0) return 0;
    if (base <= 14000000) return base * 0.06;
    if (base <= 50000000) return base * 0.15 - 1260000;
    if (base <= 88000000) return base * 0.24 - 5760000;
    if (base <= 150000000) return base * 0.35 - 15440000;
    if (base <= 300000000) return base * 0.38 - 19940000;
    if (base <= 500000000) return base * 0.40 - 25940000;
    if (base <= 1000000000) return base * 0.42 - 35940000;
    return base * 0.45 - 65940000;
  }

  function earnedCreditLimit(gross) {
    if (gross <= 33000000) return 740000;
    if (gross <= 70000000) return Math.max(740000 - (gross - 33000000) * 0.008, 660000);
    if (gross <= 120000000) return Math.max(660000 - (gross - 70000000) * 0.5, 500000);
    return Math.max(500000 - (gross - 120000000) * 0.5, 200000);
  }

  function estimateWorkerTax(gross) {
    var labor = laborDeduction(gross);
    var pensionIns = gross * 0.0475;               /* 국민연금 근로자 4.75% (2026) */
    var healthIns = gross * 0.03595;               /* 건강보험 7.19% / 2 */
    var ltcIns = healthIns * (0.9448 / 7.19);      /* 장기요양 0.9448% */
    var empIns = gross * 0.009;                    /* 고용보험 1.8% / 2 */
    var baseDed = 1500000;                         /* 본인 기본공제 */
    var taxBase = Math.max(0, gross - labor - pensionIns - healthIns - ltcIns - empIns - baseDed);
    var computed = progressiveTax(taxBase);
    var creditCalc = computed <= 1300000 ? computed * 0.55 : 715000 + (computed - 1300000) * 0.3;
    var earnedCredit = Math.min(creditCalc, earnedCreditLimit(gross));
    var standardCredit = 130000;                   /* 표준세액공제 */
    var determined = Math.max(0, computed - earnedCredit - standardCredit);
    return {
      labor: labor,
      pensionIns: pensionIns,
      healthIns: healthIns,
      ltcIns: ltcIns,
      empIns: empIns,
      baseDed: baseDed,
      taxBase: taxBase,
      computed: computed,
      earnedCredit: earnedCredit,
      standardCredit: standardCredit,
      determined: determined,
      localTax: determined * 0.1
    };
  }

  /* ---------- 공제율 ---------- */

  function rateInfo(kind, income) {
    var threshold = kind === 'self' ? CFG.selfThreshold : CFG.workerThreshold;
    var low = income <= threshold;
    var incomeRate = low ? CFG.incomeRateLow : CFG.incomeRateHigh;
    return {
      low: low,
      threshold: threshold,
      incomeRate: incomeRate,
      effectiveRate: incomeRate * (1 + CFG.localRate),
      label: low ? '16.5%' : '13.2%',
      incomeLabel: low ? '15%' : '12%'
    };
  }

  /* ---------- 핵심 계산 ---------- */

  function compute(input) {
    var kind = input.kind === 'self' ? 'self' : 'worker';
    var income = Math.max(0, Math.round(input.income || 0));
    var ri = rateInfo(kind, income);
    var rate = ri.incomeRate;

    var pension = Math.max(0, Math.round(input.pension || 0));
    var irp = Math.max(0, Math.round(input.irp || 0));
    var isa = Math.max(0, Math.round(input.isa || 0));

    /* 이미 납입한 금액으로 확보한 공제대상 금액 */
    var pensionFilled = Math.min(pension, CFG.pensionLimit);
    var baseFilled = pensionFilled + Math.min(irp + isa, CFG.combinedLimit - pensionFilled);
    var isaExtra = Math.min(isa * CFG.isaRate, CFG.isaMax);
    var deductibleNow = baseFilled + isaExtra;
    var creditNowIncome = deductibleNow * rate;
    var creditNow = creditNowIncome * (1 + CFG.localRate);

    /* 남은 한도 */
    var roomPension = Math.max(0, CFG.pensionLimit - pension);
    var roomBase = Math.max(0, CFG.combinedLimit - baseFilled);
    var roomIrp = Math.max(0, roomBase - Math.min(roomPension, roomBase));
    var roomIsa = Math.max(0, CFG.isaMax - isaExtra);
    var limitTotal = CFG.combinedLimit + isaExtra;

    /* 결정세액: '앞으로 더 넣지 않았을 때 최종 결정세액'(소득세) */
    var estimate = kind === 'worker' ? estimateWorkerTax(income) : null;
    var taxMode = input.taxMode === 'manual' ? 'manual' : 'auto';
    var tax, taxBefore;
    if (taxMode === 'auto' && estimate) {
      taxBefore = estimate.determined;
      tax = Math.max(0, taxBefore - Math.min(creditNowIncome, taxBefore));
    } else {
      taxBefore = Math.max(0, Math.round(input.tax || 0));
      tax = taxBefore;
    }

    /* 세액공제는 소득세 결정세액을 넘을 수 없음 */
    var maxDeductible = rate > 0 ? tax / rate : 0;
    var optimalRaw = Math.min(roomBase, maxDeductible);
    var optimal = Math.floor(optimalRaw / 10000) * 10000;
    if (optimal < 0) optimal = 0;

    var allocPension = Math.min(optimal, roomPension);
    var allocIrp = optimal - allocPension;

    var extraIncome = optimal * rate;
    var extraLocal = extraIncome * CFG.localRate;
    var extraRefund = extraIncome + extraLocal;

    var creditAfterIncome = creditNowIncome + extraIncome;
    var creditAfter = creditAfterIncome * (1 + CFG.localRate);
    var finalTax = Math.max(0, tax - extraIncome);

    /* 한도를 끝까지 채웠을 때와 비교 */
    var fullIncome = roomBase * rate;
    var fullRefund = Math.min(fullIncome, tax) * (1 + CFG.localRate);
    var fullWaste = fullIncome * (1 + CFG.localRate) - fullRefund;

    var leftLimit = Math.max(0, roomBase - optimal);
    var limitedByTax = roomBase * rate > tax + 1;

    return {
      kind: kind,
      income: income,
      rate: rate,
      rateInfo: ri,
      pension: pension,
      irp: irp,
      isa: isa,
      pensionFilled: pensionFilled,
      baseFilled: baseFilled,
      isaExtra: isaExtra,
      deductibleNow: deductibleNow,
      creditNow: creditNow,
      creditNowIncome: creditNowIncome,
      roomPension: roomPension,
      roomBase: roomBase,
      roomIrp: roomIrp,
      roomIsa: roomIsa,
      limitTotal: limitTotal,
      taxMode: taxMode,
      estimate: estimate,
      taxBefore: taxBefore,
      tax: tax,
      maxDeductible: maxDeductible,
      optimal: optimal,
      allocPension: allocPension,
      allocIrp: allocIrp,
      extraIncome: extraIncome,
      extraRefund: extraRefund,
      creditAfter: creditAfter,
      finalTax: finalTax,
      fullRefund: fullRefund,
      fullWaste: fullWaste,
      leftLimit: leftLimit,
      limitedByTax: limitedByTax
    };
  }

  return {
    CFG: CFG,
    compute: compute,
    rateInfo: rateInfo,
    estimateWorkerTax: estimateWorkerTax,
    laborDeduction: laborDeduction,
    progressiveTax: progressiveTax,
    earnedCreditLimit: earnedCreditLimit
  };
});
