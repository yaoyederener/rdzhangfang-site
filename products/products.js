/* 燃灯账房 · 10 大 DeFi 收益/TVL/流动性/国库账本算盘引擎（原生 ES，零依赖）
   - 官方 Anubis RPC 顺序严格写死：rpc.anubispace.org → rpc4 → rpc2 → rpc3 → rpc.ailgns.dev（末位兜底）
   - 实时拉取公开 DeFiLlama API（带静态兜底，离线 0 报错 0 空白）
   - 全程浏览器端只读计算，绝不索要私钥或助记词 */
(function () {
  "use strict";

  var ANUBIS_RPCS = [
    "https://rpc.anubispace.org",
    "https://rpc4.anubispace.org",
    "https://rpc2.anubispace.org",
    "https://rpc3.anubispace.org",
    "https://rpc.ailgns.dev"
  ];
  var PAIR_DAI = "0x0a1cce65d995c6c5100e6f5ba3c388ef34cecaf0";
  var PAIR_LGNS = "0xc5029d6e80d2fdce321b2b51010e9ce3b1edf1a2";
  var PAIR_GLGNS = "0xbfaae809c1803ec4ae73a506309b3036c48d65a8";

  function $(id) { return document.getElementById(id); }
  function num(id, fallback) {
    var el = $(id);
    if (!el) return fallback;
    var v = parseFloat(el.value);
    return Number.isFinite(v) ? v : fallback;
  }
  function setText(id, txt) {
    var el = $(id);
    if (el) el.textContent = txt;
  }
  function fmtUsd(n, digits) {
    if (!Number.isFinite(n)) return "$0";
    var sign = n < 0 ? "-" : "";
    var abs = Math.abs(n);
    if (digits !== undefined) {
      return sign + "$" + abs.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
    }
    if (abs >= 1e12) return sign + "$" + (abs / 1e12).toFixed(2) + "T";
    if (abs >= 1e9) return sign + "$" + (abs / 1e9).toFixed(2) + "B";
    if (abs >= 1e6) return sign + "$" + (abs / 1e6).toFixed(2) + "M";
    if (abs >= 1e4) return sign + "$" + abs.toLocaleString("en-US", { maximumFractionDigits: 0 });
    return sign + "$" + abs.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  function fmtPct(v, d) {
    if (!Number.isFinite(v)) return "—";
    var digits = d === undefined ? 2 : d;
    return (v > 0 ? "+" : "") + v.toFixed(digits) + "%";
  }
  function fmtPlainPct(v, d) {
    if (!Number.isFinite(v)) return "—";
    return v.toFixed(d === undefined ? 2 : d) + "%";
  }
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

  function showToast(msg) {
    var t = $("rd-toast");
    if (!t) {
      t = document.createElement("div");
      t.id = "rd-toast";
      t.className = "rd-toast";
      document.body.appendChild(t);
    }
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(t._tm);
    t._tm = setTimeout(function () { t.classList.remove("show"); }, 2400);
  }

  function bindCopyAndPrint(summaryFn) {
    var copyBtn = $("btn-copy-summary");
    if (copyBtn) {
      copyBtn.addEventListener("click", function () {
        var text = summaryFn();
        var entName = document.body && document.body.dataset ? document.body.dataset.entityName : "";
        if (entName && typeof location !== "undefined") {
          text = text.replace(/网址：https:\/\/rdzhangfang\.com[^\n]*/g, "标的：" + entName + "\n网址：" + location.href);
        }
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(function () {
            showToast("已复制账本测算单到剪贴板");
          }).catch(function () { showToast("复制受限，请直接打印或手动复制"); });
        } else {
          showToast("当前浏览器不支持一键复制，可直接打印");
        }
      });
    }
    var printBtn = $("btn-print-ledger");
    if (printBtn) {
      printBtn.addEventListener("click", function () { window.print(); });
    }
  }

  /* ============================================================
     0. 总览中心 /products/
     ============================================================ */
  function initHub() {
    var cards = Array.prototype.slice.call(document.querySelectorAll(".prod-card"));
    var pills = Array.prototype.slice.call(document.querySelectorAll("[data-cat-filter]"));
    var search = $("hub-search");
    var countEl = $("hub-count");
    var activeCat = "all";

    function applyFilter() {
      var q = search ? search.value.trim().toLowerCase() : "";
      var shown = 0;
      cards.forEach(function (c) {
        var cat = c.dataset.cat || "";
        var txt = (c.textContent || "").toLowerCase();
        var okCat = activeCat === "all" || cat === activeCat;
        var okQ = !q || txt.indexOf(q) !== -1;
        var vis = okCat && okQ;
        c.style.display = vis ? "" : "none";
        if (vis) shown++;
      });
      if (countEl) countEl.textContent = "已展示 " + shown + " / " + cards.length + " 款算盘";
    }

    pills.forEach(function (btn) {
      btn.addEventListener("click", function () {
        activeCat = btn.dataset.catFilter || "all";
        pills.forEach(function (b) { b.classList.toggle("active", b === btn); });
        applyFilter();
      });
    });
    if (search) search.addEventListener("input", applyFilter);
    applyFilter();
  }

  /* ============================================================
     1. DeFiLlama 全链 TVL、协议排行与稳定币体量总账本
     ============================================================ */
  function initDefillamaTvl() {
    var chains = [
      { name: "Ethereum", tvl: 69400000000, stables: 116800000000, protocols: 1245, d7: 4.65 },
      { name: "Solana", tvl: 9650000000, stables: 11200000000, protocols: 218, d7: 10.84 },
      { name: "TRON", tvl: 7820000000, stables: 62400000000, protocols: 36, d7: 1.82 },
      { name: "Bitcoin", tvl: 6810000000, stables: 0, protocols: 54, d7: 6.12 },
      { name: "BSC", tvl: 5940000000, stables: 7100000000, protocols: 842, d7: 3.15 },
      { name: "Base", tvl: 3890000000, stables: 3950000000, protocols: 465, d7: 8.90 },
      { name: "Arbitrum", tvl: 3420000000, stables: 5800000000, protocols: 790, d7: 4.10 },
      { name: "Hyperliquid", tvl: 2940000000, stables: 2680000000, protocols: 18, d7: 14.30 },
      { name: "Sui", tvl: 1920000000, stables: 540000000, protocols: 96, d7: 7.40 },
      { name: "Avalanche", tvl: 1480000000, stables: 1950000000, protocols: 412, d7: 2.15 },
      { name: "Polygon", tvl: 1120000000, stables: 1840000000, protocols: 598, d7: 1.94 },
      { name: "Anubis 6714", tvl: 198399381, stables: 86609262, protocols: 6, d7: 10.23, isAnubis: true }
    ];
    var protocols = [
      { name: "Lido", cat: "Liquid Staking", tvl: 31800000000, staking: 0, borrowed: 0, slug: "lido" },
      { name: "Aave V3", cat: "Lending", tvl: 21400000000, staking: 420000000, borrowed: 12900000000, slug: "aave" },
      { name: "EigenLayer", cat: "Restaking", tvl: 16900000000, staking: 0, borrowed: 0, slug: "eigenlayer" },
      { name: "Sky / MakerDAO", cat: "CDP", tvl: 10850000000, staking: 0, borrowed: 4100000000, slug: "sky-makerdao" },
      { name: "Uniswap", cat: "DEX", tvl: 6420000000, staking: 0, borrowed: 0, slug: "uniswap" },
      { name: "Ethena", cat: "Basis Trading", tvl: 5890000000, staking: 380000000, borrowed: 0, slug: "ethena" },
      { name: "Pendle", cat: "Yield", tvl: 4720000000, staking: 210000000, borrowed: 0, slug: "pendle" },
      { name: "RocketSwap / Anubis 6714", cat: "DEX", tvl: 198399381, staking: 107222706, borrowed: 0, slug: "anubis-dex", isAnubis: true }
    ];
    var stables = [
      { name: "USDT (Tether)", mcap: 141800000000, share: 68.9 },
      { name: "USDC (Circle)", mcap: 46200000000, share: 22.5 },
      { name: "USDS / DAI", mcap: 8940000000, share: 4.3 },
      { name: "USDe (Ethena)", mcap: 5890000000, share: 2.9 },
      { name: "其他稳定币", mcap: 2940000000, share: 1.4 }
    ];

    var state = { search: "", sort: "tvl", staking: false, borrowed: false, dbl: false, liveApi: false, liveRpc: false, block: 23101256 };

    function effProtoTvl(p) {
      var v = p.tvl;
      if (state.staking) v += p.staking;
      if (state.borrowed) v += p.borrowed;
      if (!state.dbl && (p.cat === "Liquid Staking" || p.cat === "Restaking")) v *= 0.85;
      return v;
    }

    function render() {
      var totalTvl = chains.reduce(function (s, c) { return s + c.tvl; }, 0);
      var eth = chains.find(function (c) { return c.name === "Ethereum"; });
      var anubis = chains.find(function (c) { return c.name === "Anubis 6714"; });
      var totalStables = stables.reduce(function (s, x) { return s + x.mcap; }, 0);

      setText("tvl-kpi-total", fmtUsd(totalTvl));
      setText("tvl-kpi-eth", eth ? ((eth.tvl / totalTvl) * 100).toFixed(1) + "%" : "—");
      setText("tvl-kpi-stables", fmtUsd(totalStables));
      setText("tvl-kpi-anubis", anubis ? fmtUsd(anubis.tvl) : "—");
      setText("tvl-kpi-block", "Anubis 区块 #" + state.block.toLocaleString("en-US"));

      var q = state.search.trim().toLowerCase();
      var list = chains.filter(function (c) { return !q || c.name.toLowerCase().indexOf(q) !== -1; });
      list.sort(function (a, b) {
        if (state.sort === "stables") return b.stables - a.stables;
        if (state.sort === "name") return a.name.localeCompare(b.name);
        return b.tvl - a.tvl;
      });

      var tbody = $("tvl-chain-tbody");
      if (tbody) {
        tbody.innerHTML = list.map(function (c, i) {
          var share = totalTvl > 0 ? (c.tvl / totalTvl) * 100 : 0;
          return "<tr" + (c.isAnubis ? ' class="highlight-row"' : "") + ">" +
            '<td class="num" style="text-align:left">' + (i + 1) + "</td>" +
            "<td><strong>" + c.name + "</strong>" + (c.isAnubis ? ' <span class="bench-pill jade" style="font-size:.66rem;padding:1px 6px">RPC</span>' : "") + "</td>" +
            '<td class="num" style="font-weight:700">' + fmtUsd(c.tvl) + "</td>" +
            '<td class="num">' + share.toFixed(2) + "%</td>" +
            '<td class="num">' + (c.stables > 0 ? fmtUsd(c.stables) : "—") + "</td>" +
            '<td class="num ' + (c.d7 >= 0 ? "up" : "down") + '">' + fmtPct(c.d7) + "</td>" +
            "</tr>";
        }).join("");
      }

      var ptbody = $("tvl-proto-tbody");
      if (ptbody) {
        var plist = protocols.slice().sort(function (a, b) { return effProtoTvl(b) - effProtoTvl(a); });
        ptbody.innerHTML = plist.map(function (p, i) {
          var v = effProtoTvl(p);
          return "<tr" + (p.isAnubis ? ' class="highlight-row"' : "") + ">" +
            '<td class="num" style="text-align:left">' + (i + 1) + "</td>" +
            '<td><a href="/defi/protocols/' + p.slug + '/"><strong>' + p.name + "</strong></a></td>" +
            "<td>" + p.cat + "</td>" +
            '<td class="num" style="font-weight:700">' + fmtUsd(v) + "</td>" +
            '<td class="num">' + (v !== p.tvl ? fmtPct(((v - p.tvl) / p.tvl) * 100, 1) : "基准") + "</td>" +
            "</tr>";
        }).join("");
      }

      var chart = $("tvl-chart");
      if (chart) {
        var top6 = chains.slice().sort(function (a, b) { return b.tvl - a.tvl; }).slice(0, 6);
        var maxV = top6[0] ? top6[0].tvl : 1;
        var w = 560, rowH = 30, h = top6.length * rowH + 16;
        var bars = top6.map(function (c, i) {
          var y = 10 + i * rowH;
          var bw = Math.max(6, (c.tvl / maxV) * 340);
          var fill = i === 0 ? "#c0392b" : (i === 1 ? "#4a3524" : "#8a7860");
          return '<text x="4" y="' + (y + 15) + '" font-size="12" fill="#2e2419" font-weight="600">' + c.name + "</text>" +
            '<rect x="108" y="' + (y + 4) + '" width="' + bw.toFixed(1) + '" height="16" rx="3" fill="' + fill + '"/>' +
            '<text x="' + (116 + bw).toFixed(1) + '" y="' + (y + 16) + '" font-size="11.5" font-family="monospace" fill="#4a3524">' + fmtUsd(c.tvl) + "</text>";
        }).join("");
        chart.innerHTML = '<svg viewBox="0 0 ' + w + " " + h + '" style="width:100%;height:auto;min-width:300px" role="img" aria-label="主流公链 TVL 对比图">' + bars + "</svg>";
      }
    }

    function updateStatus() {
      var dot = $("tvl-live-dot");
      var st = $("tvl-live-status");
      if (!st) return;
      var parts = [];
      if (state.liveApi) parts.push("DeFiLlama api.llama.fi/v2/chains 已实时同步");
      if (state.liveRpc) parts.push("Anubis 6714 官方只读 RPC 实盘已核验");
      if (parts.length) {
        if (dot) dot.classList.add("ok");
        st.textContent = parts.join(" · ");
      } else {
        st.textContent = "已加载核验兜底账本快照（离线可用 · 零报错）";
      }
    }

    async function syncLive() {
      try {
        var ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
        var tm = ctrl ? setTimeout(function () { ctrl.abort(); }, 6500) : null;
        var res = await fetch("https://api.llama.fi/v2/chains", {
          headers: { Accept: "application/json" },
          signal: ctrl ? ctrl.signal : undefined
        });
        if (tm) clearTimeout(tm);
        if (res.ok) {
          var data = await res.json();
          if (Array.isArray(data) && data.length > 5) {
            var map = {};
            data.forEach(function (r) {
              if (r && r.name && Number(r.tvl) > 0) map[String(r.name).toLowerCase()] = Number(r.tvl);
            });
            chains.forEach(function (c) {
              if (c.isAnubis) return;
              var live = map[c.name.toLowerCase()];
              if (live && live > 1e6) c.tvl = live;
            });
            state.liveApi = true;
            updateStatus();
            render();
          }
        }
      } catch (_) {}

      // 官方优先只读 RPC 核验 Anubis 6714 三池储备
      async function rpc(method, params) {
        for (var i = 0; i < ANUBIS_RPCS.length; i++) {
          try {
            var r = await fetch(ANUBIS_RPCS[i], {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: method, params: params })
            });
            if (!r.ok) continue;
            var j = await r.json();
            if (j && j.result !== undefined && j.result !== null) return j.result;
          } catch (_) {}
        }
        return null;
      }
      function word(hex, idx) {
        var c = String(hex || "").replace(/^0x/, "").slice(idx * 64, (idx + 1) * 64);
        return c.length === 64 ? Number(BigInt("0x" + c)) : 0;
      }
      try {
        var resAll = await Promise.all([
          rpc("eth_blockNumber", []),
          rpc("eth_call", [{ to: PAIR_DAI, data: "0x0902f1ac" }, "latest"]),
          rpc("eth_call", [{ to: PAIR_LGNS, data: "0x0902f1ac" }, "latest"]),
          rpc("eth_call", [{ to: PAIR_GLGNS, data: "0x0902f1ac" }, "latest"])
        ]);
        if (resAll[0]) state.block = parseInt(resAll[0], 16) || state.block;
        if (resAll[1] && resAll[2] && resAll[3]) {
          var rAil = word(resAll[1], 0) / 1e18;
          var rDai = word(resAll[1], 1) / 1e18;
          if (rAil > 0 && rDai > 0) {
            var px = rDai / rAil;
            var total = rDai * 2 + (word(resAll[2], 0) / 1e18) * px * 2 + (word(resAll[3], 0) / 1e18) * px * 2;
            if (total > 1e6) {
              var ch = chains.find(function (x) { return x.isAnubis; });
              var pr = protocols.find(function (x) { return x.isAnubis; });
              if (ch) ch.tvl = total;
              if (pr) pr.tvl = total;
              state.liveRpc = true;
              updateStatus();
              render();
            }
          }
        }
      } catch (_) {}
    }

    var searchEl = $("tvl-search");
    if (searchEl) searchEl.addEventListener("input", function (e) { state.search = e.target.value; render(); });
    var sortEl = $("tvl-sort");
    if (sortEl) sortEl.addEventListener("change", function (e) { state.sort = e.target.value; render(); });
    [["tvl-chk-staking", "staking"], ["tvl-chk-borrowed", "borrowed"], ["tvl-chk-double", "dbl"]].forEach(function (pair) {
      var el = $(pair[0]);
      if (el) el.addEventListener("change", function (e) { state[pair[1]] = e.target.checked; render(); });
    });

    render();
    updateStatus();
    syncLive();
    bindCopyAndPrint(function () {
      var total = chains.reduce(function (s, c) { return s + c.tvl; }, 0);
      return "【燃灯账房 · 全链 TVL 账本摘要】\n追踪公链总 TVL：" + fmtUsd(total) + "\nAnubis 6714 实盘区块：#" + state.block + "\n数据页：https://rdzhangfang.com/products/defillama-tvl/";
    });
  }

  /* ============================================================
     2. Uniswap AMM 无常损失（Impermanent Loss）精准算盘
     ============================================================ */
  function initUniswapIl() {
    function calc() {
      var capital = Math.max(100, num("il-capital", 10000));
      var mult = clamp(num("il-mult", 2.0), 0.1, 10);
      var apr = clamp(num("il-apr", 24), 0, 500);
      var days = clamp(num("il-days", 90), 1, 1825);
      var exitTax = clamp(num("il-tax", 0), 0, 20);

      setText("il-mult-out", mult.toFixed(2) + "× (" + fmtPct((mult - 1) * 100, 0) + ")");

      var ilRatio = (2 * Math.sqrt(mult)) / (1 + mult) - 1; // <= 0
      var ilPct = ilRatio * 100;
      var hodlVal = (capital / 2) * (1 + mult);
      var lpNoFee = capital * Math.sqrt(mult);
      var ilDollar = lpNoFee - hodlVal;
      var feeEarned = capital * (apr / 100) * (days / 365);
      var grossLp = lpNoFee + feeEarned;
      var taxCost = grossLp * (exitTax / 100);
      var netLp = grossLp - taxCost;
      var netVsHodl = netLp - hodlVal;
      var dailyFeePct = apr / 365;
      var breakDays = dailyFeePct > 0 ? Math.abs(ilPct) / dailyFeePct : Infinity;

      setText("il-kpi-pct", fmtPct(ilPct, 2));
      setText("il-kpi-dollar", fmtUsd(ilDollar));
      setText("il-kpi-fee", fmtUsd(feeEarned));
      setText("il-kpi-net", fmtUsd(netLp));
      setText("il-kpi-diff", (netVsHodl >= 0 ? "跑赢死拿 " : "跑输死拿 ") + fmtUsd(Math.abs(netVsHodl)));
      setText("il-kpi-break", Number.isFinite(breakDays) ? Math.ceil(breakDays) + " 天" : "无法回本");

      var banner = $("il-banner");
      if (banner) {
        if (netVsHodl >= 0) {
          banner.className = "status-banner safe";
          banner.innerHTML = '<span class="light-dot"></span><span>当前参数下：手续费收入已覆盖无常损失，做市净收益比单纯持有（HODL）多 ' + fmtUsd(netVsHodl) + "。</span>";
        } else {
          banner.className = "status-banner warn";
          banner.innerHTML = '<span class="light-dot"></span><span>警戒：币价变动 ' + mult.toFixed(2) + "× 导致无常损失 " + fmtPct(ilPct, 2) + "，当前 " + days + " 天手续费尚未填平差额，还需约 " + (Number.isFinite(breakDays) ? Math.ceil(breakDays) : "∞") + " 天才可盈亏平衡。</span>";
        }
      }

      var tbody = $("il-compare-tbody");
      if (tbody) {
        var rows = [
          ["单纯持有（HODL 50/50）", fmtUsd(capital), "$0.00", "0.00%", fmtUsd(hodlVal)],
          ["传统双币 AMM 做市（需自配双币）", fmtUsd(capital), fmtUsd(feeEarned), fmtPct(ilPct, 2), fmtUsd(netLp)],
          ["单币 LP 拼车（零配对门槛参考 #/lpmatch）", "单币投入折合 " + fmtUsd(capital), "免自配另一半币种，按池分成", "入池后仍按价格变化产生 IL", "少筹 50% 配对资金，退出按净值核算"]
        ];
        tbody.innerHTML = rows.map(function (r, idx) {
          return "<tr" + (idx === 2 ? ' class="highlight-row"' : "") + ">" +
            "<td>" + r[0] + "</td><td class='num'>" + r[1] + "</td><td class='num'>" + r[2] + "</td><td class='num'>" + r[3] + "</td><td class='num'>" + r[4] + "</td></tr>";
        }).join("");
      }

      // SVG IL 曲线
      var chart = $("il-chart");
      if (chart) {
        var w = 540, h = 185, pL = 52, pR = 18, pT = 16, pB = 28;
        var xs = [0.2, 0.35, 0.5, 0.75, 1.0, 1.25, 1.5, 2.0, 2.5, 3.0, 4.0, 5.0];
        function mapX(m) {
          var t = (Math.log(m) - Math.log(0.2)) / (Math.log(5.0) - Math.log(0.2));
          return pL + clamp(t, 0, 1) * (w - pL - pR);
        }
        function mapY(pct) {
          // pct in [-35, 0]
          var t = clamp(Math.abs(pct) / 35, 0, 1);
          return pT + t * (h - pT - pB);
        }
        var pathD = xs.map(function (m, idx) {
          var ilp = ((2 * Math.sqrt(m)) / (1 + m) - 1) * 100;
          return (idx === 0 ? "M" : "L") + mapX(m).toFixed(1) + "," + mapY(ilp).toFixed(1);
        }).join(" ");
        var curX = mapX(clamp(mult, 0.2, 5.0));
        var curY = mapY(ilPct);
        var grid = [0, -10, -20, -30].map(function (g) {
          var y = mapY(g);
          return '<line x1="' + pL + '" y1="' + y.toFixed(1) + '" x2="' + (w - pR) + '" y2="' + y.toFixed(1) + '" stroke="#ded3ba" stroke-dasharray="3,3"/>' +
            '<text x="' + (pL - 6) + '" y="' + (y + 4).toFixed(1) + '" text-anchor="end" font-size="11" font-family="monospace" fill="#6b5742">' + g + "%</text>";
        }).join("");
        var ticks = [0.25, 0.5, 1, 2, 3, 5].map(function (m) {
          var x = mapX(m);
          return '<text x="' + x.toFixed(1) + '" y="' + (h - 8) + '" text-anchor="middle" font-size="11" font-family="monospace" fill="#6b5742">' + m + "×</text>";
        }).join("");
        chart.innerHTML = '<svg viewBox="0 0 ' + w + " " + h + '" style="width:100%;height:auto;min-width:290px" role="img" aria-label="无常损失价格倍数曲线">' +
          grid + ticks +
          '<path d="' + pathD + '" fill="none" stroke="#c0392b" stroke-width="2.4"/>' +
          '<circle cx="' + curX.toFixed(1) + '" cy="' + curY.toFixed(1) + '" r="6" fill="#c0392b" stroke="#fffdf6" stroke-width="2"/>' +
          '<text x="' + clamp(curX + 8, pL + 10, w - 110).toFixed(1) + '" y="' + clamp(curY - 8, 26, h - 36).toFixed(1) + '" font-size="11.5" font-family="monospace" font-weight="700" fill="#a02f23">' + mult.toFixed(2) + "× · " + fmtPct(ilPct, 2) + "</text>" +
          "</svg>";
      }
    }

    ["il-capital", "il-mult", "il-apr", "il-days", "il-tax"].forEach(function (id) {
      var el = $(id);
      if (el) el.addEventListener("input", calc);
    });
    document.querySelectorAll("[data-il-preset]").forEach(function (b) {
      b.addEventListener("click", function () {
        var el = $("il-mult");
        if (el) { el.value = b.dataset.ilPreset; calc(); }
      });
    });
    calc();
    bindCopyAndPrint(function () {
      return "【燃灯账房 · AMM 无常损失算盘】\n投入本金：" + fmtUsd(num("il-capital", 10000)) + " | 价格倍数：" + num("il-mult", 2) + "×\n无常损失：" + ($("il-kpi-pct") ? $("il-kpi-pct").textContent : "") + " | 盈亏平衡天数：" + ($("il-kpi-break") ? $("il-kpi-break").textContent : "") + "\n网址：https://rdzhangfang.com/products/uniswap-il/";
    });
  }

  /* ============================================================
     3. Pendle PT 锁息与 YT 杠杆积分拆解计算器
     ============================================================ */
  function initPendleYield() {
    function calc() {
      var principal = Math.max(100, num("pd-capital", 10000));
      var underApy = clamp(num("pd-under", 12), 0, 200);
      var impApy = clamp(num("pd-imp", 15), 0.5, 200);
      var days = clamp(num("pd-days", 120), 7, 730);
      var ptsApy = clamp(num("pd-pts", 8), 0, 200);

      var t = days / 365;
      var ptPrice = 1 / Math.pow(1 + impApy / 100, t);
      var ytPrice = Math.max(0.002, 1 - ptPrice);
      var ytLev = 1 / ytPrice;

      // 策略 A: PT 锁息
      var ptTokens = principal / ptPrice;
      var ptProfit = ptTokens - principal;
      var ptRoi = (ptProfit / principal) * 100;

      // 策略 B: YT 杠杆收益 + 积分（到期本金归零）
      var ytTokens = principal / ytPrice;
      var realizedRatePeriod = Math.pow(1 + underApy / 100, t) - 1;
      var ptsRatePeriod = (ptsApy / 100) * t;
      var ytGrossYield = ytTokens * realizedRatePeriod;
      var ytPtsValue = ytTokens * ptsRatePeriod;
      var ytTotalBack = ytGrossYield + ytPtsValue;
      var ytNetProfit = ytTotalBack - principal;
      var ytRoi = (ytNetProfit / principal) * 100;

      // 临界点：YT 保本需综合年化 ≈ Implied APY；YT 翻倍（+100%）需产出 = 2 * ytPrice
      var breakTotalApy = impApy;
      var doublePeriodNeeded = 2 * ytPrice;
      var doubleApy = (Math.pow(1 + doublePeriodNeeded, 1 / t) - 1) * 100;

      setText("pd-kpi-pt-price", ptPrice.toFixed(4) + " / " + ytPrice.toFixed(4));
      setText("pd-kpi-pt-profit", fmtUsd(ptProfit));
      setText("pd-kpi-pt-sub", "锁息 ROI " + fmtPct(ptRoi, 2) + "（到期 1:1 兑付）");
      setText("pd-kpi-yt-net", fmtUsd(ytNetProfit));
      setText("pd-kpi-yt-sub", "YT 杠杆 " + ytLev.toFixed(1) + "× · ROI " + fmtPct(ytRoi, 1));
      setText("pd-kpi-break", fmtPlainPct(breakTotalApy, 1) + " / " + fmtPlainPct(doubleApy, 1));

      var banner = $("pd-banner");
      if (banner) {
        if (underApy + ptsApy < impApy) {
          banner.className = "status-banner danger";
          banner.innerHTML = '<span class="light-dot"></span><span>YT 亏损警报：预期综合年化（' + (underApy + ptsApy).toFixed(1) + "%）低于市场隐含年化（" + impApy.toFixed(1) + "%），买 YT 到期将亏损 " + fmtUsd(Math.abs(ytNetProfit)) + "；此时买 PT 锁固定收益更划算。</span>";
        } else {
          banner.className = "status-banner safe";
          banner.innerHTML = '<span class="light-dot"></span><span>YT 正预期：预期综合年化（' + (underApy + ptsApy).toFixed(1) + "%）高于隐含年化（" + impApy.toFixed(1) + "%），YT 净盈亏预估 " + fmtUsd(ytNetProfit) + "（注意：YT 到期本金归零，积分兑现具不确定性）。</span>";
        }
      }

      var tbody = $("pd-scenario-tbody");
      if (tbody) {
        var mults = [0.5, 0.8, 1.0, 1.5, 2.0];
        tbody.innerHTML = mults.map(function (m) {
          var testApy = impApy * m;
          var back = ytTokens * (Math.pow(1 + testApy / 100, t) - 1);
          var net = back - principal;
          var roi = (net / principal) * 100;
          var tag = m < 1 ? '<span class="down">亏损</span>' : (m === 1 ? "保本临界" : '<span class="up">盈利</span>');
          return "<tr" + (m === 1 ? ' class="highlight-row"' : "") + ">" +
            "<td>" + fmtPlainPct(testApy, 1) + "（隐含 " + m.toFixed(1) + "×）</td>" +
            '<td class="num">' + fmtUsd(ptProfit) + "</td>" +
            '<td class="num">' + fmtUsd(back) + "</td>" +
            '<td class="num ' + (net >= 0 ? "up" : "down") + '">' + fmtUsd(net) + " (" + fmtPct(roi, 0) + ")</td>" +
            '<td class="num">' + tag + "</td></tr>";
        }).join("");
      }

      var chart = $("pd-chart");
      if (chart) {
        var maxV = Math.max(principal + ptProfit, ytTotalBack, principal) * 1.1;
        var bars = [
          { label: "投入本金", val: principal, fill: "#8a7860" },
          { label: "买 PT 到期到手", val: principal + ptProfit, fill: "#3f6b4f" },
          { label: "买 YT 预期总回收", val: ytTotalBack, fill: ytNetProfit >= 0 ? "#c0392b" : "#b07a1e" }
        ];
        var w = 520, h = 115;
        chart.innerHTML = '<svg viewBox="0 0 ' + w + " " + h + '" style="width:100%;height:auto;min-width:280px" role="img" aria-label="PT 与 YT 到期回收对比">' +
          bars.map(function (b, i) {
            var y = 12 + i * 33;
            var bw = Math.max(6, (b.val / maxV) * 290);
            return '<text x="4" y="' + (y + 15) + '" font-size="12" fill="#2e2419" font-weight="600">' + b.label + "</text>" +
              '<rect x="135" y="' + (y + 3) + '" width="' + bw.toFixed(1) + '" height="18" rx="3" fill="' + b.fill + '"/>' +
              '<text x="' + (142 + bw).toFixed(1) + '" y="' + (y + 16) + '" font-size="11.5" font-family="monospace" fill="#4a3524">' + fmtUsd(b.val) + "</text>";
          }).join("") + "</svg>";
      }
    }

    ["pd-capital", "pd-under", "pd-imp", "pd-days", "pd-pts"].forEach(function (id) {
      var el = $(id);
      if (el) el.addEventListener("input", calc);
    });
    document.querySelectorAll("[data-pd-preset]").forEach(function (b) {
      b.addEventListener("click", function () {
        var p = b.dataset.pdPreset.split(",");
        if ($("pd-under")) $("pd-under").value = p[0];
        if ($("pd-imp")) $("pd-imp").value = p[1];
        if ($("pd-days")) $("pd-days").value = p[2];
        if ($("pd-pts")) $("pd-pts").value = p[3];
        calc();
      });
    });
    calc();
    bindCopyAndPrint(function () {
      return "【燃灯账房 · Pendle PT/YT 拆解算盘】\nPT 锁息净收益：" + ($("pd-kpi-pt-profit") ? $("pd-kpi-pt-profit").textContent : "") + " | YT 预期净盈亏：" + ($("pd-kpi-yt-net") ? $("pd-kpi-yt-net").textContent : "") + "\n网址：https://rdzhangfang.com/products/pendle-yield/";
    });
  }

  /* ============================================================
     4. Aave 链上借贷健康系数（Health Factor）与清算价算盘
     ============================================================ */
  function initAaveHealth() {
    function calc() {
      var qty = Math.max(0.0001, num("aa-qty", 10));
      var price = Math.max(0.01, num("aa-price", 3200));
      var lt = clamp(num("aa-lt", 82.5), 20, 97);
      var debt = Math.max(1, num("aa-debt", 15000));
      var apr = clamp(num("aa-apr", 6.5), 0, 120);
      var days = clamp(num("aa-days", 90), 1, 1095);

      var collVal = qty * price;
      var interest = debt * (apr / 100) * (days / 365);
      var debtEnd = debt + interest;
      var hf = (collVal * (lt / 100)) / debt;
      var hfEnd = (collVal * (lt / 100)) / debtEnd;
      var liqPrice = debt / (qty * (lt / 100));
      var liqPriceEnd = debtEnd / (qty * (lt / 100));
      var dropBuffer = (1 - liqPrice / price) * 100;
      var ltvNow = (debt / collVal) * 100;

      setText("aa-coll-val", fmtUsd(collVal));
      setText("aa-kpi-hf", hf.toFixed(2));
      setText("aa-kpi-hf-sub", days + " 天后含息 HF " + hfEnd.toFixed(2));
      setText("aa-kpi-liq", fmtUsd(liqPrice, 2));
      setText("aa-kpi-liq-sub", "含息清算价 " + fmtUsd(liqPriceEnd, 2));
      setText("aa-kpi-drop", dropBuffer > 0 ? "-" + dropBuffer.toFixed(1) + "%" : "已触发清算");
      setText("aa-kpi-int", fmtUsd(interest));
      setText("aa-kpi-ltv", "当前 LTV " + ltvNow.toFixed(1) + "% / 阈值 " + lt.toFixed(1) + "%");

      var banner = $("aa-banner");
      var hfEl = $("aa-kpi-hf");
      if (banner) {
        if (hf <= 1.0) {
          banner.className = "status-banner danger";
          banner.innerHTML = '<span class="light-dot"></span><span>红灯 · 已达爆仓清算线（HF ≤ 1.00）：链上清算机器人可立即折价拍卖抵押物并扣除清算罚金！</span>';
          if (hfEl) hfEl.className = "kpi-val down";
        } else if (hf < 1.25) {
          banner.className = "status-banner danger";
          banner.innerHTML = '<span class="light-dot"></span><span>高危红灯（HF ' + hf.toFixed(2) + "）：抵押品再跌 " + dropBuffer.toFixed(1) + "% 即触发强制清算，请立即补仓或部分还款。</span>";
          if (hfEl) hfEl.className = "kpi-val down";
        } else if (hf < 1.8) {
          banner.className = "status-banner warn";
          banner.innerHTML = '<span class="light-dot"></span><span>警戒黄灯（HF ' + hf.toFixed(2) + "）：安全垫为 -" + dropBuffer.toFixed(1) + "%，剧烈插针行情仍具清算风险。</span>";
          if (hfEl) hfEl.className = "kpi-val warn";
        } else {
          banner.className = "status-banner safe";
          banner.innerHTML = '<span class="light-dot"></span><span>健康绿灯（HF ' + hf.toFixed(2) + "）：可承受 -" + dropBuffer.toFixed(1) + "% 跌幅，仍需关注借款利率上升。</span>";
          if (hfEl) hfEl.className = "kpi-val up";
        }
      }

      // 压力测试表
      var tbody = $("aa-stress-tbody");
      if (tbody) {
        var drops = [0, -10, -20, -30, -40, -50];
        tbody.innerHTML = drops.map(function (d) {
          var p = price * (1 + d / 100);
          var v = qty * p;
          var h = (v * (lt / 100)) / debtEnd;
          var st = h <= 1 ? '<span class="down">触发清算</span>' : (h < 1.25 ? '<span class="down">高危</span>' : (h < 1.8 ? '<span class="warn-txt">警戒</span>' : '<span class="up">安全</span>'));
          return "<tr" + (h <= 1 ? ' class="highlight-row"' : "") + ">" +
            "<td>" + (d === 0 ? "当前价格" : "下跌 " + d + "%") + "</td>" +
            '<td class="num">' + fmtUsd(p, 2) + "</td>" +
            '<td class="num">' + fmtUsd(v) + "</td>" +
            '<td class="num" style="font-weight:700">' + h.toFixed(2) + "</td>" +
            '<td class="num">' + st + "</td></tr>";
        }).join("");
      }

      // SVG 仪表盘
      var chart = $("aa-chart");
      if (chart) {
        var ratio = clamp((hf - 0.8) / 2.2, 0, 1);
        var angle = -180 + ratio * 180;
        var rad = (angle * Math.PI) / 180;
        var cx = 160, cy = 128, r = 96;
        var nx = cx + Math.cos(rad) * 78;
        var ny = cy + Math.sin(rad) * 78;
        var col = hf < 1.25 ? "#c0392b" : (hf < 1.8 ? "#b07a1e" : "#3f6b4f");
        chart.innerHTML = '<svg viewBox="0 0 320 150" style="width:100%;max-width:340px;margin:0 auto;display:block" role="img" aria-label="健康系数仪表盘">' +
          '<path d="M 64 128 A 96 96 0 0 1 118 42" fill="none" stroke="#c0392b" stroke-width="14"/>' +
          '<path d="M 118 42 A 96 96 0 0 1 202 42" fill="none" stroke="#b07a1e" stroke-width="14"/>' +
          '<path d="M 202 42 A 96 96 0 0 1 256 128" fill="none" stroke="#3f6b4f" stroke-width="14"/>' +
          '<line x1="' + cx + '" y1="' + cy + '" x2="' + nx.toFixed(1) + '" y2="' + ny.toFixed(1) + '" stroke="#2e2419" stroke-width="4" stroke-linecap="round"/>' +
          '<circle cx="' + cx + '" cy="' + cy + '" r="7" fill="' + col + '"/>' +
          '<text x="' + cx + '" y="108" text-anchor="middle" font-size="22" font-family="monospace" font-weight="700" fill="' + col + '">HF ' + hf.toFixed(2) + "</text>" +
          '<text x="58" y="144" font-size="11" fill="#a02f23">1.0 清算</text>' +
          '<text x="160" y="24" text-anchor="middle" font-size="11" fill="#b07a1e">1.5 警戒</text>' +
          '<text x="262" y="144" text-anchor="end" font-size="11" fill="#3f6b4f">3.0+ 安全</text>' +
          "</svg>";
      }
    }

    ["aa-qty", "aa-price", "aa-lt", "aa-debt", "aa-apr", "aa-days"].forEach(function (id) {
      var el = $(id);
      if (el) el.addEventListener("input", calc);
    });
    document.querySelectorAll("[data-aa-preset]").forEach(function (b) {
      b.addEventListener("click", function () {
        var p = b.dataset.aaPreset.split(",");
        if ($("aa-qty")) $("aa-qty").value = p[0];
        if ($("aa-price")) $("aa-price").value = p[1];
        if ($("aa-lt")) $("aa-lt").value = p[2];
        if ($("aa-debt")) $("aa-debt").value = p[3];
        calc();
      });
    });
    calc();
    bindCopyAndPrint(function () {
      return "【燃灯账房 · 借贷健康系数算盘】\n健康系数 HF：" + ($("aa-kpi-hf") ? $("aa-kpi-hf").textContent : "") + " | 爆仓清算价：" + ($("aa-kpi-liq") ? $("aa-kpi-liq").textContent : "") + " | 跌幅警戒线：" + ($("aa-kpi-drop") ? $("aa-kpi-drop").textContent : "") + "\n网址：https://rdzhangfang.com/products/aave-health/";
    });
  }

  /* ============================================================
     5. Lido 流动性质押复利 APY 长期收益账本
     ============================================================ */
  function initLidoStaking() {
    function calc() {
      var principal = Math.max(100, num("ld-capital", 10000));
      var apr = clamp(num("ld-apr", 3.4), 0, 200);
      var feePct = clamp(num("ld-fee", 10), 0, 50);
      var years = clamp(Math.round(num("ld-years", 5)), 1, 10);
      var freq = Math.max(1, num("ld-freq", 365));
      var pxChg = clamp(num("ld-px", 0), -80, 300);

      var netApr = apr * (1 - feePct / 100);
      var netApy = (Math.pow(1 + (netApr / 100) / freq, freq) - 1) * 100;

      var rows = [];
      var bal = principal;
      var totalFee = 0;
      for (var y = 1; y <= years; y++) {
        var startBal = bal;
        var endGross = startBal * Math.pow(1 + (apr / 100) / freq, freq);
        var endNet = startBal * Math.pow(1 + (netApr / 100) / freq, freq);
        var netGain = endNet - startBal;
        var feeLoss = endGross - endNet;
        totalFee += feeLoss;
        bal = endNet;
        rows.push({ y: y, start: startBal, gross: endGross - startBal, fee: feeLoss, net: netGain, end: endNet, cumRoi: ((endNet - principal) / principal) * 100 });
      }

      var finalUsd = bal * (1 + pxChg / 100);
      var totalNetGain = bal - principal;

      setText("ld-kpi-apy", fmtPlainPct(netApy, 2));
      setText("ld-kpi-apy-sub", "名义 " + apr.toFixed(2) + "% 扣抽成 " + feePct.toFixed(0) + "%");
      setText("ld-kpi-end", fmtUsd(bal));
      setText("ld-kpi-gain", fmtUsd(totalNetGain));
      setText("ld-kpi-fee", fmtUsd(totalFee));
      setText("ld-kpi-usd", fmtUsd(finalUsd));
      setText("ld-kpi-usd-sub", "按币价变动 " + fmtPct(pxChg, 0) + " 折算");

      var tbody = $("ld-year-tbody");
      if (tbody) {
        tbody.innerHTML = rows.map(function (r) {
          var isMark = r.y === 1 || r.y === 3 || r.y === 5;
          return "<tr" + (isMark ? ' class="highlight-row"' : "") + ">" +
            "<td>第 " + r.y + " 年" + (isMark ? " ★" : "") + "</td>" +
            '<td class="num">' + fmtUsd(r.start) + "</td>" +
            '<td class="num down">-' + fmtUsd(r.fee) + "</td>" +
            '<td class="num up">+' + fmtUsd(r.net) + "</td>" +
            '<td class="num" style="font-weight:700">' + fmtUsd(r.end) + "</td>" +
            '<td class="num up">' + fmtPct(r.cumRoi, 2) + "</td></tr>";
        }).join("");
      }

      var chart = $("ld-chart");
      if (chart) {
        var w = 520, h = 175, pL = 56, pR = 14, pT = 16, pB = 26;
        var maxV = (rows[rows.length - 1] ? rows[rows.length - 1].end : principal) * 1.08;
        var slot = (w - pL - pR) / rows.length;
        var bw = Math.min(36, slot * 0.62);
        var svgBars = rows.map(function (r, idx) {
          var x = pL + idx * slot + (slot - bw) / 2;
          var totalH = (r.end / maxV) * (h - pT - pB);
          var prinH = (principal / maxV) * (h - pT - pB);
          var yEnd = h - pB - totalH;
          var yPrin = h - pB - prinH;
          return '<rect x="' + x.toFixed(1) + '" y="' + yPrin.toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + prinH.toFixed(1) + '" fill="#8a7860"/>' +
            '<rect x="' + x.toFixed(1) + '" y="' + yEnd.toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + Math.max(1, totalH - prinH).toFixed(1) + '" fill="#3f6b4f"/>' +
            '<text x="' + (x + bw / 2).toFixed(1) + '" y="' + (h - 8) + '" text-anchor="middle" font-size="11" fill="#4a3524">Y' + r.y + "</text>";
        }).join("");
        chart.innerHTML = '<svg viewBox="0 0 ' + w + " " + h + '" style="width:100%;height:auto;min-width:280px" role="img" aria-label="流动性质押逐年复利堆积图">' +
          '<line x1="' + pL + '" y1="' + (h - pB) + '" x2="' + (w - pR) + '" y2="' + (h - pB) + '" stroke="#c9bda2"/>' +
          '<text x="' + (pL - 6) + '" y="' + (pT + 6) + '" text-anchor="end" font-size="10.5" font-family="monospace" fill="#6b5742">' + fmtUsd(maxV) + "</text>" +
          svgBars + "</svg>";
      }
    }

    ["ld-capital", "ld-apr", "ld-fee", "ld-years", "ld-freq", "ld-px"].forEach(function (id) {
      var el = $(id);
      if (el) el.addEventListener("input", calc);
      if (el) el.addEventListener("change", calc);
    });
    document.querySelectorAll("[data-ld-preset]").forEach(function (b) {
      b.addEventListener("click", function () {
        var p = b.dataset.ldPreset.split(",");
        if ($("ld-apr")) $("ld-apr").value = p[0];
        if ($("ld-fee")) $("ld-fee").value = p[1];
        calc();
      });
    });
    calc();
    bindCopyAndPrint(function () {
      return "【燃灯账房 · 流动性质押复利账本】\n净复利 APY：" + ($("ld-kpi-apy") ? $("ld-kpi-apy").textContent : "") + " | 期末本息：" + ($("ld-kpi-end") ? $("ld-kpi-end").textContent : "") + " | 累计节点抽成：" + ($("ld-kpi-fee") ? $("ld-kpi-fee").textContent : "") + "\n网址：https://rdzhangfang.com/products/lido-staking/";
    });
  }

  /* ============================================================
     6. EigenLayer 再质押多重收益与罚没风险边界测算器
     ============================================================ */
  function initEigenlayerRestaking() {
    function calc() {
      var capital = Math.max(100, num("eg-capital", 15000));
      var baseApr = clamp(num("eg-base", 3.2), 0, 50);
      var avsApr = clamp(num("eg-avs", 2.8), 0, 100);
      var ptsApr = clamp(num("eg-pts", 4.5), 0, 150);
      var lrtFee = clamp(num("eg-fee", 10), 0, 40);
      var months = clamp(num("eg-months", 12), 1, 60);
      var slashPct = clamp(num("eg-slash", 5), 0.5, 50);
      var depegPct = clamp(num("eg-depeg", 2), 0, 30);

      var t = months / 12;
      var baseGain = capital * (baseApr / 100) * t;
      var avsNetApr = avsApr * (1 - lrtFee / 100);
      var avsGain = capital * (avsNetApr / 100) * t;
      var ptsGain = capital * (ptsApr / 100) * t;
      var totalApr = baseApr + avsNetApr + ptsApr;
      var totalGain = baseGain + avsGain + ptsGain;

      var slashLoss = capital * (slashPct / 100);
      var depegLoss = capital * (depegPct / 100);
      var extraApr = avsNetApr + ptsApr;
      var slashPaybackMonths = extraApr > 0 ? (slashPct / extraApr) * 12 : Infinity;
      var netAfterSlash = totalGain - slashLoss;

      setText("eg-kpi-apr", fmtPlainPct(totalApr, 2));
      setText("eg-kpi-gain", fmtUsd(totalGain));
      setText("eg-kpi-slash", "-" + fmtUsd(slashLoss));
      setText("eg-kpi-payback", Number.isFinite(slashPaybackMonths) ? slashPaybackMonths.toFixed(1) + " 个月" : "无法回本");

      var banner = $("eg-banner");
      if (banner) {
        if (slashPaybackMonths > 18) {
          banner.className = "status-banner danger";
          banner.innerHTML = '<span class="light-dot"></span><span>风险边界偏窄：一旦触发 ' + slashPct.toFixed(1) + "% 罚没（-" + fmtUsd(slashLoss) + "），仅靠再质押附加收益需 " + slashPaybackMonths.toFixed(1) + " 个月才能回本。</span>";
        } else {
          banner.className = "status-banner warn";
          banner.innerHTML = '<span class="light-dot"></span><span>收益拆解提示：基础质押收益仅 ' + fmtUsd(baseGain) + "，其余 " + fmtUsd(avsGain + ptsGain) + " 来自 AVS 与非确定性积分；单次 " + slashPct.toFixed(1) + "% 罚没需 " + slashPaybackMonths.toFixed(1) + " 个月附加收益覆盖。</span>";
        }
      }

      var tbody = $("eg-tbody");
      if (tbody) {
        var rows = [
          ["第 1 层 · 基础共识质押", fmtPlainPct(baseApr, 2), fmtUsd(baseGain), "相对稳定（随链上活跃度浮动）"],
          ["第 2 层 · AVS 主动验证附加（扣 LRT 费）", fmtPlainPct(avsNetApr, 2), fmtUsd(avsGain), "受 AVS 需求与罚没条款约束"],
          ["第 3 层 · 生态积分折算预期", fmtPlainPct(ptsApr, 2), fmtUsd(ptsGain), "高不确定性（TGE 估值与锁仓风险）"],
          ["压力扣减 · 单次罚没 Slashing (" + slashPct.toFixed(1) + "%)", "-" + fmtPlainPct(slashPct, 1), "-" + fmtUsd(slashLoss), "节点双签/离线导致本金扣减"],
          ["压力扣减 · LRT 退出折价 (" + depegPct.toFixed(1) + "%)", "-" + fmtPlainPct(depegPct, 1), "-" + fmtUsd(depegLoss), "7–14 天退出队列期间二级折价"],
          ["最坏单次罚没后净结果（不含折价）", fmtPlainPct((netAfterSlash / capital) * 100, 2), fmtUsd(netAfterSlash), netAfterSlash >= 0 ? "期内收益勉强覆盖" : "本金出现净亏损"]
        ];
        tbody.innerHTML = rows.map(function (r, i) {
          return "<tr" + (i === 5 ? ' class="highlight-row"' : "") + "><td>" + r[0] + '</td><td class="num">' + r[1] + '</td><td class="num ' + (i >= 3 ? "down" : "up") + '">' + r[2] + "</td><td>" + r[3] + "</td></tr>";
        }).join("");
      }

      var chart = $("eg-chart");
      if (chart) {
        var maxV = Math.max(totalGain, slashLoss + depegLoss, 100) * 1.15;
        var items = [
          { label: "基础质押收益", val: baseGain, fill: "#3f6b4f" },
          { label: "AVS + 积分附加", val: avsGain + ptsGain, fill: "#b07a1e" },
          { label: "单次罚没损失", val: slashLoss, fill: "#c0392b" },
          { label: "LRT 二级折价风险", val: depegLoss, fill: "#6b5742" }
        ];
        var w = 520, h = 142;
        chart.innerHTML = '<svg viewBox="0 0 ' + w + " " + h + '" style="width:100%;height:auto;min-width:280px" role="img" aria-label="再质押收益与风险边界对比">' +
          items.map(function (it, i) {
            var y = 10 + i * 32;
            var bw = Math.max(5, (it.val / maxV) * 280);
            return '<text x="4" y="' + (y + 15) + '" font-size="11.5" fill="#2e2419" font-weight="600">' + it.label + "</text>" +
              '<rect x="138" y="' + (y + 3) + '" width="' + bw.toFixed(1) + '" height="17" rx="3" fill="' + it.fill + '"/>' +
              '<text x="' + (145 + bw).toFixed(1) + '" y="' + (y + 15) + '" font-size="11.5" font-family="monospace" fill="#4a3524">' + fmtUsd(it.val) + "</text>";
          }).join("") + "</svg>";
      }
    }

    ["eg-capital", "eg-base", "eg-avs", "eg-pts", "eg-fee", "eg-months", "eg-slash", "eg-depeg"].forEach(function (id) {
      var el = $(id);
      if (el) el.addEventListener("input", calc);
    });
    calc();
    bindCopyAndPrint(function () {
      return "【燃灯账房 · 再质押收益与罚没边界测算】\n综合参考年化：" + ($("eg-kpi-apr") ? $("eg-kpi-apr").textContent : "") + " | 罚没回本周期：" + ($("eg-kpi-payback") ? $("eg-kpi-payback").textContent : "") + "\n网址：https://rdzhangfang.com/products/eigenlayer-restaking/";
    });
  }

  /* ============================================================
     7. Ethena 稳定币基差生息（USDe/sUSDe）与保守理财对照表
     ============================================================ */
  function initEthenaStableyield() {
    function calc() {
      var capital = Math.max(100, num("et-capital", 20000));
      var months = clamp(num("et-months", 12), 1, 36);
      var susdeApy = clamp(num("et-susde", 11.4), 0, 80);
      var rwaApy = clamp(num("et-rwa", 5.2), 0, 20);
      var bankApy = clamp(num("et-bank", 4.2), 0, 15);
      var poolApy = clamp(num("et-pool", 7.5), 0, 50);
      var lpApy = clamp(num("et-lp", 32.2), 0, 180);
      var negFund = $("et-neg-funding") ? $("et-neg-funding").checked : false;

      var effSusde = negFund ? 0 : susdeApy;
      var strategies = [
        { name: "美元定期存款（银行）", apy: bankApy, risk: 1.5, lock: "定期 3–12 月", note: "法币信用，无链上合约风险" },
        { name: "链上美债 RWA / sUSDS", apy: rwaApy, risk: 2.8, lock: "随时赎回", note: "底层国债收益，含合约/发行方风险" },
        { name: "主流稳定币 DEX 池", apy: poolApy, risk: 4.5, lock: "随时撤池", note: "赚取交易手续费，含局部脱锚风险" },
        { name: "Ethena sUSDe 基差生息", apy: effSusde, risk: 6.2, lock: "7 天冷却期", note: negFund ? "【压力】熊市负费率期收益归零" : "Delta 中性永续资金费率套利" },
        { name: "单币 LP 拼车（参考 #/lpmatch）", apy: lpApy, risk: 8.0, lock: "按池退出", note: "免双币配对；收益波动且不保本" }
      ];

      var susdeMonthly = (capital * (effSusde / 100)) / 12;
      var susdeTotal = capital * Math.pow(1 + effSusde / 100, months / 12) - capital;
      var lpMonthly = (capital * (lpApy / 100)) / 12;

      setText("et-kpi-susde-m", fmtUsd(susdeMonthly));
      setText("et-kpi-susde-t", fmtUsd(susdeTotal));
      setText("et-kpi-lp-m", fmtUsd(lpMonthly));
      setText("et-kpi-spread", fmtPct(effSusde - rwaApy, 2));

      var tbody = $("et-tbody");
      if (tbody) {
        tbody.innerHTML = strategies.map(function (s, idx) {
          var mPay = (capital * (s.apy / 100)) / 12;
          var endVal = capital * Math.pow(1 + s.apy / 100, months / 12);
          return "<tr" + (idx >= 3 ? ' class="highlight-row"' : "") + ">" +
            "<td><strong>" + s.name + "</strong><div style='font-size:.75rem;color:var(--ink-3)'>" + s.note + "</div></td>" +
            '<td class="num up">' + fmtPlainPct(s.apy, 2) + "</td>" +
            '<td class="num">' + fmtUsd(mPay) + "/月</td>" +
            '<td class="num" style="font-weight:700">' + fmtUsd(endVal) + "</td>" +
            '<td class="num">' + s.risk.toFixed(1) + " / 10</td>" +
            "<td>" + s.lock + "</td></tr>";
        }).join("");
      }

      // 风险-收益四象限 SVG
      var chart = $("et-chart");
      if (chart) {
        var w = 520, h = 210, pL = 48, pR = 24, pT = 18, pB = 32;
        var maxApy = Math.max(40, lpApy * 1.15, effSusde * 1.2);
        var midX = pL + (w - pL - pR) * 0.5;
        var midY = pT + (h - pT - pB) * 0.5;
        var dots = strategies.map(function (s, idx) {
          var x = pL + (s.risk / 10) * (w - pL - pR);
          var y = h - pB - (clamp(s.apy / maxApy, 0, 1)) * (h - pT - pB);
          var col = idx === 3 ? "#c0392b" : (idx === 4 ? "#3f6b4f" : "#4a3524");
          var short = ["美元定存", "美债RWA", "稳币池", "sUSDe", "单币拼车"][idx];
          return '<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="6.5" fill="' + col + '" stroke="#fffdf6" stroke-width="2"/>' +
            '<text x="' + clamp(x + 9, pL + 4, w - 70).toFixed(1) + '" y="' + clamp(y + 4, pT + 12, h - pB - 4).toFixed(1) + '" font-size="11" font-weight="700" fill="' + col + '">' + short + " " + s.apy.toFixed(1) + "%</text>";
        }).join("");
        chart.innerHTML = '<svg viewBox="0 0 ' + w + " " + h + '" style="width:100%;height:auto;min-width:290px" role="img" aria-label="稳定币理财风险收益四象限图">' +
          '<rect x="' + pL + '" y="' + pT + '" width="' + (w - pL - pR) + '" height="' + (h - pT - pB) + '" fill="#faf5e7" stroke="#c9bda2"/>' +
          '<line x1="' + midX + '" y1="' + pT + '" x2="' + midX + '" y2="' + (h - pB) + '" stroke="#c9bda2" stroke-dasharray="4,4"/>' +
          '<line x1="' + pL + '" y1="' + midY + '" x2="' + (w - pR) + '" y2="' + midY + '" stroke="#c9bda2" stroke-dasharray="4,4"/>' +
          '<text x="' + (pL + 8) + '" y="' + (pT + 14) + '" font-size="10.5" fill="#8a7860">低风险 · 较高息</text>' +
          '<text x="' + (w - pR - 8) + '" y="' + (pT + 14) + '" text-anchor="end" font-size="10.5" fill="#a02f23">高波动 · 进取收益</text>' +
          '<text x="' + (w / 2) + '" y="' + (h - 7) + '" text-anchor="middle" font-size="11" fill="#4a3524">风险评级（1 保守 → 10 进取）</text>' +
          '<text x="' + (pL - 6) + '" y="' + (pT + 10) + '" text-anchor="end" font-size="10.5" font-family="monospace" fill="#6b5742">' + maxApy.toFixed(0) + "%</text>" +
          '<text x="' + (pL - 6) + '" y="' + (h - pB) + '" text-anchor="end" font-size="10.5" font-family="monospace" fill="#6b5742">0%</text>' +
          dots + "</svg>";
      }
    }

    ["et-capital", "et-months", "et-susde", "et-rwa", "et-bank", "et-pool", "et-lp", "et-neg-funding"].forEach(function (id) {
      var el = $(id);
      if (el) {
        el.addEventListener("input", calc);
        el.addEventListener("change", calc);
      }
    });
    calc();
    bindCopyAndPrint(function () {
      return "【燃灯账房 · 稳定币基差生息对照表】\n本金：" + fmtUsd(num("et-capital", 20000)) + " | sUSDe 月息：" + ($("et-kpi-susde-m") ? $("et-kpi-susde-m").textContent : "") + " | 单币拼车参考月息：" + ($("et-kpi-lp-m") ? $("et-kpi-lp-m").textContent : "") + "\n网址：https://rdzhangfang.com/products/ethena-stableyield/";
    });
  }

  /* ============================================================
     8. Curve Finance 稳定币池滑点与手续费 APR 算盘（真实 StableSwap 迭代求解）
     ============================================================ */
  function initCurveStablepool() {
    // 2-coin Curve StableSwap invariant solver: 4A(x+y) + D = 4AD + D^3 / (4xy)
    function solveY(xNew, D, A) {
      var Ann = 4 * A;
      var c = (D * D * D) / (4 * xNew * Ann);
      var b = xNew + D / Ann - D;
      var y = D;
      for (var i = 0; i < 40; i++) {
        var yPrev = y;
        y = (y * y + c) / (2 * y + b);
        if (Math.abs(y - yPrev) < 1e-9) break;
      }
      return y;
    }
    // 给定脱锚价格 p = dy/dx (弱币相对强币的市价 p <= 1)，二分求套利后的弱币比例 x/D
    function depegShare(p, A) {
      var D = 2.0;
      var lo = 1.0, hi = 1.9999;
      for (var i = 0; i < 42; i++) {
        var mid = (lo + hi) / 2;
        var eps = 1e-5;
        var y1 = solveY(mid, D, A);
        var y2 = solveY(mid + eps, D, A);
        var margPrice = (y1 - y2) / eps; // -dy/dx
        if (margPrice > p) lo = mid;
        else hi = mid;
      }
      var xFinal = (lo + hi) / 2;
      var yFinal = solveY(xFinal, D, A);
      return { weakPct: (xFinal / (xFinal + yFinal)) * 100, strongPct: (yFinal / (xFinal + yFinal)) * 100 };
    }

    function calc() {
      var tvlM = clamp(num("cv-tvl", 100), 1, 5000);
      var A = clamp(num("cv-amp", 200), 1, 2000);
      var tradeM = clamp(num("cv-trade", 5), 0.1, tvlM * 0.45);
      var feeBps = clamp(num("cv-fee", 4), 1, 100); // 4 bps = 0.04%
      var dailyVolM = clamp(num("cv-vol", 30), 0.1, 5000);
      var depegP = clamp(num("cv-depeg", 0.98), 0.85, 1.0);
      var boost = clamp(num("cv-boost", 1.0), 1.0, 2.5);

      setText("cv-amp-out", "A = " + Math.round(A));
      setText("cv-depeg-out", "$" + depegP.toFixed(3));

      // 初始平衡池：x = y = tvlM/2, D = tvlM
      var D = tvlM;
      var x0 = tvlM / 2;
      var y0 = tvlM / 2;
      var feeRate = feeBps / 10000;

      // Curve 输出
      var yCurve = solveY(x0 + tradeM, D, A);
      var outCurve = (y0 - yCurve) * (1 - feeRate);
      var slipCurvePct = ((tradeM - outCurve) / tradeM) * 100;

      // 传统 xy=k AMM 输出
      var yUni = (x0 * y0) / (x0 + tradeM);
      var outUni = (y0 - yUni) * (1 - feeRate);
      var slipUniPct = ((tradeM - outUni) / tradeM) * 100;
      var savedUsd = (outCurve - outUni) * 1e6;

      // 手续费 APR
      var baseFeeApr = ((dailyVolM * feeRate * 365) / tvlM) * 100;
      var boostedApr = baseFeeApr * boost;

      // 脱锚池子偏移
      var comp = depegP >= 0.9999 ? { weakPct: 50, strongPct: 50 } : depegShare(depegP, A);

      setText("cv-kpi-slip", slipCurvePct.toFixed(3) + "%");
      setText("cv-kpi-slip-sub", "对比传统 xy=k 滑点 " + slipUniPct.toFixed(2) + "%");
      setText("cv-kpi-save", fmtUsd(savedUsd));
      setText("cv-kpi-apr", fmtPlainPct(boostedApr, 2));
      setText("cv-kpi-apr-sub", "基础手续费 " + baseFeeApr.toFixed(2) + "% × " + boost.toFixed(1) + "x");
      setText("cv-kpi-weak", comp.weakPct.toFixed(1) + "% 弱币");
      setText("cv-kpi-weak-sub", "脱锚至 $" + depegP.toFixed(3) + " 时池内占比");

      var banner = $("cv-banner");
      if (banner) {
        if (comp.weakPct > 85) {
          banner.className = "status-banner danger";
          banner.innerHTML = '<span class="light-dot"></span><span>脱锚告警：在放大系数 A=' + Math.round(A) + " 下，稳定币跌至 $" + depegP.toFixed(3) + " 会导致套利者把池内 " + comp.weakPct.toFixed(1) + "% 换成弱币，LP 被动接盘风险极高！</span>";
        } else {
          banner.className = "status-banner safe";
          banner.innerHTML = '<span class="light-dot"></span><span>低滑点优势：单笔 $' + tradeM.toFixed(1) + "M 兑换在 Curve 池滑点仅 " + slipCurvePct.toFixed(3) + "%，相比传统恒定乘积池立省 " + fmtUsd(savedUsd) + "。</span>";
        }
      }

      var tbody = $("cv-tbody");
      if (tbody) {
        var tests = [0.998, 0.99, 0.97, 0.95, 0.90];
        tbody.innerHTML = tests.map(function (p) {
          var c = depegShare(p, A);
          return "<tr" + (Math.abs(p - depegP) < 0.006 ? ' class="highlight-row"' : "") + ">" +
            "<td>$" + p.toFixed(3) + " (" + fmtPct((p - 1) * 100, 1) + ")</td>" +
            '<td class="num ' + (c.weakPct > 80 ? "down" : "warn-txt") + '">' + c.weakPct.toFixed(1) + "%</td>" +
            '<td class="num">' + c.strongPct.toFixed(1) + "%</td>" +
            "<td>" + (c.weakPct > 90 ? "池子几乎全成弱币，需慎防永久脱锚" : (c.weakPct > 70 ? "明显倾斜，手续费难补脱锚本金损" : "温和偏移，仍在高效率锚定带内")) + "</td></tr>";
        }).join("");
      }

      // SVG 联合曲线对比
      var chart = $("cv-chart");
      if (chart) {
        var w = 480, h = 195, pL = 46, pR = 20, pT = 16, pB = 28;
        var xs = [];
        for (var k = 0; k <= 24; k++) xs.push(0.25 + (k / 24) * 1.5);
        function sx(v) { return pL + ((v - 0.2) / 1.7) * (w - pL - pR); }
        function sy(v) { return h - pB - ((v - 0.2) / 1.7) * (h - pT - pB); }
        var dCurve = xs.map(function (x, idx) {
          var y = solveY(x, 2.0, A);
          return (idx === 0 ? "M" : "L") + sx(x).toFixed(1) + "," + sy(clamp(y, 0.2, 1.9)).toFixed(1);
        }).join(" ");
        var dUni = xs.map(function (x, idx) {
          var y = 1.0 / x;
          return (idx === 0 ? "M" : "L") + sx(x).toFixed(1) + "," + sy(clamp(y, 0.2, 1.9)).toFixed(1);
        }).join(" ");
        chart.innerHTML = '<svg viewBox="0 0 ' + w + " " + h + '" style="width:100%;height:auto;min-width:280px" role="img" aria-label="Curve StableSwap 与恒定乘积曲线对比">' +
          '<line x1="' + pL + '" y1="' + (h - pB) + '" x2="' + (w - pR) + '" y2="' + (h - pB) + '" stroke="#c9bda2"/>' +
          '<line x1="' + pL + '" y1="' + pT + '" x2="' + pL + '" y2="' + (h - pB) + '" stroke="#c9bda2"/>' +
          '<path d="' + dUni + '" fill="none" stroke="#8a7860" stroke-width="2" stroke-dasharray="5,4"/>' +
          '<path d="' + dCurve + '" fill="none" stroke="#c0392b" stroke-width="2.6"/>' +
          '<circle cx="' + sx(1).toFixed(1) + '" cy="' + sy(1).toFixed(1) + '" r="4.5" fill="#3f6b4f"/>' +
          '<text x="' + (w - pR - 6) + '" y="' + (pT + 14) + '" text-anchor="end" font-size="11" fill="#c0392b" font-weight="700">实线：Curve A=' + Math.round(A) + "（平直低滑点）</text>" +
          '<text x="' + (w - pR - 6) + '" y="' + (pT + 30) + '" text-anchor="end" font-size="11" fill="#6b5742">虚线：传统 xy=k 曲线</text>' +
          '<text x="' + (w / 2) + '" y="' + (h - 7) + '" text-anchor="middle" font-size="11" fill="#4a3524">资产 X 储备比例（平衡点 1.0）</text>' +
          "</svg>";
      }
    }

    ["cv-tvl", "cv-amp", "cv-trade", "cv-fee", "cv-vol", "cv-depeg", "cv-boost"].forEach(function (id) {
      var el = $(id);
      if (el) { el.addEventListener("input", calc); el.addEventListener("change", calc); }
    });
    document.querySelectorAll("[data-cv-amp]").forEach(function (b) {
      b.addEventListener("click", function () {
        if ($("cv-amp")) { $("cv-amp").value = b.dataset.cvAmp; calc(); }
      });
    });
    calc();
    bindCopyAndPrint(function () {
      return "【燃灯账房 · Curve 稳定币池算盘】\n滑点：" + ($("cv-kpi-slip") ? $("cv-kpi-slip").textContent : "") + " | 较 xy=k 节省：" + ($("cv-kpi-save") ? $("cv-kpi-save").textContent : "") + " | 综合 APR：" + ($("cv-kpi-apr") ? $("cv-kpi-apr").textContent : "") + "\n网址：https://rdzhangfang.com/products/curve-stablepool/";
    });
  }

  /* ============================================================
     9. Beefy Finance APR 转 APY 自动复投频次与 Gas 最优解拆解器
     ============================================================ */
  function initBeefyCompound() {
    function simulate(P, netApr, gas, days, nPerYear) {
      if (nPerYear <= 0) {
        var gain = P * (netApr / 100) * (days / 365);
        return { grossApy: netApr, netFinal: P + gain, netGain: gain, totalGas: 0, netApy: netApr };
      }
      var steps = Math.max(1, Math.round((nPerYear * days) / 365));
      var rStep = (netApr / 100) / nPerYear;
      var bal = P;
      var totalGas = 0;
      for (var i = 0; i < steps; i++) {
        bal = bal * (1 + rStep) - gas;
        totalGas += gas;
        if (bal < 0) bal = 0;
      }
      var grossApy = (Math.pow(1 + rStep, nPerYear) - 1) * 100;
      var netGain = bal - P;
      var netApy = ((Math.pow(Math.max(0.0001, bal / P), 365 / days) - 1) * 100);
      return { grossApy: grossApy, netFinal: bal, netGain: netGain, totalGas: totalGas, netApy: netApy };
    }

    function calc() {
      var P = Math.max(50, num("bf-capital", 5000));
      var apr = clamp(num("bf-apr", 45), 0.5, 500);
      var gas = clamp(num("bf-gas", 0.15), 0, 100);
      var perfFee = clamp(num("bf-fee", 4.5), 0, 30);
      var days = clamp(num("bf-days", 365), 7, 1095);

      var netApr = apr * (1 - perfFee / 100);
      var freqs = [
        { label: "不复投（单利 APR）", n: 0 },
        { label: "每月复投（12 次/年）", n: 12 },
        { label: "每周复投（52 次/年）", n: 52 },
        { label: "每日复投（365 次/年）", n: 365 },
        { label: "每 6 小时（1,460 次/年）", n: 1460 },
        { label: "每小时（8,760 次/年）", n: 8760 }
      ];

      var results = freqs.map(function (f) {
        var r = simulate(P, netApr, gas, days, f.n);
        return { label: f.label, n: f.n, grossApy: r.grossApy, netFinal: r.netFinal, netGain: r.netGain, totalGas: r.totalGas, netApy: r.netApy };
      });

      var best = results[0];
      results.forEach(function (r) { if (r.netGain > best.netGain) best = r; });

      var simpleGain = results[0].netGain;
      var boostUsd = best.netGain - simpleGain;

      setText("bf-kpi-best", best.label.split("（")[0]);
      setText("bf-kpi-apy", fmtPlainPct(best.netApy, 2));
      setText("bf-kpi-gain", fmtUsd(best.netGain));
      setText("bf-kpi-boost", "+" + fmtUsd(boostUsd));
      setText("bf-kpi-gas", "最优总 Gas：" + fmtUsd(best.totalGas));

      var tbody = $("bf-tbody");
      if (tbody) {
        tbody.innerHTML = results.map(function (r) {
          var isBest = r === best;
          return "<tr" + (isBest ? ' class="highlight-row"' : "") + ">" +
            "<td>" + r.label + (isBest ? ' <span class="bench-pill jade" style="font-size:.66rem;padding:1px 6px">净最优</span>' : "") + "</td>" +
            '<td class="num">' + fmtPlainPct(r.grossApy, 2) + "</td>" +
            '<td class="num down">' + fmtUsd(r.totalGas) + "</td>" +
            '<td class="num ' + (r.netGain >= 0 ? "up" : "down") + '">' + fmtUsd(r.netGain) + "</td>" +
            '<td class="num" style="font-weight:700">' + fmtPlainPct(r.netApy, 2) + "</td></tr>";
        }).join("");
      }

      var chart = $("bf-chart");
      if (chart) {
        var w = 520, h = 165, pL = 58, pR = 16, pT = 16, pB = 30;
        var gains = results.map(function (r) { return r.netGain; });
        var minG = Math.min(0, Math.min.apply(null, gains));
        var maxG = Math.max(10, Math.max.apply(null, gains)) * 1.1;
        var span = maxG - minG || 1;
        var slot = (w - pL - pR) / results.length;
        var bw = Math.min(40, slot * 0.56);
        var zeroY = h - pB - ((0 - minG) / span) * (h - pT - pB);
        var labels = ["单利", "月复", "周复", "日复", "6h", "1h"];
        var bars = results.map(function (r, i) {
          var x = pL + i * slot + (slot - bw) / 2;
          var yVal = h - pB - ((r.netGain - minG) / span) * (h - pT - pB);
          var yTop = Math.min(yVal, zeroY);
          var bh = Math.max(2, Math.abs(zeroY - yVal));
          var fill = r === best ? "#c0392b" : (r.netGain < 0 ? "#8a7860" : "#3f6b4f");
          return '<rect x="' + x.toFixed(1) + '" y="' + yTop.toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + bh.toFixed(1) + '" rx="3" fill="' + fill + '"/>' +
            '<text x="' + (x + bw / 2).toFixed(1) + '" y="' + (h - 9) + '" text-anchor="middle" font-size="11" fill="#4a3524">' + labels[i] + "</text>";
        }).join("");
        chart.innerHTML = '<svg viewBox="0 0 ' + w + " " + h + '" style="width:100%;height:auto;min-width:280px" role="img" aria-label="不同复投频次净收益对比">' +
          '<line x1="' + pL + '" y1="' + zeroY.toFixed(1) + '" x2="' + (w - pR) + '" y2="' + zeroY.toFixed(1) + '" stroke="#c9bda2"/>' +
          '<text x="' + (pL - 6) + '" y="' + (pT + 6) + '" text-anchor="end" font-size="10.5" font-family="monospace" fill="#6b5742">' + fmtUsd(maxG) + "</text>" +
          bars + "</svg>";
      }
    }

    ["bf-capital", "bf-apr", "bf-gas", "bf-fee", "bf-days"].forEach(function (id) {
      var el = $(id);
      if (el) el.addEventListener("input", calc);
    });
    document.querySelectorAll("[data-bf-gas]").forEach(function (b) {
      b.addEventListener("click", function () {
        if ($("bf-gas")) { $("bf-gas").value = b.dataset.bfGas; calc(); }
      });
    });
    calc();
    bindCopyAndPrint(function () {
      return "【燃灯账房 · APR 转 APY 复投算盘】\n净最优频次：" + ($("bf-kpi-best") ? $("bf-kpi-best").textContent : "") + " | 扣气净 APY：" + ($("bf-kpi-apy") ? $("bf-kpi-apy").textContent : "") + " | 净收益：" + ($("bf-kpi-gain") ? $("bf-kpi-gain").textContent : "") + "\n网址：https://rdzhangfang.com/products/beefy-compound/";
    });
  }

  /* ============================================================
     10. Revert Finance 集中流动性 LP 回本周期与单币共赢专车对比账本
     ============================================================ */
  function initRevertLpAudit() {
    function calc() {
      var V0 = Math.max(100, num("rv-capital", 10000));
      var P0 = Math.max(0.01, num("rv-p0", 100));
      var pMin = Math.max(0.001, num("rv-pmin", 80));
      var pMax = Math.max(pMin + 0.01, num("rv-pmax", 125));
      var baseApr = clamp(num("rv-base-apr", 15), 0.1, 300);
      var inRangePct = clamp(num("rv-inrange", 78), 5, 100);
      var Pnow = Math.max(0.001, num("rv-pnow", 112));

      // 确保 P0 落在 (pMin, pMax) 内做有效集中流动性定价
      var safeP0 = clamp(P0, pMin * 1.001, pMax * 0.999);
      var sp0 = Math.sqrt(safeP0), sMin = Math.sqrt(pMin), sMax = Math.sqrt(pMax);

      // 精确 Uniswap V3 资金效率倍数 M = L_v3 / L_v2
      var denom = 2 * sp0 - sMin - safeP0 / sMax;
      var M = denom > 1e-6 ? (2 * sp0) / denom : 1;
      var L = V0 / denom;

      // 入场初始双币数量（用于算同等 HODL 净值）
      var x0 = L * (1 / sp0 - 1 / sMax);
      var y0 = L * (sp0 - sMin);
      var hodlNow = x0 * Pnow + y0;

      // 当前测试价 Pnow 下的 V3 持仓价值（含出界处理）
      var v3Now, rangeState, rangeClass;
      if (Pnow <= pMin) {
        var xOut = L * (1 / sMin - 1 / sMax);
        v3Now = xOut * Pnow;
        rangeState = "已跌破下限 $" + pMin.toFixed(2) + "：持仓 100% 转为波动币，停止赚取手续费";
        rangeClass = "danger";
      } else if (Pnow >= pMax) {
        var yOut = L * (sMax - sMin);
        v3Now = yOut;
        rangeState = "已突破上限 $" + pMax.toFixed(2) + "：持仓 100% 转为稳定币，踏空后续涨幅并停止赚费";
        rangeClass = "warn";
      } else {
        var sp = Math.sqrt(Pnow);
        v3Now = L * (1 / sp - 1 / sMax) * Pnow + L * (sp - sMin);
        rangeState = "区间内活跃做市：资金效率 " + M.toFixed(2) + "×，正在按集中倍数赚取手续费";
        rangeClass = "safe";
      }

      var v3IlDollar = v3Now - hodlNow;
      var v3IlPct = hodlNow > 0 ? (v3IlDollar / hodlNow) * 100 : 0;
      var effApr = baseApr * M * (inRangePct / 100);
      var dailyFeeUsd = (V0 * (effApr / 100)) / 365;
      var breakevenDays = dailyFeeUsd > 0 ? Math.abs(Math.min(0, v3IlDollar)) / dailyFeeUsd : Infinity;

      setText("rv-kpi-mult", M.toFixed(2) + "×");
      setText("rv-kpi-apr", fmtPlainPct(effApr, 1));
      setText("rv-kpi-il", fmtUsd(v3IlDollar) + " (" + fmtPct(v3IlPct, 2) + ")");
      setText("rv-kpi-days", Math.abs(Math.min(0, v3IlDollar)) < 1 ? "0 天（无亏损）" : (Number.isFinite(breakevenDays) ? Math.ceil(breakevenDays) + " 天" : "—"));

      var banner = $("rv-banner");
      if (banner) {
        banner.className = "status-banner " + rangeClass;
        banner.innerHTML = '<span class="light-dot"></span><span>' + rangeState + "</span>";
      }

      var tbody = $("rv-tbody");
      if (tbody) {
        var v2Il = ((2 * Math.sqrt(Pnow / safeP0)) / (1 + Pnow / safeP0) - 1) * 100;
        var rows = [
          ["V3 集中流动性（$" + pMin + "–$" + pMax + "）", M.toFixed(2) + "×", fmtPlainPct(effApr, 1), fmtPct(v3IlPct, 2), "高（出界停息，需频繁调区间付 Gas）"],
          ["V2 全区间 AMM（0 – ∞）", "1.00×", fmtPlainPct(baseApr, 1), fmtPct(v2Il, 2), "中（永不出界，但需自备 50:50 双币）"],
          ["单币共赢专车（参考 #/lp2）", "免配双币门槛", "按池实时 Gauge 分成", "随池价变动存在 IL", "低运维（免手算 Tick 与反复重开区间）"]
        ];
        tbody.innerHTML = rows.map(function (r, idx) {
          return "<tr" + (idx === 2 ? ' class="highlight-row"' : "") + "><td><strong>" + r[0] + "</strong></td><td class='num'>" + r[1] + "</td><td class='num up'>" + r[2] + "</td><td class='num'>" + r[3] + "</td><td>" + r[4] + "</td></tr>";
        }).join("");
      }

      // SVG 区间条
      var chart = $("rv-chart");
      if (chart) {
        var lo = Math.min(pMin, Pnow) * 0.85;
        var hi = Math.max(pMax, Pnow) * 1.15;
        var span = hi - lo || 1;
        var w = 520, h = 92, pL = 24, pR = 24;
        function px(v) { return pL + ((v - lo) / span) * (w - pL - pR); }
        var xMin = px(pMin), xMax = px(pMax), x0p = px(safeP0), xNow = px(Pnow);
        chart.innerHTML = '<svg viewBox="0 0 ' + w + " " + h + '" style="width:100%;height:auto;min-width:280px" role="img" aria-label="集中流动性价格区间图">' +
          '<rect x="' + pL + '" y="38" width="' + (w - pL - pR) + '" height="14" rx="7" fill="#e7dcc3"/>' +
          '<rect x="' + xMin.toFixed(1) + '" y="35" width="' + Math.max(6, xMax - xMin).toFixed(1) + '" height="20" rx="5" fill="rgba(63,107,79,.32)" stroke="#3f6b4f" stroke-width="1.8"/>' +
          '<line x1="' + x0p.toFixed(1) + '" y1="26" x2="' + x0p.toFixed(1) + '" y2="62" stroke="#4a3524" stroke-width="2" stroke-dasharray="3,2"/>' +
          '<circle cx="' + xNow.toFixed(1) + '" cy="45" r="7" fill="#c0392b" stroke="#fffdf6" stroke-width="2"/>' +
          '<text x="' + xMin.toFixed(1) + '" y="78" text-anchor="middle" font-size="11" font-family="monospace" fill="#3f6b4f">下限 $' + pMin.toFixed(0) + "</text>" +
          '<text x="' + xMax.toFixed(1) + '" y="78" text-anchor="middle" font-size="11" font-family="monospace" fill="#3f6b4f">上限 $' + pMax.toFixed(0) + "</text>" +
          '<text x="' + clamp(xNow, 56, w - 56).toFixed(1) + '" y="20" text-anchor="middle" font-size="11.5" font-family="monospace" font-weight="700" fill="#c0392b">测试价 $' + Pnow.toFixed(1) + "</text>" +
          "</svg>";
      }
    }

    ["rv-capital", "rv-p0", "rv-pmin", "rv-pmax", "rv-base-apr", "rv-inrange", "rv-pnow"].forEach(function (id) {
      var el = $(id);
      if (el) el.addEventListener("input", calc);
    });
    document.querySelectorAll("[data-rv-width]").forEach(function (b) {
      b.addEventListener("click", function () {
        var pct = parseFloat(b.dataset.rvWidth);
        var p0 = Math.max(1, num("rv-p0", 100));
        if ($("rv-pmin")) $("rv-pmin").value = (p0 * (1 - pct / 100)).toFixed(2);
        if ($("rv-pmax")) $("rv-pmax").value = (p0 * (1 + pct / 100)).toFixed(2);
        calc();
      });
    });
    calc();
    bindCopyAndPrint(function () {
      return "【燃灯账房 · 集中流动性 LP 回本审计】\n资金效率：" + ($("rv-kpi-mult") ? $("rv-kpi-mult").textContent : "") + " | 有效年化：" + ($("rv-kpi-apr") ? $("rv-kpi-apr").textContent : "") + " | 净回本天数：" + ($("rv-kpi-days") ? $("rv-kpi-days").textContent : "") + "\n网址：https://rdzhangfang.com/products/revert-lp-audit/";
    });
  }

  /* ============================================================
     通用：官方优先 Anubis 6714 只读 RPC 辅助（rpc.ailgns.dev 垫底）
     ============================================================ */
  async function anubisRpcCall(method, params) {
    for (var i = 0; i < ANUBIS_RPCS.length; i++) {
      try {
        var ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
        var tm = ctrl ? setTimeout(function () { ctrl.abort(); }, 5000) : null;
        var r = await fetch(ANUBIS_RPCS[i], {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: method, params: params }),
          signal: ctrl ? ctrl.signal : undefined
        });
        if (tm) clearTimeout(tm);
        if (!r.ok) continue;
        var j = await r.json();
        if (j && j.result !== undefined && j.result !== null) return j.result;
      } catch (_) {}
    }
    return null;
  }

  function decodeWord(hex, idx) {
    var c = String(hex || "").replace(/^0x/, "").slice(idx * 64, (idx + 1) * 64);
    return c.length === 64 ? Number(BigInt("0x" + c)) : 0;
  }

  async function fetchAnubisPoolsSnapshot() {
    try {
      var resAll = await Promise.all([
        anubisRpcCall("eth_blockNumber", []),
        anubisRpcCall("eth_call", [{ to: PAIR_DAI, data: "0x0902f1ac" }, "latest"]),
        anubisRpcCall("eth_call", [{ to: PAIR_LGNS, data: "0x0902f1ac" }, "latest"]),
        anubisRpcCall("eth_call", [{ to: PAIR_GLGNS, data: "0x0902f1ac" }, "latest"])
      ]);
      var block = resAll[0] ? parseInt(resAll[0], 16) : 0;
      if (resAll[1] && resAll[2] && resAll[3]) {
        var rAil = decodeWord(resAll[1], 0) / 1e18;
        var rDai = decodeWord(resAll[1], 1) / 1e18;
        if (rAil > 0 && rDai > 0) {
          var px = rDai / rAil;
          var p1 = rDai * 2;
          var p2 = (decodeWord(resAll[2], 0) / 1e18) * px * 2;
          var p3 = (decodeWord(resAll[3], 0) / 1e18) * px * 2;
          var total = p1 + p2 + p3;
          if (total > 1e5) {
            return { block: block, px: px, p1: p1, p2: p2, p3: p3, total: total, stables: rDai };
          }
        }
      }
    } catch (_) {}
    return null;
  }

  /* ============================================================
     通用：子门户下属实体档案库即时筛选（所有含 #entity-grid 的页通用）
     ============================================================ */
  function initEntityDirFilter() {
    var grid = $("entity-grid");
    if (!grid) return;
    var cards = Array.prototype.slice.call(grid.querySelectorAll(".entity-card"));
    var search = $("entity-search");
    var pills = Array.prototype.slice.call(document.querySelectorAll("[data-entity-filter]"));
    var countEl = $("entity-count");
    var activeFilter = "all";

    function apply() {
      var q = search ? search.value.trim().toLowerCase() : "";
      var shown = 0;
      cards.forEach(function (c) {
        var f = (c.dataset.filter || "").toLowerCase();
        var txt = (c.textContent || "").toLowerCase();
        var okF = activeFilter === "all" || f.indexOf(activeFilter) !== -1;
        var okQ = !q || txt.indexOf(q) !== -1;
        var vis = okF && okQ;
        c.style.display = vis ? "" : "none";
        if (vis) shown++;
      });
      if (countEl) countEl.textContent = "已展示 " + shown + " / " + cards.length + " 个独立实体";
    }

    pills.forEach(function (btn) {
      btn.addEventListener("click", function () {
        activeFilter = (btn.dataset.entityFilter || "all").toLowerCase();
        pills.forEach(function (b) { b.classList.toggle("active", b === btn); });
        apply();
      });
    });
    if (search) search.addEventListener("input", apply);
    apply();
  }

  /* ============================================================
     11. 公链深度 TVL 与生态收益实体页（14 条公链）
     ============================================================ */
  function initChainTvlEntity() {
    var body = document.body;
    if (!body) return;
    var chainName = body.dataset.chainName || "Ethereum";
    var llamaKey = (body.dataset.llamaKey || chainName).toLowerCase();
    var baseTvl = parseFloat(body.dataset.chainTvl || "1000000000") || 1e9;
    var baseStables = parseFloat(body.dataset.chainStables || "500000000") || 5e8;
    var baseDex24h = parseFloat(body.dataset.chainDex24h || "200000000") || 2e8;
    var gasUsd = parseFloat(body.dataset.chainGas || "0.05") || 0.05;
    var isAnubis = body.dataset.chainAnubis === "1";

    var state = { tvl: baseTvl, stables: baseStables, dex24h: baseDex24h, live: false, block: 23101256 };

    function calc() {
      var cap = Math.max(100, num("ch-capital", 10000));
      var days = clamp(num("ch-days", 180), 7, 1095);
      var rebal = clamp(num("ch-rebal", 12), 1, 365);
      var lowApr = clamp(num("ch-apr-low", 5.5), 0.1, 150);
      var midApr = clamp(num("ch-apr-mid", 14.0), 0.1, 250);
      var highApr = clamp(num("ch-apr-high", 28.0), 0.1, 400);
      var chkStaking = $("ch-chk-staking") ? $("ch-chk-staking").checked : false;
      var chkBorrowed = $("ch-chk-borrowed") ? $("ch-chk-borrowed").checked : false;
      var chkDbl = $("ch-chk-double") ? $("ch-chk-double").checked : true;

      var adjMult = 1.0 + (chkStaking ? 0.07 : 0) + (chkBorrowed ? 0.14 : 0) + (chkDbl ? 0 : -0.12);
      var effTvl = state.tvl * adjMult;
      var stableRatio = effTvl > 0 ? (state.stables / effTvl) * 100 : 0;
      var dexTurn = effTvl > 0 ? (state.dex24h / effTvl) * 100 : 0;

      var ops = Math.max(2, Math.round((rebal * days) / 365) + 2);
      var totalGas = ops * gasUsd;

      function simTier(apr) {
        var r = apr / 100;
        var gross = cap * (Math.pow(1 + r / Math.max(1, rebal), (rebal * days) / 365) - 1);
        var net = gross - totalGas;
        var effApy = ((Math.pow(Math.max(0.01, (cap + net) / cap), 365 / days) - 1) * 100);
        return { gross: gross, net: net, effApy: effApy };
      }
      var tLow = simTier(lowApr);
      var tMid = simTier(midApr);
      var tHigh = simTier(highApr);

      setText("ch-kpi-tvl", fmtUsd(effTvl));
      setText("ch-kpi-stables", fmtUsd(state.stables));
      setText("ch-kpi-ratio", stableRatio.toFixed(1) + "% 稳币/TVL");
      setText("ch-kpi-turn", dexTurn.toFixed(1) + "% 日换手率");
      setText("ch-kpi-net-mid", fmtUsd(tMid.net));
      setText("ch-kpi-gas-total", "周期估算 Gas：" + fmtUsd(totalGas, 2) + "（" + ops + " 笔）");

      var tbody = $("ch-tier-tbody");
      if (tbody) {
        var tiers = [
          { name: "保守层 · 稳定币借贷/国债池", apr: lowApr, res: tLow, note: "低无常损失，适合做现金底仓" },
          { name: "中性层 · 主流蓝筹 LP / LST", apr: midApr, res: tMid, note: "兼顾手续费与生态激励，需关注 IL" },
          { name: "进取层 · 生态挖矿 / 高波动池", apr: highApr, res: tHigh, note: "高波动不保本，须扣滑点与退出税" }
        ];
        tbody.innerHTML = tiers.map(function (t, i) {
          return "<tr" + (i === 1 ? ' class="highlight-row"' : "") + ">" +
            "<td><strong>" + t.name + "</strong><div style='font-size:.75rem;color:var(--ink-3)'>" + t.note + "</div></td>" +
            '<td class="num">' + fmtPlainPct(t.apr, 1) + "</td>" +
            '<td class="num down">-' + fmtUsd(totalGas, 2) + "</td>" +
            '<td class="num up">' + fmtUsd(t.res.net) + "</td>" +
            '<td class="num" style="font-weight:700">' + fmtPlainPct(t.res.effApy, 2) + "</td></tr>";
        }).join("");
      }

      var chart = $("ch-chart");
      if (chart) {
        var items = [
          { label: "保守稳定币层", val: Math.max(0, tLow.net), fill: "#3f6b4f" },
          { label: "中性蓝筹 LP 层", val: Math.max(0, tMid.net), fill: "#b07a1e" },
          { label: "进取生态挖矿层", val: Math.max(0, tHigh.net), fill: "#c0392b" }
        ];
        var maxV = Math.max(10, tHigh.net, tMid.net, tLow.net) * 1.15;
        var w = 520, h = 118;
        chart.innerHTML = '<svg viewBox="0 0 ' + w + " " + h + '" style="width:100%;height:auto;min-width:280px" role="img" aria-label="' + chainName + ' 三档生态净收益对比">' +
          items.map(function (it, i) {
            var y = 12 + i * 33;
            var bw = Math.max(6, (it.val / maxV) * 285);
            return '<text x="4" y="' + (y + 15) + '" font-size="11.5" fill="#2e2419" font-weight="600">' + it.label + "</text>" +
              '<rect x="132" y="' + (y + 3) + '" width="' + bw.toFixed(1) + '" height="18" rx="3" fill="' + it.fill + '"/>' +
              '<text x="' + (140 + bw).toFixed(1) + '" y="' + (y + 16) + '" font-size="11.5" font-family="monospace" fill="#4a3524">' + fmtUsd(it.val) + "</text>";
          }).join("") + "</svg>";
      }
    }

    async function syncChainLive() {
      var dot = $("ch-live-dot");
      var st = $("ch-live-status");
      if (isAnubis) {
        var snap = await fetchAnubisPoolsSnapshot();
        if (snap) {
          state.tvl = snap.total;
          state.stables = snap.stables;
          state.block = snap.block || state.block;
          state.live = true;
          if (dot) dot.classList.add("ok");
          if (st) st.textContent = "已通过 Anubis 6714 官方优先只读 RPC 核验 · 区块 #" + state.block.toLocaleString("en-US");
          calc();
          return;
        }
      } else {
        try {
          var ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
          var tm = ctrl ? setTimeout(function () { ctrl.abort(); }, 6000) : null;
          var res = await fetch("https://api.llama.fi/v2/chains", {
            headers: { Accept: "application/json" },
            signal: ctrl ? ctrl.signal : undefined
          });
          if (tm) clearTimeout(tm);
          if (res.ok) {
            var arr = await res.json();
            if (Array.isArray(arr)) {
              var hit = arr.find(function (r) {
                return r && r.name && String(r.name).toLowerCase() === llamaKey;
              });
              if (hit && Number(hit.tvl) > 1e6) {
                state.tvl = Number(hit.tvl);
                state.live = true;
                if (dot) dot.classList.add("ok");
                if (st) st.textContent = "DeFiLlama api.llama.fi/v2/chains 实时 TVL 已同步：" + fmtUsd(state.tvl);
                calc();
                return;
              }
            }
          }
        } catch (_) {}
      }
      if (st) st.textContent = "已加载核验基准档案快照（离线 0 报错运行）";
    }

    ["ch-capital", "ch-days", "ch-rebal", "ch-apr-low", "ch-apr-mid", "ch-apr-high", "ch-chk-staking", "ch-chk-borrowed", "ch-chk-double"].forEach(function (id) {
      var el = $(id);
      if (el) { el.addEventListener("input", calc); el.addEventListener("change", calc); }
    });
    calc();
    syncChainLive();
    bindCopyAndPrint(function () {
      return "【燃灯账房 · " + chainName + " 公链 TVL 与生态收益账本】\n调整后 TVL：" + ($("ch-kpi-tvl") ? $("ch-kpi-tvl").textContent : "") + " | 中性层扣 Gas 净收益：" + ($("ch-kpi-net-mid") ? $("ch-kpi-net-mid").textContent : "") + "\n网址：" + (typeof location !== "undefined" ? location.href : "https://rdzhangfang.com/products/defillama-tvl/");
    });
  }

  /* ============================================================
     12. 公链全景汇总页 /products/defillama-tvl/chains/
     ============================================================ */
  function initChainsHub() {
    var tbody = $("chains-hub-tbody");
    if (!tbody) return;
    var rows = Array.prototype.slice.call(tbody.querySelectorAll("tr"));
    var search = $("chub-search");
    var sortSel = $("chub-sort");
    var catBtns = Array.prototype.slice.call(document.querySelectorAll("[data-chub-type]"));
    var countEl = $("chub-count");
    var activeType = "all";

    function render() {
      var q = search ? search.value.trim().toLowerCase() : "";
      var key = sortSel ? sortSel.value : "tvl";
      var vis = [];
      rows.forEach(function (tr) {
        var t = (tr.dataset.type || "").toLowerCase();
        var txt = (tr.textContent || "").toLowerCase();
        var ok = (activeType === "all" || t === activeType) && (!q || txt.indexOf(q) !== -1);
        tr.style.display = ok ? "" : "none";
        if (ok) vis.push(tr);
      });
      vis.sort(function (a, b) {
        if (key === "gas") return parseFloat(a.dataset.gas || "0") - parseFloat(b.dataset.gas || "0");
        return parseFloat(b.dataset[key] || "0") - parseFloat(a.dataset[key] || "0");
      });
      vis.forEach(function (tr, i) {
        var rk = tr.querySelector(".rk");
        if (rk) rk.textContent = String(i + 1);
        tbody.appendChild(tr);
      });
      if (countEl) countEl.textContent = "已展示 " + vis.length + " / " + rows.length + " 条公链";
    }

    if (search) search.addEventListener("input", render);
    if (sortSel) sortSel.addEventListener("change", render);
    catBtns.forEach(function (btn) {
      btn.addEventListener("click", function () {
        activeType = (btn.dataset.chubType || "all").toLowerCase();
        catBtns.forEach(function (b) { b.classList.toggle("active", b === btn); });
        render();
      });
    });
    render();
  }

  /* ============================================================
     13. 全链池子总排行榜 /products/pools/
     ============================================================ */
  function initPoolsRanking() {
    var tbody = $("pools-tbody");
    if (!tbody) return;
    var rows = Array.prototype.slice.call(tbody.querySelectorAll("tr"));
    var search = $("pool-search");
    var catSel = $("pool-cat");
    var riskSel = $("pool-risk");
    var sortSel = $("pool-sort");
    var countEl = $("pool-count");

    function apply() {
      var q = search ? search.value.trim().toLowerCase() : "";
      var cat = catSel ? catSel.value : "all";
      var risk = riskSel ? riskSel.value : "all";
      var sk = sortSel ? sortSel.value : "apr";
      var vis = [];
      rows.forEach(function (tr) {
        var okCat = cat === "all" || tr.dataset.cat === cat;
        var okRisk = risk === "all" || tr.dataset.risk === risk;
        var okQ = !q || (tr.textContent || "").toLowerCase().indexOf(q) !== -1;
        var show = okCat && okRisk && okQ;
        tr.style.display = show ? "" : "none";
        if (show) vis.push(tr);
      });
      vis.sort(function (a, b) {
        return parseFloat(b.dataset[sk] || "0") - parseFloat(a.dataset[sk] || "0");
      });
      vis.forEach(function (tr, i) {
        var rk = tr.querySelector(".rk");
        if (rk) rk.textContent = String(i + 1);
        tbody.appendChild(tr);
      });
      if (countEl) countEl.textContent = "匹配池子 " + vis.length + " / " + rows.length + " 个";
    }

    [search, catSel, riskSel, sortSel].forEach(function (el) {
      if (el) { el.addEventListener("input", apply); el.addEventListener("change", apply); }
    });
    apply();
  }

  /* ============================================================
     14. 跨赛道 DeFi 收益对比矩阵 /products/yield-matrix/
     ============================================================ */
  function initYieldMatrix() {
    var tracks = [
      { name: "美债 RWA / sUSDS / sDAI", cat: "稳定币", apy: 5.2, risk: 2, il: "无 IL", url: "/products/ethena-stableyield/susds/", cta: "https://ailgns.dev/?from=rdzhangfang#/lpmatch" },
      { name: "Lido stETH / LST 流动性质押", cat: "质押", apy: 3.3, risk: 3, il: "无 IL（含币价波动）", url: "/products/lido-staking/steth/", cta: "https://ailgns.dev/?from=rdzhangfang#/earn" },
      { name: "Curve 3pool / crvUSD 稳定池", cat: "稳定池", apy: 6.8, risk: 4, il: "低（慎防脱锚）", url: "/products/curve-stablepool/3pool/", cta: "https://ailgns.dev/?from=rdzhangfang#/earn" },
      { name: "EigenLayer LRT 再质押", cat: "再质押", apy: 7.4, risk: 6, il: "含 Slashing + 折价", url: "/products/eigenlayer-restaking/etherfi-eeth/", cta: "https://ailgns.dev/?from=rdzhangfang#/earn" },
      { name: "Ethena sUSDe 永续基差生息", cat: "稳定币", apy: 11.4, risk: 6, il: "含负费率停息风险", url: "/products/ethena-stableyield/susde/", cta: "https://ailgns.dev/?from=rdzhangfang#/lpmatch" },
      { name: "Pendle PT-sUSDe 固定收益锁息", cat: "固收", apy: 14.5, risk: 5, il: "持有到期免利率波动", url: "/products/pendle-yield/pt-susde/", cta: "https://ailgns.dev/?from=rdzhangfang#/lp2" },
      { name: "Uniswap 蓝筹 AMM (ETH/USDC)", cat: "AMM", apy: 22.0, risk: 7, il: "明显 IL（需手续费覆盖）", url: "/products/uniswap-il/eth-usdc/", cta: "https://ailgns.dev/?from=rdzhangfang#/lpmatch" },
      { name: "Revert V3 集中区间 (±10%)", cat: "V3 LP", apy: 34.0, risk: 8, il: "高（出界停息）", url: "/products/revert-lp-audit/balanced-10pct/", cta: "https://ailgns.dev/?from=rdzhangfang#/lp2" },
      { name: "Beefy 低费链自动复投机枪池", cat: "机枪池", apy: 29.5, risk: 8, il: "受底层池波动影响", url: "/products/beefy-compound/base-aerodrome/", cta: "https://ailgns.dev/?from=rdzhangfang#/calc" },
      { name: "Anubis 6714 单币 LP 拼车参考", cat: "Anubis", apy: 32.2, risk: 8, il: "免配双币；不保本", url: "/products/uniswap-il/ailgns-dai/", cta: "https://ailgns.dev/?from=rdzhangfang#/lpmatch" }
    ];

    function calc() {
      var cap = Math.max(100, num("ym-capital", 20000));
      var months = clamp(num("ym-months", 12), 1, 60);
      var maxRisk = clamp(num("ym-risk", 10), 2, 10);
      setText("ym-risk-out", "≤ " + maxRisk + " / 10");

      var list = tracks.filter(function (t) { return t.risk <= maxRisk; });
      var rows = list.map(function (t) {
        var endVal = cap * Math.pow(1 + t.apy / 100, months / 12);
        var profit = endVal - cap;
        var monthly = profit / months;
        return { t: t, endVal: endVal, profit: profit, monthly: monthly };
      });
      var top = rows[rows.length - 1];
      setText("ym-kpi-count", rows.length + " / " + tracks.length + " 赛道");
      setText("ym-kpi-top", top ? fmtUsd(top.profit) : "$0");
      setText("ym-kpi-top-sub", top ? top.t.name : "请放宽风险上限");
      setText("ym-kpi-safe", fmtUsd(cap * (Math.pow(1 + 0.052, months / 12) - 1)));

      var tbody = $("ym-tbody");
      if (tbody) {
        tbody.innerHTML = rows.map(function (r, idx) {
          return "<tr" + (idx === rows.length - 1 ? ' class="highlight-row"' : "") + ">" +
            '<td><a href="' + r.t.url + '"><strong>' + r.t.name + "</strong></a></td>" +
            "<td>" + r.t.cat + "</td>" +
            '<td class="num up">' + fmtPlainPct(r.t.apy, 1) + "</td>" +
            '<td class="num">' + fmtUsd(r.monthly) + "/月</td>" +
            '<td class="num" style="font-weight:700">' + fmtUsd(r.endVal) + "</td>" +
            '<td class="num">' + r.t.risk + " / 10</td>" +
            "<td>" + r.t.il + "</td></tr>";
        }).join("");
      }

      var chart = $("ym-chart");
      if (chart && rows.length) {
        var maxP = Math.max(10, Math.max.apply(null, rows.map(function (r) { return r.profit; }))) * 1.15;
        var w = 540, rowH = 28, h = rows.length * rowH + 16;
        chart.innerHTML = '<svg viewBox="0 0 ' + w + " " + h + '" style="width:100%;height:auto;min-width:290px" role="img" aria-label="跨赛道预期净收益对比">' +
          rows.map(function (r, i) {
            var y = 10 + i * rowH;
            var bw = Math.max(6, (r.profit / maxP) * 265);
            var fill = r.t.risk <= 4 ? "#3f6b4f" : (r.t.risk <= 6 ? "#b07a1e" : "#c0392b");
            return '<text x="4" y="' + (y + 15) + '" font-size="11" fill="#2e2419" font-weight="600">' + r.t.name.slice(0, 14) + "</text>" +
              '<rect x="168" y="' + (y + 3) + '" width="' + bw.toFixed(1) + '" height="16" rx="3" fill="' + fill + '"/>' +
              '<text x="' + (175 + bw).toFixed(1) + '" y="' + (y + 15) + '" font-size="11" font-family="monospace" fill="#4a3524">+' + fmtUsd(r.profit) + "</text>";
          }).join("") + "</svg>";
      }
    }

    ["ym-capital", "ym-months", "ym-risk"].forEach(function (id) {
      var el = $(id);
      if (el) el.addEventListener("input", calc);
    });
    calc();
  }

  /* ============================================================
     15. Anubis 6714 专馆实时官方优先 RPC 核验 /products/anubis-hub/
     ============================================================ */
  function initAnubisHub() {
    var st = $("an-live-status");
    var dot = $("an-live-dot");
    fetchAnubisPoolsSnapshot().then(function (snap) {
      if (snap) {
        if (dot) dot.classList.add("ok");
        if (st) st.textContent = "官方优先只读 RPC 已同步 · 区块 #" + snap.block.toLocaleString("en-US");
        setText("an-kpi-tvl", fmtUsd(snap.total));
        setText("an-kpi-px", "$" + snap.px.toFixed(4));
        setText("an-kpi-dai-pool", fmtUsd(snap.p1));
        setText("an-kpi-block", "#" + snap.block.toLocaleString("en-US"));
      } else if (st) {
        st.textContent = "已加载 Anubis 6714 核验基线快照（离线 0 报错运行）";
      }
    });
  }

  /* ============================================================
     16. 策略深度对比实验室 /products/compare/[slug]/
     ============================================================ */
  function initCompareStudio() {
    var body = document.body;
    if (!body) return;
    var nameA = body.dataset.cmpA || "方案 A";
    var nameB = body.dataset.cmpB || "方案 B";

    function calc() {
      var cap = Math.max(100, num("cmp-capital", 10000));
      var days = clamp(num("cmp-days", 180), 7, 1095);
      var aprA = clamp(num("cmp-apr-a", 18), -50, 300);
      var aprB = clamp(num("cmp-apr-b", 26), -50, 300);
      var dragA = clamp(num("cmp-drag-a", 4.5), 0, 80);
      var dragB = clamp(num("cmp-drag-b", 2.0), 0, 80);

      var t = days / 365;
      var grossA = cap * (aprA / 100) * t;
      var dragUsdA = cap * (dragA / 100);
      var netA = grossA - dragUsdA;

      var grossB = cap * (aprB / 100) * t;
      var dragUsdB = cap * (dragB / 100);
      var netB = grossB - dragUsdB;

      var diff = netB - netA;
      setText("cmp-kpi-a", fmtUsd(cap + netA));
      setText("cmp-kpi-a-sub", "净盈亏 " + fmtUsd(netA) + "（扣损耗 -" + fmtUsd(dragUsdA) + "）");
      setText("cmp-kpi-b", fmtUsd(cap + netB));
      setText("cmp-kpi-b-sub", "净盈亏 " + fmtUsd(netB) + "（扣损耗 -" + fmtUsd(dragUsdB) + "）");
      setText("cmp-kpi-diff", (diff >= 0 ? nameB + " 领先 " : nameA + " 领先 ") + fmtUsd(Math.abs(diff)));

      var banner = $("cmp-banner");
      if (banner) {
        banner.className = "status-banner " + (diff >= 0 ? "safe" : "warn");
        banner.innerHTML = '<span class="light-dot"></span><span>当前参数模拟：在 ' + days + " 天周期内，<strong>" + (diff >= 0 ? nameB : nameA) + "</strong> 净到手多出 " + fmtUsd(Math.abs(diff)) + "（请结合下方风险边界表综合判断，不单看纸面 APR）。</span>";
      }

      var chart = $("cmp-chart");
      if (chart) {
        var maxV = Math.max(cap + netA, cap + netB, cap) * 1.1;
        var items = [
          { label: "初始本金", val: cap, fill: "#8a7860" },
          { label: nameA, val: Math.max(0, cap + netA), fill: "#4a3524" },
          { label: nameB, val: Math.max(0, cap + netB), fill: "#c0392b" }
        ];
        var w = 520, h = 115;
        chart.innerHTML = '<svg viewBox="0 0 ' + w + " " + h + '" style="width:100%;height:auto;min-width:280px" role="img" aria-label="' + nameA + ' 与 ' + nameB + ' 期末净值对比">' +
          items.map(function (it, i) {
            var y = 12 + i * 33;
            var bw = Math.max(6, (it.val / maxV) * 270);
            return '<text x="4" y="' + (y + 15) + '" font-size="11.5" fill="#2e2419" font-weight="600">' + it.label.slice(0, 13) + "</text>" +
              '<rect x="150" y="' + (y + 3) + '" width="' + bw.toFixed(1) + '" height="18" rx="3" fill="' + it.fill + '"/>' +
              '<text x="' + (158 + bw).toFixed(1) + '" y="' + (y + 16) + '" font-size="11.5" font-family="monospace" fill="#4a3524">' + fmtUsd(it.val) + "</text>";
          }).join("") + "</svg>";
      }
    }

    ["cmp-capital", "cmp-days", "cmp-apr-a", "cmp-apr-b", "cmp-drag-a", "cmp-drag-b"].forEach(function (id) {
      var el = $(id);
      if (el) el.addEventListener("input", calc);
    });
    calc();
  }

  /* ============================================================
     路由分发
     ============================================================ */
  function boot() {
    initEntityDirFilter();
    var mode = document.body ? document.body.dataset.product : "";
    var map = {
      "hub": initHub,
      "defillama-tvl": initDefillamaTvl,
      "uniswap-il": initUniswapIl,
      "pendle-yield": initPendleYield,
      "aave-health": initAaveHealth,
      "lido-staking": initLidoStaking,
      "eigenlayer-restaking": initEigenlayerRestaking,
      "ethena-stableyield": initEthenaStableyield,
      "curve-stablepool": initCurveStablepool,
      "beefy-compound": initBeefyCompound,
      "revert-lp-audit": initRevertLpAudit,
      "chain-tvl-entity": initChainTvlEntity,
      "chains-hub": initChainsHub,
      "pools-ranking": initPoolsRanking,
      "yield-matrix": initYieldMatrix,
      "anubis-hub": initAnubisHub,
      "compare-studio": initCompareStudio
    };
    if (map[mode]) map[mode]();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
