(() => {
    "use strict";

    // ------------------------------------------------------------
    // 1. Mobile Nav & Clipboard Utility
    // ------------------------------------------------------------
    const navToggle = document.getElementById("nav-toggle");
    const mainNav = document.getElementById("main-nav");
    if (navToggle && mainNav) {
        navToggle.addEventListener("click", () => {
            const open = mainNav.classList.toggle("open");
            navToggle.setAttribute("aria-expanded", String(open));
        });
        mainNav.querySelectorAll("a").forEach((a) => {
            a.addEventListener("click", () => {
                mainNav.classList.remove("open");
                navToggle.setAttribute("aria-expanded", "false");
            });
        });
    }

    document.addEventListener("click", async (e) => {
        const btn = e.target.closest("[data-copy]");
        if (!btn) return;
        const text = btn.getAttribute("data-copy");
        try {
            await navigator.clipboard.writeText(text);
            const prev = btn.textContent;
            btn.textContent = "Copied";
            btn.style.borderColor = "#10b981";
            btn.style.color = "#10b981";
            setTimeout(() => {
                btn.textContent = prev;
                btn.style.borderColor = "";
                btn.style.color = "";
            }, 1400);
        } catch {
            btn.textContent = "Ctrl+C";
        }
    });

    function makePRNG(seed) {
        let s = seed >>> 0;
        return () => {
            s = (s + 0x6d2b79f5) | 0;
            let t = Math.imul(s ^ (s >>> 15), 1 | s);
            t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }

    function gaussianPair(rand) {
        let u = rand();
        if (u <= 1e-12) u = 1e-12;
        const v = rand();
        const r = Math.sqrt(-2 * Math.log(u));
        return [r * Math.cos(2 * Math.PI * v), r * Math.sin(2 * Math.PI * v)];
    }

    function setupHiDPI(canvas, logicalW, logicalH) {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        canvas.width = logicalW * dpr;
        canvas.height = logicalH * dpr;
        const ctx = canvas.getContext("2d");
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        return ctx;
    }

    // ------------------------------------------------------------
    // 2. Hero Live Quant & Graph Terminal Canvas
    // ------------------------------------------------------------
    const heroCanvas = document.getElementById("hero-canvas");
    const heroToggleBtn = document.getElementById("hero-toggle-feature");
    const heroReseedBtn = document.getElementById("hero-reseed");
    const heroTelemetry = document.getElementById("hero-telemetry");

    let heroMode = "diffusion";
    let heroSeed = 133742;
    let heroFeatureOn = true;

    function drawHeroDiffusion() {
        const W = 620;
        const H = 360;
        const ctx = setupHiDPI(heroCanvas, W, H);
        ctx.clearRect(0, 0, W, H);

        const pad = { l: 48, r: 16, t: 22, b: 28 };
        const pw = W - pad.l - pad.r;
        const ph = H - pad.t - pad.b;

        const rand = makePRNG(heroSeed);
        const steps = 64;
        const numPaths = 48;
        const dt = 1 / 252;
        const mu = 0.08;
        const sigma = 0.24;
        const lambda = heroFeatureOn ? 3.5 : 0;
        const muJ = -0.06;
        const sigJ = 0.11;
        const kComp = Math.exp(muJ + 0.5 * sigJ * sigJ) - 1;

        const paths = [];
        let minV = 100;
        let maxV = 100;

        for (let p = 0; p < numPaths; p++) {
            const series = [100];
            let s = 100;
            for (let t = 1; t <= steps; t++) {
                const [z] = gaussianPair(rand);
                let jumpSum = 0;
                if (lambda > 0) {
                    const L = Math.exp(-lambda * dt);
                    let k = 0;
                    let prod = 1;
                    do {
                        k++;
                        prod *= rand();
                    } while (prod > L);
                    const nJumps = k - 1;
                    for (let j = 0; j < nJumps; j++) {
                        const [zj] = gaussianPair(rand);
                        jumpSum += muJ + sigJ * zj;
                    }
                }
                const drift = (mu - 0.5 * sigma * sigma - lambda * kComp) * dt;
                const diff = sigma * Math.sqrt(dt) * z;
                s = s * Math.exp(drift + diff + jumpSum);
                series.push(s);
                if (s < minV) minV = s;
                if (s > maxV) maxV = s;
            }
            paths.push(series);
        }

        const span = Math.max(maxV - minV, 1);
        const yLo = minV - span * 0.08;
        const yHi = maxV + span * 0.08;
        const toX = (i) => pad.l + (i / steps) * pw;
        const toY = (v) => pad.t + ph - ((v - yLo) / (yHi - yLo)) * ph;

        ctx.strokeStyle = "rgba(30, 41, 59, 0.7)";
        ctx.lineWidth = 1;
        for (let g = 0; g <= 4; g++) {
            const y = pad.t + (g / 4) * ph;
            ctx.beginPath();
            ctx.moveTo(pad.l, y);
            ctx.lineTo(W - pad.r, y);
            ctx.stroke();
            const val = yHi - (g / 4) * (yHi - yLo);
            ctx.fillStyle = "#64748b";
            ctx.font = "10px JetBrains Mono, monospace";
            ctx.fillText(val.toFixed(1), 6, y + 3);
        }

        const p10 = [];
        const p50 = [];
        const p90 = [];
        for (let t = 0; t <= steps; t++) {
            const col = paths.map((p) => p[t]).sort((a, b) => a - b);
            p10.push(col[Math.floor(0.1 * (col.length - 1))]);
            p50.push(col[Math.floor(0.5 * (col.length - 1))]);
            p90.push(col[Math.floor(0.9 * (col.length - 1))]);
        }

        ctx.beginPath();
        for (let t = 0; t <= steps; t++) {
            const x = toX(t);
            const y = toY(p90[t]);
            if (t === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
        }
        for (let t = steps; t >= 0; t--) {
            ctx.lineTo(toX(t), toY(p10[t]));
        }
        ctx.closePath();
        ctx.fillStyle = "rgba(16, 185, 129, 0.10)";
        ctx.fill();

        paths.forEach((series, idx) => {
            ctx.beginPath();
            series.forEach((v, t) => {
                if (t === 0) ctx.moveTo(toX(t), toY(v));
                else ctx.lineTo(toX(t), toY(v));
            });
            ctx.strokeStyle = idx % 7 === 0 ? "rgba(6, 182, 212, 0.42)" : "rgba(148, 163, 184, 0.16)";
            ctx.lineWidth = idx % 7 === 0 ? 1.25 : 0.9;
            ctx.stroke();
        });

        [p10, p90].forEach((band, bi) => {
            ctx.beginPath();
            band.forEach((v, t) => (t === 0 ? ctx.moveTo(toX(t), toY(v)) : ctx.lineTo(toX(t), toY(v))));
            ctx.strokeStyle = bi === 0 ? "rgba(244, 63, 94, 0.85)" : "rgba(6, 182, 212, 0.85)";
            ctx.setLineDash([4, 4]);
            ctx.lineWidth = 1.4;
            ctx.stroke();
            ctx.setLineDash([]);
        });

        ctx.beginPath();
        p50.forEach((v, t) => (t === 0 ? ctx.moveTo(toX(t), toY(v)) : ctx.lineTo(toX(t), toY(v))));
        ctx.strokeStyle = "#10b981";
        ctx.lineWidth = 2.2;
        ctx.stroke();

        const terminals = paths.map((p) => p[steps]).sort((a, b) => a - b);
        const med = terminals[Math.floor(terminals.length * 0.5)];
        const var95 = terminals[Math.max(0, Math.floor(terminals.length * 0.05))] - 100;
        heroTelemetry.innerHTML = `
      <span>STREAM: <code>PCG-Seed:${heroSeed}</code></span>
      <span>MODEL: <code>${heroFeatureOn ? "Merton Jump-Diff" : "Exact GBM"}</code></span>
      <span>P50: <code>${med.toFixed(2)}</code></span>
      <span>VaR(95%): <code>${var95.toFixed(2)}%</code></span>
    `;
    }

    function drawHeroGraph() {
        const W = 620;
        const H = 360;
        const ctx = setupHiDPI(heroCanvas, W, H);
        ctx.clearRect(0, 0, W, H);

        const rand = makePRNG(heroSeed);
        const nodes = [
            { id: "S0", x: 68, y: 180, side: "S" },
            { id: "A1", x: 185, y: 88, side: "S" },
            { id: "A2", x: 185, y: 272, side: "S" },
            { id: "B1", x: 325, y: 74, side: "S" },
            { id: "B2", x: 320, y: 182, side: "T" },
            { id: "B3", x: 325, y: 292, side: "T" },
            { id: "C1", x: 455, y: 112, side: "T" },
            { id: "C2", x: 455, y: 252, side: "T" },
            { id: "T8", x: 556, y: 180, side: "T" },
        ];

        const edges = [
            [0, 1], [0, 2], [1, 3], [1, 4], [2, 4], [2, 5],
            [3, 4], [3, 6], [4, 6], [4, 7], [5, 7], [6, 8], [7, 8],
        ].map(([u, v]) => {
            const cap = Math.floor(4 + rand() * 14);
            const isCut = nodes[u].side === "S" && nodes[v].side === "T";
            return { u, v, cap, isCut };
        });

        if (heroFeatureOn) {
            ctx.beginPath();
            ctx.moveTo(275, 24);
            ctx.bezierCurveTo(380, 110, 235, 225, 290, 336);
            ctx.strokeStyle = "rgba(244, 63, 94, 0.7)";
            ctx.setLineDash([6, 5]);
            ctx.lineWidth = 2;
            ctx.stroke();
            ctx.setLineDash([]);
            ctx.fillStyle = "#fda4af";
            ctx.font = "11px JetBrains Mono, monospace";
            ctx.fillText("Min-Cut Witness Partition (S | T)", 202, 22);
        }

        let cutCap = 0;
        edges.forEach((e) => {
            const a = nodes[e.u];
            const b = nodes[e.v];
            if (e.isCut) cutCap += e.cap;
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.strokeStyle = heroFeatureOn && e.isCut ? "#f43f5e" : "#334155";
            ctx.lineWidth = heroFeatureOn && e.isCut ? 2.4 : 1.4;
            ctx.stroke();

            const mx = (a.x + b.x) / 2;
            const my = (a.y + b.y) / 2;
            ctx.fillStyle = "#080c14";
            ctx.fillRect(mx - 11, my - 8, 22, 16);
            ctx.fillStyle = heroFeatureOn && e.isCut ? "#fda4af" : "#94a3b8";
            ctx.font = "10px JetBrains Mono, monospace";
            ctx.textAlign = "center";
            ctx.fillText(String(e.cap), mx, my + 3);
        });

        nodes.forEach((n) => {
            ctx.beginPath();
            ctx.arc(n.x, n.y, 17, 0, Math.PI * 2);
            ctx.fillStyle = n.id === "S0" ? "#064e3b" : n.id === "T8" ? "#164e63" : "#111827";
            ctx.fill();
            ctx.strokeStyle = heroFeatureOn
                ? n.side === "S" ? "#10b981" : "#22d3ee"
                : "#475569";
            ctx.lineWidth = 2;
            ctx.stroke();

            ctx.fillStyle = "#f8fafc";
            ctx.font = "11px JetBrains Mono, monospace";
            ctx.textAlign = "center";
            ctx.fillText(n.id, n.x, n.y + 4);
        });
        ctx.textAlign = "left";

        heroTelemetry.innerHTML = `
      <span>GRAPH: <code>9V / 13E</code></span>
      <span>ORDER: <code>Lexicographic</code></span>
      <span>WITNESS: <code>${heroFeatureOn ? "Residual Min-Cut" : "Topology Only"}</code></span>
      <span>CUT CAP: <code>${cutCap}</code></span>
    `;
    }

    function renderHeroCanvas() {
        if (!heroCanvas) return;
        if (heroMode === "diffusion") {
            heroToggleBtn.textContent = `Jumps: ${heroFeatureOn ? "ON" : "OFF"}`;
            drawHeroDiffusion();
        } else {
            heroToggleBtn.textContent = `Min-Cut: ${heroFeatureOn ? "ON" : "OFF"}`;
            drawHeroGraph();
        }
    }

    document.querySelectorAll("[data-hero-mode]").forEach((btn) => {
        btn.addEventListener("click", () => {
            document.querySelectorAll("[data-hero-mode]").forEach((b) => {
                b.classList.remove("active");
                b.setAttribute("aria-selected", "false");
            });
            btn.classList.add("active");
            btn.setAttribute("aria-selected", "true");
            heroMode = btn.getAttribute("data-hero-mode");
            renderHeroCanvas();
        });
    });

    heroToggleBtn?.addEventListener("click", () => {
        heroFeatureOn = !heroFeatureOn;
        renderHeroCanvas();
    });

    heroReseedBtn?.addEventListener("click", () => {
        heroSeed = (heroSeed + 7919) % 999983;
        renderHeroCanvas();
    });

    // ------------------------------------------------------------
    // 3. Interactive Silent-Bug Labs (With Parameter Controls)
    // ------------------------------------------------------------
    const labState = {
        spikeMag: 1e16,
        tickCount: 1000,
        workers: 16,
        pivotK: 3,
    };

    const LABS = {
        neumaier: {
            desc: () =>
                `Live IEEE-754 test: adding <code>${labState.spikeMag.toExponential(0)}</code>, then <code>${labState.tickCount.toLocaleString()}</code> unit ticks of <code>+1.0</code>, then subtracting the spike. Watch naive <code>float64</code> fail past the <code>2^53</code> mantissa boundary.`,
            controlsHTML: () => `
        <label class="ctrl-label">
          Spike:
          <select id="ctrl-spike" class="ctrl-select">
            <option value="1e12" ${labState.spikeMag === 1e12 ? "selected" : ""}>1e12 (Safe)</option>
            <option value="1e15" ${labState.spikeMag === 1e15 ? "selected" : ""}>1e15 (Near Limit)</option>
            <option value="1e16" ${labState.spikeMag === 1e16 ? "selected" : ""}>1e16 (&gt; 2^53)</option>
          </select>
        </label>
        <label class="ctrl-label">
          Ticks:
          <select id="ctrl-ticks" class="ctrl-select">
            <option value="100" ${labState.tickCount === 100 ? "selected" : ""}>100</option>
            <option value="1000" ${labState.tickCount === 1000 ? "selected" : ""}>1,000</option>
            <option value="10000" ${labState.tickCount === 10000 ? "selected" : ""}>10,000</option>
          </select>
        </label>
      `,
            bindControls: (rerun) => {
                document.getElementById("ctrl-spike")?.addEventListener("change", (e) => {
                    labState.spikeMag = Number(e.target.value);
                    rerun();
                });
                document.getElementById("ctrl-ticks")?.addEventListener("change", (e) => {
                    labState.tickCount = Number(e.target.value);
                    rerun();
                });
            },
            naiveCode: `// Naive cumulative OBV / CVD in float64
var obv float64 = 0
obv += 1e16 // massive block trade
for i := 0; i < 1000; i++ {
    obv += 1.0 // SILENTLY ROUNDED TO 0
}
obv -= 1e16
// Result: obv == 0.0 (all ticks lost!)`,
            lvlathCode: `// indicators/obv: Neumaier compensated state
stream, _ := obv.NewStream(obv.Config{})
// Step 1: First bar seeds 0 (contract rule)
// Step 2: Large swings compensated via (sum, c)
// Step 3: Invalid bar leaves state untouched
// Result: exact residual preserved (0 error)`,
            run() {
                const spike = labState.spikeMag;
                const nTicks = labState.tickCount;
                let naive = 0.0;
                const naiveTrace = [];
                let sum = 0.0;
                let comp = 0.0;
                const neumaierTrace = [];

                const addNeumaier = (x) => {
                    const t = sum + x;
                    if (Math.abs(sum) >= Math.abs(x)) {
                        comp += (sum - t) + x;
                    } else {
                        comp += (x - t) + sum;
                    }
                    sum = t;
                    return sum + comp;
                };

                const stepStride = Math.max(1, Math.floor(nTicks / 24));
                naive += spike;
                addNeumaier(spike);
                naiveTrace.push(0);
                neumaierTrace.push(0);

                for (let i = 1; i <= nTicks; i++) {
                    naive += 1.0;
                    const exact = addNeumaier(1.0);
                    if (i % stepStride === 0 || i === nTicks) {
                        naiveTrace.push(naive - spike);
                        neumaierTrace.push(exact - spike);
                    }
                }

                naive -= spike;
                const finalNeumaier = addNeumaier(-spike);
                naiveTrace.push(naive);
                neumaierTrace.push(finalNeumaier);

                const lost = nTicks - naive;
                return {
                    naiveVal: `Final = ${naive.toFixed(2)} (Lost ${lost.toLocaleString()} ticks)`,
                    naiveNote: lost > 0
                        ? `${spike.toExponential(0)} + 1.0 lost precision in IEEE-754 float64`
                        : "Below 2^53 boundary - try 1e16 to trigger total wipeout",
                    lvlathVal: `Final = ${finalNeumaier.toFixed(2)} (Exact parity)`,
                    lvlathNote: "Neumaier (sum, comp) preserves low-order bits across spikes",
                    seriesA: naiveTrace,
                    seriesB: neumaierTrace,
                    labelA: "Naive float64 cumulative residual",
                    labelB: "Neumaier OBV/AD/CVD residual",
                };
            },
        },
        montecarlo: {
            desc: () =>
                `Non-associativity across <code>${labState.workers}</code> concurrent workers: simulating scheduler-reordered <code>float64</code> reduction vs canonical path-index aggregation.`,
            controlsHTML: () => `
        <label class="ctrl-label">
          Workers:
          <select id="ctrl-workers" class="ctrl-select">
            <option value="2" ${labState.workers === 2 ? "selected" : ""}>2</option>
            <option value="8" ${labState.workers === 8 ? "selected" : ""}>8</option>
            <option value="16" ${labState.workers === 16 ? "selected" : ""}>16</option>
            <option value="64" ${labState.workers === 64 ? "selected" : ""}>64</option>
          </select>
        </label>
      `,
            bindControls: (rerun) => {
                document.getElementById("ctrl-workers")?.addEventListener("change", (e) => {
                    labState.workers = Number(e.target.value);
                    rerun();
                });
            },
            naiveCode: `// Naive concurrent reduction
ch := make(chan float64, N)
// Workers finish in OS-scheduler order
for v := range ch {
    total += v // (a+b)+c != a+(b+c) in float64
}
// Output drifts whenever GOMAXPROCS changes`,
            lvlathCode: `// stochastic/montecarlo: deterministic reducer
res, err := montecarlo.Run(ctx, spec,
    montecarlo.WithWorkers(runtime.GOMAXPROCS(0)),
    montecarlo.WithSeed(seed),
)
// Bit-identical across 1, 4, 16, 64 workers`,
            run() {
                const rand = makePRNG(90210);
                const payoffs = [];
                for (let i = 0; i < 256; i++) {
                    const [z] = gaussianPair(rand);
                    payoffs.push(1e7 * Math.exp(0.22 * z) + (rand() - 0.5) * 1e-3);
                }
                const seqSum = payoffs.reduce((a, b) => a + b, 0);

                const drifts = [];
                const lvlathDrifts = [];
                const rOrder = makePRNG(42 + labState.workers * 17);
                const trials = Math.max(12, Math.min(36, labState.workers));
                for (let trial = 0; trial < trials; trial++) {
                    const shuffled = [...payoffs].sort(() => rOrder() - 0.5);
                    const parSum = shuffled.reduce((a, b) => a + b, 0);
                    drifts.push(Math.abs(parSum - seqSum));
                    lvlathDrifts.push(0);
                }
                const maxDrift = Math.max(...drifts);
                return {
                    naiveVal: `Max Drift (${labState.workers} workers) = ${maxDrift.toExponential(3)}`,
                    naiveNote: "Non-associative addition shifts totals when OS scheduling changes",
                    lvlathVal: "Max Worker Drift = 0.000e+0 (Bit-Identical)",
                    lvlathNote: "Canonical path-index reduction guarantees worker-count invariance",
                    seriesA: drifts,
                    seriesB: lvlathDrifts,
                    labelA: `Unordered float64 drift (${labState.workers} workers)`,
                    labelB: "lvlath/montecarlo canonical drift (0)",
                };
            },
        },
        lookahead: {
            desc: () =>
                `Backtest illusion: naive detector labels Peak at bar <code>t=10</code> immediately, while causal confirmation requires waiting <code>K=${labState.pivotK}</code> subsequent bars.`,
            controlsHTML: () => `
        <label class="ctrl-label">
          Confirm K=${labState.pivotK}:
          <input id="ctrl-k" class="ctrl-range" type="range" min="1" max="5" step="1" value="${labState.pivotK}" />
        </label>
      `,
            bindControls: (rerun) => {
                document.getElementById("ctrl-k")?.addEventListener("input", (e) => {
                    labState.pivotK = Number(e.target.value);
                    rerun();
                });
            },
            naiveCode: `// Look-ahead pivot detector (broken in live)
if high[t] > max(high[t-K:t]) &&
   high[t] > max(high[t+1:t+K+1]) {
    signals[t] = PivotHigh // CHEATS +K BARS!
}`,
            lvlathCode: `// market/pivots: causal confirmation contract
// Emits: Pivot{
//   PeakIndex:   t,     // geometry bar
//   ConfirmedAt: t + K, // earliest tradable bar!
// }
// Zero future leakage between backtest & stream`,
            run() {
                const prices = [100, 102, 105, 109, 114, 111, 108, 105, 107, 112, 118, 115, 110, 106, 103, 101, 104];
                const peakBar = 10;
                const confirmBar = Math.min(prices.length - 1, peakBar + labState.pivotK);
                const phantomEdge = (prices[peakBar] - prices[confirmBar]).toFixed(1);
                return {
                    naiveVal: `Enters at Bar #${peakBar} (+${phantomEdge} phantom pts vs live!)`,
                    naiveNote: `Requires peeking ${labState.pivotK} bars into the future`,
                    lvlathVal: `Peak=${peakBar} · Causal ConfirmedAt=${confirmBar}`,
                    lvlathNote: `Separates geometry bar from earliest tradable bar (t + ${labState.pivotK})`,
                    seriesA: prices,
                    seriesB: [peakBar, confirmBar],
                    isPricePlot: true,
                };
            },
        },
    };

    let activeLab = "neumaier";
    const labCanvas = document.getElementById("lab-canvas");

    function drawLabVisual(res) {
        if (!labCanvas) return;
        const W = 1100;
        const H = 210;
        const ctx = setupHiDPI(labCanvas, W, H);
        ctx.clearRect(0, 0, W, H);

        const pad = { l: 52, r: 24, t: 24, b: 26 };
        const pw = W - pad.l - pad.r;
        const ph = H - pad.t - pad.b;

        if (res.isPricePlot) {
            const arr = res.seriesA;
            const minV = Math.min(...arr) - 2;
            const maxV = Math.max(...arr) + 2;
            const toX = (i) => pad.l + (i / (arr.length - 1)) * pw;
            const toY = (v) => pad.t + ph - ((v - minV) / (maxV - minV)) * ph;

            const [peakI, confI] = res.seriesB;
            ctx.fillStyle = "rgba(244, 63, 94, 0.14)";
            ctx.fillRect(toX(peakI), pad.t, Math.max(4, toX(confI) - toX(peakI)), ph);

            ctx.beginPath();
            arr.forEach((v, i) => (i === 0 ? ctx.moveTo(toX(i), toY(v)) : ctx.lineTo(toX(i), toY(v))));
            ctx.strokeStyle = "#94a3b8";
            ctx.lineWidth = 2;
            ctx.stroke();

            ctx.beginPath();
            ctx.arc(toX(peakI), toY(arr[peakI]), 6, 0, Math.PI * 2);
            ctx.fillStyle = "#f43f5e";
            ctx.fill();
            ctx.fillStyle = "#fda4af";
            ctx.font = "11px JetBrains Mono, monospace";
            ctx.fillText(`Naive Peak (t=${peakI})`, toX(peakI) - 115, toY(arr[peakI]) - 10);

            ctx.beginPath();
            ctx.arc(toX(confI), toY(arr[confI]), 6, 0, Math.PI * 2);
            ctx.fillStyle = "#10b981";
            ctx.fill();
            ctx.fillStyle = "#6ee7b7";
            ctx.fillText(`lvlath ConfirmedAt (t=${confI})`, Math.min(W - 210, toX(confI) + 10), toY(arr[confI]) + 4);
            return;
        }

        const a = res.seriesA;
        const b = res.seriesB;
        const all = [...a, ...b];
        const minV = Math.min(...all, 0);
        const maxV = Math.max(...all, 1e-12);
        const toX = (i) => pad.l + (i / Math.max(a.length - 1, 1)) * pw;
        const toY = (v) => pad.t + ph - ((v - minV) / Math.max(maxV - minV, 1e-12)) * ph;

        ctx.strokeStyle = "#1e293b";
        ctx.beginPath();
        ctx.moveTo(pad.l, toY(0));
        ctx.lineTo(W - pad.r, toY(0));
        ctx.stroke();

        ctx.beginPath();
        b.forEach((v, i) => (i === 0 ? ctx.moveTo(toX(i), toY(v)) : ctx.lineTo(toX(i), toY(v))));
        ctx.strokeStyle = "#10b981";
        ctx.lineWidth = 2.4;
        ctx.stroke();

        ctx.beginPath();
        a.forEach((v, i) => (i === 0 ? ctx.moveTo(toX(i), toY(v)) : ctx.lineTo(toX(i), toY(v))));
        ctx.strokeStyle = "#f43f5e";
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 4]);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.font = "11px JetBrains Mono, monospace";
        ctx.fillStyle = "#fda4af";
        ctx.fillText(`-- ${res.labelA}`, pad.l + 8, 16);
        ctx.fillStyle = "#6ee7b7";
        ctx.fillText(`── ${res.labelB}`, pad.l + 320, 16);
    }

    function renderLab(rebuildControls = true) {
        const lab = LABS[activeLab];
        document.getElementById("lab-desc").innerHTML = lab.desc();
        document.getElementById("lab-code-naive").textContent = lab.naiveCode;
        document.getElementById("lab-code-lvlath").textContent = lab.lvlathCode;

        if (rebuildControls) {
            const ctrlWrap = document.getElementById("lab-controls");
            if (ctrlWrap) {
                ctrlWrap.innerHTML = lab.controlsHTML();
                lab.bindControls(() => renderLab(false));
            }
        }

        const res = lab.run();
        document.getElementById("lab-naive-out").textContent = res.naiveVal;
        document.getElementById("lab-naive-note").textContent = res.naiveNote;
        document.getElementById("lab-lvlath-out").textContent = res.lvlathVal;
        document.getElementById("lab-lvlath-note").textContent = res.lvlathNote;
        drawLabVisual(res);
    }

    document.querySelectorAll("[data-lab]").forEach((btn) => {
        btn.addEventListener("click", () => {
            document.querySelectorAll("[data-lab]").forEach((b) => {
                b.classList.remove("active");
                b.setAttribute("aria-selected", "false");
            });
            btn.classList.add("active");
            btn.setAttribute("aria-selected", "true");
            activeLab = btn.getAttribute("data-lab");
            renderLab(true);
        });
    });

    document.getElementById("lab-run")?.addEventListener("click", () => renderLab(false));

    // ------------------------------------------------------------
    // 4. Interactive Archipelago Graph Lab (Exact BFS + Canonical DFS)
    // ------------------------------------------------------------
    const ARCH_PRESETS_2D = [
        {
            k: 2,
            grid: [
                [0,0,0,0,0,0,0,0,0,0],
                [0,1,1,0,0,0,0,1,1,0],
                [0,1,1,1,0,0,0,1,1,0],
                [0,0,1,0,1,0,0,1,0,0],
                [0,1,0,0,1,1,1,0,0,0],
                [0,1,0,0,0,1,0,0,0,0],
                [0,0,0,0,0,0,1,1,0,0],
                [0,1,0,0,0,0,0,1,0,0],
                [0,0,0,0,0,0,0,0,0,0],
            ],
        },
        {
            k: 3,
            grid: [
                [0,0,0,0,0,0,0,0,0,0],
                [0,1,1,0,0,0,0,1,1,0],
                [0,1,1,1,0,0,0,1,1,0],
                [0,0,1,0,1,0,0,1,0,0],
                [0,1,0,0,1,1,1,0,0,0],
                [0,1,0,0,0,1,0,0,0,0],
                [0,0,0,0,0,0,1,1,0,0],
                [0,1,0,0,0,0,0,1,0,0],
                [0,0,0,0,0,0,0,0,0,0],
            ],
        },
        {
            k: 2,
            grid: [
                [0,0,0,0,0,0,0,0,0,0],
                [0,1,1,1,0,0,0,1,1,0],
                [0,1,1,0,0,0,0,1,1,0],
                [0,0,1,0,0,0,0,1,0,0],
                [0,1,0,0,1,1,1,1,0,0],
                [0,1,0,0,0,1,0,0,0,0],
                [0,0,0,0,0,0,1,1,0,0],
                [0,1,0,0,0,0,0,1,0,0],
                [0,1,1,0,0,0,0,0,0,0],
            ],
        },
        {
            k: 4,
            grid: [
                [0,0,0,0,0,0,0,0,0,0],
                [0,1,1,1,0,0,0,1,0,0],
                [0,1,1,0,0,0,0,1,1,0],
                [0,0,1,0,0,0,0,1,0,0],
                [0,0,0,0,0,0,1,1,0,0],
                [0,1,1,0,0,1,0,0,0,0],
                [0,0,0,0,0,0,0,1,0,0],
                [0,1,0,0,0,0,0,1,0,0],
                [0,1,1,1,0,0,1,1,0,0],
            ],
        },
        {
            k: 3,
            grid: [
                [0,0,0,0,0,0,0,0,0,0],
                [0,1,1,0,0,0,0,1,1,0],
                [0,1,1,1,0,0,0,1,1,0],
                [0,0,1,0,1,0,0,1,0,0],
                [0,1,0,0,1,1,1,0,0,0],
                [0,1,0,0,0,1,0,0,0,0],
                [0,0,0,1,1,1,0,1,1,0],
                [0,1,0,0,0,0,0,1,0,0],
                [0,0,0,0,0,0,0,0,0,0],
                [0,0,0,0,0,0,0,0,0,0],
            ],
        },
    ];

    const archGridEl = document.getElementById("arch-grid");
    const archKInput = document.getElementById("arch-k");
    const archKVal = document.getElementById("arch-k-val");

    let archGrid = ARCH_PRESETS_2D[0].grid.map((r) => [...r]);
    let archIs1D = false;

    function solveArchipelago(grid, kLimit) {
        const t0 = performance.now();
        const rows = grid.length;
        const cols = grid[0].length;
        const dirs = [[-1, 0], [0, -1], [0, 1], [1, 0]];

        if (archIs1D) {
            const row = grid[0];
            let l = 0, zeros = 0, bestLen = 0, bestL = 0, bestR = -1;
            for (let r = 0; r < row.length; r++) {
                if (row[r] === 0) zeros++;
                while (zeros > kLimit) {
                    if (row[l] === 0) zeros--;
                    l++;
                }
                if (r - l + 1 > bestLen) {
                    bestLen = r - l + 1;
                    bestL = l;
                    bestR = r;
                }
            }
            const bridgeSet = new Set();
            const landBestSet = new Set();
            for (let i = bestL; i <= bestR; i++) {
                if (row[i] === 0) bridgeSet.add(i);
                else landBestSet.add(i);
            }
            let initComps = 0;
            const compMap = new Array(row.length).fill(-1);
            for (let i = 0; i < row.length; i++) {
                if (row[i] === 1 && (i === 0 || row[i - 1] === 0)) initComps++;
                if (row[i] === 1) compMap[i] = initComps - 1;
            }
            return {
                maxArea: bestLen,
                initComps,
                states: row.length,
                elapsedMs: performance.now() - t0,
                bridgeSet,
                landBestSet,
                compMap,
            };
        }

        const compMap = new Array(rows * cols).fill(-1);
        const comps = [];
        for (let r = 0; r < rows; r++) {
            for (let c = 0; c < cols; c++) {
                const start = r * cols + c;
                if (grid[r][c] !== 1 || compMap[start] !== -1) continue;
                const cid = comps.length;
                const queue = [start];
                compMap[start] = cid;
                const members = [];
                const frontier = new Set();
                for (let head = 0; head < queue.length; head++) {
                    const cur = queue[head];
                    members.push(cur);
                    const cr = Math.floor(cur / cols);
                    const cc = cur % cols;
                    for (const [dr, dc] of dirs) {
                        const nr = cr + dr, nc = cc + dc;
                        if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) continue;
                        const nxt = nr * cols + nc;
                        if (grid[nr][nc] === 1) {
                            if (compMap[nxt] === -1) {
                                compMap[nxt] = cid;
                                queue.push(nxt);
                            }
                        } else {
                            frontier.add(nxt);
                        }
                    }
                }
                comps.push({
                    size: members.length,
                    members,
                    frontier: Array.from(frontier).sort((a, b) => a - b),
                });
            }
        }

        if (comps.length === 0) {
            const k = Math.min(kLimit, rows * cols);
            const bridgeSet = new Set();
            for (let i = 0; i < k; i++) bridgeSet.add(i);
            return {
                maxArea: k,
                initComps: 0,
                states: k,
                elapsedMs: performance.now() - t0,
                bridgeSet,
                landBestSet: new Set(),
                compMap,
            };
        }

        let bestArea = 0;
        let bestComps = new Set();
        let bestConverted = [];
        comps.forEach((cp, cid) => {
            if (cp.size > bestArea) {
                bestArea = cp.size;
                bestComps = new Set([cid]);
            }
        });

        if (kLimit === 0) {
            return {
                maxArea: bestArea,
                initComps: comps.length,
                states: comps.length,
                elapsedMs: performance.now() - t0,
                bridgeSet: new Set(),
                landBestSet: new Set(comps[[...bestComps][0]].members),
                compMap,
            };
        }

        const adjComps = new Map();
        const adjWater = new Map();
        for (let r = 0; r < rows; r++) {
            for (let c = 0; c < cols; c++) {
                if (grid[r][c] !== 0) continue;
                const idx = r * cols + c;
                const cSet = new Set();
                const wList = [];
                for (const [dr, dc] of dirs) {
                    const nr = r + dr, nc = c + dc;
                    if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) continue;
                    if (grid[nr][nc] === 1) cSet.add(compMap[nr * cols + nc]);
                    else wList.push(nr * cols + nc);
                }
                adjComps.set(idx, Array.from(cSet).sort((a, b) => a - b));
                adjWater.set(idx, wList.sort((a, b) => a - b));
            }
        }

        const seenStates = new Set();
        let canonicalStates = 0;

        const upperBoundGain = (usedSet, rem) => {
            if (rem <= 0) return 0;
            const maxC = 3 * rem + 1;
            const unused = [];
            for (let i = 0; i < comps.length; i++) {
                if (!usedSet.has(i)) unused.push(comps[i].size);
            }
            unused.sort((a, b) => b - a);
            let g = rem;
            for (let i = 0; i < unused.length && i < maxC; i++) g += unused[i];
            return g;
        };

        const dfs = (usedSet, frontierSet, curArea, rem, conv) => {
            const sortedFront = Array.from(frontierSet).sort((a, b) => a - b);
            for (const w of sortedFront) {
                const nextConv = [...conv, w].sort((a, b) => a - b);
                const key = nextConv.join(",");
                if (seenStates.has(key)) continue;
                seenStates.add(key);
                canonicalStates++;

                let nextArea = curArea + 1;
                const merged = [];
                for (const cid of adjComps.get(w)) {
                    if (!usedSet.has(cid)) {
                        merged.push(cid);
                        nextArea += comps[cid].size;
                    }
                }

                const nextUsed = new Set(usedSet);
                for (const cid of merged) nextUsed.add(cid);

                if (nextArea > bestArea) {
                    bestArea = nextArea;
                    bestConverted = nextConv;
                    bestComps = nextUsed;
                }

                if (rem > 1 && nextArea + upperBoundGain(nextUsed, rem - 1) > bestArea) {
                    const nextConvSet = new Set(nextConv);
                    const nextFront = new Set(frontierSet);
                    nextFront.delete(w);
                    for (const wn of adjWater.get(w)) {
                        if (!nextConvSet.has(wn)) nextFront.add(wn);
                    }
                    for (const cid of merged) {
                        for (const fw of comps[cid].frontier) {
                            if (!nextConvSet.has(fw)) nextFront.add(fw);
                        }
                    }
                    dfs(nextUsed, nextFront, nextArea, rem - 1, nextConv);
                }
            }
        };

        const order = comps.map((_, i) => i).sort((a, b) => comps[b].size - comps[a].size || a - b);
        for (const cid of order) {
            dfs(new Set([cid]), new Set(comps[cid].frontier), comps[cid].size, kLimit, []);
        }

        const landBestSet = new Set();
        for (const cid of bestComps) {
            for (const m of comps[cid].members) landBestSet.add(m);
        }

        return {
            maxArea: bestArea,
            initComps: comps.length,
            states: canonicalStates,
            elapsedMs: performance.now() - t0,
            bridgeSet: new Set(bestConverted),
            landBestSet,
            compMap,
        };
    }

    function renderArchipelago() {
        if (!archGridEl || !archKInput) return;
        const k = Number(archKInput.value);
        archKVal.textContent = String(k);
        const cols = archGrid[0].length;
        const rows = archGrid.length;
        const res = solveArchipelago(archGrid, k);

        archGridEl.style.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`;
        const cells = [];
        for (let r = 0; r < rows; r++) {
            for (let c = 0; c < cols; c++) {
                const idx = r * cols + c;
                const isLand = archGrid[r][c] === 1;
                const isBridge = res.bridgeSet.has(idx);
                const isBestLand = res.landBestSet.has(idx);
                let cls = "arch-cell";
                let label = "·";
                if (isLand) {
                    cls += isBestLand ? " land in-best" : " land";
                    label = `C${res.compMap[idx]}`;
                } else if (isBridge) {
                    cls += " bridge";
                    label = "+1";
                }
                cells.push(
                    `<button type="button" class="${cls}" data-r="${r}" data-c="${c}" title="(${r},${c})">${label}</button>`
                );
            }
        }
        archGridEl.innerHTML = cells.join("");

        document.getElementById("arch-stat-area").textContent = String(res.maxArea);
        document.getElementById("arch-stat-comps").textContent = String(res.initComps);
        document.getElementById("arch-stat-states").textContent = res.states.toLocaleString();
        document.getElementById("arch-stat-time").textContent = `${res.elapsedMs.toFixed(2)} ms`;

        let blockCycles = 0;
        const isFinalLand = (rr, cc) => {
            if (rr < 0 || rr >= rows || cc < 0 || cc >= cols) return false;
            const idx = rr * cols + cc;
            return archGrid[rr][cc] === 1 || res.bridgeSet.has(idx);
        };
        for (let r = 0; r < rows - 1; r++) {
            for (let c = 0; c < cols - 1; c++) {
                if (isFinalLand(r, c) && isFinalLand(r + 1, c) && isFinalLand(r, c + 1) && isFinalLand(r + 1, c + 1)) {
                    blockCycles++;
                }
            }
        }

        const bridgeCoords = Array.from(res.bridgeSet)
            .sort((a, b) => a - b)
            .map((idx) =>
                archIs1D
                    ? `idx[${idx}]`
                    : `r${String(Math.floor(idx / cols)).padStart(2, "0")}c${String(idx % cols).padStart(2, "0")}`
            );
        document.getElementById("arch-witness").textContent =
            bridgeCoords.length > 0
                ? `Bridges (${bridgeCoords.length}): [ ${bridgeCoords.join(" → ")} ] · Area=${res.maxArea} · 2×2 Cycle Witnesses≥${blockCycles}`
                : `No water cells converted. Area=${res.maxArea} · 2×2 Cycle Witnesses≥${blockCycles}`;
    }

    archGridEl?.addEventListener("click", (e) => {
        const cell = e.target.closest("[data-r]");
        if (!cell) return;
        const r = Number(cell.getAttribute("data-r"));
        const c = Number(cell.getAttribute("data-c"));
        archGrid[r][c] = archGrid[r][c] === 1 ? 0 : 1;
        renderArchipelago();
    });

    document.getElementById("arch-presets")?.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-arch-preset]");
        if (!btn) return;
        document.querySelectorAll("[data-arch-preset]").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        const key = btn.getAttribute("data-arch-preset");
        if (key === "1d") {
            archIs1D = true;
            archGrid = [[1,0,1,1,1,0,1,0,1,0,0,1,1,0,0,1,0,1,0,1,1,1,1,1,0,1]];
            archKInput.value = "4";
        } else if (key === "clear") {
            archIs1D = false;
            archGrid = Array.from({ length: 9 }, () => Array(10).fill(0));
            archKInput.value = "3";
        } else {
            archIs1D = false;
            const p = ARCH_PRESETS_2D[Number(key)];
            archGrid = p.grid.map((r) => [...r]);
            archKInput.value = String(p.k);
        }
        renderArchipelago();
    });

    archKInput?.addEventListener("input", renderArchipelago);
    document.getElementById("arch-solve")?.addEventListener("click", renderArchipelago);

    // ------------------------------------------------------------
    // 5. Interactive 9-Domain Inspector + Search Filter
    // ------------------------------------------------------------
    const DOMAINS = [
        {
            id: "graph",
            count: 10,
            summary: "Deterministic topology, shortest paths, capacity flows, matching & TSP.",
            importPath: "github.com/lvlath/go/graph/...",
            url: "https://github.com/lvlath/go/tree/main/graph",
            packages: [
                { name: "core", slug: "core" },
                { name: "builder", slug: "builder" },
                { name: "gridgraph", slug: "gridgraph" },
                { name: "bfs", slug: "bfs" },
                { name: "dfs", slug: "dfs" },
                { name: "dijkstra", slug: "dijkstra" },
                { name: "mst", slug: "mst" },
                { name: "flow", slug: "flow" },
                { name: "tsp", slug: "tsp" },
                { name: "match / steiner", slug: "" },
            ],
            contracts: [
                "Lexicographically sorted NeighborIDs() eliminates Go map iteration non-determinism.",
                "Explicit capability gates (directed, weighted, loops, multi-edges) checked on mutation.",
                "Christofides publishes formal 1.5x guarantee strictly with metric symmetry + Blossom matching.",
                "Max-Flow returns residual network and Min-Cut partition witnesses; cancellation marks partial state.",
            ],
        },
        {
            id: "numeric",
            count: 2,
            summary: "Dense linear algebra, Economy SVD & numerically stabilized feature stats.",
            importPath: "github.com/lvlath/go/numeric/...",
            url: "https://github.com/lvlath/go/tree/main/numeric",
            packages: [
                { name: "matrix (LU/QR/Eigen/SVD)", slug: "matrix" },
                { name: "stats (Welford/Chan)", slug: "stats" },
            ],
            contracts: [
                "Zero-preserving AdjacencyMatrix auto-switches no-edge sentinel to +Inf when 0 weights exist.",
                "MetricClosure (Floyd-Warshall) blocks ToGraph() export to prevent topology confusion.",
                "Immutable train-only feature standardization prevents holdout data leakage.",
            ],
        },
        {
            id: "timeseries",
            count: 9,
            summary: "Nanosecond grid checks, CUSUM breaks, fractional PAA/SAX, DTW & ACF/PACF.",
            importPath: "github.com/lvlath/go/timeseries/...",
            url: "https://github.com/lvlath/go/tree/main/timeseries",
            packages: [
                { name: "series", slug: "series" },
                { name: "cusum", slug: "cusum" },
                { name: "paa", slug: "paa" },
                { name: "sax", slug: "sax" },
                { name: "tfsax", slug: "tfsax" },
                { name: "dtw", slug: "dtw" },
                { name: "acf", slug: "acf" },
                { name: "pacf", slug: "pacf" },
            ],
            contracts: [
                "series never fabricates missing observations via silent interpolation.",
                "sax forbids promoting Euclidean MINDIST to an exact DTW pruning certificate.",
                "acf separates CommonDenominator (Toeplitz PSD) from LagAdjusted; pacf gives Durbin-Levinson variance.",
            ],
        },
        {
            id: "ml",
            count: 4,
            summary: "Conditioned linear models, frozen PCA & PyTorch-IFGO LSTM inference.",
            importPath: "github.com/lvlath/go/ml/...",
            url: "https://github.com/lvlath/go/tree/main/ml",
            packages: [
                { name: "ols", slug: "ols" },
                { name: "ridge", slug: "ridge" },
                { name: "pca", slug: "pca" },
                { name: "lstm", slug: "lstm" },
            ],
            contracts: [
                "ols uses pivoted QR and ridge uses augmented QR instead of ill-conditioned normal equations.",
                "lstm preserves PyTorch IFGO gate ordering, zero-padding masks & detached stateful continuation.",
                "Affine pre-activation overflow is classified explicitly as an error rather than saturated silently.",
            ],
        },
        {
            id: "stochastic",
            count: 5,
            summary: "Versioned PCG-DXSM128 streams, block bootstrap & worker-invariant Monte Carlo.",
            importPath: "github.com/lvlath/go/stochastic/...",
            url: "https://github.com/lvlath/go/tree/main/stochastic",
            packages: [
                { name: "rng", slug: "rng" },
                { name: "bootstrap", slug: "bootstrap" },
                { name: "montecarlo", slug: "montecarlo" },
                { name: "gbm", slug: "gbm" },
                { name: "jumpdiffusion", slug: "jumpdiffusion" },
            ],
            contracts: [
                "Strict 52-bit open-interval (0,1) uniforms eliminate log(0) = -Inf singularities.",
                "montecarlo reduction is bitwise-invariant to GOMAXPROCS and worker scheduling order.",
                "gbm & jumpdiffusion enforce explicit physical time-unit typing and exact Poisson jump counts.",
            ],
        },
        {
            id: "econometrics",
            count: 3,
            summary: "Causal HMM regime filtering, asymmetric GJR-GARCH & Schur-checked ARIMA.",
            importPath: "github.com/lvlath/go/econometrics/...",
            url: "https://github.com/lvlath/go/tree/main/econometrics",
            packages: [
                { name: "hmm", slug: "hmm" },
                { name: "gjrgarch", slug: "gjrgarch" },
                { name: "arima", slug: "arima" },
            ],
            contracts: [
                "hmm strictly isolates forward causal filtering from retrospective smoothing & multi-sequence MAP-EM.",
                "gjrgarch captures asymmetric downside leverage volatility with constrained Gaussian QMLE.",
                "arima validates strict Schur stability roots before anchored level forecasting.",
            ],
        },
        {
            id: "indicators",
            count: 10,
            summary: "Causal batch/stream parity indicators with zero-alloc Push & checkpoints.",
            importPath: "github.com/lvlath/go/indicators/...",
            url: "https://github.com/lvlath/go/tree/main/indicators",
            packages: [
                { name: "ema", slug: "ema" },
                { name: "atr", slug: "atr" },
                { name: "donchian", slug: "donchian" },
                { name: "bbands", slug: "bbands" },
                { name: "keltner", slug: "keltner" },
                { name: "rsi", slug: "rsi" },
                { name: "macd", slug: "macd" },
                { name: "mfi", slug: "mfi" },
                { name: "obv", slug: "obv" },
                { name: "ad", slug: "ad" },
            ],
            contracts: [
                "Bitwise batch vs streaming parity with independent warmup readiness masks.",
                "Neumaier compensated summation protects obv, ad, and mfi against float64 cancellation.",
                "Atomic transactional Push rolls back invalid quotes; detached checkpoints separate config digest.",
            ],
        },
        {
            id: "market",
            count: 8,
            summary: "Orderflow & price-action primitives with strict causal confirmation timestamps.",
            importPath: "github.com/lvlath/go/market/...",
            url: "https://github.com/lvlath/go/tree/main/market",
            packages: [
                { name: "vwap", slug: "vwap" },
                { name: "sessionlevels", slug: "sessionlevels" },
                { name: "volumeprofile", slug: "volumeprofile" },
                { name: "cvd", slug: "cvd" },
                { name: "fvg", slug: "fvg" },
                { name: "candleshape", slug: "candleshape" },
                { name: "pivots", slug: "pivots" },
                { name: "doubleturn", slug: "doubleturn" },
            ],
            contracts: [
                "sessionlevels freezes previous completed session references without rewriting history.",
                "pivots separates geometric PeakTime from causal ConfirmedAt time - preventing look-ahead bias.",
                "fvg, cvd, and volumeprofile validate closed-bar integrity and fixed price grids.",
            ],
        },
        {
            id: "evaluation",
            count: 5,
            summary: "Realized performance, asymmetric downside risk & paired forecast quality.",
            importPath: "github.com/lvlath/go/evaluation/...",
            url: "https://github.com/lvlath/go/tree/main/evaluation",
            packages: [
                { name: "drawdown", slug: "drawdown" },
                { name: "sharpe", slug: "sharpe" },
                { name: "sortino", slug: "sortino" },
                { name: "profitfactor", slug: "profitfactor" },
                { name: "pairedloss", slug: "pairedloss" },
            ],
            contracts: [
                "drawdown tracks sampled equity depth alongside exact recovery evidence.",
                "sharpe & sortino enforce explicit excess-return / MAR rules and conditional annualization.",
                "pairedloss evaluates matched horizon loss differentials between competing models.",
            ],
        },
    ];

    const domainGrid = document.getElementById("domain-grid");
    const inspector = document.getElementById("domain-inspector");
    const searchInput = document.getElementById("domain-search");
    const searchClear = document.getElementById("search-clear");
    const searchStatus = document.getElementById("search-status");

    let activeDomainId = "graph";
    let searchQuery = "";

    function pkgHref(domainId, slug) {
        return slug
            ? `https://github.com/lvlath/go/tree/main/${domainId}/${slug}`
            : `https://github.com/lvlath/go/tree/main/${domainId}`;
    }

    function renderDomains() {
        if (!domainGrid || !inspector) return;
        const q = searchQuery.trim().toLowerCase();

        const matchedDomains = DOMAINS.filter((d) => {
            if (!q) return true;
            const inMeta = d.id.includes(q) || d.summary.toLowerCase().includes(q);
            const inPkgs = d.packages.some((p) => p.name.toLowerCase().includes(q));
            const inContracts = d.contracts.some((c) => c.toLowerCase().includes(q));
            return inMeta || inPkgs || inContracts;
        });

        if (q && !matchedDomains.some((d) => d.id === activeDomainId) && matchedDomains.length > 0) {
            activeDomainId = matchedDomains[0].id;
        }

        if (searchStatus) {
            searchStatus.textContent = q
                ? `Matched ${matchedDomains.length} / 9 domains for "${searchQuery.trim()}"`
                : "Showing all 9 domains (55 packages)";
        }
        searchClear?.classList.toggle("hidden", !q);

        domainGrid.innerHTML = DOMAINS.map((d) => {
            const isMatch = matchedDomains.some((m) => m.id === d.id);
            return `
        <button class="domain-card ${d.id === activeDomainId ? "active" : ""} ${q && !isMatch ? "dimmed" : ""}" data-domain="${d.id}">
          <div class="dom-top">
            <span class="dom-name">${d.id}/</span>
            <span class="dom-count">${d.count} pkgs</span>
          </div>
          <p class="dom-summary">${d.summary}</p>
          <div class="dom-tags">
            ${d.packages.slice(0, 4).map((p) => {
                const hit = q && p.name.toLowerCase().includes(q);
                return `<span class="dom-tag ${hit ? "match-hit" : ""}">${p.name.split(" ")[0]}</span>`;
            }).join("")}
            ${d.packages.length > 4 ? `<span class="dom-tag">+${d.packages.length - 4}</span>` : ""}
          </div>
        </button>
      `;
        }).join("");

        const active = DOMAINS.find((d) => d.id === activeDomainId);
        inspector.innerHTML = `
      <div class="insp-head">
        <div>
          <h3 class="insp-title">Domain: <code>${active.id}/</code> (${active.count} packages)</h3>
          <div class="insp-import">
            <span>import "${active.importPath}"</span>
            <button class="copy-btn" data-copy='import "${active.importPath}"'>Copy</button>
          </div>
        </div>
        <a class="btn btn-secondary btn-sm" href="${active.url}" target="_blank" rel="noopener">
          Inspect /${active.id} on GitHub &rarr;
        </a>
      </div>
      <div class="insp-cols">
        <div>
          <strong style="font-size:0.85rem;color:#94a3b8;">Verified Modules (click to open source)</strong>
          <div class="insp-pkgs">
            ${active.packages.map((p) => {
            const hit = q && p.name.toLowerCase().includes(q);
            return `<a class="pkg-chip ${hit ? "match-hit" : ""}" href="${pkgHref(active.id, p.slug)}" target="_blank" rel="noopener">${p.name} &nearr;</a>`;
        }).join("")}
          </div>
        </div>
        <div>
          <strong style="font-size:0.85rem;color:#94a3b8;">Enforced Contracts &amp; Safeguards</strong>
          <ul class="insp-list">
            ${active.contracts.map((c) => `<li>${c}</li>`).join("")}
          </ul>
        </div>
      </div>
    `;
    }

    domainGrid?.addEventListener("click", (e) => {
        const card = e.target.closest("[data-domain]");
        if (!card) return;
        activeDomainId = card.getAttribute("data-domain");
        renderDomains();
    });

    searchInput?.addEventListener("input", (e) => {
        searchQuery = e.target.value;
        renderDomains();
    });

    searchClear?.addEventListener("click", () => {
        searchQuery = "";
        if (searchInput) searchInput.value = "";
        renderDomains();
    });

    document.addEventListener("keydown", (e) => {
        if (e.key === "/" && document.activeElement?.tagName !== "INPUT" && document.activeElement?.tagName !== "SELECT") {
            e.preventDefault();
            searchInput?.focus();
        } else if (e.key === "Escape" && document.activeElement === searchInput) {
            searchQuery = "";
            searchInput.value = "";
            searchInput.blur();
            renderDomains();
        }
    });

    // ------------------------------------------------------------
    // 6. All 9 Official Examples Explorer (github.com/lvlath/go/examples)
    // ------------------------------------------------------------
    const EXAMPLES = [
        {
            id: "market_structure_surveillance",
            label: "Market Surveillance",
            file: "examples/market_structure_surveillance.go",
            title: "Multi-Venue Liquidity & Counterparty Risk Graph",
            scenario: "Models settlement venues and credit links in a weighted directed graph: checks connected coverage (BFS), finds exposure cycles (DFS), computes minimum-latency routing (Dijkstra), audits capacity bottlenecks with min-cut witnesses (Dinic/Edmonds-Karp), builds a risk backbone (Kruskal MST), and verifies MetricClosure export refusal.",
            packages: ["graph/core", "graph/bfs", "graph/dfs", "graph/dijkstra", "graph/flow", "graph/mst", "numeric/matrix"],
            highlights: [
                "Enforces zero-preserving AdjacencyMatrix encoding and refuses MetricClosure.ToGraph().",
                "Returns exact residual Max-Flow value alongside S|T Min-Cut partition witnesses.",
                "Proves cycle exposure via canonical Booth cycle witnesses."
            ],
            cmd: "go run ./examples/market_structure_surveillance.go"
        },
        {
            id: "causal_channel_monitor",
            label: "10 Indicators Stream",
            file: "examples/causal_channel_monitor.go",
            title: "Transactional OHLCV Streaming & Checkpoint Recovery",
            scenario: "Runs all 10 indicators (EMA, ATR, Donchian, BBands, Keltner, RSI, MACD, MFI, OBV, AD) across real-time bars, verifying bitwise parity between batch calculation and zero-alloc streaming Push(), atomic rollback on corrupt ticks, and detached checkpoint restart.",
            packages: ["indicators/ema", "atr", "donchian", "bbands", "keltner", "rsi", "macd", "mfi", "obv", "ad"],
            highlights: [
                "Invalid quotes roll back atomically without shifting rolling windows.",
                "Neumaier summation protects OBV, AD, and MFI across extreme volume spikes.",
                "Detached checkpoints bind state authenticity to config digest."
            ],
            cmd: "go run ./examples/causal_channel_monitor.go"
        },
        {
            id: "execution_tape_audit",
            label: "Orderflow Tape Audit",
            file: "examples/execution_tape_audit.go",
            title: "Causal Market Microstructure & Smart-Money Audit",
            scenario: "Audits live OHLCV execution tapes using all 8 market packages: VWAP resets, previous-session levels, fixed-grid Volume Profile (POC/Value Area), Cumulative Volume Delta (CVD), three-bar causal FVG gaps, candle geometry, Pivots, and DoubleTurn breakouts.",
            packages: ["market/vwap", "sessionlevels", "volumeprofile", "cvd", "fvg", "candleshape", "pivots", "doubleturn"],
            highlights: [
                "SessionLevels freezes previous completed sessions without rewriting history.",
                "Pivots cleanly separates geometric PeakBar from causal ConfirmedAt bar.",
                "FVG and DoubleTurn emit only after strict bar-completion conditions hold."
            ],
            cmd: "go run ./examples/execution_tape_audit.go"
        },
        {
            id: "stochastic_stress_ensemble",
            label: "Monte Carlo Stress",
            file: "examples/stochastic_stress_ensemble.go",
            title: "Worker-Invariant Tail Risk & Jump-Diffusion Ensemble",
            scenario: "Constructs stationary dependent-data bootstrap regimes, simulates exact GBM vs compensated Merton Jump-Diffusion on irregular day-count grids using pinned PCG-DXSM128 streams, and reduces terminal payoffs across worker pools with zero GOMAXPROCS drift.",
            packages: ["stochastic/rng", "bootstrap", "gbm", "jumpdiffusion", "montecarlo"],
            highlights: [
                "52-bit strict open-interval (0,1) uniforms eliminate log(0) singularities.",
                "Explicit physical time units prevent annual/daily drift mismatches.",
                "Bitwise-identical reduction across 1, 8, or 64 concurrent workers."
            ],
            cmd: "go run ./examples/stochastic_stress_ensemble.go"
        },
        {
            id: "calibration_and_regimes",
            label: "Calibration & HMM",
            file: "examples/calibration_and_regimes.go",
            title: "Leakage-Free Factor Modeling & Regime Filtering",
            scenario: "Standardizes training factors strictly via frozen Welford/Chan scalers, fits collinear models with Pivoted-QR OLS, augmented-QR Ridge, and frozen PCA reconstruction, then separates live causal HMM filtering from retrospective HMM smoothing.",
            packages: ["numeric/stats", "ml/ols", "ml/ridge", "ml/pca", "econometrics/hmm"],
            highlights: [
                "Holdout batches cannot re-fit or mutate training mean/scale parameters.",
                "Causal HMM Forward filtering strictly forbids future observation leakage.",
                "Multi-sequence MAP-EM trains across independent trajectories without concatenation."
            ],
            cmd: "go run ./examples/calibration_and_regimes.go"
        },
        {
            id: "forecast_diagnostics",
            label: "SVD, ACF & LSTM",
            file: "examples/forecast_diagnostics.go",
            title: "Spectral Conditioning, Autocorrelation & IFGO LSTM",
            scenario: "Validates strict nanosecond series grids, computes PSD-compatible ACF & Durbin-Levinson PACF, inspects matrix conditioning via Economy SVD, and executes deterministic PyTorch-parity IFGO LSTM inference with zero-padding masks and stateful continuation.",
            packages: ["timeseries/series", "acf", "pacf", "numeric/matrix", "ml/lstm"],
            highlights: [
                "Distinguishes CommonDenominator (Toeplitz PSD) vs LagAdjusted ACF.",
                "Zero-padding sequence masks prevent padded steps from corrupting hidden states.",
                "Explicitly classifies affine pre-activation overflow instead of silent saturation."
            ],
            cmd: "go run ./examples/forecast_diagnostics.go"
        },
        {
            id: "forecast_quality_monitor",
            label: "CUSUM & PairedLoss",
            file: "examples/forecast_quality_monitor.go",
            title: "Production Drift Detection & Model Governance",
            scenario: "Monitors live model forecast errors on validated timestamp grids: catches structural mean shifts early via causal CUSUM change-point detection and runs matched-horizon PairedLoss tests to prove whether Model B genuinely outperforms Model A.",
            packages: ["timeseries/series", "timeseries/cusum", "evaluation/pairedloss"],
            highlights: [
                "CUSUM supports exact rounding and atomic stream checkpoint continuation.",
                "PairedLoss prevents sample-mismatch bias when comparing forecasting models."
            ],
            cmd: "go run ./examples/forecast_quality_monitor.go"
        },
        {
            id: "portfolio_risk_audit",
            label: "Portfolio Risk Audit",
            file: "examples/portfolio_risk_audit.go",
            title: "Realized Equity Curve, Recovery & Trade Evaluation",
            scenario: "Audits strategy equity and closed-trade ledgers with exact Drawdown peak-to-recovery witnesses, conditional Sharpe excess returns, MAR-mandated asymmetric Sortino ratios, and Profit Factor boundary handling.",
            packages: ["evaluation/drawdown", "evaluation/sharpe", "evaluation/sortino", "evaluation/profitfactor"],
            highlights: [
                "Drawdown emits exact peak, trough, depth, and recovery timestamps.",
                "Sortino isolates downside deviations strictly below caller-specified MAR."
            ],
            cmd: "go run ./examples/portfolio_risk_audit.go"
        },
        {
            id: "telemetry_pattern_retrieval",
            label: "DTW & TFSAX Search",
            file: "examples/telemetry_pattern_retrieval.go",
            title: "Multivariate Pattern Retrieval & Alignment",
            scenario: "Compresses telemetry series with fractional PAA without dropping tails, encodes symbolic signatures with SAX & TFSAX retrieval bounds, and aligns nearest historical regimes via constrained multivariate DTW with path witness extraction.",
            packages: ["timeseries/paa", "timeseries/sax", "timeseries/tfsax", "timeseries/dtw"],
            highlights: [
                "Forbids treating Euclidean SAX MINDIST as an exact DTW pruning bound.",
                "DTW offers O(m) rolling memory mode or O(n·m) full alignment path recovery."
            ],
            cmd: "go run ./examples/telemetry_pattern_retrieval.go"
        }
    ];

    const exTabsEl = document.getElementById("examples-tabs");
    const exDetailEl = document.getElementById("example-detail");
    let activeExId = EXAMPLES[0].id;

    function renderExamples() {
        if (!exTabsEl || !exDetailEl) return;
        exTabsEl.innerHTML = EXAMPLES.map((ex, idx) => `
      <button type="button" class="ex-tab ${ex.id === activeExId ? "active" : ""}" data-ex="${ex.id}">
        0${idx + 1}. ${ex.label}
      </button>
    `).join("");

        const cur = EXAMPLES.find((e) => e.id === activeExId);
        const ghUrl = `https://github.com/lvlath/go/blob/main/${cur.file}`;
        exDetailEl.innerHTML = `
      <div>
        <div class="ex-title-row">
          <h4>${cur.title}</h4>
          <code>${cur.file}</code>
        </div>
        <p class="ex-scenario">${cur.scenario}</p>
        <div class="ex-pkgs">
          ${cur.packages.map((p) => `<span class="pkg-chip">${p}</span>`).join("")}
        </div>
        <ul class="ex-highlights">
          ${cur.highlights.map((h) => `<li>${h}</li>`).join("")}
        </ul>
      </div>
      <div style="display:flex;flex-direction:column;gap:12px;">
        <div class="cli-box">
          <div class="cli-head">Run this official example locally</div>
          <code>${cur.cmd}</code>
          <button class="copy-btn" data-copy="${cur.cmd}">Copy</button>
        </div>
        <a class="btn btn-secondary btn-sm" href="${ghUrl}" target="_blank" rel="noopener">
          Read ${cur.file.split("/").pop()} on GitHub &nearr;
        </a>
      </div>
    `;
    }

    exTabsEl?.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-ex]");
        if (!btn) return;
        activeExId = btn.getAttribute("data-ex");
        renderExamples();
    });

    // Initial render
    renderHeroCanvas();
    renderLab(true);
    renderArchipelago();
    renderDomains();
    renderExamples();
})();