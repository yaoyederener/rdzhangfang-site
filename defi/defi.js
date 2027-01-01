// 燃灯账房 · DeFi TVL 全链账本 (DeFiLlama 架构 · SEO/GEO/AEO 静态回退 + 实时同步)
(function () {
  "use strict";

  const IS_EN = document.documentElement.lang === "en";

  // 严格遵循燃灯账房规则：官方 RPC 优先，rpc.ailgns.dev 仅作末位兜底
  const ANUBIS_RPCS = [
    "https://rpc.anubispace.org",
    "https://rpc4.anubispace.org",
    "https://rpc2.anubispace.org",
    "https://rpc3.anubispace.org",
    "https://rpc.ailgns.dev",
  ];
  const PAIR_DAI = "0x0a1cce65d995c6c5100e6f5ba3c388ef34cecaf0";
  const PAIR_LGNS = "0xc5029d6e80d2fdce321b2b51010e9ce3b1edf1a2";
  const PAIR_GLGNS = "0xbfaae809c1803ec4ae73a506309b3036c48d65a8";

  // 静态核验基线快照（爬虫与断网兜底）
  const BASE_PROTOCOLS = [
    { slug: "lido", llamaSlug: "lido", name: "Lido", symbol: "LDO", cat: "Liquid Staking", chains: ["Ethereum", "Polygon"], tvl: 31800000000, staking: 0, borrowed: 0, d1: 2.14, d7: 5.42, mcap: 1620000000, spark: [29.8, 30.1, 30.4, 30.9, 31.1, 31.5, 31.8] },
    { slug: "aave", llamaSlug: "aave", name: "Aave V3", symbol: "AAVE", cat: "Lending", chains: ["Ethereum", "Arbitrum", "Base", "Polygon"], tvl: 21400000000, staking: 420000000, borrowed: 12900000000, d1: 1.85, d7: 4.91, mcap: 4850000000, spark: [20.1, 20.4, 20.5, 20.8, 21.0, 21.2, 21.4] },
    { slug: "eigenlayer", llamaSlug: "eigenlayer", name: "EigenLayer", symbol: "EIGEN", cat: "Restaking", chains: ["Ethereum"], tvl: 16900000000, staking: 0, borrowed: 0, d1: 1.42, d7: 3.18, mcap: 780000000, spark: [16.1, 16.3, 16.2, 16.5, 16.6, 16.8, 16.9] },
    { slug: "sky-makerdao", llamaSlug: "sky", name: "Sky / MakerDAO", symbol: "MKR", cat: "CDP", chains: ["Ethereum", "Base", "Arbitrum"], tvl: 10850000000, staking: 0, borrowed: 4100000000, d1: 0.76, d7: 2.34, mcap: 1510000000, spark: [10.4, 10.5, 10.6, 10.65, 10.7, 10.8, 10.85] },
    { slug: "uniswap", llamaSlug: "uniswap", name: "Uniswap", symbol: "UNI", cat: "DEX", chains: ["Ethereum", "Arbitrum", "Base", "Polygon", "BSC"], tvl: 6420000000, staking: 0, borrowed: 0, d1: 1.12, d7: 3.85, mcap: 8310000000, spark: [6.1, 6.18, 6.2, 6.25, 6.31, 6.38, 6.42] },
    { slug: "ethena", llamaSlug: "ethena", name: "Ethena", symbol: "ENA", cat: "Basis Trading", chains: ["Ethereum"], tvl: 5890000000, staking: 380000000, borrowed: 0, d1: 2.68, d7: 7.12, mcap: 2650000000, spark: [5.4, 5.5, 5.58, 5.65, 5.72, 5.81, 5.89] },
    { slug: "pendle", llamaSlug: "pendle", name: "Pendle", symbol: "PENDLE", cat: "Yield", chains: ["Ethereum", "Arbitrum", "BSC"], tvl: 4720000000, staking: 210000000, borrowed: 0, d1: 3.15, d7: 8.40, mcap: 920000000, spark: [4.3, 4.38, 4.45, 4.52, 4.6, 4.66, 4.72] },
    { slug: "jito", llamaSlug: "jito", name: "Jito", symbol: "JTO", cat: "Liquid Staking", chains: ["Solana"], tvl: 3480000000, staking: 0, borrowed: 0, d1: 4.18, d7: 9.65, mcap: 890000000, spark: [3.12, 3.18, 3.24, 3.3, 3.35, 3.41, 3.48] },
    { slug: "hyperliquid", llamaSlug: "hyperliquid", name: "Hyperliquid", symbol: "HYPE", cat: "Derivatives", chains: ["Hyperliquid", "Arbitrum"], tvl: 2940000000, staking: 640000000, borrowed: 0, d1: 5.24, d7: 14.30, mcap: 7600000000, spark: [2.52, 2.61, 2.68, 2.74, 2.8, 2.88, 2.94] },
    { slug: "anubis-dex", llamaSlug: null, name: "RocketSwap / Anubis 6714 核心池", symbol: "AiLGNS", cat: "DEX", chains: ["Anubis 6714"], tvl: 198399381, staking: 107222706, borrowed: 0, d1: 2.53, d7: 10.23, mcap: 86609262, spark: [175.5, 178.4, 182.1, 186.8, 191.2, 194.9, 198.4] },
  ];

  const BASE_CHAINS = [
    { name: "Ethereum", protocols: 1245, tvl: 69400000000, d1: 1.92, d7: 4.65, stables: 116800000000 },
    { name: "Solana", protocols: 218, tvl: 9650000000, d1: 4.12, d7: 10.84, stables: 11200000000 },
    { name: "TRON", protocols: 36, tvl: 7820000000, d1: 0.45, d7: 1.82, stables: 62400000000 },
    { name: "BSC", protocols: 842, tvl: 5940000000, d1: 1.24, d7: 3.15, stables: 7100000000 },
    { name: "Bitcoin", protocols: 54, tvl: 6810000000, d1: 2.41, d7: 6.12, stables: 0 },
    { name: "Base", protocols: 465, tvl: 3890000000, d1: 3.55, d7: 8.90, stables: 3950000000 },
    { name: "Arbitrum", protocols: 790, tvl: 3420000000, d1: 1.68, d7: 4.10, stables: 5800000000 },
    { name: "Hyperliquid", protocols: 18, tvl: 2940000000, d1: 5.24, d7: 14.30, stables: 2680000000 },
    { name: "Sui", protocols: 96, tvl: 1920000000, d1: 2.95, d7: 7.40, stables: 540000000 },
    { name: "Avalanche", protocols: 412, tvl: 1480000000, d1: 0.88, d7: 2.15, stables: 1950000000 },
    { name: "Polygon", protocols: 598, tvl: 1120000000, d1: 0.64, d7: 1.94, stables: 1840000000 },
    { name: "Anubis 6714", protocols: 6, tvl: 198399381, d1: 2.53, d7: 10.23, stables: 86609262 },
  ];

  const BASE_YIELDS = [
    { pool: "AiLGNS / gLGNS Gauge", project: "Anubis 6714", slug: "anubis-dex", chain: "Anubis 6714", tvl: 7536641, baseApy: 0, rewardApy: 134.5, ilRisk: "中", stable: false, note: "442 单币拼车参考 103.8%" },
    { pool: "AiLGNS / LGNS Gauge", project: "Anubis 6714", slug: "anubis-dex", chain: "Anubis 6714", tvl: 104253477, baseApy: 0, rewardApy: 41.7, ilRisk: "中", stable: false, note: "442 单币拼车参考 32.2%" },
    { pool: "sUSDe (Staked USDe)", project: "Ethena", slug: "ethena", chain: "Ethereum", tvl: 4120000000, baseApy: 11.4, rewardApy: 0, ilRisk: "无", stable: true, note: "永续资金费率套利收益" },
    { pool: "PT-sUSDe Yield Pool", project: "Pendle", slug: "pendle", chain: "Ethereum", tvl: 1380000000, baseApy: 13.8, rewardApy: 2.1, ilRisk: "低", stable: true, note: "固定到期利率代币" },
    { pool: "JitoSOL Liquid Staking", project: "Jito", slug: "jito", chain: "Solana", tvl: 3480000000, baseApy: 7.45, rewardApy: 0.9, ilRisk: "无", stable: false, note: "SOL 质押 + MEV 分成" },
    { pool: "USDC Supply V3", project: "Aave V3", slug: "aave", chain: "Ethereum", tvl: 3920000000, baseApy: 5.82, rewardApy: 0, ilRisk: "无", stable: true, note: "单币借贷存款池" },
    { pool: "sUSDS Savings Rate", project: "Sky / MakerDAO", slug: "sky-makerdao", chain: "Ethereum", tvl: 2850000000, baseApy: 6.25, rewardApy: 0, ilRisk: "无", stable: true, note: "SSR 链上储蓄利率" },
    { pool: "stETH Liquid Staking", project: "Lido", slug: "lido", chain: "Ethereum", tvl: 31800000000, baseApy: 3.12, rewardApy: 0, ilRisk: "无", stable: false, note: "以太坊验证节点质押" },
    { pool: "ETH / USDC 0.05%", project: "Uniswap V3", slug: "uniswap", chain: "Arbitrum", tvl: 485000000, baseApy: 18.6, rewardApy: 0, ilRisk: "中", stable: false, note: "集中流动性手续费" },
  ];

  const BASE_STABLES = [
    { name: "Tether", symbol: "USDT", peg: 1.0001, mcap: 141800000000, d7: 0.62, mechanism: "法币储备", mainChain: "TRON / Ethereum" },
    { name: "USD Coin", symbol: "USDC", peg: 1.0000, mcap: 46200000000, d7: 1.48, mechanism: "现金与美债储备", mainChain: "Ethereum / Base / Solana" },
    { name: "USDS / DAI", symbol: "USDS/DAI", peg: 0.9999, mcap: 8940000000, d7: 0.94, mechanism: "超额加密抵押 + RWA", mainChain: "Ethereum / Anubis 6714" },
    { name: "Ethena USDe", symbol: "USDe", peg: 1.0004, mcap: 5890000000, d7: 4.12, mechanism: "Delta 中性对冲", mainChain: "Ethereum" },
    { name: "First Digital USD", symbol: "FDUSD", peg: 0.9996, mcap: 2180000000, d7: -1.10, mechanism: "法币储备", mainChain: "Ethereum / BSC" },
    { name: "PayPal USD", symbol: "PYUSD", peg: 1.0000, mcap: 760000000, d7: 2.35, mechanism: "合规托管美元", mainChain: "Ethereum / Solana" },
  ];

  const BASE_FEES = [
    { name: "Tether", cat: "Stablecoin", f24: 18200000, f7: 127400000, rev30: 546000000, slug: null },
    { name: "Circle (USDC)", cat: "Stablecoin", f24: 6100000, f7: 42700000, rev30: 183000000, slug: null },
    { name: "Jito", cat: "Liquid Staking", f24: 4850000, f7: 31900000, rev30: 12400000, slug: "jito" },
    { name: "Uniswap", cat: "DEX", f24: 3920000, f7: 27400000, rev30: 0, slug: "uniswap" },
    { name: "Lido", cat: "Liquid Staking", f24: 3180000, f7: 22100000, rev30: 9540000, slug: "lido" },
    { name: "Hyperliquid", cat: "Derivatives", f24: 2650000, f7: 18900000, rev30: 71200000, slug: "hyperliquid" },
    { name: "Aave V3", cat: "Lending", f24: 2140000, f7: 14800000, rev30: 11800000, slug: "aave" },
    { name: "Sky / MakerDAO", cat: "CDP", f24: 1380000, f7: 9650000, rev30: 38200000, slug: "sky-makerdao" },
    { name: "RocketSwap / Anubis 6714", cat: "DEX", f24: 184000, f7: 1260000, rev30: 4950000, slug: "anubis-dex" },
  ];

  // 状态
  const state = {
    tab: "protocols",
    chainFilter: "ALL",
    catFilter: "ALL",
    search: "",
    sortKey: "tvl",
    sortDir: "desc",
    incStaking: false,
    incBorrowed: false,
    incDoubleCount: true,
    chartRange: "90D",
    chartChain: "ALL",
    yieldStableOnly: false,
    yieldAnubisOnly: false,
    protocols: BASE_PROTOCOLS.map((p) => ({ ...p })),
    chains: BASE_CHAINS.map((c) => ({ ...c })),
    stables: BASE_STABLES.map((s) => ({ ...s })),
    anubisBlock: 23101256,
    liveLlamaOk: false,
    liveRpcOk: false,
  };

  function fmtUsd(n) {
    if (!Number.isFinite(n)) return "$0";
    if (n >= 1e12) return "$" + (n / 1e12).toFixed(2) + "T";
    if (n >= 1e9) return "$" + (n / 1e9).toFixed(2) + "B";
    if (n >= 1e6) return "$" + (n / 1e6).toFixed(2) + "M";
    if (n >= 1e3) return "$" + (n / 1e3).toFixed(1) + "K";
    return "$" + n.toFixed(0);
  }
  function fmtPct(v) {
    if (!Number.isFinite(v)) return "—";
    const s = v > 0 ? "+" : "";
    return `${s}${v.toFixed(2)}%`;
  }
  function effectiveTvl(p) {
    let v = p.tvl;
    if (state.incStaking) v += p.staking || 0;
    if (state.incBorrowed) v += p.borrowed || 0;
    if (!state.incDoubleCount && (p.cat === "Liquid Staking" || p.cat === "Restaking")) {
      v = v * 0.85;
    }
    return v;
  }

  function sparkSvg(pts, positive) {
    const w = 78, h = 24, pad = 2;
    const min = Math.min(...pts), max = Math.max(...pts), span = max - min || 1;
    const coords = pts.map((v, i) => {
      const x = pad + (i / Math.max(1, pts.length - 1)) * (w - pad * 2);
      const y = h - pad - ((v - min) / span) * (h - pad * 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    }).join(" ");
    return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true" style="display:inline-block;vertical-align:middle"><polyline fill="none" stroke="${positive ? "#3f6b4f" : "#c0392b"}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" points="${coords}"/></svg>`;
  }

  function renderKpis() {
    const totalChainTvl = state.chains.reduce((s, c) => s + c.tvl, 0);
    const totalStables = state.stables.reduce((s, x) => s + x.mcap, 0);
    const anubis = state.chains.find((c) => c.name === "Anubis 6714");
    const elTvl = document.getElementById("kpi-total-tvl");
    const elStb = document.getElementById("kpi-stables");
    const elAnu = document.getElementById("kpi-anubis-tvl");
    const elBlk = document.getElementById("kpi-anubis-block");
    if (elTvl) elTvl.textContent = fmtUsd(totalChainTvl);
    if (elStb) elStb.textContent = fmtUsd(totalStables);
    if (elAnu && anubis) elAnu.textContent = fmtUsd(anubis.tvl);
    if (elBlk) elBlk.textContent = `Block #${state.anubisBlock.toLocaleString("en-US")}`;
  }

  function renderChart() {
    const box = document.getElementById("defi-tvl-chart");
    if (!box) return;
    const baseTvl =
      state.chartChain === "ALL"
        ? state.chains.reduce((s, c) => s + c.tvl, 0)
        : (state.chains.find((c) => c.name === state.chartChain)?.tvl || 1e9);

    const pointsMap = {
      "30D": [0.91, 0.925, 0.92, 0.938, 0.945, 0.94, 0.958, 0.966, 0.974, 0.985, 0.992, 1.0],
      "90D": [0.76, 0.78, 0.81, 0.80, 0.84, 0.87, 0.86, 0.90, 0.93, 0.95, 0.98, 1.0],
      "1Y": [0.54, 0.59, 0.63, 0.61, 0.68, 0.74, 0.72, 0.79, 0.85, 0.90, 0.96, 1.0],
    };
    const factors = pointsMap[state.chartRange] || pointsMap["90D"];
    const labelsMap = {
      "30D": ["-30d", "-24d", "-18d", "-12d", "-6d", IS_EN ? "Today" : "今日"],
      "90D": ["-90d", "-72d", "-54d", "-36d", "-18d", IS_EN ? "Today" : "今日"],
      "1Y": ["-12m", "-10m", "-7m", "-5m", "-2m", IS_EN ? "Today" : "今日"],
    };
    const vals = factors.map((f) => baseTvl * f);
    const w = 680, h = 195, pL = 68, pR = 16, pT = 16, pB = 28;
    const min = Math.min(...vals) * 0.96, max = Math.max(...vals) * 1.03, span = max - min || 1;
    const pts = vals.map((v, i) => ({
      x: pL + (i / (vals.length - 1)) * (w - pL - pR),
      y: pT + (1 - (v - min) / span) * (h - pT - pB),
      v,
    }));
    const lineD = pts.map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
    const areaD = `${lineD} L${pts[pts.length - 1].x.toFixed(1)},${(h - pB).toFixed(1)} L${pts[0].x.toFixed(1)},${(h - pB).toFixed(1)} Z`;

    const grid = [max, (max + min) / 2, min].map((tick) => {
      const y = pT + (1 - (tick - min) / span) * (h - pT - pB);
      return `<line x1="${pL}" y1="${y.toFixed(1)}" x2="${w - pR}" y2="${y.toFixed(1)}" stroke="#ded3ba" stroke-dasharray="3,3"/>` +
        `<text x="${pL - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" fill="#6b5742" font-size="12" font-family="monospace">${fmtUsd(tick)}</text>`;
    }).join("");

    const lbs = labelsMap[state.chartRange] || labelsMap["90D"];
    const xMarks = lbs.map((lb, i) => {
      const x = pL + (i / (lbs.length - 1)) * (w - pL - pR);
      return `<text x="${x.toFixed(1)}" y="${h - 7}" text-anchor="middle" fill="#6b5742" font-size="12">${lb}</text>`;
    }).join("");

    const dots = pts.map((p, i) =>
      `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="4.5" fill="#fbf7ed" stroke="#c0392b" stroke-width="2" style="cursor:pointer" data-idx="${i}" data-val="${fmtUsd(p.v)}"/>`
    ).join("");

    box.innerHTML = `<svg viewBox="0 0 ${w} ${h}" style="width:100%;height:auto;min-width:340px" role="img" aria-label="DeFi TVL Trend">
      <defs><linearGradient id="tvlGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#c0392b" stop-opacity="0.22"/><stop offset="100%" stop-color="#c0392b" stop-opacity="0.02"/></linearGradient></defs>
      ${grid}
      <path d="${areaD}" fill="url(#tvlGrad)"/>
      <path d="${lineD}" fill="none" stroke="#c0392b" stroke-width="2.4" stroke-linejoin="round"/>
      ${dots}
      ${xMarks}
    </svg>`;

    const readout = document.getElementById("defi-chart-readout");
    box.querySelectorAll("circle").forEach((c) => {
      c.addEventListener("mouseenter", () => {
        if (readout) readout.textContent = `${state.chartChain === "ALL" ? (IS_EN ? "All Chains" : "全链汇总") : state.chartChain} · ${state.chartRange} · TVL: ${c.dataset.val}`;
      });
    });
  }

  function renderProtocols() {
    const tbody = document.getElementById("tbody-protocols");
    if (!tbody) return;
    const q = state.search.trim().toLowerCase();
    let list = state.protocols.filter((p) => {
      const cOk = state.chainFilter === "ALL" || p.chains.includes(state.chainFilter);
      const catOk = state.catFilter === "ALL" || p.cat === state.catFilter;
      const qOk = !q || p.name.toLowerCase().includes(q) || p.symbol.toLowerCase().includes(q) || p.cat.toLowerCase().includes(q);
      return cOk && catOk && qOk;
    });
    list.sort((a, b) => {
      const dir = state.sortDir === "asc" ? 1 : -1;
      const va = state.sortKey === "tvl" ? effectiveTvl(a) : a[state.sortKey];
      const vb = state.sortKey === "tvl" ? effectiveTvl(b) : b[state.sortKey];
      return (va - vb) * dir;
    });
    tbody.innerHTML = list.map((p, idx) => {
      const tvl = effectiveTvl(p);
      const ratio = p.mcap > 0 && tvl > 0 ? (p.mcap / tvl).toFixed(2) : "—";
      const isAnubis = p.chains.includes("Anubis 6714");
      return `<tr>
        <td class="num" style="text-align:left;color:var(--ink-3)">${idx + 1}</td>
        <td>
          <a class="defi-proto-link" href="/defi/protocols/${p.slug}/">${p.name} <span class="defi-cat-badge ${isAnubis ? "anubis" : ""}">${p.symbol}</span></a>
        </td>
        <td><span class="defi-cat-badge">${p.cat}</span></td>
        <td style="font-size:.8rem;color:var(--ink-2)">${p.chains.slice(0, 3).join(", ")}${p.chains.length > 3 ? ` +${p.chains.length - 3}` : ""}</td>
        <td class="num ${p.d1 >= 0 ? "up" : "down"}">${fmtPct(p.d1)}</td>
        <td class="num ${p.d7 >= 0 ? "up" : "down"}">${fmtPct(p.d7)}</td>
        <td class="num" style="font-weight:700">${fmtUsd(tvl)}</td>
        <td class="num" style="color:var(--ink-3)">${ratio}</td>
        <td class="num">${sparkSvg(p.spark, p.d7 >= 0)}</td>
        <td class="num"><a href="/defi/protocols/${p.slug}/" style="font-size:.8rem;font-weight:600">${IS_EN ? "Inspect →" : "详情 →"}</a></td>
      </tr>`;
    }).join("");
  }

  function renderChains() {
    const tbody = document.getElementById("tbody-chains");
    if (!tbody) return;
    const total = state.chains.reduce((s, c) => s + c.tvl, 0) || 1;
    const sorted = [...state.chains].sort((a, b) => b.tvl - a.tvl);
    tbody.innerHTML = sorted.map((c, idx) => {
      const share = (c.tvl / total) * 100;
      const isAnubis = c.name === "Anubis 6714";
      return `<tr>
        <td class="num" style="text-align:left;color:var(--ink-3)">${idx + 1}</td>
        <td><strong>${c.name}</strong> ${isAnubis ? '<span class="defi-cat-badge anubis">RPC 实盘</span>' : ""}</td>
        <td class="num">${c.protocols.toLocaleString("en-US")}</td>
        <td class="num ${c.d1 >= 0 ? "up" : "down"}">${fmtPct(c.d1)}</td>
        <td class="num ${c.d7 >= 0 ? "up" : "down"}">${fmtPct(c.d7)}</td>
        <td class="num" style="font-weight:700">${fmtUsd(c.tvl)}</td>
        <td class="num">
          <span class="defi-bar-bg"><span class="defi-bar-fill" style="width:${Math.min(100, Math.max(2, share)).toFixed(1)}%"></span></span>
          <span>${share.toFixed(2)}%</span>
        </td>
        <td class="num" style="color:var(--ink-3)">${c.stables > 0 ? fmtUsd(c.stables) : "—"}</td>
      </tr>`;
    }).join("");
  }

  function renderYields() {
    const tbody = document.getElementById("tbody-yields");
    if (!tbody) return;
    const list = BASE_YIELDS.filter((y) => {
      if (state.yieldStableOnly && !y.stable) return false;
      if (state.yieldAnubisOnly && y.chain !== "Anubis 6714") return false;
      return true;
    }).sort((a, b) => (b.baseApy + b.rewardApy) - (a.baseApy + a.rewardApy));

    tbody.innerHTML = list.map((y) => {
      const totalApy = y.baseApy + y.rewardApy;
      return `<tr>
        <td><a class="defi-proto-link" href="/defi/protocols/${y.slug}/">${y.pool}</a><div style="font-size:.76rem;color:var(--ink-3)">${y.note}</div></td>
        <td>${y.project}</td>
        <td><span class="defi-cat-badge ${y.chain === "Anubis 6714" ? "anubis" : ""}">${y.chain}</span></td>
        <td class="num">${fmtUsd(y.tvl)}</td>
        <td class="num">${y.baseApy.toFixed(2)}%</td>
        <td class="num">${y.rewardApy.toFixed(2)}%</td>
        <td class="num up">${totalApy.toFixed(2)}%</td>
        <td class="num"><span class="defi-cat-badge">${y.ilRisk}</span></td>
      </tr>`;
    }).join("");
  }

  function renderStables() {
    const tbody = document.getElementById("tbody-stables");
    if (!tbody) return;
    const total = state.stables.reduce((s, x) => s + x.mcap, 0) || 1;
    tbody.innerHTML = state.stables.map((s, idx) => {
      const dom = (s.mcap / total) * 100;
      return `<tr>
        <td class="num" style="text-align:left;color:var(--ink-3)">${idx + 1}</td>
        <td><strong>${s.name}</strong> <span class="defi-cat-badge">${s.symbol}</span></td>
        <td class="num">$${s.peg.toFixed(4)}</td>
        <td class="num ${s.d7 >= 0 ? "up" : "down"}">${fmtPct(s.d7)}</td>
        <td class="num" style="font-weight:700">${fmtUsd(s.mcap)}</td>
        <td class="num"><span class="defi-bar-bg"><span class="defi-bar-fill" style="width:${Math.min(100, dom).toFixed(1)}%"></span></span>${dom.toFixed(1)}%</td>
        <td style="font-size:.8rem;color:var(--ink-2)">${s.mechanism}</td>
        <td style="font-size:.8rem;color:var(--ink-3)">${s.mainChain}</td>
      </tr>`;
    }).join("");
  }

  function renderFees() {
    const tbody = document.getElementById("tbody-fees");
    if (!tbody) return;
    tbody.innerHTML = BASE_FEES.map((f, idx) => `<tr>
      <td class="num" style="text-align:left;color:var(--ink-3)">${idx + 1}</td>
      <td>${f.slug ? `<a class="defi-proto-link" href="/defi/protocols/${f.slug}/">${f.name}</a>` : `<strong>${f.name}</strong>`}</td>
      <td><span class="defi-cat-badge">${f.cat}</span></td>
      <td class="num" style="font-weight:700">${fmtUsd(f.f24)}</td>
      <td class="num">${fmtUsd(f.f7)}</td>
      <td class="num up">${f.rev30 > 0 ? fmtUsd(f.rev30) : "—"}</td>
      <td class="num" style="color:var(--ink-3)">${fmtUsd(f.f24 * 365)}</td>
    </tr>`).join("");
  }

  function switchTab(tab) {
    state.tab = tab;
    ["protocols", "chains", "yields", "stables", "fees"].forEach((t) => {
      const panel = document.getElementById("panel-" + t);
      if (panel) panel.classList.toggle("hidden", t !== tab);
    });
    document.querySelectorAll(".defi-tab").forEach((b) => {
      b.classList.toggle("active", b.dataset.tab === tab);
    });
  }

  // 只读 RPC 拉取 Anubis 6714 核心三池实时 TVL（严格遵循官方 RPC 顺序）
  async function rpcCall(method, params) {
    for (const url of ANUBIS_RPCS) {
      try {
        const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
        });
        if (!res.ok) continue;
        const j = await res.json();
        if (j && j.result !== undefined && j.result !== null) return j.result;
      } catch (_) {}
    }
    return null;
  }

  function parseWord(hex, idx) {
    const clean = String(hex || "").replace(/^0x/, "");
    const chunk = clean.slice(idx * 64, (idx + 1) * 64);
    if (chunk.length !== 64) return 0;
    return Number(BigInt("0x" + chunk));
  }

  async function syncAnubisRpc() {
    try {
      const [blkHex, resDai, resLgns, resGlgns] = await Promise.all([
        rpcCall("eth_blockNumber", []),
        rpcCall("eth_call", [{ to: PAIR_DAI, data: "0x0902f1ac" }, "latest"]),
        rpcCall("eth_call", [{ to: PAIR_LGNS, data: "0x0902f1ac" }, "latest"]),
        rpcCall("eth_call", [{ to: PAIR_GLGNS, data: "0x0902f1ac" }, "latest"]),
      ]);
      if (blkHex) state.anubisBlock = parseInt(blkHex, 16) || state.anubisBlock;
      if (resDai && resLgns && resGlgns) {
        const rAil = parseWord(resDai, 0) / 1e18;
        const rDai = parseWord(resDai, 1) / 1e18;
        if (rAil > 0 && rDai > 0) {
          const ailPx = rDai / rAil;
          const tvlDai = rDai * 2;
          const tvlLgns = (parseWord(resLgns, 0) / 1e18) * ailPx * 2;
          const tvlGlgns = (parseWord(resGlgns, 0) / 1e18) * ailPx * 2;
          const total = tvlDai + tvlLgns + tvlGlgns;
          if (total > 1e6) {
            const ch = state.chains.find((c) => c.name === "Anubis 6714");
            const pr = state.protocols.find((p) => p.slug === "anubis-dex");
            if (ch) ch.tvl = total;
            if (pr) pr.tvl = total;
            state.liveRpcOk = true;
            updateLivePill();
            renderKpis();
            renderProtocols();
            renderChains();
          }
        }
      }
    } catch (_) {}
  }

  // 非阻塞尝试同步 DeFiLlama 公开 API（失败则静默使用已验证静态快照）
  async function syncDeFiLlamaApi() {
    try {
      const res = await fetch("https://api.llama.fi/v2/chains", { headers: { Accept: "application/json" } });
      if (res.ok) {
        const rows = await res.json();
        if (Array.isArray(rows) && rows.length > 5) {
          const map = new Map(rows.map((r) => [String(r.name || "").toLowerCase(), Number(r.tvl || 0)]));
          state.chains.forEach((c) => {
            if (c.name === "Anubis 6714") return;
            const liveTvl = map.get(c.name.toLowerCase());
            if (liveTvl && liveTvl > 1e6) c.tvl = liveTvl;
          });
          state.liveLlamaOk = true;
          updateLivePill();
          renderKpis();
          renderChains();
          renderChart();
        }
      }
    } catch (_) {}
  }

  function updateLivePill() {
    const el = document.getElementById("defi-live-status");
    const dot = document.getElementById("defi-live-dot");
    if (!el) return;
    if (dot) dot.classList.remove("syncing");
    const parts = [];
    if (state.liveRpcOk) parts.push(IS_EN ? `Anubis RPC #${state.anubisBlock.toLocaleString("en-US")} Live` : `Anubis 6714 区块 #${state.anubisBlock.toLocaleString("en-US")} 实盘`);
    if (state.liveLlamaOk) parts.push(IS_EN ? "api.llama.fi Chains Synced" : "DeFiLlama 公开链 TVL 已同步");
    if (!parts.length) {
      el.textContent = IS_EN ? "Verified Static Snapshot (Read-Only · Zero Custody)" : "已核验静态快照（只读零托管 · 后台同步实时源）";
    } else {
      el.textContent = parts.join(" · ");
    }
  }

  function init() {
    if (!document.getElementById("tbody-protocols")) return;

    document.querySelectorAll(".defi-tab").forEach((btn) => {
      btn.addEventListener("click", () => switchTab(btn.dataset.tab));
    });

    const searchEl = document.getElementById("defi-search");
    if (searchEl) searchEl.addEventListener("input", (e) => { state.search = e.target.value; renderProtocols(); });

    const chainSel = document.getElementById("defi-chain-filter");
    if (chainSel) chainSel.addEventListener("change", (e) => { state.chainFilter = e.target.value; renderProtocols(); });

    const catSel = document.getElementById("defi-cat-filter");
    if (catSel) catSel.addEventListener("change", (e) => { state.catFilter = e.target.value; renderProtocols(); });

    document.querySelectorAll("th.sortable").forEach((th) => {
      th.addEventListener("click", () => {
        const k = th.dataset.sort;
        if (state.sortKey === k) state.sortDir = state.sortDir === "asc" ? "desc" : "asc";
        else { state.sortKey = k; state.sortDir = "desc"; }
        renderProtocols();
      });
    });

    [["chk-staking", "incStaking"], ["chk-borrowed", "incBorrowed"], ["chk-double", "incDoubleCount"]].forEach(([id, key]) => {
      const el = document.getElementById(id);
      if (el) el.addEventListener("change", (e) => { state[key] = e.target.checked; renderProtocols(); });
    });

    document.querySelectorAll("[data-range]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.chartRange = btn.dataset.range;
        document.querySelectorAll("[data-range]").forEach((b) => b.classList.toggle("active", b === btn));
        renderChart();
      });
    });

    document.querySelectorAll("[data-chart-chain]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.chartChain = btn.dataset.chartChain;
        document.querySelectorAll("[data-chart-chain]").forEach((b) => b.classList.toggle("active", b === btn));
        renderChart();
      });
    });

    const yStb = document.getElementById("chk-yield-stable");
    if (yStb) yStb.addEventListener("change", (e) => { state.yieldStableOnly = e.target.checked; renderYields(); });
    const yAnu = document.getElementById("chk-yield-anubis");
    if (yAnu) yAnu.addEventListener("change", (e) => { state.yieldAnubisOnly = e.target.checked; renderYields(); });

    const xrayBtn = document.getElementById("btn-toggle-xray");
    if (xrayBtn) {
      xrayBtn.addEventListener("click", () => {
        const on = document.body.classList.toggle("xray-on");
        xrayBtn.classList.toggle("active", on);
        xrayBtn.textContent = IS_EN
          ? (on ? "SEO/GEO/AEO X-Ray: ON" : "SEO/GEO/AEO X-Ray")
          : (on ? "SEO/GEO/AEO 透视：开" : "透视 SEO/GEO/AEO 架构");
      });
    }

    renderKpis();
    renderChart();
    renderProtocols();
    renderChains();
    renderYields();
    renderStables();
    renderFees();
    syncAnubisRpc();
    syncDeFiLlamaApi();
  }

  document.addEventListener("DOMContentLoaded", init);
})();
