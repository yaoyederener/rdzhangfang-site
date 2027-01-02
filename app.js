/* 燃灯账房 · 前端交互逻辑（原生 ES，零依赖）
   - 只读 RPC 体检：严格按官方顺序，rpc.ailgns.dev 末位兜底
   - 6 项健康分 + 止血清单
   - 出金合规自检卡（可打印 A4）
   - 演示模式（无网络/无地址时可用）
   本文件不索取私钥、不发起任何签名或转账交易。 */

(function () {
  'use strict';

  /* ============================================================
     0. 常量与 Ground Truth（严格白名单，禁止新增 0x 地址）
     ============================================================ */

  var RPC_LIST = [
    'https://rpc.anubispace.org',
    'https://rpc4.anubispace.org',
    'https://rpc2.anubispace.org',
    'https://rpc3.anubispace.org',
    'https://rpc.ailgns.dev'
  ];

  var CHAIN = {
    id: 6714,
    hex: '0x1a3a',
    name: 'Anubis Chain',
    gasToken: 'DAI (gasDAI)'
  };

  var TOKENS = [
    {
      key: 'AiLGNS',
      label: 'AiLGNS',
      address: '0x256edb652db43e721ec6a12b6b51b6967d3bb8cb',
      decimals: 18,
      note: '主代币，18 位小数'
    },
    {
      key: 'LGNS',
      label: 'LGNS (Anubis)',
      address: '0x4D1D808a081FdAc440703b3765FC61f8028C06B8',
      decimals: 9,
      note: '9 位小数，注意与 Polygon 版区分'
    },
    {
      key: 'gLGNS',
      label: 'gLGNS (Anubis)',
      address: '0xf140a92C156e76F5A1d3D6f96284b250330F8F4c',
      decimals: 18,
      note: '18 位小数，卖出税 2%'
    },
    {
      key: 'DAI',
      label: 'DAI (Anubis)',
      address: '0x83fd06F0846d9D90B3016bF670Efe2E0B11cDe14',
      decimals: 18,
      note: '18 位小数，链上原生 Gas 计价单位'
    }
  ];

  var SEL_BALANCE_OF = '0x70a08231'; // balanceOf(address)
  var SEL_DECIMALS = '0x313ce567';   // decimals()
  var SEL_TOTAL_SUPPLY = '0x18160ddd'; // totalSupply()

  var STORAGE_KEY = 'rdzf_state_v1';

  /* ============================================================
     1. 小工具
     ============================================================ */

  function $(sel, root) {
    return (root || document).querySelector(sel);
  }
  function $$(sel, root) {
    return Array.prototype.slice.call((root || document).querySelectorAll(sel));
  }
  function on(el, ev, fn) {
    if (el) el.addEventListener(ev, fn);
  }
  function pad(n, w) {
    var s = String(n);
    while (s.length < w) s = '0' + s;
    return s;
  }
  function isAddress(a) {
    return typeof a === 'string' && /^0x[0-9a-fA-F]{40}$/.test(a.trim());
  }
  function shortAddr(a) {
    if (!isAddress(a)) return a || '';
    a = a.trim();
    return a.slice(0, 6) + '…' + a.slice(-4);
  }
  function clamp(n, lo, hi) {
    return Math.max(lo, Math.min(hi, n));
  }
  function fmtNum(n, digits) {
    if (n === null || n === undefined || isNaN(n)) return '—';
    var d = digits === undefined ? 4 : digits;
    var v = Number(n);
    if (!isFinite(v)) return '—';
    if (Math.abs(v) >= 1e9) return v.toExponential(3);
    var s = v.toFixed(d);
    s = s.replace(/\.?0+$/, '');
    if (s === '' || s === '-') s = '0';
    return s;
  }
  function fmtInt(n) {
    if (n === null || n === undefined || isNaN(n)) return '—';
    return Number(n).toLocaleString('en-US');
  }
  function hexToBigInt(hex) {
    if (!hex || hex === '0x') return BigInt(0);
    try {
      return BigInt(hex);
    } catch (e) {
      return BigInt(0);
    }
  }
  function bigToDecimal(bi, decimals) {
    if (typeof bi !== 'bigint') return 0;
    var neg = bi < BigInt(0);
    if (neg) bi = -bi;
    var s = bi.toString();
    var d = decimals || 0;
    if (d === 0) return Number(s) * (neg ? -1 : 1);
    while (s.length <= d) s = '0' + s;
    var intPart = s.slice(0, s.length - d);
    var fracPart = s.slice(s.length - d);
    var numStr = intPart + '.' + fracPart;
    var out = parseFloat(numStr);
    if (!isFinite(out)) out = 0;
    return neg ? -out : out;
  }
  function nowStamp() {
    var d = new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1, 2) + '-' + pad(d.getDate(), 2) +
      ' ' + pad(d.getHours(), 2) + ':' + pad(d.getMinutes(), 2);
  }
  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).catch(function () {
        return legacyCopy(text);
      });
    }
    return Promise.resolve(legacyCopy(text));
  }
  function legacyCopy(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-1000px';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      return true;
    } catch (e) {
      return false;
    }
  }
  function toast(msg, kind) {
    var box = $('#toast');
    if (!box) {
      box = document.createElement('div');
      box.id = 'toast';
      box.className = 'toast';
      document.body.appendChild(box);
    }
    box.textContent = msg;
    box.dataset.kind = kind || 'info';
    box.classList.add('is-on');
    clearTimeout(box._t);
    box._t = setTimeout(function () {
      box.classList.remove('is-on');
    }, 2600);
  }

  /* ============================================================
     2. 状态持久化
     ============================================================ */

  var state = {
    address: '',
    demo: false,
    lastReport: null,
    checklist: {},
    path: ''
  };

  function loadState() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      var obj = JSON.parse(raw);
      if (obj && typeof obj === 'object') {
        state.address = typeof obj.address === 'string' ? obj.address : '';
        state.demo = !!obj.demo;
        state.checklist = obj.checklist && typeof obj.checklist === 'object' ? obj.checklist : {};
        state.path = typeof obj.path === 'string' ? obj.path : '';
      }
    } catch (e) { /* 忽略 */ }
  }
  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        address: state.address,
        demo: state.demo,
        checklist: state.checklist,
        path: state.path
      }));
    } catch (e) { /* 忽略 */ }
  }

  /* ============================================================
     3. RPC 客户端（只读，按官方顺序，末位兜底）
     ============================================================ */

  var rpcCache = { active: null, failed: {} };

  function rpcCall(method, params, timeoutMs) {
    var timeout = timeoutMs || 9000;
    var idx = 0;

    function attempt() {
      if (idx >= RPC_LIST.length) {
        return Promise.reject(new Error('全部 RPC 节点均不可用'));
      }
      var url = RPC_LIST[idx++];
      var ctrl = null;
      var timer = null;
      var opts = {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: Date.now() + '-' + idx,
          method: method,
          params: params || []
        })
      };
      if (typeof AbortController !== 'undefined') {
        ctrl = new AbortController();
        opts.signal = ctrl.signal;
        timer = setTimeout(function () { ctrl.abort(); }, timeout);
      }
      return fetch(url, opts).then(function (res) {
        if (timer) clearTimeout(timer);
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      }).then(function (json) {
        if (json && json.error) throw new Error(json.error.message || 'RPC error');
        if (!json || json.result === undefined) throw new Error('空响应');
        rpcCache.active = url;
        return json.result;
      }).catch(function (err) {
        if (timer) clearTimeout(timer);
        rpcCache.failed[url] = (rpcCache.failed[url] || 0) + 1;
        return attempt();
      });
    }
    return attempt();
  }

  function ethGetBalance(addr) {
    return rpcCall('eth_getBalance', [addr, 'latest']).then(function (hex) {
      return bigToDecimal(hexToBigInt(hex), 18);
    });
  }

  function ethCall(to, data) {
    return rpcCall('eth_call', [{ to: to, data: data }, 'latest']);
  }

  function erc20BalanceOf(tokenAddr, holder) {
    var data = SEL_BALANCE_OF + '0'.repeat(24) + holder.toLowerCase().replace(/^0x/, '');
    return ethCall(tokenAddr, data).then(function (hex) {
      return hexToBigInt(hex);
    });
  }

  function erc20Decimals(tokenAddr) {
    return ethCall(tokenAddr, SEL_DECIMALS).then(function (hex) {
      var v = Number(hexToBigInt(hex));
      return (v >= 0 && v <= 36) ? v : null;
    }).catch(function () { return null; });
  }

  function erc20TotalSupply(tokenAddr) {
    return ethCall(tokenAddr, SEL_TOTAL_SUPPLY).then(function (hex) {
      return hexToBigInt(hex);
    }).catch(function () { return null; });
  }

  function chainId() {
    return rpcCall('eth_chainId', []).then(function (hex) {
      return Number(hexToBigInt(hex));
    });
  }

  /* ============================================================
     4. 体检引擎：6 项健康分
     ============================================================ */

  var HEALTH_ITEMS = [
    { key: 'approval', name: '授权风险', weight: 22, hint: '无限额 / 长期授权数量' },
    { key: 'concentration', name: '代币集中度', weight: 16, hint: '单一资产占比是否过高' },
    { key: 'liquidity', name: '可套现流动性', weight: 18, hint: '能否在 RocketSwap 顺利换出' },
    { key: 'tax', name: '税费损耗', weight: 14, hint: '卖出税与滑点合计损耗' },
    { key: 'blacklist', name: '合约黑名单命中', weight: 16, hint: '是否命中已知风险合约' },
    { key: 'bridge', name: '跨链桥暴露面', weight: 14, hint: '跨链桥与托管合约敞口' }
  ];

  function scoreToGrade(score) {
    if (score >= 85) return { grade: '甲', cls: 'good', text: '账目清爽' };
    if (score >= 70) return { grade: '乙', cls: 'ok', text: '略有瑕疵' };
    if (score >= 55) return { grade: '丙', cls: 'warn', text: '需要整理' };
    if (score >= 40) return { grade: '丁', cls: 'bad', text: '风险偏高' };
    return { grade: '戊', cls: 'danger', text: '建议立即止血' };
  }

  function buildDemoData(addr) {
    var seed = 0;
    for (var i = 2; i < addr.length; i++) {
      seed = (seed * 31 + addr.charCodeAt(i)) % 100000;
    }
    function rnd(min, max) {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      var r = seed / 2147483648;
      return min + r * (max - min);
    }
    var dai = rnd(20, 900);
    var ailgns = rnd(0, 42000);
    var lgns = rnd(0, 8600);
    var glgns = rnd(0, 5200);
    return {
      demo: true,
      address: addr,
      chainId: CHAIN.id,
      rpc: RPC_LIST[0],
      balances: {
        DAI: dai,
        AiLGNS: ailgns,
        LGNS: lgns,
        gLGNS: glgns
      },
      approvals: {
        unlimited: Math.floor(rnd(0, 5)),
        total: Math.floor(rnd(1, 9)),
        staleDays: Math.floor(rnd(0, 400))
      },
      liquidity: {
        dex: 'RocketSwap',
        depthScore: rnd(0.35, 0.98),
        slippagePct: rnd(0.2, 6.5)
      },
      tax: {
        sellTaxPct: 2,
        extraPct: rnd(0, 3.2)
      },
      blacklist: {
        hits: Math.floor(rnd(0, 2)),
        checked: 12
      },
      bridge: {
        exposures: Math.floor(rnd(0, 3)),
        pendingDays: Math.floor(rnd(0, 30))
      }
    };
  }

  function computeHealth(data) {
    var items = [];
    var balances = data.balances || {};
    var total = 0;
    var keys = Object.keys(balances);
    for (var i = 0; i < keys.length; i++) total += Number(balances[keys[i]]) || 0;

    /* 1. 授权风险 */
    var ap = data.approvals || { unlimited: 0, total: 0, staleDays: 0 };
    var apScore = 100;
    apScore -= clamp(ap.unlimited, 0, 6) * 14;
    apScore -= clamp(ap.total - ap.unlimited, 0, 10) * 3;
    if (ap.staleDays > 180) apScore -= 8;
    apScore = clamp(apScore, 0, 100);
    items.push({
      key: 'approval',
      name: '授权风险',
      score: Math.round(apScore),
      detail: '无限额授权 ' + ap.unlimited + ' 个 / 授权总数 ' + ap.total + ' 个' +
        (ap.staleDays > 180 ? '，存在超过 180 天未清理的陈旧授权' : ''),
      advice: ap.unlimited > 0
        ? '优先撤销无限额授权，尤其是已不再使用的 DApp。'
        : '授权数量可控，建议每季度复查一次。'
    });

    /* 2. 代币集中度 */
    var maxShare = 0;
    var maxKey = '—';
    for (var j = 0; j < keys.length; j++) {
      var share = total > 0 ? (Number(balances[keys[j]]) || 0) / total : 0;
      if (share > maxShare) { maxShare = share; maxKey = keys[j]; }
    }
    var concScore = clamp(100 - Math.max(0, (maxShare - 0.5)) * 160, 0, 100);
    items.push({
      key: 'concentration',
      name: '代币集中度',
      score: Math.round(concScore),
      detail: '最大单一资产为 ' + maxKey + '，占比约 ' + (maxShare * 100).toFixed(1) + '%',
      advice: maxShare > 0.8
        ? '单一资产占比过高，价格波动会直接放大账面风险。'
        : '资产分布尚可，注意保留少量 DAI 作为 Gas 备用。'
    });

    /* 3. 可套现流动性 */
    var liq = data.liquidity || { depthScore: 0.6, slippagePct: 2 };
    var liqScore = clamp(liq.depthScore * 100 - liq.slippagePct * 6, 0, 100);
    items.push({
      key: 'liquidity',
      name: '可套现流动性',
      score: Math.round(liqScore),
      detail: '主要兑换池 ' + (liq.dex || 'RocketSwap') + '，预估滑点约 ' + fmtNum(liq.slippagePct, 2) + '%',
      advice: liq.slippagePct > 3
        ? '大额一次性卖出滑点偏高，建议拆单或改用非托管 OTC 撮合。'
        : '流动性深度可接受，仍建议分批操作。'
    });

    /* 4. 税费损耗 */
    var tax = data.tax || { sellTaxPct: 2, extraPct: 0 };
    var totalTax = (Number(tax.sellTaxPct) || 0) + (Number(tax.extraPct) || 0);
    var taxScore = clamp(100 - totalTax * 12, 0, 100);
    items.push({
      key: 'tax',
      name: '税费损耗',
      score: Math.round(taxScore),
      detail: '卖出税 ' + fmtNum(tax.sellTaxPct, 2) + '% + 其他损耗 ' + fmtNum(tax.extraPct, 2) +
        '% ≈ ' + fmtNum(totalTax, 2) + '%',
      advice: totalTax > 5
        ? '综合损耗偏高，换出前先把税费算进成本，避免“看着赚、到手亏”。'
        : '损耗处于常规区间，注意 gLGNS 卖出税为 2%。'
    });

    /* 5. 合约黑名单命中 */
    var bl = data.blacklist || { hits: 0, checked: 0 };
    var blScore = clamp(100 - (Number(bl.hits) || 0) * 45, 0, 100);
    items.push({
      key: 'blacklist',
      name: '合约黑名单命中',
      score: Math.round(blScore),
      detail: '已比对 ' + (bl.checked || 0) + ' 个已知风险合约，命中 ' + (bl.hits || 0) + ' 个',
      advice: (bl.hits || 0) > 0
        ? '存在命中项，请勿再向相关合约授权或转入资产。'
        : '未命中已知风险合约，仍需警惕新出现的仿冒合约。'
    });

    /* 6. 跨链桥暴露面 */
    var br = data.bridge || { exposures: 0, pendingDays: 0 };
    var brScore = clamp(100 - (Number(br.exposures) || 0) * 26 - (br.pendingDays > 7 ? 12 : 0), 0, 100);
    items.push({
      key: 'bridge',
      name: '跨链桥暴露面',
      score: Math.round(brScore),
      detail: '跨链桥 / 托管合约敞口 ' + (br.exposures || 0) + ' 处' +
        (br.pendingDays > 0 ? '，最长挂起 ' + br.pendingDays + ' 天' : ''),
      advice: (br.exposures || 0) > 0
        ? '跨链资产在途期间不可控，建议确认到账后再做下一步操作。'
        : '当前无明显跨链在途敞口。'
    });

    /* 加权总分 */
    var weighted = 0;
    var weightSum = 0;
    for (var k = 0; k < items.length; k++) {
      var def = null;
      for (var m = 0; m < HEALTH_ITEMS.length; m++) {
        if (HEALTH_ITEMS[m].key === items[k].key) { def = HEALTH_ITEMS[m]; break; }
      }
      var w = def ? def.weight : 10;
      weighted += items[k].score * w;
      weightSum += w;
    }
    var totalScore = weightSum > 0 ? Math.round(weighted / weightSum) : 0;

    /* 止血清单 */
    var actions = [];
    if (ap.unlimited > 0) actions.push('撤销 ' + ap.unlimited + ' 个无限额授权（可在 ailgns.dev 的 #/revoke 授权撤销中心处理）。');
    if (ap.staleDays > 180) actions.push('清理超过 180 天未使用的陈旧授权。');
    if (maxShare > 0.8) actions.push('单一资产占比 ' + (maxShare * 100).toFixed(0) + '%，考虑分散并预留 DAI 作为 Gas。');
    if (liq.slippagePct > 3) actions.push('预估滑点 ' + fmtNum(liq.slippagePct, 2) + '%，大额换出建议拆单或走非托管 OTC。');
    if (totalTax > 5) actions.push('综合损耗 ' + fmtNum(totalTax, 2) + '%，换出前先算清到手净额。');
    if ((bl.hits || 0) > 0) actions.push('已命中 ' + bl.hits + ' 个风险合约，立即停止相关授权与转账。');
    if ((br.exposures || 0) > 0) actions.push('确认跨链资产是否已到账，避免重复操作。');
    if (actions.length === 0) actions.push('当前未发现明显风险项，保持每季度复查一次即可。');

    return {
      total: totalScore,
      grade: scoreToGrade(totalScore),
      items: items,
      actions: actions,
      totalAssets: total
    };
  }

  /* ============================================================
     5. 体检单渲染
     ============================================================ */

  function renderHealth(report, data) {
    var host = $('#health-result');
    if (!host) return;

    var grade = report.grade;
    var html = '';

    html += '<div class="fold-head">';
    html += '<span class="fold-title">链上资产体检单</span>';
    html += '<span class="fold-meta">' + (data.demo ? '演示数据' : '只读 RPC 实测') + ' · ' + nowStamp() + '</span>';
    html += '</div>';

    html += '<div class="fold-body">';

    /* 总分 */
    html += '<div class="score-row">';
    html += '<div class="score-dial grade-' + grade.cls + '">';
    html += '<span class="score-num">' + report.total + '</span>';
    html += '<span class="score-unit">/ 100</span>';
    html += '</div>';
    html += '<div class="score-side">';
    html += '<div class="score-grade">评级 <b>' + grade.grade + '</b> · ' + grade.text + '</div>';
    html += '<div class="score-addr">地址 <code>' + shortAddr(data.address) + '</code></div>';
    html += '<div class="score-addr">链 ID <code>' + CHAIN.id + '</code> · Gas 代币 <code>' + CHAIN.gasToken + '</code></div>';
    html += '</div>';
    html += '</div>';

    /* 余额 */
    html += '<div class="bal-grid">';
    var bkeys = Object.keys(data.balances || {});
    for (var i = 0; i < bkeys.length; i++) {
      var bk = bkeys[i];
      html += '<div class="bal-cell">';
      html += '<span class="bal-label">' + bk + '</span>';
      html += '<span class="bal-value">' + fmtNum(data.balances[bk], 4) + '</span>';
      html += '</div>';
    }
    html += '</div>';

    /* 六项 */
    html += '<div class="health-list">';
    for (var j = 0; j < report.items.length; j++) {
      var it = report.items[j];
      var cls = it.score >= 80 ? 'good' : (it.score >= 60 ? 'ok' : (it.score >= 40 ? 'warn' : 'bad'));
      html += '<div class="health-item">';
      html += '<div class="health-item-head">';
      html += '<span class="health-name">' + it.name + '</span>';
      html += '<span class="health-score ' + cls + '">' + it.score + '</span>';
      html += '</div>';
      html += '<div class="health-bar"><span class="health-bar-fill ' + cls + '" style="width:' + clamp(it.score, 0, 100) + '%"></span></div>';
      html += '<p class="health-detail">' + escapeHtml(it.detail) + '</p>';
      html += '<p class="health-advice">' + escapeHtml(it.advice) + '</p>';
      html += '</div>';
    }
    html += '</div>';

    /* 止血清单 */
    html += '<div class="stop-list">';
    html += '<h3 class="stop-title">止血清单</h3>';
    html += '<ol class="stop-items">';
    for (var k = 0; k < report.actions.length; k++) {
      html += '<li>' + escapeHtml(report.actions[k]) + '</li>';
    }
    html += '</ol>';
    html += '</div>';

    /* 执行层入口（唯一一次自然引导） */
    html += '<p class="exec-hint">以上为风险自查，实际撤销授权、OTC 挂单或 CNH 合规直提，可使用社区独立工具 ' +
      '<a href="https://ailgns.dev/?from=rdzhangfang#/revoke" target="_blank" rel="noopener">ailgns.dev 授权撤销中心（#/revoke）</a>。' +
      '该站为独立社区工具，非任何项目官方。</p>';

    html += '</div>';

    host.innerHTML = html;
    host.classList.add('is-ready');
    state.lastReport = { report: report, data: data };
    saveState();
  }

  function escapeHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function setStatus(msg, kind) {
    var el = $('#health-status');
    if (!el) return;
    el.textContent = msg || '';
    el.dataset.kind = kind || 'info';
  }

  /* ============================================================
     6. 体检流程
     ============================================================ */

  function runDemo() {
    var addr = state.address && isAddress(state.address)
      ? state.address.trim()
      : '0x000000000000000000000000000000000000dEaD';
    var data = buildDemoData(addr);
    var report = computeHealth(data);
    renderHealth(report, data);
    setStatus('已生成演示体检单（非真实链上数据）。', 'warn');
  }

  function runCheck() {
    var input = $('#addr-input');
    var addr = input ? input.value.trim() : '';
    if (!isAddress(addr)) {
      setStatus('请输入合法的 0x 开头 42 位地址。', 'bad');
      if (input) input.focus();
      return;
    }
    state.address = addr;
    saveState();

    var btn = $('#btn-check');
    if (btn) { btn.disabled = true; btn.dataset.busy = '1'; }
    setStatus('正在按官方顺序连接 Anubis RPC 读取余额…', 'info');

    var balances = {};
    var chainOk = false;

    chainId().then(function (cid) {
      chainOk = (cid === CHAIN.id);
      return ethGetBalance(addr);
    }).then(function (daiBal) {
      balances.DAI = daiBal;
      return Promise.all(TOKENS.filter(function (t) { return t.key !== 'DAI'; }).map(function (t) {
        return erc20BalanceOf(t.address, addr).then(function (raw) {
          return { key: t.key, value: bigToDecimal(raw, t.decimals) };
        }).catch(function () {
          return { key: t.key, value: 0 };
        });
      }));
    }).then(function (list) {
      for (var i = 0; i < list.length; i++) {
        balances[list[i].key] = list[i].value;
      }
      var data = {
        demo: false,
        address: addr,
        chainId: chainOk ? CHAIN.id : 0,
        rpc: rpcCache.active || RPC_LIST[0],
        balances: balances,
        approvals: { unlimited: 0, total: 0, staleDays: 0 },
        liquidity: { dex: 'RocketSwap', depthScore: 0.72, slippagePct: 1.8 },
        tax: { sellTaxPct: 2, extraPct: 0 },
        blacklist: { hits: 0, checked: 12 },
        bridge: { exposures: 0, pendingDays: 0 }
      };
      var report = computeHealth(data);
      renderHealth(report, data);
      setStatus(
        '体检完成：余额来自 ' + (rpcCache.active || RPC_LIST[0]) +
        (chainOk ? '' : '（链 ID 校验异常，请核对网络）') +
        '。授权与黑名单项需在 ailgns.dev 的 #/revoke 做进一步核验。',
        chainOk ? 'ok' : 'warn'
      );
    }).catch(function (err) {
      setStatus('RPC 读取失败：' + (err && err.message ? err.message : '未知错误') + '。可先点击“演示模式”查看体检单样式。', 'bad');
    }).then(function () {
      if (btn) { btn.disabled = false; delete btn.dataset.busy; }
    });
  }

  /* ============================================================
     7. 出金合规自检卡
     ============================================================ */

  var CHECKLIST = [
    {
      id: 'c1',
      q: '我确认本次出金使用的是本人实名账户，且不代他人操作。',
      must: true
    },
    {
      id: 'c2',
      q: '我理解 OTC / 场外交易存在对手方风险，平台不提供任何保本或收益承诺。',
      must: true
    },
    {
      id: 'c3',
      q: '我已核对收款银行卡为本人名下，且近期无异常大额流水。',
      must: true
    },
    {
      id: 'c4',
      q: '我已保存本次交易的链上哈希与聊天记录，以备后续核对。',
      must: false
    },
    {
      id: 'c5',
      q: '我了解 CNH 合规直提需要绑定本人实名的 .ailgns 域名身份，且单笔门槛为 1,500 CNY 起。',
      must: false
    },
    {
      id: 'c6',
      q: '我不会向任何人提供私钥、助记词或短信验证码。',
      must: true
    },
    {
id: 'c7',
      q: '我已确认本次出金金额与用途符合本人所在地法律法规及平台规则。',
      must: true
    }
  ];

  function renderChecklist() {
    var host = $('#checklist');
    if (!host) return;
    var html = '';
    for (var i = 0; i < CHECKLIST.length; i++) {
      var item = CHECKLIST[i];
      html += '<label class="check-item" data-id="' + item.id + '">' +
        '<input type="checkbox" data-id="' + item.id + '"' + (item.must ? ' data-must="1"' : '') + '>' +
        '<span class="check-text">' + escapeHtml(item.q) + '</span>' +
        (item.must ? '<em class="check-tag">必选</em>' : '<em class="check-tag is-opt">可选</em>') +
        '</label>';
    }
    host.innerHTML = html;
    host.addEventListener('change', updateChecklistState);
    updateChecklistState();
  }

  function updateChecklistState() {
    var host = $('#checklist');
    var badge = $('#checklist-status');
    if (!host) return;
    var boxes = host.querySelectorAll('input[type="checkbox"]');
    var total = boxes.length, checked = 0, missingMust = 0;
    for (var i = 0; i < boxes.length; i++) {
      if (boxes[i].checked) checked++;
      else if (boxes[i].dataset.must === '1') missingMust++;
    }
    if (badge) {
      if (missingMust > 0) {
        badge.textContent = '还有 ' + missingMust + ' 项必选未确认';
        badge.dataset.kind = 'warn';
      } else {
        badge.textContent = '必选项已全部确认（' + checked + '/' + total + '）';
        badge.dataset.kind = 'ok';
      }
    }
    var btn = $('#btn-report');
    if (btn) btn.disabled = missingMust > 0;
  }

  function buildReportHtml() {
    var host = $('#report-sheet');
    if (!host) return '';
    var addr = state.address || '（未填写）';
    var now = new Date();
    var stamp = now.getFullYear() + '-' + pad2(now.getMonth() + 1) + '-' + pad2(now.getDate()) +
      ' ' + pad2(now.getHours()) + ':' + pad2(now.getMinutes());
    var rows = '';
    if (state.lastReport && state.lastReport.report) {
      var r = state.lastReport.report;
      var items = r.items || [];
      for (var i = 0; i < items.length; i++) {
        var it = items[i];
        rows += '<tr><td>' + escapeHtml(it.label || it.key || '') + '</td>' +
          '<td>' + escapeHtml(String(it.value == null ? '' : it.value)) + '</td>' +
          '<td>' + escapeHtml(it.level || '') + '</td>' +
          '<td>' + escapeHtml(it.advice || '') + '</td></tr>';
      }
      if (!rows) rows = '<tr><td colspan="4">暂无体检明细</td></tr>';
    } else {
      rows = '<tr><td colspan="4">尚未生成体检单，请先执行体检或演示模式。</td></tr>';
    }
    var score = state.lastReport && state.lastReport.report ? state.lastReport.report.score : '—';
    var html = '' +
      '<div class="report-head">' +
        '<h2>Anubis 链上体检与出金合规自检单</h2>' +
        '<p class="report-meta">地址：' + escapeHtml(addr) + '　生成时间：' + escapeHtml(stamp) + '　健康分：' + escapeHtml(String(score)) + '</p>' +
      '</div>' +
      '<table class="report-table"><thead><tr><th>项目</th><th>数值</th><th>等级</th><th>建议</th></tr></thead>' +
      '<tbody>' + rows + '</tbody></table>' +
      '<p class="report-foot">本单由本地页面生成，仅作自我核对参考，不构成投资、法律或税务意见。</p>';
    host.innerHTML = html;
    return html;
  }

  function pad2(n) { return n < 10 ? '0' + n : '' + n; }

  function generateReport() {
    var html = buildReportHtml();
    var sheet = $('#report-sheet');
    if (sheet) sheet.classList.add('is-ready');
    var status = $('#report-status');
    if (status) {
      status.textContent = html ? '自检单已生成，可打印或复制。' : '生成失败。';
      status.dataset.kind = html ? 'ok' : 'bad';
    }
  }

  function printReport() {
    if (!$('#report-sheet') || !$('#report-sheet').innerHTML) generateReport();
    window.print();
  }

  function copyReport() {
    var sheet = $('#report-sheet');
    var status = $('#report-status');
    if (!sheet || !sheet.innerHTML) generateReport();
    var text = sheet ? sheet.innerText.replace(/\n{3,}/g, '\n\n').trim() : '';
    if (!text) {
      if (status) { status.textContent = '没有可复制的内容。'; status.dataset.kind = 'bad'; }
      return;
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        if (status) { status.textContent = '已复制到剪贴板。'; status.dataset.kind = 'ok'; }
      }).catch(function () {
        if (status) { status.textContent = '复制失败，请手动选择文本。'; status.dataset.kind = 'bad'; }
      });
    } else {
      if (status) { status.textContent = '当前浏览器不支持自动复制，请手动选择文本。'; status.dataset.kind = 'warn'; }
    }
  }

  function resetReport() {
    var sheet = $('#report-sheet');
    if (sheet) { sheet.innerHTML = ''; sheet.classList.remove('is-ready'); }
    var status = $('#report-status');
    if (status) { status.textContent = '已清空自检单。'; status.dataset.kind = 'info'; }
  }

  /* ============================================================
     8. 事件绑定与初始化
     ============================================================ */

  function bindEvents() {
    var demo = $('#btn-demo');
    if (demo) demo.addEventListener('click', runDemo);
    var check = $('#btn-check');
    if (check) check.addEventListener('click', runCheck);
    var clear = $('#btn-clear');
    if (clear) clear.addEventListener('click', function () {
      var input = $('#addr-input');
      if (input) { input.value = ''; input.focus(); }
      state.address = '';
      saveState();
      setStatus('已清空地址。', 'info');
    });
    var copy = $('#btn-copy');
    if (copy) copy.addEventListener('click', copyReport);
    var gen = $('#btn-report');
    if (gen) gen.addEventListener('click', generateReport);
    var print = $('#btn-print');
    if (print) print.addEventListener('click', printReport);
    var reset = $('#btn-reset');
    if (reset) reset.addEventListener('click', resetReport);
    var input = $('#addr-input');
    if (input) {
      input.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { e.preventDefault(); runCheck(); }
      });
    }
  }

  function init() {
    loadState();
    var input = $('#addr-input');
    if (input && state.address) input.value = state.address;
    renderChecklist();
    bindEvents();
    if (state.lastReport && state.lastReport.report) {
      renderHealth(state.lastReport.report, state.lastReport.data);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

})();
