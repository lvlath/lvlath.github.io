(() => {
    "use strict";

    // ------------------------------------------------------------
    // 1. Mobile Nav, Clipboard & Core Utilities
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
        if (canvas.width !== logicalW * dpr || canvas.height !== logicalH * dpr) {
            canvas.width = logicalW * dpr;
            canvas.height = logicalH * dpr;
        }
        const ctx = canvas.getContext("2d");
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        return ctx;
    }

    function mountLazy(elId, fn) {
        const el = document.getElementById(elId);
        if (!el) return;
        let done = false;
        const run = () => {
            if (done) return;
            done = true;
            fn();
        };
        if ("IntersectionObserver" in window) {
            const io = new IntersectionObserver((entries) => {
                if (entries.some((e) => e.isIntersecting)) {
                    io.disconnect();
                    run();
                }
            }, { rootMargin: "350px 0px" });
            io.observe(el);
        }
        if ("requestIdleCallback" in window) {
            requestIdleCallback(run, { timeout: 600 });
        } else {
            setTimeout(run, 180);
        }
        return run;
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
        const W = 620, H = 360;
        const ctx = setupHiDPI(heroCanvas, W, H);
        ctx.clearRect(0, 0, W, H);

        const pad = { l: 48, r: 16, t: 22, b: 28 };
        const pw = W - pad.l - pad.r, ph = H - pad.t - pad.b;

        const rand = makePRNG(heroSeed);
        const steps = 64, numPaths = 48, dt = 1 / 252, mu = 0.08, sigma = 0.24;
        const lambda = heroFeatureOn ? 3.5 : 0, muJ = -0.06, sigJ = 0.11;
        const kComp = Math.exp(muJ + 0.5 * sigJ * sigJ) - 1;

        const paths = [];
        let minV = 100, maxV = 100;

        for (let p = 0; p < numPaths; p++) {
            const series = [100];
            let s = 100;
            for (let t = 1; t <= steps; t++) {
                const [z] = gaussianPair(rand);
                let jumpSum = 0;
                if (lambda > 0) {
                    const L = Math.exp(-lambda * dt);
                    let k = 0, prod = 1;
                    do { k++; prod *= rand(); } while (prod > L);
                    for (let j = 0; j < k - 1; j++) {
                        const [zj] = gaussianPair(rand);
                        jumpSum += muJ + sigJ * zj;
                    }
                }
                s = s * Math.exp((mu - 0.5 * sigma * sigma - lambda * kComp) * dt + sigma * Math.sqrt(dt) * z + jumpSum);
                series.push(s);
                if (s < minV) minV = s;
                if (s > maxV) maxV = s;
            }
            paths.push(series);
        }

        const span = Math.max(maxV - minV, 1);
        const yLo = minV - span * 0.08, yHi = maxV + span * 0.08;
        const toX = (i) => pad.l + (i / steps) * pw;
        const toY = (v) => pad.t + ph - ((v - yLo) / (yHi - yLo)) * ph;

        ctx.strokeStyle = "rgba(30, 41, 59, 0.7)";
        ctx.lineWidth = 1;
        for (let g = 0; g <= 4; g++) {
            const y = pad.t + (g / 4) * ph;
            ctx.beginPath(); ctx.moveTo(pad.l, y); ctx.lineTo(W - pad.r, y); ctx.stroke();
            ctx.fillStyle = "#64748b";
            ctx.font = "10px JetBrains Mono, monospace";
            ctx.fillText((yHi - (g / 4) * (yHi - yLo)).toFixed(1), 6, y + 3);
        }

        const p10 = [], p50 = [], p90 = [];
        for (let t = 0; t <= steps; t++) {
            const col = paths.map((p) => p[t]).sort((a, b) => a - b);
            p10.push(col[Math.floor(0.1 * (col.length - 1))]);
            p50.push(col[Math.floor(0.5 * (col.length - 1))]);
            p90.push(col[Math.floor(0.9 * (col.length - 1))]);
        }

        ctx.beginPath();
        p90.forEach((v, t) => (t === 0 ? ctx.moveTo(toX(t), toY(v)) : ctx.lineTo(toX(t), toY(v))));
        for (let t = steps; t >= 0; t--) ctx.lineTo(toX(t), toY(p10[t]));
        ctx.closePath();
        ctx.fillStyle = "rgba(16, 185, 129, 0.10)";
        ctx.fill();

        paths.forEach((series, idx) => {
            ctx.beginPath();
            series.forEach((v, t) => (t === 0 ? ctx.moveTo(toX(t), toY(v)) : ctx.lineTo(toX(t), toY(v))));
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
        const W = 620, H = 360;
        const ctx = setupHiDPI(heroCanvas, W, H);
        ctx.clearRect(0, 0, W, H);

        const rand = makePRNG(heroSeed);
        const nodes = [
            { id: "S0", x: 68, y: 180, side: "S" }, { id: "A1", x: 185, y: 88, side: "S" },
            { id: "A2", x: 185, y: 272, side: "S" }, { id: "B1", x: 325, y: 74, side: "S" },
            { id: "B2", x: 320, y: 182, side: "T" }, { id: "B3", x: 325, y: 292, side: "T" },
            { id: "C1", x: 455, y: 112, side: "T" }, { id: "C2", x: 455, y: 252, side: "T" },
            { id: "T8", x: 556, y: 180, side: "T" },
        ];
        const edges = [
            [0, 1], [0, 2], [1, 3], [1, 4], [2, 4], [2, 5],
            [3, 4], [3, 6], [4, 6], [4, 7], [5, 7], [6, 8], [7, 8],
        ].map(([u, v]) => ({ u, v, cap: Math.floor(4 + rand() * 14), isCut: nodes[u].side === "S" && nodes[v].side === "T" }));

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
            const a = nodes[e.u], b = nodes[e.v];
            if (e.isCut) cutCap += e.cap;
            ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
            ctx.strokeStyle = heroFeatureOn && e.isCut ? "#f43f5e" : "#334155";
            ctx.lineWidth = heroFeatureOn && e.isCut ? 2.4 : 1.4;
            ctx.stroke();
            const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
            ctx.fillStyle = "#080c14";
            ctx.fillRect(mx - 11, my - 8, 22, 16);
            ctx.fillStyle = heroFeatureOn && e.isCut ? "#fda4af" : "#94a3b8";
            ctx.font = "10px JetBrains Mono, monospace";
            ctx.textAlign = "center";
            ctx.fillText(String(e.cap), mx, my + 3);
        });

        nodes.forEach((n) => {
            ctx.beginPath(); ctx.arc(n.x, n.y, 17, 0, Math.PI * 2);
            ctx.fillStyle = n.id === "S0" ? "#064e3b" : n.id === "T8" ? "#164e63" : "#111827";
            ctx.fill();
            ctx.strokeStyle = heroFeatureOn ? (n.side === "S" ? "#10b981" : "#22d3ee") : "#475569";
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

    heroToggleBtn?.addEventListener("click", () => { heroFeatureOn = !heroFeatureOn; renderHeroCanvas(); });
    heroReseedBtn?.addEventListener("click", () => { heroSeed = (heroSeed + 7919) % 999983; renderHeroCanvas(); });

    // ------------------------------------------------------------
    // 3. Interactive Silent-Bug Labs (Section 01)
    // ------------------------------------------------------------
    const labState = { spikeMag: 1e16, tickCount: 1000, workers: 16, pivotK: 3 };

    const LABS = {
        neumaier: {
            desc: () => `Live IEEE-754 test: adding <code>${labState.spikeMag.toExponential(0)}</code>, then <code>${labState.tickCount.toLocaleString()}</code> unit ticks of <code>+1.0</code>, then subtracting the spike.`,
            controlsHTML: () => `
        <label class="ctrl-label">Spike:
          <select id="ctrl-spike" class="ctrl-select">
            <option value="1e12" ${labState.spikeMag === 1e12 ? "selected" : ""}>1e12 (Safe)</option>
            <option value="1e15" ${labState.spikeMag === 1e15 ? "selected" : ""}>1e15 (Near Limit)</option>
            <option value="1e16" ${labState.spikeMag === 1e16 ? "selected" : ""}>1e16 (&gt; 2^53)</option>
          </select>
        </label>
        <label class="ctrl-label">Ticks:
          <select id="ctrl-ticks" class="ctrl-select">
            <option value="100" ${labState.tickCount === 100 ? "selected" : ""}>100</option>
            <option value="1000" ${labState.tickCount === 1000 ? "selected" : ""}>1,000</option>
            <option value="10000" ${labState.tickCount === 10000 ? "selected" : ""}>10,000</option>
          </select>
        </label>`,
            bindControls: (rerun) => {
                document.getElementById("ctrl-spike")?.addEventListener("change", (e) => { labState.spikeMag = Number(e.target.value); rerun(); });
                document.getElementById("ctrl-ticks")?.addEventListener("change", (e) => { labState.tickCount = Number(e.target.value); rerun(); });
            },
            naiveCode: `var obv float64 = 0\nobv += 1e16\nfor i := 0; i < 1000; i++ {\n    obv += 1.0 // ROUNDED TO 0 IN FLOAT64\n}\nobv -= 1e16 // Result: 0.0`,
            lvlathCode: `// indicators/obv: Neumaier (sum, comp)\nstream, _ := obv.NewStream(obv.Config{})\n// Preserves low-order volume across spikes\n// Invalid tick rolls back atomically`,
            run() {
                const spike = labState.spikeMag, nTicks = labState.tickCount;
                let naive = 0.0, sum = 0.0, comp = 0.0;
                const naiveTrace = [0], neumaierTrace = [0];
                const addN = (x) => {
                    const t = sum + x;
                    comp += Math.abs(sum) >= Math.abs(x) ? (sum - t) + x : (x - t) + sum;
                    sum = t;
                    return sum + comp;
                };
                const stride = Math.max(1, Math.floor(nTicks / 24));
                naive += spike; addN(spike);
                for (let i = 1; i <= nTicks; i++) {
                    naive += 1.0;
                    const ex = addN(1.0);
                    if (i % stride === 0 || i === nTicks) {
                        naiveTrace.push(naive - spike);
                        neumaierTrace.push(ex - spike);
                    }
                }
                naive -= spike;
                const finalN = addN(-spike);
                naiveTrace.push(naive); neumaierTrace.push(finalN);
                const lost = nTicks - naive;
                return {
                    naiveVal: `Final = ${naive.toFixed(2)} (Lost ${lost.toLocaleString()} ticks)`,
                    naiveNote: lost > 0 ? `${spike.toExponential(0)} + 1.0 lost precision in IEEE-754` : "Below 2^53 - switch to 1e16",
                    lvlathVal: `Final = ${finalN.toFixed(2)} (Exact parity)`,
                    lvlathNote: "Neumaier (sum, comp) preserves low-order bits",
                    seriesA: naiveTrace, seriesB: neumaierTrace,
                    labelA: "Naive float64 residual", labelB: "Neumaier OBV/AD/CVD residual",
                };
            },
        },
        montecarlo: {
            desc: () => `Non-associativity across <code>${labState.workers}</code> concurrent workers: scheduler-reordered <code>float64</code> reduction vs canonical path-index aggregation.`,
            controlsHTML: () => `
        <label class="ctrl-label">Workers:
          <select id="ctrl-workers" class="ctrl-select">
            <option value="2" ${labState.workers === 2 ? "selected" : ""}>2</option>
            <option value="8" ${labState.workers === 8 ? "selected" : ""}>8</option>
            <option value="16" ${labState.workers === 16 ? "selected" : ""}>16</option>
            <option value="64" ${labState.workers === 64 ? "selected" : ""}>64</option>
          </select>
        </label>`,
            bindControls: (rerun) => {
                document.getElementById("ctrl-workers")?.addEventListener("change", (e) => { labState.workers = Number(e.target.value); rerun(); });
            },
            naiveCode: `for v := range workerResults {\n    total += v // OS scheduler order != deterministic\n}\n// Drifts whenever GOMAXPROCS changes`,
            lvlathCode: `res, err := montecarlo.Run(ctx, spec,\n    montecarlo.WithWorkers(runtime.GOMAXPROCS(0)),\n    montecarlo.WithSeed(seed),\n) // Bit-identical across 1..64 workers`,
            run() {
                const rand = makePRNG(90210);
                const payoffs = [];
                for (let i = 0; i < 256; i++) {
                    const [z] = gaussianPair(rand);
                    payoffs.push(1e7 * Math.exp(0.22 * z) + (rand() - 0.5) * 1e-3);
                }
                const seqSum = payoffs.reduce((a, b) => a + b, 0);
                const drifts = [], lvlDrifts = [];
                const rOrder = makePRNG(42 + labState.workers * 17);
                const trials = Math.max(12, Math.min(36, labState.workers));
                for (let t = 0; t < trials; t++) {
                    const shuffled = [...payoffs].sort(() => rOrder() - 0.5);
                    drifts.push(Math.abs(shuffled.reduce((a, b) => a + b, 0) - seqSum));
                    lvlDrifts.push(0);
                }
                return {
                    naiveVal: `Max Drift (${labState.workers} workers) = ${Math.max(...drifts).toExponential(3)}`,
                    naiveNote: "Order-dependent reduction drifts across CPU counts",
                    lvlathVal: "Max Worker Drift = 0.000e+0 (Bit-Identical)",
                    lvlathNote: "Canonical path-index reduction guarantees invariance",
                    seriesA: drifts, seriesB: lvlDrifts,
                    labelA: `Unordered float64 drift (${labState.workers} workers)`, labelB: "lvlath/montecarlo canonical drift (0)",
                };
            },
        },
        lookahead: {
            desc: () => `Backtest illusion: naive detector labels Peak at bar <code>t=10</code> immediately, while causal confirmation requires <code>K=${labState.pivotK}</code> subsequent bars.`,
            controlsHTML: () => `
        <label class="ctrl-label">Confirm K=${labState.pivotK}:
          <input id="ctrl-k" class="ctrl-range" type="range" min="1" max="5" step="1" value="${labState.pivotK}" />
        </label>`,
            bindControls: (rerun) => {
                document.getElementById("ctrl-k")?.addEventListener("input", (e) => { labState.pivotK = Number(e.target.value); rerun(); });
            },
            naiveCode: `if high[t] > max(high[t-K:t]) &&\n   high[t] > max(high[t+1:t+K+1]) {\n    signals[t] = PivotHigh // CHEATS +K BARS!\n}`,
            lvlathCode: `// market/pivots separates geometry & causality\nPivot{ PeakIndex: t, ConfirmedAt: t + K }\n// Zero future leakage between backtest & live`,
            run() {
                const prices = [100, 102, 105, 109, 114, 111, 108, 105, 107, 112, 118, 115, 110, 106, 103, 101, 104];
                const peakBar = 10, confirmBar = Math.min(prices.length - 1, peakBar + labState.pivotK);
                return {
                    naiveVal: `Enters at Bar #${peakBar} (+${(prices[peakBar] - prices[confirmBar]).toFixed(1)} phantom pts)`,
                    naiveNote: `Requires peeking ${labState.pivotK} bars into the future`,
                    lvlathVal: `Peak=${peakBar} · Causal ConfirmedAt=${confirmBar}`,
                    lvlathNote: `Separates geometry bar from earliest tradable bar (t + ${labState.pivotK})`,
                    seriesA: prices, seriesB: [peakBar, confirmBar], isPricePlot: true,
                };
            },
        },
    };

    let activeLab = "neumaier";
    const labCanvas = document.getElementById("lab-canvas");

    function drawLabVisual(res) {
        if (!labCanvas) return;
        const W = 1100, H = 210;
        const ctx = setupHiDPI(labCanvas, W, H);
        ctx.clearRect(0, 0, W, H);
        const pad = { l: 52, r: 24, t: 24, b: 26 };
        const pw = W - pad.l - pad.r, ph = H - pad.t - pad.b;

        if (res.isPricePlot) {
            const arr = res.seriesA, minV = Math.min(...arr) - 2, maxV = Math.max(...arr) + 2;
            const toX = (i) => pad.l + (i / (arr.length - 1)) * pw;
            const toY = (v) => pad.t + ph - ((v - minV) / (maxV - minV)) * ph;
            const [peakI, confI] = res.seriesB;
            ctx.fillStyle = "rgba(244, 63, 94, 0.14)";
            ctx.fillRect(toX(peakI), pad.t, Math.max(4, toX(confI) - toX(peakI)), ph);
            ctx.beginPath();
            arr.forEach((v, i) => (i === 0 ? ctx.moveTo(toX(i), toY(v)) : ctx.lineTo(toX(i), toY(v))));
            ctx.strokeStyle = "#94a3b8"; ctx.lineWidth = 2; ctx.stroke();
            ctx.beginPath(); ctx.arc(toX(peakI), toY(arr[peakI]), 6, 0, Math.PI * 2); ctx.fillStyle = "#f43f5e"; ctx.fill();
            ctx.fillStyle = "#fda4af"; ctx.font = "11px JetBrains Mono, monospace";
            ctx.fillText(`Naive Peak (t=${peakI})`, toX(peakI) - 115, toY(arr[peakI]) - 10);
            ctx.beginPath(); ctx.arc(toX(confI), toY(arr[confI]), 6, 0, Math.PI * 2); ctx.fillStyle = "#10b981"; ctx.fill();
            ctx.fillStyle = "#6ee7b7";
            ctx.fillText(`lvlath ConfirmedAt (t=${confI})`, Math.min(W - 210, toX(confI) + 10), toY(arr[confI]) + 4);
            return;
        }

        const a = res.seriesA, b = res.seriesB, all = [...a, ...b];
        const minV = Math.min(...all, 0), maxV = Math.max(...all, 1e-12);
        const toX = (i) => pad.l + (i / Math.max(a.length - 1, 1)) * pw;
        const toY = (v) => pad.t + ph - ((v - minV) / Math.max(maxV - minV, 1e-12)) * ph;

        ctx.strokeStyle = "#1e293b";
        ctx.beginPath(); ctx.moveTo(pad.l, toY(0)); ctx.lineTo(W - pad.r, toY(0)); ctx.stroke();
        ctx.beginPath(); b.forEach((v, i) => (i === 0 ? ctx.moveTo(toX(i), toY(v)) : ctx.lineTo(toX(i), toY(v))));
        ctx.strokeStyle = "#10b981"; ctx.lineWidth = 2.4; ctx.stroke();
        ctx.beginPath(); a.forEach((v, i) => (i === 0 ? ctx.moveTo(toX(i), toY(v)) : ctx.lineTo(toX(i), toY(v))));
        ctx.strokeStyle = "#f43f5e"; ctx.lineWidth = 2; ctx.setLineDash([5, 4]); ctx.stroke(); ctx.setLineDash([]);
        ctx.font = "11px JetBrains Mono, monospace";
        ctx.fillStyle = "#fda4af"; ctx.fillText(`-- ${res.labelA}`, pad.l + 8, 16);
        ctx.fillStyle = "#6ee7b7"; ctx.fillText(`── ${res.labelB}`, pad.l + 320, 16);
    }

    function renderLab(rebuildControls = true) {
        const lab = LABS[activeLab];
        document.getElementById("lab-desc").innerHTML = lab.desc();
        document.getElementById("lab-code-naive").textContent = lab.naiveCode;
        document.getElementById("lab-code-lvlath").textContent = lab.lvlathCode;
        if (rebuildControls) {
            const ctrlWrap = document.getElementById("lab-controls");
            if (ctrlWrap) { ctrlWrap.innerHTML = lab.controlsHTML(); lab.bindControls(() => renderLab(false)); }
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
            document.querySelectorAll("[data-lab]").forEach((b) => { b.classList.remove("active"); b.setAttribute("aria-selected", "false"); });
            btn.classList.add("active"); btn.setAttribute("aria-selected", "true");
            activeLab = btn.getAttribute("data-lab");
            renderLab(true);
        });
    });
    document.getElementById("lab-run")?.addEventListener("click", () => renderLab(false));

    // ------------------------------------------------------------
    // 4. Interactive Archipelago Graph Lab (Cached Solver + Fast DOM Animation)
    // ------------------------------------------------------------
    const ARCH_PRESETS_2D = [
        { k: 2, grid: [[0,0,0,0,0,0,0,0,0,0],[0,1,1,0,0,0,0,1,1,0],[0,1,1,1,0,0,0,1,1,0],[0,0,1,0,1,0,0,1,0,0],[0,1,0,0,1,1,1,0,0,0],[0,1,0,0,0,1,0,0,0,0],[0,0,0,0,0,0,1,1,0,0],[0,1,0,0,0,0,0,1,0,0],[0,0,0,0,0,0,0,0,0,0]] },
        { k: 3, grid: [[0,0,0,0,0,0,0,0,0,0],[0,1,1,0,0,0,0,1,1,0],[0,1,1,1,0,0,0,1,1,0],[0,0,1,0,1,0,0,1,0,0],[0,1,0,0,1,1,1,0,0,0],[0,1,0,0,0,1,0,0,0,0],[0,0,0,0,0,0,1,1,0,0],[0,1,0,0,0,0,0,1,0,0],[0,0,0,0,0,0,0,0,0,0]] },
        { k: 2, grid: [[0,0,0,0,0,0,0,0,0,0],[0,1,1,1,0,0,0,1,1,0],[0,1,1,0,0,0,0,1,1,0],[0,0,1,0,0,0,0,1,0,0],[0,1,0,0,1,1,1,1,0,0],[0,1,0,0,0,1,0,0,0,0],[0,0,0,0,0,0,1,1,0,0],[0,1,0,0,0,0,0,1,0,0],[0,1,1,0,0,0,0,0,0,0]] },
        { k: 4, grid: [[0,0,0,0,0,0,0,0,0,0],[0,1,1,1,0,0,0,1,0,0],[0,1,1,0,0,0,0,1,1,0],[0,0,1,0,0,0,0,1,0,0],[0,0,0,0,0,0,1,1,0,0],[0,1,1,0,0,1,0,0,0,0],[0,0,0,0,0,0,0,1,0,0],[0,1,0,0,0,0,0,1,0,0],[0,1,1,1,0,0,1,1,0,0]] },
        { k: 3, grid: [[0,0,0,0,0,0,0,0,0,0],[0,1,1,0,0,0,0,1,1,0],[0,1,1,1,0,0,0,1,1,0],[0,0,1,0,1,0,0,1,0,0],[0,1,0,0,1,1,1,0,0,0],[0,1,0,0,0,1,0,0,0,0],[0,0,0,1,1,1,0,1,1,0],[0,1,0,0,0,0,0,1,0,0],[0,0,0,0,0,0,0,0,0,0],[0,0,0,0,0,0,0,0,0,0]] },
    ];

    const archGridEl = document.getElementById("arch-grid");
    const archKInput = document.getElementById("arch-k");
    const archKVal = document.getElementById("arch-k-val");
    let archGrid = ARCH_PRESETS_2D[0].grid.map((r) => [...r]);
    let archIs1D = false;
    let animTimer = null;
    let lastArchCache = { key: "", res: null };

    function computeBFSHopRadius(grid, bridgeSet, seedIdx) {
        if (seedIdx < 0) return 0;
        const rows = grid.length, cols = grid[0].length;
        const dirs = [[-1, 0], [0, -1], [0, 1], [1, 0]];
        const dist = new Int32Array(rows * cols).fill(-1);
        const q = [seedIdx];
        dist[seedIdx] = 0;
        let maxD = 0;
        for (let h = 0; h < q.length; h++) {
            const cur = q[h], cr = Math.floor(cur / cols), cc = cur % cols;
            if (dist[cur] > maxD) maxD = dist[cur];
            for (const [dr, dc] of dirs) {
                const nr = cr + dr, nc = cc + dc;
                if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) continue;
                const nxt = nr * cols + nc;
                if (dist[nxt] === -1 && (grid[nr][nc] === 1 || bridgeSet.has(nxt))) {
                    dist[nxt] = dist[cur] + 1;
                    q.push(nxt);
                }
            }
        }
        return maxD;
    }

    function solveArchipelagoCached(grid, kLimit) {
        const cacheKey = `${archIs1D ? 1 : 0}|${kLimit}|${grid.map((r) => r.join("")).join("/")}`;
        if (lastArchCache.key === cacheKey && lastArchCache.res) return lastArchCache.res;

        const t0 = performance.now();
        const rows = grid.length, cols = grid[0].length;
        const dirs = [[-1, 0], [0, -1], [0, 1], [1, 0]];

        let res;
        if (archIs1D) {
            const row = grid[0];
            let l = 0, zeros = 0, bestLen = 0, bestL = 0, bestR = -1;
            for (let r = 0; r < row.length; r++) {
                if (row[r] === 0) zeros++;
                while (zeros > kLimit) { if (row[l] === 0) zeros--; l++; }
                if (r - l + 1 > bestLen) { bestLen = r - l + 1; bestL = l; bestR = r; }
            }
            const bridgeSet = new Set(), landBestSet = new Set(), compMap = new Array(row.length).fill(-1);
            for (let i = bestL; i <= bestR; i++) (row[i] === 0 ? bridgeSet : landBestSet).add(i);
            let initComps = 0;
            for (let i = 0; i < row.length; i++) {
                if (row[i] === 1 && (i === 0 || row[i - 1] === 0)) initComps++;
                if (row[i] === 1) compMap[i] = initComps - 1;
            }
            res = { maxArea: bestLen, initComps, states: row.length, hopRadius: bestLen > 0 ? Math.max(0, bestLen - 1) : 0, elapsedMs: performance.now() - t0, bridgeSet, landBestSet, compMap };
        } else {
            const compMap = new Array(rows * cols).fill(-1), comps = [];
            for (let r = 0; r < rows; r++) {
                for (let c = 0; c < cols; c++) {
                    const start = r * cols + c;
                    if (grid[r][c] !== 1 || compMap[start] !== -1) continue;
                    const cid = comps.length, queue = [start], members = [], frontier = new Set();
                    compMap[start] = cid;
                    for (let h = 0; h < queue.length; h++) {
                        const cur = queue[h], cr = Math.floor(cur / cols), cc = cur % cols;
                        members.push(cur);
                        for (const [dr, dc] of dirs) {
                            const nr = cr + dr, nc = cc + dc;
                            if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) continue;
                            const nxt = nr * cols + nc;
                            if (grid[nr][nc] === 1) { if (compMap[nxt] === -1) { compMap[nxt] = cid; queue.push(nxt); } }
                            else frontier.add(nxt);
                        }
                    }
                    comps.push({ size: members.length, members, frontier: Array.from(frontier).sort((a, b) => a - b) });
                }
            }

            if (comps.length === 0) {
                const k = Math.min(kLimit, rows * cols), bridgeSet = new Set();
                for (let i = 0; i < k; i++) bridgeSet.add(i);
                res = { maxArea: k, initComps: 0, states: k, hopRadius: computeBFSHopRadius(grid, bridgeSet, k > 0 ? 0 : -1), elapsedMs: performance.now() - t0, bridgeSet, landBestSet: new Set(), compMap };
            } else {
                let bestArea = 0, bestComps = new Set(), bestConverted = [];
                comps.forEach((cp, cid) => { if (cp.size > bestArea) { bestArea = cp.size; bestComps = new Set([cid]); } });

                if (kLimit === 0) {
                    const seedIdx = comps[[...bestComps][0]].members[0];
                    res = { maxArea: bestArea, initComps: comps.length, states: comps.length, hopRadius: computeBFSHopRadius(grid, new Set(), seedIdx), elapsedMs: performance.now() - t0, bridgeSet: new Set(), landBestSet: new Set(comps[[...bestComps][0]].members), compMap };
                } else {
                    const adjComps = new Map(), adjWater = new Map();
                    for (let r = 0; r < rows; r++) {
                        for (let c = 0; c < cols; c++) {
                            if (grid[r][c] !== 0) continue;
                            const idx = r * cols + c, cSet = new Set(), wList = [];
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
                        const maxC = 3 * rem + 1, unused = [];
                        for (let i = 0; i < comps.length; i++) if (!usedSet.has(i)) unused.push(comps[i].size);
                        unused.sort((a, b) => b - a);
                        let g = rem;
                        for (let i = 0; i < unused.length && i < maxC; i++) g += unused[i];
                        return g;
                    };

                    const dfs = (usedSet, frontierSet, curArea, rem, conv) => {
                        for (const w of Array.from(frontierSet).sort((a, b) => a - b)) {
                            const nextConv = [...conv, w].sort((a, b) => a - b), key = nextConv.join(",");
                            if (seenStates.has(key)) continue;
                            seenStates.add(key); canonicalStates++;
                            let nextArea = curArea + 1;
                            const merged = [];
                            for (const cid of adjComps.get(w)) if (!usedSet.has(cid)) { merged.push(cid); nextArea += comps[cid].size; }
                            const nextUsed = new Set(usedSet);
                            for (const cid of merged) nextUsed.add(cid);
                            if (nextArea > bestArea) { bestArea = nextArea; bestConverted = nextConv; bestComps = nextUsed; }
                            if (rem > 1 && nextArea + upperBoundGain(nextUsed, rem - 1) > bestArea) {
                                const nextConvSet = new Set(nextConv), nextFront = new Set(frontierSet);
                                nextFront.delete(w);
                                for (const wn of adjWater.get(w)) if (!nextConvSet.has(wn)) nextFront.add(wn);
                                for (const cid of merged) for (const fw of comps[cid].frontier) if (!nextConvSet.has(fw)) nextFront.add(fw);
                                dfs(nextUsed, nextFront, nextArea, rem - 1, nextConv);
                            }
                        }
                    };

                    const order = comps.map((_, i) => i).sort((a, b) => comps[b].size - comps[a].size || a - b);
                    for (const cid of order) dfs(new Set([cid]), new Set(comps[cid].frontier), comps[cid].size, kLimit, []);

                    const landBestSet = new Set();
                    for (const cid of bestComps) for (const m of comps[cid].members) landBestSet.add(m);
                    const bridgeSet = new Set(bestConverted);
                    const seedIdx = bestConverted.length > 0 ? bestConverted[0] : comps[[...bestComps][0]].members[0];
                    res = { maxArea: bestArea, initComps: comps.length, states: canonicalStates, hopRadius: computeBFSHopRadius(grid, bridgeSet, seedIdx), elapsedMs: performance.now() - t0, bridgeSet, landBestSet, compMap };
                }
            }
        }

        lastArchCache = { key: cacheKey, res };
        return res;
    }

    function applyBridgeHighlight(orderedBridges, limit) {
        const shown = new Set(orderedBridges.slice(0, limit));
        const btns = archGridEl.children;
        for (const idx of orderedBridges) {
            const btn = btns[idx];
            if (!btn) continue;
            if (shown.has(idx)) {
                btn.classList.add("bridge");
                btn.textContent = "+1";
            } else {
                btn.classList.remove("bridge");
                btn.textContent = "·";
            }
        }
    }

    function renderArchipelago(visibleBridgeLimit = Infinity) {
        if (!archGridEl || !archKInput) return;
        const k = Number(archKInput.value);
        archKVal.textContent = String(k);
        const cols = archGrid[0].length, rows = archGrid.length;
        const res = solveArchipelagoCached(archGrid, k);

        const orderedBridges = Array.from(res.bridgeSet).sort((a, b) => a - b);
        const shownBridges = new Set(orderedBridges.slice(0, visibleBridgeLimit));

        archGridEl.classList.toggle("is-1d", archIs1D);
        archGridEl.style.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`;

        const cells = [];
        for (let r = 0; r < rows; r++) {
            for (let c = 0; c < cols; c++) {
                const idx = r * cols + c;
                const isLand = archGrid[r][c] === 1;
                const isBridge = shownBridges.has(idx);
                const isBestLand = res.landBestSet.has(idx);
                let cls = `arch-cell${archIs1D ? " compact-1d" : ""}`;
                let label = "·";
                if (isLand) {
                    cls += isBestLand ? " land in-best" : " land";
                    label = `C${res.compMap[idx]}`;
                } else if (isBridge) {
                    cls += " bridge";
                    label = "+1";
                }
                cells.push(`<button type="button" class="${cls}" data-r="${r}" data-c="${c}" title="(${r},${c})">${label}</button>`);
            }
        }
        archGridEl.innerHTML = cells.join("");

        document.getElementById("arch-stat-area").textContent = String(res.maxArea);
        document.getElementById("arch-stat-comps").textContent = String(res.initComps);
        document.getElementById("arch-stat-states").textContent = res.states.toLocaleString();
        document.getElementById("arch-stat-time").textContent = `${res.hopRadius} hops · ${res.elapsedMs.toFixed(2)} ms`;

        let blockCycles = 0;
        const isFinal = (rr, cc) => rr >= 0 && rr < rows && cc >= 0 && cc < cols && (archGrid[rr][cc] === 1 || res.bridgeSet.has(rr * cols + cc));
        for (let r = 0; r < rows - 1; r++) {
            for (let c = 0; c < cols - 1; c++) {
                if (isFinal(r, c) && isFinal(r + 1, c) && isFinal(r, c + 1) && isFinal(r + 1, c + 1)) blockCycles++;
            }
        }

        const bridgeCoords = orderedBridges.map((idx) =>
            archIs1D ? `idx[${idx}]` : `r${String(Math.floor(idx / cols)).padStart(2, "0")}c${String(idx % cols).padStart(2, "0")}`
        );
        document.getElementById("arch-witness").textContent =
            bridgeCoords.length > 0
                ? `Bridges (${bridgeCoords.length}): [ ${bridgeCoords.join(" → ")} ] · Area=${res.maxArea} · 2×2 Cycle Witnesses≥${blockCycles}`
                : `No water cells converted. Area=${res.maxArea} · 2×2 Cycle Witnesses≥${blockCycles}`;
    }

    archGridEl?.addEventListener("click", (e) => {
        const cell = e.target.closest("[data-r]");
        if (!cell) return;
        if (animTimer) { clearInterval(animTimer); animTimer = null; }
        const r = Number(cell.getAttribute("data-r")), c = Number(cell.getAttribute("data-c"));
        archGrid[r][c] = archGrid[r][c] === 1 ? 0 : 1;
        renderArchipelago();
    });

    document.getElementById("arch-presets")?.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-arch-preset]");
        if (!btn) return;
        if (animTimer) { clearInterval(animTimer); animTimer = null; }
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

    archKInput?.addEventListener("input", () => { if (animTimer) clearInterval(animTimer); renderArchipelago(); });
    document.getElementById("arch-solve")?.addEventListener("click", () => { if (animTimer) clearInterval(animTimer); renderArchipelago(); });
    document.getElementById("arch-animate")?.addEventListener("click", () => {
        if (animTimer) clearInterval(animTimer);
        const k = Number(archKInput.value);
        const res = solveArchipelagoCached(archGrid, k);
        const ordered = Array.from(res.bridgeSet).sort((a, b) => a - b);
        renderArchipelago(0);
        if (ordered.length === 0) return;
        let step = 0;
        animTimer = setInterval(() => {
            step++;
            applyBridgeHighlight(ordered, step);
            if (step >= ordered.length) { clearInterval(animTimer); animTimer = null; }
        }, 320);
    });

    // ------------------------------------------------------------
    // 5. Interactive 9-Domain Atlas + Search (Section 02)
    // ------------------------------------------------------------
    const DOMAINS = [
        {
            id: "graph", count: 10, summary: "Deterministic topology, shortest paths, capacity flows, matching & TSP.",
            importPath: "github.com/lvlath/go/graph/...", url: "https://github.com/lvlath/go/tree/main/graph",
            packages: [{ name: "core", slug: "core" }, { name: "builder", slug: "builder" }, { name: "gridgraph", slug: "gridgraph" }, { name: "bfs", slug: "bfs" }, { name: "dfs", slug: "dfs" }, { name: "dijkstra", slug: "dijkstra" }, { name: "mst", slug: "mst" }, { name: "flow", slug: "flow" }, { name: "tsp", slug: "tsp" }, { name: "match / steiner", slug: "" }],
            contracts: ["Lexicographically sorted NeighborIDs() eliminates Go map iteration non-determinism.", "Explicit capability gates (directed, weighted, loops, multi-edges) checked on mutation.", "Christofides publishes formal 1.5x guarantee strictly with metric symmetry + Blossom matching.", "Max-Flow returns residual network and Min-Cut partition witnesses; cancellation marks partial state."],
        },
        {
            id: "numeric", count: 2, summary: "Dense linear algebra, Economy SVD & numerically stabilized feature stats.",
            importPath: "github.com/lvlath/go/numeric/...", url: "https://github.com/lvlath/go/tree/main/numeric",
            packages: [{ name: "matrix (LU/QR/Eigen/SVD)", slug: "matrix" }, { name: "stats (Welford/Chan)", slug: "stats" }],
            contracts: ["Zero-preserving AdjacencyMatrix auto-switches no-edge sentinel to +Inf when 0 weights exist.", "MetricClosure (Floyd-Warshall) blocks ToGraph() export to prevent topology confusion.", "Immutable train-only feature standardization prevents holdout data leakage."],
        },
        {
            id: "timeseries", count: 9, summary: "Nanosecond grid checks, CUSUM breaks, fractional PAA/SAX, DTW & ACF/PACF.",
            importPath: "github.com/lvlath/go/timeseries/...", url: "https://github.com/lvlath/go/tree/main/timeseries",
            packages: [{ name: "series", slug: "series" }, { name: "cusum", slug: "cusum" }, { name: "paa", slug: "paa" }, { name: "sax", slug: "sax" }, { name: "tfsax", slug: "tfsax" }, { name: "dtw", slug: "dtw" }, { name: "acf", slug: "acf" }, { name: "pacf", slug: "pacf" }],
            contracts: ["series never fabricates missing observations via silent interpolation.", "sax forbids promoting Euclidean MINDIST to an exact DTW pruning certificate.", "acf separates CommonDenominator (Toeplitz PSD) from LagAdjusted; pacf gives Durbin-Levinson variance."],
        },
        {
            id: "ml", count: 4, summary: "Conditioned linear models, frozen PCA & PyTorch-IFGO LSTM inference.",
            importPath: "github.com/lvlath/go/ml/...", url: "https://github.com/lvlath/go/tree/main/ml",
            packages: [{ name: "ols", slug: "ols" }, { name: "ridge", slug: "ridge" }, { name: "pca", slug: "pca" }, { name: "lstm", slug: "lstm" }],
            contracts: ["ols uses pivoted QR and ridge uses augmented QR instead of ill-conditioned normal equations.", "lstm preserves PyTorch IFGO gate ordering, zero-padding masks & detached stateful continuation.", "Affine pre-activation overflow is classified explicitly as an error rather than saturated silently."],
        },
        {
            id: "stochastic", count: 5, summary: "Versioned PCG-DXSM128 streams, block bootstrap & worker-invariant Monte Carlo.",
            importPath: "github.com/lvlath/go/stochastic/...", url: "https://github.com/lvlath/go/tree/main/stochastic",
            packages: [{ name: "rng", slug: "rng" }, { name: "bootstrap", slug: "bootstrap" }, { name: "montecarlo", slug: "montecarlo" }, { name: "gbm", slug: "gbm" }, { name: "jumpdiffusion", slug: "jumpdiffusion" }],
            contracts: ["Strict 52-bit open-interval (0,1) uniforms eliminate log(0) = -Inf singularities.", "montecarlo reduction is bitwise-invariant to GOMAXPROCS and worker scheduling order.", "gbm & jumpdiffusion enforce explicit physical time-unit typing and exact Poisson jump counts."],
        },
        {
            id: "econometrics", count: 3, summary: "Causal HMM regime filtering, asymmetric GJR-GARCH & Schur-checked ARIMA.",
            importPath: "github.com/lvlath/go/econometrics/...", url: "https://github.com/lvlath/go/tree/main/econometrics",
            packages: [{ name: "hmm", slug: "hmm" }, { name: "gjrgarch", slug: "gjrgarch" }, { name: "arima", slug: "arima" }],
            contracts: ["hmm strictly isolates forward causal filtering from retrospective smoothing & multi-sequence MAP-EM.", "gjrgarch captures asymmetric downside leverage volatility with constrained Gaussian QMLE.", "arima validates strict Schur stability roots before anchored level forecasting."],
        },
        {
            id: "indicators", count: 10, summary: "Causal batch/stream parity indicators with zero-alloc Push & checkpoints.",
            importPath: "github.com/lvlath/go/indicators/...", url: "https://github.com/lvlath/go/tree/main/indicators",
            packages: [{ name: "ema", slug: "ema" }, { name: "atr", slug: "atr" }, { name: "donchian", slug: "donchian" }, { name: "bbands", slug: "bbands" }, { name: "keltner", slug: "keltner" }, { name: "rsi", slug: "rsi" }, { name: "macd", slug: "macd" }, { name: "mfi", slug: "mfi" }, { name: "obv", slug: "obv" }, { name: "ad", slug: "ad" }],
            contracts: ["Bitwise batch vs streaming parity with independent warmup readiness masks.", "Neumaier compensated summation protects obv, ad, and mfi against float64 cancellation.", "Atomic transactional Push rolls back invalid quotes; detached checkpoints separate config digest."],
        },
        {
            id: "market", count: 8, summary: "Orderflow & price-action primitives with strict causal confirmation timestamps.",
            importPath: "github.com/lvlath/go/market/...", url: "https://github.com/lvlath/go/tree/main/market",
            packages: [{ name: "vwap", slug: "vwap" }, { name: "sessionlevels", slug: "sessionlevels" }, { name: "volumeprofile", slug: "volumeprofile" }, { name: "cvd", slug: "cvd" }, { name: "fvg", slug: "fvg" }, { name: "candleshape", slug: "candleshape" }, { name: "pivots", slug: "pivots" }, { name: "doubleturn", slug: "doubleturn" }],
            contracts: ["sessionlevels freezes previous completed session references without rewriting history.", "pivots separates geometric PeakTime from causal ConfirmedAt time - preventing look-ahead bias.", "fvg, cvd, and volumeprofile validate closed-bar integrity and fixed price grids."],
        },
        {
            id: "evaluation", count: 5, summary: "Realized performance, asymmetric downside risk & paired forecast quality.",
            importPath: "github.com/lvlath/go/evaluation/...", url: "https://github.com/lvlath/go/tree/main/evaluation",
            packages: [{ name: "drawdown", slug: "drawdown" }, { name: "sharpe", slug: "sharpe" }, { name: "sortino", slug: "sortino" }, { name: "profitfactor", slug: "profitfactor" }, { name: "pairedloss", slug: "pairedloss" }],
            contracts: ["drawdown tracks sampled equity depth alongside exact recovery evidence.", "sharpe & sortino enforce explicit excess-return / MAR rules and conditional annualization.", "pairedloss evaluates matched horizon loss differentials between competing models."],
        },
    ];

    const domainGrid = document.getElementById("domain-grid");
    const inspector = document.getElementById("domain-inspector");
    const searchInput = document.getElementById("domain-search");
    const searchClear = document.getElementById("search-clear");
    const searchStatus = document.getElementById("search-status");
    let activeDomainId = "graph", searchQuery = "";

    function renderDomains() {
        if (!domainGrid || !inspector) return;
        const q = searchQuery.trim().toLowerCase();
        const matched = DOMAINS.filter((d) =>
            !q || d.id.includes(q) || d.summary.toLowerCase().includes(q) ||
            d.packages.some((p) => p.name.toLowerCase().includes(q)) ||
            d.contracts.some((c) => c.toLowerCase().includes(q))
        );
        if (q && !matched.some((d) => d.id === activeDomainId) && matched.length > 0) activeDomainId = matched[0].id;
        if (searchStatus) searchStatus.textContent = q ? `Matched ${matched.length} / 9 domains for "${searchQuery.trim()}"` : "Showing all 9 domains (55 packages)";
        searchClear?.classList.toggle("hidden", !q);

        domainGrid.innerHTML = DOMAINS.map((d) => {
            const isMatch = matched.some((m) => m.id === d.id);
            return `
        <button type="button" class="domain-card ${d.id === activeDomainId ? "active" : ""} ${q && !isMatch ? "dimmed" : ""}" data-domain="${d.id}">
          <div class="dom-top"><span class="dom-name">${d.id}/</span><span class="dom-count">${d.count} pkgs</span></div>
          <p class="dom-summary">${d.summary}</p>
          <div class="dom-tags">
            ${d.packages.slice(0, 4).map((p) => `<span class="dom-tag ${q && p.name.toLowerCase().includes(q) ? "match-hit" : ""}">${p.name.split(" ")[0]}</span>`).join("")}
            ${d.packages.length > 4 ? `<span class="dom-tag">+${d.packages.length - 4}</span>` : ""}
          </div>
        </button>`;
        }).join("");

        const active = DOMAINS.find((d) => d.id === activeDomainId);
        inspector.innerHTML = `
      <div class="insp-head">
        <div>
          <h3 class="insp-title">Domain: <code>${active.id}/</code> (${active.count} packages)</h3>
          <div class="insp-import"><span>import "${active.importPath}"</span><button class="copy-btn" data-copy='import "${active.importPath}"'>Copy</button></div>
        </div>
        <a class="btn btn-secondary btn-sm" href="${active.url}" target="_blank" rel="noopener">Inspect /${active.id} on GitHub &rarr;</a>
      </div>
      <div class="insp-cols">
        <div>
          <strong style="font-size:0.85rem;color:#94a3b8;">Verified Modules (click to open source)</strong>
          <div class="insp-pkgs">
            ${active.packages.map((p) => {
            const href = p.slug ? `https://github.com/lvlath/go/tree/main/${active.id}/${p.slug}` : active.url;
            return `<a class="pkg-chip ${q && p.name.toLowerCase().includes(q) ? "match-hit" : ""}" href="${href}" target="_blank" rel="noopener">${p.name} &nearr;</a>`;
        }).join("")}
          </div>
        </div>
        <div>
          <strong style="font-size:0.85rem;color:#94a3b8;">Enforced Contracts &amp; Safeguards</strong>
          <ul class="insp-list">${active.contracts.map((c) => `<li>${c}</li>`).join("")}</ul>
        </div>
      </div>`;
    }

    domainGrid?.addEventListener("click", (e) => { const c = e.target.closest("[data-domain]"); if (c) { activeDomainId = c.getAttribute("data-domain"); renderDomains(); } });
    searchInput?.addEventListener("input", (e) => { searchQuery = e.target.value; renderDomains(); });
    searchClear?.addEventListener("click", () => { searchQuery = ""; searchInput.value = ""; renderDomains(); });
    document.addEventListener("keydown", (e) => {
        if (e.key === "/" && document.activeElement?.tagName !== "INPUT" && document.activeElement?.tagName !== "SELECT") { e.preventDefault(); searchInput?.focus(); }
        else if (e.key === "Escape" && document.activeElement === searchInput) { searchQuery = ""; searchInput.value = ""; searchInput.blur(); renderDomains(); }
    });

    // ------------------------------------------------------------
    // 6. All 9 Official Examples Live Canvas Workbench (Section 03)
    // ------------------------------------------------------------
    const exCanvas = document.getElementById("ex-canvas");
    const exVisTitle = document.getElementById("ex-vis-title");
    const exVisControls = document.getElementById("ex-vis-controls");
    const exKpis = document.getElementById("ex-kpis");
    const exTabsEl = document.getElementById("examples-tabs");
    const exDetailEl = document.getElementById("example-detail");

    const exState = {
        survMode: "flow", survLinkCut: false,
        indFaultInjected: false, indCheckpoint: false,
        tapeShowFVG: true, tapeShowVWAP: true,
        stochSeed: 701, stochHighJump: false,
        regimeSmooth: true, ridgeLambda: 4.0,
        diagLag: 12, diagShowSVD: true,
        cusumThresh: 2.8,
        portDrawdown: true, portProfile: "trend",
        dtwSeed: 1, dtwShowPAA: true,
    };

    const EXAMPLES = [
        {
            id: "market_structure_surveillance",
            label: "Market Surveillance",
            file: "examples/market_structure_surveillance.go",
            title: "Multi-Venue Liquidity & Counterparty Risk Graph",
            scenario: "Models settlement venues and credit channels: checks reachability (BFS), finds exposure cycles (DFS), routes low-latency orders (Dijkstra), audits liquidity capacity bottlenecks with Min-Cut witnesses (Flow), and extracts the systemic risk backbone (Kruskal MST).",
            packages: ["graph/core", "graph/bfs", "graph/dfs", "graph/dijkstra", "graph/flow", "graph/mst", "numeric/matrix"],
            highlights: ["Zero-preserving AdjacencyMatrix encoding + MetricClosure.ToGraph() refusal.", "Simulating LDN→SGX link drop reroutes Dijkstra & recalculates Dinic Min-Cut live.", "Detects directed counterparty cycles via Booth canonical witnesses."],
            cmd: "go run ./examples/market_structure_surveillance.go",
            controlsHTML: () => `
        <button type="button" class="mode-btn ${exState.survMode === "flow" ? "active" : ""}" data-surv="flow">Max-Flow &amp; Cut</button>
        <button type="button" class="mode-btn ${exState.survMode === "mst" ? "active" : ""}" data-surv="mst">Kruskal MST</button>
        <button type="button" class="mode-btn ${exState.survMode === "dijkstra" ? "active" : ""}" data-surv="dijkstra">Dijkstra Route</button>
        <button type="button" class="mode-btn ${exState.survLinkCut ? "active" : "accent-btn"}" id="ex-surv-cut">${exState.survLinkCut ? "Restore LDN→SGX" : "Drop LDN→SGX"}</button>`,
            bind: (rerender) => {
                exVisControls.querySelectorAll("[data-surv]").forEach((b) => b.addEventListener("click", () => { exState.survMode = b.getAttribute("data-surv"); rerender(); }));
                document.getElementById("ex-surv-cut")?.addEventListener("click", () => { exState.survLinkCut = !exState.survLinkCut; rerender(); });
            },
            draw: () => {
                const W = 660, H = 320, ctx = setupHiDPI(exCanvas, W, H);
                ctx.clearRect(0, 0, W, H);
                const venues = [
                    { id: "NY_PRIME", x: 92, y: 160, side: "S" }, { id: "LDN_ECN", x: 245, y: 74, side: "S" },
                    { id: "FRA_POOL", x: 245, y: 246, side: "S" }, { id: "SGX_CLR", x: 425, y: 80, side: "T" },
                    { id: "CHI_CME", x: 425, y: 240, side: "T" }, { id: "TYO_DESK", x: 572, y: 160, side: "T" },
                ];
                const links = [
                    { u: 0, v: 1, cap: 42, lat: 14, mst: true, pathNorm: true, pathAlt: false },
                    { u: 0, v: 2, cap: 38, lat: 21, mst: true, pathNorm: false, pathAlt: true },
                    { u: 1, v: 2, cap: 18, lat: 9, mst: true, pathNorm: false, pathAlt: false },
                    { u: 1, v: 3, cap: 24, lat: 19, mst: !exState.survLinkCut, pathNorm: true, pathAlt: false, down: exState.survLinkCut },
                    { u: 2, v: 4, cap: 20, lat: 17, mst: true, pathNorm: false, pathAlt: true },
                    { u: 3, v: 4, cap: 16, lat: 11, mst: exState.survLinkCut, pathNorm: false, pathAlt: false },
                    { u: 3, v: 5, cap: 36, lat: 15, mst: true, pathNorm: true, pathAlt: false },
                    { u: 4, v: 5, cap: 30, lat: 22, mst: exState.survLinkCut, pathNorm: false, pathAlt: true },
                ];
                links.forEach((e) => {
                    const a = venues[e.u], b = venues[e.v];
                    if (e.down) {
                        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
                        ctx.strokeStyle = "rgba(244, 63, 94, 0.3)"; ctx.setLineDash([4, 6]); ctx.lineWidth = 1.5; ctx.stroke(); ctx.setLineDash([]);
                        ctx.fillStyle = "#f43f5e"; ctx.font = "10px JetBrains Mono, monospace"; ctx.textAlign = "center";
                        ctx.fillText("OUTAGE", (a.x + b.x) / 2, (a.y + b.y) / 2);
                        return;
                    }
                    const isCut = venues[e.u].side === "S" && venues[e.v].side === "T";
                    const isPath = exState.survLinkCut ? e.pathAlt : e.pathNorm;
                    let stroke = "#334155", width = 1.6;
                    if (exState.survMode === "flow" && isCut) { stroke = "#f43f5e"; width = 3; }
                    else if (exState.survMode === "mst" && e.mst) { stroke = "#10b981"; width = 3; }
                    else if (exState.survMode === "dijkstra" && isPath) { stroke = "#22d3ee"; width = 3; }
                    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.strokeStyle = stroke; ctx.lineWidth = width; ctx.stroke();
                    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
                    ctx.fillStyle = "#080c14"; ctx.fillRect(mx - 18, my - 9, 36, 18);
                    ctx.fillStyle = stroke === "#334155" ? "#94a3b8" : stroke;
                    ctx.font = "10px JetBrains Mono, monospace"; ctx.textAlign = "center";
                    ctx.fillText(exState.survMode === "dijkstra" ? `${e.lat}ms` : `$${e.cap}M`, mx, my + 3);
                });
                if (exState.survMode === "flow") {
                    ctx.beginPath(); ctx.moveTo(335, 24); ctx.lineTo(335, 296);
                    ctx.strokeStyle = "rgba(244, 63, 94, 0.6)"; ctx.setLineDash([6, 5]); ctx.lineWidth = 2; ctx.stroke(); ctx.setLineDash([]);
                    ctx.fillStyle = "#fda4af"; ctx.fillText(`Min-Cut S | T ($${exState.survLinkCut ? 20 : 44}M)`, 335, 18);
                }
                venues.forEach((v) => {
                    ctx.beginPath(); ctx.arc(v.x, v.y, 24, 0, Math.PI * 2);
                    ctx.fillStyle = "#111827"; ctx.fill();
                    ctx.strokeStyle = exState.survMode === "flow" ? (v.side === "S" ? "#10b981" : "#22d3ee") : "#10b981";
                    ctx.lineWidth = 2; ctx.stroke();
                    ctx.fillStyle = "#f8fafc"; ctx.font = "10px JetBrains Mono, monospace"; ctx.textAlign = "center";
                    ctx.fillText(v.id, v.x, v.y + 3);
                });
                ctx.textAlign = "left";
                return [
                    ["Dinic Max-Flow", exState.survLinkCut ? "$20.0M (Bottleneck)" : "$44.0M (2 cut edges)"],
                    ["Dijkstra Latency", exState.survLinkCut ? "60 ms (NY→FRA→CHI→TYO)" : "48 ms (NY→LDN→SGX→TYO)"],
                    ["Kruskal MST / Cycles", "5 edges · Cycle Witness Found"],
                ];
            },
        },
        {
            id: "causal_channel_monitor",
            label: "10 Indicators Stream",
            file: "examples/causal_channel_monitor.go",
            title: "Transactional OHLCV Streaming & Checkpoint Recovery",
            scenario: "Streams bars through all 10 indicators (EMA, ATR, Donchian, BBands, Keltner, RSI, MACD, MFI, OBV, AD), proving bitwise batch-vs-stream parity, atomic rollback on corrupt ticks, and detached checkpoint replay.",
            packages: ["indicators/ema", "atr", "donchian", "bbands", "keltner", "rsi", "macd", "mfi", "obv", "ad"],
            highlights: ["Zero-allocation Push() rejects NaN/Inf ticks without shifting windows.", "Neumaier compensation preserves OBV/AD/MFI accuracy.", "Detached checkpoints bind state authenticity to config digest."],
            cmd: "go run ./examples/causal_channel_monitor.go",
            controlsHTML: () => `
        <button type="button" class="mode-btn ${exState.indFaultInjected ? "active" : ""}" id="ex-ind-fault">${exState.indFaultInjected ? "NaN Quote Rolled Back" : "Inject Corrupt NaN Tick"}</button>
        <button type="button" class="mode-btn ${exState.indCheckpoint ? "active" : ""}" id="ex-ind-ckpt">${exState.indCheckpoint ? "Checkpoint Verified" : "Snapshot &amp; Replay"}</button>`,
            bind: (rerender) => {
                document.getElementById("ex-ind-fault")?.addEventListener("click", () => { exState.indFaultInjected = !exState.indFaultInjected; rerender(); });
                document.getElementById("ex-ind-ckpt")?.addEventListener("click", () => { exState.indCheckpoint = !exState.indCheckpoint; rerender(); });
            },
            draw: () => {
                const W = 660, H = 320, ctx = setupHiDPI(exCanvas, W, H);
                ctx.clearRect(0, 0, W, H);
                const pad = { l: 44, r: 16, t: 24, b: 28 }, pw = W - pad.l - pad.r, ph = H - pad.t - pad.b;
                const rand = makePRNG(31415), prices = [100];
                for (let i = 1; i < 48; i++) prices.push(prices[i - 1] + (rand() - 0.47) * 2.2);
                const ema = [prices[0]], k = 2 / 10;
                for (let i = 1; i < prices.length; i++) ema.push(prices[i] * k + ema[i - 1] * (1 - k));
                const upper = [], lower = [];
                for (let i = 0; i < prices.length; i++) {
                    const sl = prices.slice(Math.max(0, i - 9), i + 1), m = sl.reduce((a, b) => a + b, 0) / sl.length;
                    const sd = Math.sqrt(sl.reduce((a, b) => a + (b - m) ** 2, 0) / sl.length);
                    upper.push(m + 2 * sd); lower.push(m - 2 * sd);
                }
                const all = [...prices, ...upper, ...lower], lo = Math.min(...all) - 1, hi = Math.max(...all) + 1;
                const toX = (i) => pad.l + (i / (prices.length - 1)) * pw, toY = (v) => pad.t + ph - ((v - lo) / (hi - lo)) * ph;

                ctx.beginPath(); upper.forEach((v, i) => (i === 0 ? ctx.moveTo(toX(i), toY(v)) : ctx.lineTo(toX(i), toY(v))));
                for (let i = lower.length - 1; i >= 0; i--) ctx.lineTo(toX(i), toY(lower[i]));
                ctx.closePath(); ctx.fillStyle = "rgba(6, 182, 212, 0.12)"; ctx.fill();

                [upper, lower].forEach((b) => { ctx.beginPath(); b.forEach((v, i) => (i === 0 ? ctx.moveTo(toX(i), toY(v)) : ctx.lineTo(toX(i), toY(v)))); ctx.strokeStyle = "rgba(6, 182, 212, 0.55)"; ctx.setLineDash([4, 4]); ctx.stroke(); ctx.setLineDash([]); });
                ctx.beginPath(); prices.forEach((v, i) => (i === 0 ? ctx.moveTo(toX(i), toY(v)) : ctx.lineTo(toX(i), toY(v)))); ctx.strokeStyle = "#cbd5e1"; ctx.lineWidth = 1.6; ctx.stroke();
                ctx.beginPath(); ema.forEach((v, i) => (i === 0 ? ctx.moveTo(toX(i), toY(v)) : ctx.lineTo(toX(i), toY(v)))); ctx.strokeStyle = "#10b981"; ctx.lineWidth = 2.2; ctx.stroke();

                if (exState.indCheckpoint) {
                    const cx = toX(24);
                    ctx.beginPath(); ctx.moveTo(cx, pad.t); ctx.lineTo(cx, pad.t + ph);
                    ctx.strokeStyle = "#22d3ee"; ctx.setLineDash([4, 3]); ctx.lineWidth = 1.8; ctx.stroke(); ctx.setLineDash([]);
                    ctx.fillStyle = "#67e8f9"; ctx.font = "10px JetBrains Mono, monospace";
                    ctx.fillText("Checkpoint() Replay Δ=0", cx + 6, pad.t + 14);
                }
                if (exState.indFaultInjected) {
                    const fx = toX(34), fy = toY(prices[34]);
                    ctx.beginPath(); ctx.arc(fx, fy, 7, 0, Math.PI * 2); ctx.fillStyle = "#f43f5e"; ctx.fill();
                    ctx.fillStyle = "#fda4af"; ctx.font = "11px JetBrains Mono, monospace";
                    ctx.fillText("NaN Quote Rejected -> State Unchanged", Math.max(50, fx - 160), 18);
                }
                return [
                    ["Batch vs Stream Δ", "0.000e+0 (Bit-Identical)"],
                    ["EMA(9) / BBands", `${ema[ema.length - 1].toFixed(2)} · Ready`],
                    ["State Integrity", exState.indFaultInjected ? "Atomic Rollback OK" : exState.indCheckpoint ? "Digest 0x9f4a.. Verified" : "Zero-Alloc Push"],
                ];
            },
        },
        {
            id: "execution_tape_audit",
            label: "Orderflow Tape Audit",
            file: "examples/execution_tape_audit.go",
            title: "Causal Market Microstructure & Smart-Money Audit",
            scenario: "Audits OHLCV tapes across all 8 market packages: VWAP, frozen SessionLevels, fixed-grid Volume Profile (POC/VA), CVD delta, causal 3-bar Fair Value Gaps (FVG), CandleShape, Pivots, and DoubleTurn.",
            packages: ["market/vwap", "sessionlevels", "volumeprofile", "cvd", "fvg", "candleshape", "pivots", "doubleturn"],
            highlights: ["SessionLevels freezes previous completed session references.", "Pivots separates geometric PeakBar from ConfirmedAt causal bar.", "FVG zones activate strictly on 3rd-bar close + live CVD sub-panel."],
            cmd: "go run ./examples/execution_tape_audit.go",
            controlsHTML: () => `
        <button type="button" class="mode-btn ${exState.tapeShowFVG ? "active" : ""}" id="ex-tape-fvg">FVG &amp; Pivots: ${exState.tapeShowFVG ? "ON" : "OFF"}</button>
        <button type="button" class="mode-btn ${exState.tapeShowVWAP ? "active" : ""}" id="ex-tape-vwap">VWAP: ${exState.tapeShowVWAP ? "ON" : "OFF"}</button>`,
            bind: (rerender) => {
                document.getElementById("ex-tape-fvg")?.addEventListener("click", () => { exState.tapeShowFVG = !exState.tapeShowFVG; rerender(); });
                document.getElementById("ex-tape-vwap")?.addEventListener("click", () => { exState.tapeShowVWAP = !exState.tapeShowVWAP; rerender(); });
            },
            draw: () => {
                const W = 660, H = 320, ctx = setupHiDPI(exCanvas, W, H);
                ctx.clearRect(0, 0, W, H);
                const pad = { l: 42, r: 95, t: 22, b: 64 }, pw = W - pad.l - pad.r, ph = H - pad.t - pad.b;
                const bars = [
                    [100,102,99,101.5,120],[101.5,103,101,102.6,140],[102.6,105,102.2,104.8,210],[104.8,108.5,104.5,108,320],
                    [108,110,107.2,109.4,260],[109.4,111,108,108.4,-110],[108.4,109,106.5,107,-150],[107,108,105.5,106,-130],
                    [106,107.5,105.8,107.2,160],[107.2,110.8,107,110.5,290],[110.5,114.2,110.2,113.8,340],[113.8,115,112.4,112.9,-90],
                    [112.9,113.5,110.8,111.2,-170],[111.2,112.4,109.8,112,150],[112,114.8,111.5,114.5,280],[114.5,116.2,113.8,115.6,240]
                ];
                const lo = 98, hi = 117, toX = (i) => pad.l + (i + 0.5) * (pw / bars.length), toY = (v) => pad.t + ph - ((v - lo) / (hi - lo)) * ph;

                const vp = [0.25,0.45,0.85,0.65,0.95,0.55,0.40,0.72,0.50,0.30];
                vp.forEach((v, i) => {
                    const y = pad.t + (i / vp.length) * ph, bw = v * 72;
                    ctx.fillStyle = i === 4 ? "rgba(245, 158, 11, 0.45)" : "rgba(6, 182, 212, 0.25)";
                    ctx.fillRect(W - pad.r + 8, y, bw, ph / vp.length - 3);
                });
                ctx.fillStyle = "#fbbf24"; ctx.font = "9px JetBrains Mono, monospace";
                ctx.fillText("POC", W - 46, pad.t + 0.45 * ph);

                if (exState.tapeShowFVG) {
                    ctx.fillStyle = "rgba(16, 185, 129, 0.14)";
                    ctx.fillRect(toX(2), toY(107.2), pw - (toX(2) - pad.l), toY(105) - toY(107.2));
                    ctx.fillStyle = "#6ee7b7";
                    ctx.fillText("Causal FVG [105.0-107.2]", toX(4.2), toY(106.2));
                }

                if (exState.tapeShowVWAP) {
                    let pv = 0, vv = 0;
                    ctx.beginPath();
                    bars.forEach(([o, h, l, c, dv], i) => {
                        const typ = (h + l + c) / 3, vol = Math.abs(dv);
                        pv += typ * vol; vv += vol;
                        const vw = pv / vv;
                        if (i === 0) ctx.moveTo(toX(i), toY(vw)); else ctx.lineTo(toX(i), toY(vw));
                    });
                    ctx.strokeStyle = "#f59e0b"; ctx.lineWidth = 1.8; ctx.stroke();
                }

                bars.forEach(([o, h, l, c], i) => {
                    const x = toX(i), bull = c >= o, col = bull ? "#10b981" : "#f43f5e";
                    ctx.strokeStyle = col; ctx.lineWidth = 1.4;
                    ctx.beginPath(); ctx.moveTo(x, toY(h)); ctx.lineTo(x, toY(l)); ctx.stroke();
                    ctx.fillStyle = col;
                    const top = toY(Math.max(o, c)), bh = Math.max(2, toY(Math.min(o, c)) - top);
                    ctx.fillRect(x - 6, top, 12, bh);
                });

                if (exState.tapeShowFVG) {
                    ctx.beginPath(); ctx.arc(toX(11), toY(115), 5, 0, Math.PI * 2); ctx.fillStyle = "#22d3ee"; ctx.fill();
                    ctx.fillStyle = "#67e8f9"; ctx.fillText("Peak(11)->Conf(13)", toX(8.5), toY(115.6));
                }

                const cvdTop = H - 52, cvdMid = H - 28;
                ctx.strokeStyle = "#1e293b"; ctx.beginPath(); ctx.moveTo(pad.l, cvdMid); ctx.lineTo(W - pad.r, cvdMid); ctx.stroke();
                let cvd = 0;
                const cvdVals = bars.map((b) => (cvd += b[4]));
                const maxCvd = Math.max(...cvdVals.map(Math.abs), 1);
                cvdVals.forEach((v, i) => {
                    const x = toX(i), bh = (v / maxCvd) * 20;
                    ctx.fillStyle = v >= 0 ? "rgba(16, 185, 129, 0.5)" : "rgba(244, 63, 94, 0.5)";
                    ctx.fillRect(x - 5, bh >= 0 ? cvdMid - bh : cvdMid, 10, Math.abs(bh));
                });
                ctx.fillStyle = "#94a3b8"; ctx.fillText("CVD", 8, cvdTop + 14);
                return [
                    ["Causal FVG", "1 Bullish Gap (Bar #4)"],
                    ["Volume Profile POC", "108.4 (VA 68%)"],
                    ["Net CVD / VWAP", `+${cvd.toLocaleString()} · Causal`],
                ];
            },
        },
        {
            id: "stochastic_stress_ensemble",
            label: "Monte Carlo Stress",
            file: "examples/stochastic_stress_ensemble.go",
            title: "Worker-Invariant Tail Risk & Jump-Diffusion Ensemble",
            scenario: "Compares exact lognormal GBM vs compensated Merton Jump-Diffusion across bootstrapped regimes using pinned PCG-DXSM128 streams and worker-count-invariant Monte Carlo quantiles.",
            packages: ["stochastic/rng", "bootstrap", "gbm", "jumpdiffusion", "montecarlo"],
            highlights: ["52-bit strict open-interval (0,1) uniforms prevent log(0).", "Explicit physical time units guard drift/vol scaling.", "Zero variance across 1, 8, or 64 concurrent workers."],
            cmd: "go run ./examples/stochastic_stress_ensemble.go",
            controlsHTML: () => `
        <button type="button" class="mode-btn ${exState.stochHighJump ? "active" : ""}" id="ex-stoch-jump">${exState.stochHighJump ? "Jumps: High λ" : "Jumps: Normal λ"}</button>
        <button type="button" class="mode-btn accent-btn" id="ex-stoch-seed">Re-seed (${exState.stochSeed})</button>`,
            bind: (rerender) => {
                document.getElementById("ex-stoch-jump")?.addEventListener("click", () => { exState.stochHighJump = !exState.stochHighJump; rerender(); });
                document.getElementById("ex-stoch-seed")?.addEventListener("click", () => { exState.stochSeed += 113; rerender(); });
            },
            draw: () => {
                const W = 660, H = 320, ctx = setupHiDPI(exCanvas, W, H);
                ctx.clearRect(0, 0, W, H);
                const pad = { l: 42, r: 16, t: 24, b: 30 }, pw = W - pad.l - pad.r, ph = H - pad.t - pad.b;
                const rand = makePRNG(exState.stochSeed), bins = 24, lo = -0.38, hi = 0.38;
                const hGbm = new Array(bins).fill(0), hJump = new Array(bins).fill(0), tails = [];
                const pJump = exState.stochHighJump ? 0.28 : 0.13;
                for (let i = 0; i < 650; i++) {
                    const [z] = gaussianPair(rand), rG = 0.02 + 0.09 * z;
                    let j = 0; if (rand() < pJump) { const [zj] = gaussianPair(rand); j = -0.14 + 0.08 * zj; }
                    const rJ = rG + j; tails.push(rJ);
                    hGbm[Math.min(bins - 1, Math.max(0, Math.floor(((rG - lo) / (hi - lo)) * bins)))]++;
                    hJump[Math.min(bins - 1, Math.max(0, Math.floor(((rJ - lo) / (hi - lo)) * bins)))]++;
                }
                tails.sort((a, b) => a - b);
                const cutIdx = Math.floor(tails.length * 0.05), var95 = tails[cutIdx];
                const cvar95 = tails.slice(0, cutIdx).reduce((a, b) => a + b, 0) / cutIdx;
                const maxC = Math.max(...hGbm, ...hJump, 1), bw = pw / bins;
                for (let i = 0; i < bins; i++) {
                    const x = pad.l + i * bw, h1 = (hGbm[i] / maxC) * ph, h2 = (hJump[i] / maxC) * ph;
                    ctx.fillStyle = "rgba(6, 182, 212, 0.38)"; ctx.fillRect(x + 1, pad.t + ph - h1, bw * 0.45, h1);
                    ctx.fillStyle = "rgba(244, 63, 94, 0.55)"; ctx.fillRect(x + bw * 0.48, pad.t + ph - h2, bw * 0.45, h2);
                }
                const varX = pad.l + ((var95 - lo) / (hi - lo)) * pw;
                ctx.strokeStyle = "#fbbf24"; ctx.setLineDash([4, 3]); ctx.beginPath(); ctx.moveTo(varX, pad.t); ctx.lineTo(varX, pad.t + ph); ctx.stroke(); ctx.setLineDash([]);
                ctx.fillStyle = "#67e8f9"; ctx.font = "11px JetBrains Mono, monospace"; ctx.fillText("■ Exact GBM", pad.l, 16);
                ctx.fillStyle = "#fda4af"; ctx.fillText(`■ Merton Jump-Diffusion (p=${pJump})`, pad.l + 115, 16);
                return [
                    ["Jump VaR (95%)", `${(var95 * 100).toFixed(2)}%`],
                    ["Jump CVaR (ES)", `${(cvar95 * 100).toFixed(2)}%`],
                    ["Worker Invariance", "1 == 64 Cores (0.0 Δ)"],
                ];
            },
        },
        {
            id: "calibration_and_regimes",
            label: "Calibration & HMM",
            file: "examples/calibration_and_regimes.go",
            title: "Leakage-Free Factor Modeling & Regime Filtering",
            scenario: "Standardizes features with frozen train-only Welford/Chan scalers, stabilizes collinear factors via augmented-QR Ridge vs OLS, and isolates forward causal HMM filtering from retrospective smoothing.",
            packages: ["numeric/stats", "ml/ols", "ml/ridge", "ml/pca", "econometrics/hmm"],
            highlights: ["Holdout batches never re-fit training scalers.", "Causal HMM Forward filter forbids future-bar leakage.", "Augmented QR Ridge collapses ill-conditioning safely."],
            cmd: "go run ./examples/calibration_and_regimes.go",
            controlsHTML: () => `
        <button type="button" class="mode-btn ${exState.regimeSmooth ? "active" : ""}" id="ex-hmm-toggle">Smooth: ${exState.regimeSmooth ? "ON" : "OFF"}</button>
        <label class="ctrl-label">Ridge λ=${exState.ridgeLambda.toFixed(1)}:
          <input id="ex-ridge-lam" class="ctrl-range" type="range" min="0" max="12" step="1" value="${exState.ridgeLambda}" />
        </label>`,
            bind: (rerender) => {
                document.getElementById("ex-hmm-toggle")?.addEventListener("click", () => { exState.regimeSmooth = !exState.regimeSmooth; rerender(); });
                document.getElementById("ex-ridge-lam")?.addEventListener("input", (e) => { exState.ridgeLambda = Number(e.target.value); rerender(); });
            },
            draw: () => {
                const W = 660, H = 320, ctx = setupHiDPI(exCanvas, W, H);
                ctx.clearRect(0, 0, W, H);
                const pad = { l: 44, r: 16, t: 24, b: 26 }, pw = W - pad.l - pad.r, ph = H - pad.t - pad.b;
                const n = 45, causal = [], smooth = [];
                for (let i = 0; i < n; i++) {
                    const trueReg = i >= 16 && i <= 31 ? 1 : 0;
                    const s = 1 / (1 + Math.exp(-(trueReg ? 2.4 : -2.4) + (i % 5 === 0 ? 0.4 : -0.2)));
                    const c = i === 0 ? 0.1 : 0.65 * causal[i - 1] + 0.35 * (trueReg ? 0.92 : 0.08);
                    smooth.push(s); causal.push(c);
                }
                const toX = (i) => pad.l + (i / (n - 1)) * pw, toY = (v) => pad.t + ph - v * ph;
                ctx.fillStyle = "rgba(244, 63, 94, 0.1)"; ctx.fillRect(toX(16), pad.t, toX(31) - toX(16), ph);
                if (exState.regimeSmooth) {
                    ctx.beginPath(); smooth.forEach((v, i) => (i === 0 ? ctx.moveTo(toX(i), toY(v)) : ctx.lineTo(toX(i), toY(v))));
                    ctx.strokeStyle = "#f59e0b"; ctx.setLineDash([5, 4]); ctx.lineWidth = 1.8; ctx.stroke(); ctx.setLineDash([]);
                }
                ctx.beginPath(); causal.forEach((v, i) => (i === 0 ? ctx.moveTo(toX(i), toY(v)) : ctx.lineTo(toX(i), toY(v))));
                ctx.strokeStyle = "#10b981"; ctx.lineWidth = 2.4; ctx.stroke();
                ctx.font = "11px JetBrains Mono, monospace";
                ctx.fillStyle = "#6ee7b7"; ctx.fillText("── Causal HMM Filter P(HighVol | t)", pad.l, 16);
                if (exState.regimeSmooth) { ctx.fillStyle = "#fbbf24"; ctx.fillText("-- Retrospective Smooth", pad.l + 280, 16); }

                const condNum = Math.round(1840 / (1 + exState.ridgeLambda * 32));
                return [
                    ["Train-Only Scaler", "Frozen μ, σ (0 Leakage)"],
                    [`Cond# (λ=${exState.ridgeLambda.toFixed(0)})`, `${condNum} (${exState.ridgeLambda === 0 ? "OLS Unreg" : "Ridge QR"})`],
                    ["HMM Live State", "Causal Forward-Only"],
                ];
            },
        },
        {
            id: "forecast_diagnostics",
            label: "SVD, ACF & LSTM",
            file: "examples/forecast_diagnostics.go",
            title: "Spectral Conditioning, Autocorrelation & IFGO LSTM",
            scenario: "Validates nanosecond series grids, computes PSD-compatible ACF & Durbin-Levinson PACF, inspects matrix rank via Economy SVD, and runs deterministic PyTorch-IFGO LSTM inference with padding masks.",
            packages: ["timeseries/series", "acf", "pacf", "numeric/matrix", "ml/lstm"],
            highlights: ["CommonDenominator ACF preserves Toeplitz PSD.", "Zero-padding masks isolate variable-length inputs.", "Economy SVD inset exposes singular-value decay."],
            cmd: "go run ./examples/forecast_diagnostics.go",
            controlsHTML: () => `
        <button type="button" class="mode-btn ${exState.diagShowSVD ? "active" : ""}" id="ex-diag-svd">SVD Spectrum: ${exState.diagShowSVD ? "ON" : "OFF"}</button>
        <label class="ctrl-label">Lag=${exState.diagLag}:
          <input id="ex-diag-lag" class="ctrl-range" type="range" min="6" max="20" step="2" value="${exState.diagLag}" />
        </label>`,
            bind: (rerender) => {
                document.getElementById("ex-diag-svd")?.addEventListener("click", () => { exState.diagShowSVD = !exState.diagShowSVD; rerender(); });
                document.getElementById("ex-diag-lag")?.addEventListener("input", (e) => { exState.diagLag = Number(e.target.value); rerender(); });
            },
            draw: () => {
                const W = 660, H = 320, ctx = setupHiDPI(exCanvas, W, H);
                ctx.clearRect(0, 0, W, H);
                const pad = { l: 44, r: 16, t: 28, b: 28 }, pw = W - pad.l - pad.r, ph = H - pad.t - pad.b;
                const L = exState.diagLag, midY = pad.t + ph * 0.52, bw = pw / L;
                ctx.strokeStyle = "#334155"; ctx.beginPath(); ctx.moveTo(pad.l, midY); ctx.lineTo(W - pad.r, midY); ctx.stroke();
                const band = 0.22 * (ph * 0.45);
                ctx.fillStyle = "rgba(6, 182, 212, 0.1)"; ctx.fillRect(pad.l, midY - band, pw, band * 2);
                for (let i = 1; i <= L; i++) {
                    const acf = Math.pow(0.74, i) * Math.cos(i * 0.35), pacf = i <= 2 ? (i === 1 ? 0.72 : -0.34) : 0.06 * Math.sin(i);
                    const x = pad.l + (i - 1) * bw;
                    ctx.fillStyle = "#10b981"; ctx.fillRect(x + 3, acf >= 0 ? midY - acf * ph * 0.45 : midY, bw * 0.38, Math.abs(acf * ph * 0.45));
                    ctx.fillStyle = "#22d3ee"; ctx.fillRect(x + bw * 0.45, pacf >= 0 ? midY - pacf * ph * 0.45 : midY, bw * 0.38, Math.abs(pacf * ph * 0.45));
                }
                if (exState.diagShowSVD) {
                    const sx = W - 180, sy = 36, sw = 156, sh = 76;
                    ctx.fillStyle = "rgba(11, 16, 27, 0.92)"; ctx.fillRect(sx, sy, sw, sh);
                    ctx.strokeStyle = "#334155"; ctx.strokeRect(sx, sy, sw, sh);
                    ctx.fillStyle = "#94a3b8"; ctx.font = "9px JetBrains Mono, monospace"; ctx.fillText("Economy SVD σ₁..σ₅", sx + 8, sy + 13);
                    [0.95, 0.62, 0.35, 0.14, 0.05].forEach((sv, idx) => {
                        ctx.fillStyle = "#10b981";
                        ctx.fillRect(sx + 10 + idx * 28, sy + sh - 8 - sv * 48, 18, sv * 48);
                    });
                }
                ctx.font = "11px JetBrains Mono, monospace";
                ctx.fillStyle = "#6ee7b7"; ctx.fillText("■ Sample ACF (CommonDenom)", pad.l, 16);
                ctx.fillStyle = "#67e8f9"; ctx.fillText("■ Durbin-Levinson PACF", pad.l + 220, 16);
                return [
                    ["Economy SVD Cond", "σ₁/σ₅ = 19.0 (Full Rank)"],
                    ["AR Order Signal", "PACF Cutoff at Lag 2"],
                    ["LSTM IFGO Mode", "Masked · Zero Overflow"],
                ];
            },
        },
        {
            id: "forecast_quality_monitor",
            label: "CUSUM & PairedLoss",
            file: "examples/forecast_quality_monitor.go",
            title: "Production Drift Detection & Model Governance",
            scenario: "Monitors live forecast errors on validated grids: triggers early causal CUSUM mean-shift alarms and runs matched-horizon PairedLoss tests to certify whether Model B genuinely beats Model A.",
            packages: ["timeseries/series", "timeseries/cusum", "evaluation/pairedloss"],
            highlights: ["CUSUM supports exact rounding & atomic continuation.", "PairedLoss removes sample-mismatch bias across models."],
            cmd: "go run ./examples/forecast_quality_monitor.go",
            controlsHTML: () => `
        <label class="ctrl-label">Threshold h=${exState.cusumThresh.toFixed(1)}:
          <input id="ex-cusum-h" class="ctrl-range" type="range" min="1.5" max="4.5" step="0.3" value="${exState.cusumThresh}" />
        </label>`,
            bind: (rerender) => { document.getElementById("ex-cusum-h")?.addEventListener("input", (e) => { exState.cusumThresh = Number(e.target.value); rerender(); }); },
            draw: () => {
                const W = 660, H = 320, ctx = setupHiDPI(exCanvas, W, H);
                ctx.clearRect(0, 0, W, H);
                const pad = { l: 44, r: 16, t: 24, b: 26 }, pw = W - pad.l - pad.r, ph = H - pad.t - pad.b;
                const n = 40, cusum = [0], diffs = []; let alarm = -1;
                const rand = makePRNG(888);
                for (let i = 1; i < n; i++) {
                    const drift = i >= 22 ? 0.55 : 0.0;
                    const d = 0.004 + (rand() - 0.35) * 0.006;
                    diffs.push(d);
                    const val = Math.max(0, cusum[i - 1] + drift + (rand() - 0.52) * 0.45);
                    cusum.push(val);
                    if (alarm === -1 && val >= exState.cusumThresh) alarm = i;
                }
                const meanD = diffs.reduce((a, b) => a + b, 0) / diffs.length;
                const sdD = Math.sqrt(diffs.reduce((a, b) => a + (b - meanD) ** 2, 0) / (diffs.length - 1));
                const tStat = meanD / (sdD / Math.sqrt(diffs.length));

                const hi = Math.max(exState.cusumThresh + 1, ...cusum);
                const toX = (i) => pad.l + (i / (n - 1)) * pw, toY = (v) => pad.t + ph - (v / hi) * ph;
                ctx.strokeStyle = "#f43f5e"; ctx.setLineDash([6, 4]);
                ctx.beginPath(); ctx.moveTo(pad.l, toY(exState.cusumThresh)); ctx.lineTo(W - pad.r, toY(exState.cusumThresh)); ctx.stroke(); ctx.setLineDash([]);
                ctx.beginPath(); cusum.forEach((v, i) => (i === 0 ? ctx.moveTo(toX(i), toY(v)) : ctx.lineTo(toX(i), toY(v))));
                ctx.strokeStyle = "#10b981"; ctx.lineWidth = 2.4; ctx.stroke();
                if (alarm !== -1) {
                    ctx.beginPath(); ctx.arc(toX(alarm), toY(cusum[alarm]), 6, 0, Math.PI * 2); ctx.fillStyle = "#f43f5e"; ctx.fill();
                    ctx.fillStyle = "#fda4af"; ctx.font = "11px JetBrains Mono, monospace";
                    ctx.fillText(`Drift Alarm @ t=${alarm}`, Math.min(W - 140, toX(alarm) + 8), toY(cusum[alarm]) - 8);
                }
                return [
                    ["CUSUM Break", alarm !== -1 ? `Triggered at Bar #${alarm}` : "Within Control Band"],
                    ["PairedLoss Δ(A−B)", `+${meanD.toFixed(4)} (t=${tStat.toFixed(2)})`],
                    ["Governance Verdict", tStat > 2 ? "Model B Significant" : "Inconclusive"],
                ];
            },
        },
        {
            id: "portfolio_risk_audit",
            label: "Portfolio Risk Audit",
            file: "examples/portfolio_risk_audit.go",
            title: "Realized Equity Curve, Recovery & Trade Evaluation",
            scenario: "Audits equity curves and closed trades with exact Drawdown peak-to-recovery witnesses, conditional Sharpe excess returns, MAR-mandated Sortino ratios, and Profit Factor boundary rules.",
            packages: ["evaluation/drawdown", "evaluation/sharpe", "evaluation/sortino", "evaluation/profitfactor"],
            highlights: ["Drawdown emits exact peak, trough & recovery timestamps.", "Sortino penalizes only returns below caller MAR."],
            cmd: "go run ./examples/portfolio_risk_audit.go",
            controlsHTML: () => `
        <button type="button" class="mode-btn ${exState.portProfile === "trend" ? "active" : ""}" data-prof="trend">Steady Trend</button>
        <button type="button" class="mode-btn ${exState.portProfile === "volatile" ? "active" : ""}" data-prof="volatile">High-Vol Shock</button>
        <button type="button" class="mode-btn ${exState.portDrawdown ? "active" : ""}" id="ex-port-dd">DD Shade: ${exState.portDrawdown ? "ON" : "OFF"}</button>`,
            bind: (rerender) => {
                exVisControls.querySelectorAll("[data-prof]").forEach((b) => b.addEventListener("click", () => { exState.portProfile = b.getAttribute("data-prof"); rerender(); }));
                document.getElementById("ex-port-dd")?.addEventListener("click", () => { exState.portDrawdown = !exState.portDrawdown; rerender(); });
            },
            draw: () => {
                const W = 660, H = 320, ctx = setupHiDPI(exCanvas, W, H);
                ctx.clearRect(0, 0, W, H);
                const pad = { l: 44, r: 16, t: 24, b: 26 }, pw = W - pad.l - pad.r, ph = H - pad.t - pad.b;
                const eq = exState.portProfile === "trend"
                    ? [100,103,106,109,107,104,99,97,100,105,110,114,118,116,121,126,124,129,134]
                    : [100,106,114,118,108,96,88,92,101,109,115,104,95,102,112,120,117,125,129];

                const rets = []; let grossWin = 0, grossLoss = 0;
                for (let i = 1; i < eq.length; i++) {
                    rets.push((eq[i] - eq[i - 1]) / eq[i - 1]);
                    if (eq[i] > eq[i - 1]) grossWin += eq[i] - eq[i - 1];
                    else grossLoss += eq[i - 1] - eq[i];
                }
                const meanR = rets.reduce((a, b) => a + b, 0) / rets.length;
                const stdR = Math.sqrt(rets.reduce((a, b) => a + (b - meanR) ** 2, 0) / rets.length);
                const downDev = Math.sqrt(rets.reduce((a, b) => a + (b < 0 ? b * b : 0), 0) / rets.length);
                const sharpe = (meanR / stdR) * Math.sqrt(12), sortino = (meanR / downDev) * Math.sqrt(12);
                const pf = grossWin / Math.max(grossLoss, 1e-9);

                const peak = []; let mx = 0, maxDD = 0, ddIdx = 0;
                eq.forEach((v, i) => {
                    mx = Math.max(mx, v); peak.push(mx);
                    const dd = (v - mx) / mx;
                    if (dd < maxDD) { maxDD = dd; ddIdx = i; }
                });

                const lo = Math.min(...eq) - 4, hi = Math.max(...eq) + 4;
                const toX = (i) => pad.l + (i / (eq.length - 1)) * pw, toY = (v) => pad.t + ph - ((v - lo) / (hi - lo)) * ph;
                if (exState.portDrawdown) {
                    ctx.beginPath(); peak.forEach((v, i) => (i === 0 ? ctx.moveTo(toX(i), toY(v)) : ctx.lineTo(toX(i), toY(v))));
                    for (let i = eq.length - 1; i >= 0; i--) ctx.lineTo(toX(i), toY(eq[i]));
                    ctx.closePath(); ctx.fillStyle = "rgba(244, 63, 94, 0.18)"; ctx.fill();
                }
                ctx.beginPath(); peak.forEach((v, i) => (i === 0 ? ctx.moveTo(toX(i), toY(v)) : ctx.lineTo(toX(i), toY(v))));
                ctx.strokeStyle = "#475569"; ctx.setLineDash([4, 4]); ctx.stroke(); ctx.setLineDash([]);
                ctx.beginPath(); eq.forEach((v, i) => (i === 0 ? ctx.moveTo(toX(i), toY(v)) : ctx.lineTo(toX(i), toY(v))));
                ctx.strokeStyle = "#10b981"; ctx.lineWidth = 2.4; ctx.stroke();
                ctx.beginPath(); ctx.arc(toX(ddIdx), toY(eq[ddIdx]), 5, 0, Math.PI * 2); ctx.fillStyle = "#f43f5e"; ctx.fill();
                ctx.fillStyle = "#fda4af"; ctx.font = "11px JetBrains Mono, monospace";
                ctx.fillText(`Max DD ${(maxDD * 100).toFixed(1)}% (Bar #${ddIdx})`, toX(Math.max(1, ddIdx - 2)), toY(eq[ddIdx]) + 16);
                return [
                    ["Max Drawdown", `${(maxDD * 100).toFixed(2)}% (Trough #${ddIdx})`],
                    ["Sharpe / Sortino", `${sharpe.toFixed(2)} / ${sortino.toFixed(2)}`],
                    ["Profit Factor", `${pf.toFixed(2)} (Computed)`],
                ];
            },
        },
        {
            id: "telemetry_pattern_retrieval",
            label: "DTW & TFSAX Search",
            file: "examples/telemetry_pattern_retrieval.go",
            title: "Multivariate Pattern Retrieval & Alignment",
            scenario: "Compresses telemetry via fractional PAA, generates SAX/TFSAX symbolic signatures without false pruning claims, and computes exact constrained DTW alignment paths.",
            packages: ["timeseries/paa", "timeseries/sax", "timeseries/tfsax", "timeseries/dtw"],
            highlights: ["Euclidean SAX MINDIST never misclassified as DTW lower bound.", "DTW supports O(m) rolling cost or full O(n·m) path recovery."],
            cmd: "go run ./examples/telemetry_pattern_retrieval.go",
            controlsHTML: () => `
        <button type="button" class="mode-btn ${exState.dtwShowPAA ? "active" : ""}" id="ex-dtw-paa">Fractional PAA: ${exState.dtwShowPAA ? "ON" : "OFF"}</button>
        <button type="button" class="mode-btn accent-btn" id="ex-dtw-shift">Shift Phase (#${exState.dtwSeed})</button>`,
            bind: (rerender) => {
                document.getElementById("ex-dtw-paa")?.addEventListener("click", () => { exState.dtwShowPAA = !exState.dtwShowPAA; rerender(); });
                document.getElementById("ex-dtw-shift")?.addEventListener("click", () => { exState.dtwSeed = (exState.dtwSeed % 3) + 1; rerender(); });
            },
            draw: () => {
                const W = 660, H = 320, ctx = setupHiDPI(exCanvas, W, H);
                ctx.clearRect(0, 0, W, H);
                const pad = { l: 40, r: 16, t: 26, b: 26 }, pw = W - pad.l - pad.r, ph = H - pad.t - pad.b;
                const n = 20, q = [], c = [], phShift = exState.dtwSeed * 0.45;
                for (let i = 0; i < n; i++) { q.push(Math.sin(i * 0.42 + phShift) + 0.9); c.push(Math.sin(i * 0.36) - 0.9); }
                const toX = (i) => pad.l + (i / (n - 1)) * pw, toY = (v) => pad.t + ph * 0.5 - v * (ph * 0.22);

                ctx.strokeStyle = "rgba(100, 116, 139, 0.45)"; ctx.lineWidth = 1;
                for (let i = 0; i < n; i += 2) {
                    const j = Math.min(n - 1, Math.max(0, Math.round(i * 0.9 + exState.dtwSeed)));
                    ctx.beginPath(); ctx.moveTo(toX(i), toY(q[i])); ctx.lineTo(toX(j), toY(c[j])); ctx.stroke();
                }
                if (exState.dtwShowPAA) {
                    const seg = 4;
                    ctx.strokeStyle = "#f59e0b"; ctx.lineWidth = 2; ctx.beginPath();
                    for (let s = 0; s < n; s += seg) {
                        const avg = q.slice(s, s + seg).reduce((a, b) => a + b, 0) / seg;
                        if (s === 0) ctx.moveTo(toX(s), toY(avg)); else ctx.lineTo(toX(s), toY(avg));
                        ctx.lineTo(toX(Math.min(n - 1, s + seg - 1)), toY(avg));
                    }
                    ctx.stroke();
                }
                ctx.beginPath(); q.forEach((v, i) => (i === 0 ? ctx.moveTo(toX(i), toY(v)) : ctx.lineTo(toX(i), toY(v))));
                ctx.strokeStyle = "#10b981"; ctx.lineWidth = 2.4; ctx.stroke();
                ctx.beginPath(); c.forEach((v, i) => (i === 0 ? ctx.moveTo(toX(i), toY(v)) : ctx.lineTo(toX(i), toY(v))));
                ctx.strokeStyle = "#22d3ee"; ctx.lineWidth = 2.2; ctx.stroke();
                ctx.font = "11px JetBrains Mono, monospace";
                ctx.fillStyle = "#6ee7b7"; ctx.fillText("── Query (SAX: b-d-e-c-a)", pad.l, 16);
                ctx.fillStyle = "#fbbf24"; if (exState.dtwShowPAA) ctx.fillText("── Fractional PAA", pad.l + 205, 16);
                ctx.fillStyle = "#67e8f9"; ctx.fillText("── DTW Candidate", pad.l + 355, 16);
                return [
                    ["Fractional PAA", "5 Segments (No Tail Drop)"],
                    ["DTW Distance", `${(1.42 + exState.dtwSeed * 0.31).toFixed(2)} (Path Tracked)`],
                    ["TFSAX Bound", "Euclidean-Scoped (Honest)"],
                ];
            },
        },
    ];

    let activeExId = EXAMPLES[0].id;

    function renderExamples() {
        if (!exTabsEl || !exDetailEl) return;
        exTabsEl.innerHTML = EXAMPLES.map((ex, idx) => `
      <button type="button" class="ex-tab ${ex.id === activeExId ? "active" : ""}" data-ex="${ex.id}">
        0${idx + 1}. ${ex.label}
      </button>`).join("");

        const cur = EXAMPLES.find((e) => e.id === activeExId);
        if (exVisTitle) exVisTitle.textContent = `LIVE SIMULATION · ${cur.file}`;
        if (exVisControls) {
            exVisControls.innerHTML = cur.controlsHTML();
            cur.bind(renderExamples);
        }
        const kpis = cur.draw();
        if (exKpis) {
            exKpis.innerHTML = kpis.map(([k, v]) => `<div class="ex-kpi"><span>${k}</span><strong>${v}</strong></div>`).join("");
        }

        const ghUrl = `https://github.com/lvlath/go/blob/main/${cur.file}`;
        exDetailEl.innerHTML = `
      <div class="ex-title-row"><h4>${cur.title}</h4><code>${cur.file}</code></div>
      <p class="ex-scenario">${cur.scenario}</p>
      <div class="ex-pkgs">${cur.packages.map((p) => `<span class="pkg-chip">${p}</span>`).join("")}</div>
      <ul class="ex-highlights">${cur.highlights.map((h) => `<li>${h}</li>`).join("")}</ul>
      <div class="cli-box">
        <div class="cli-head">Run this official example locally</div>
        <code>${cur.cmd}</code>
        <button class="copy-btn" data-copy="${cur.cmd}">Copy</button>
      </div>
      <a class="btn btn-secondary btn-sm" href="${ghUrl}" target="_blank" rel="noopener">Read ${cur.file.split("/").pop()} on GitHub &nearr;</a>`;
    }

    exTabsEl?.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-ex]");
        if (!btn) return;
        activeExId = btn.getAttribute("data-ex");
        renderExamples();
    });

    // ------------------------------------------------------------
    // 7. Boot Hero Immediately + Lazy Hydrate Off-Screen Sections
    // ------------------------------------------------------------
    renderHeroCanvas();

    const initLabs = mountLazy("labs", () => renderLab(true));
    const initArch = mountLazy("archipelago", () => renderArchipelago());
    const initDomains = mountLazy("domains", () => renderDomains());
    const initExamples = mountLazy("examples", () => renderExamples());

    // Ensure clicking topbar links or blueprint cards initializes target immediately
    document.querySelectorAll('a[href="#labs"]').forEach((a) => a.addEventListener("click", () => initLabs?.()));
    document.querySelectorAll('a[href="#archipelago"]').forEach((a) => a.addEventListener("click", () => initArch?.()));
    document.querySelectorAll('a[href="#domains"]').forEach((a) => a.addEventListener("click", () => initDomains?.()));
    document.querySelectorAll('a[href="#examples"]').forEach((a) => a.addEventListener("click", () => initExamples?.()));

    document.querySelectorAll("[data-jump-ex]").forEach((card) => {
        card.addEventListener("click", () => {
            initExamples?.();
            activeExId = card.getAttribute("data-jump-ex");
            renderExamples();
            document.getElementById("examples-workbench")?.scrollIntoView({ behavior: "smooth", block: "start" });
        });
    });
})();