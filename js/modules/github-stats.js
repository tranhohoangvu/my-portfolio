// ==========================================================================
// GitHub Section: Direct Public REST API + localStorage Cache + Live SVGs
// ==========================================================================
(function () {
  const GITHUB_USERNAME = "tranhohoangvu";
  const CACHE_KEY = "my_portfolio_gh_cache_v2";
  const CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 1 day
  const ACTIVITY_DAYS = 30;
  const HEATMAP_WEEKS = 16; // 16 weeks (~112 days) ending today

  const LANG_COLORS = {
    Python: "#3572A5",
    TypeScript: "#3178c6",
    JavaScript: "#f1e05a",
    Java: "#b07219",
    HTML: "#e34c26",
    CSS: "#563d7c",
    Shell: "#89e051",
    Go: "#00ADD8",
    Rust: "#dea584",
    "C++": "#f34b7d",
    C: "#555555",
  };

  const HEATMAP_PALETTE = {
    light: ["#ebedf0", "#9be9a8", "#40c463", "#30a14e", "#216e39"],
    dark: ["#161b22", "#0e4429", "#006d32", "#26a641", "#39d353"],
  };

  const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

  let cachedData = null;

  function readCache() {
    try {
      const raw = localStorage.getItem(CACHE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" ? parsed : null;
    } catch {
      return null;
    }
  }

  function writeCache(data) {
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify(data));
    } catch {
      // Ignore storage quota or private-mode errors
    }
  }

  function isFresh(data) {
    return Boolean(data && Number.isFinite(data.fetchedAt) && Date.now() - data.fetchedAt < CACHE_TTL_MS);
  }

  function aggregateEventsByDate(events) {
    const countsByDate = Object.create(null);
    if (!Array.isArray(events)) return countsByDate;

    for (const ev of events) {
      if (!ev || !ev.created_at) continue;
      const iso = ev.created_at.slice(0, 10);
      if (ev.type === "PushEvent") {
        const size = ev.payload && Number.isFinite(ev.payload.size)
          ? ev.payload.size
          : Array.isArray(ev.payload?.commits)
            ? ev.payload.commits.length
            : 1;
        countsByDate[iso] = (countsByDate[iso] || 0) + Math.max(1, size);
      } else {
        countsByDate[iso] = (countsByDate[iso] || 0) + 1;
      }
    }
    return countsByDate;
  }

  function buildActivitySeries(countsByDate) {
    const today = new Date();
    const series = [];

    for (let i = ACTIVITY_DAYS - 1; i >= 0; i--) {
      const d = new Date(today);
      d.setUTCDate(today.getUTCDate() - i);
      const iso = d.toISOString().slice(0, 10);
      series.push({ date: iso, count: countsByDate[iso] || 0 });
    }
    return series;
  }

  function buildHeatmapDays(countsByDate) {
    const today = new Date();
    const endUtc = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));
    const todayDow = endUtc.getUTCDay(); // 0 = Sun ... 6 = Sat
    const totalDays = (HEATMAP_WEEKS - 1) * 7 + todayDow + 1;

    const days = [];
    for (let i = totalDays - 1; i >= 0; i--) {
      const d = new Date(endUtc);
      d.setUTCDate(endUtc.getUTCDate() - i);
      const iso = d.toISOString().slice(0, 10);
      days.push({ date: iso, count: countsByDate[iso] || 0 });
    }
    return days;
  }

  function getHeatmapLevel(count, maxCount) {
    if (!count || count <= 0) return 0;
    if (maxCount <= 1) return 4;
    const ratio = count / maxCount;
    if (ratio <= 0.25) return 1;
    if (ratio <= 0.5) return 2;
    if (ratio <= 0.75) return 3;
    return 4;
  }

  function renderHeatmapSvg(days, isDark) {
    const palette = isDark ? HEATMAP_PALETTE.dark : HEATMAP_PALETTE.light;
    const bg = isDark ? "#0d1117" : "#ffffff";
    const border = isDark ? "#30363d" : "#e2e8f0";
    const stroke = isDark ? "#30363d" : "#d0d7de";
    const text = isDark ? "#94a3b8" : "#64748b";

    const cell = 14;
    const gap = 4;
    const step = cell + gap;
    const x0 = 34;
    const y0 = 26;

    const weeksCount = Math.ceil(days.length / 7);
    const width = x0 + weeksCount * step + 16;
    const height = y0 + 7 * step + 22;

    const maxCount = Math.max(1, ...days.map((d) => d.count));
    const totalEvents = days.reduce((sum, d) => sum + d.count, 0);

    const monthLabels = [];
    let lastMonth = -1;
    for (let wi = 0; wi < weeksCount; wi++) {
      const firstDay = days[wi * 7];
      if (!firstDay) continue;
      const monthIdx = Number(firstDay.date.slice(5, 7)) - 1;
      if (monthIdx !== lastMonth) {
        lastMonth = monthIdx;
        const mx = x0 + wi * step;
        monthLabels.push(`<text x="${mx}" y="15" font-size="10" fill="${text}">${MONTH_NAMES[monthIdx]}</text>`);
      }
    }

    const dowLabels = [
      { row: 1, label: "Mon" },
      { row: 3, label: "Wed" },
      { row: 5, label: "Fri" },
    ].map(({ row, label }) =>
      `<text x="6" y="${y0 + row * step + 11}" font-size="9" fill="${text}">${label}</text>`
    ).join("");

    const rects = days.map((d, idx) => {
      const wi = Math.floor(idx / 7);
      const di = idx % 7;
      const x = x0 + wi * step;
      const y = y0 + di * step;
      const lv = getHeatmapLevel(d.count, maxCount);
      return `<rect x="${x}" y="${y}" width="${cell}" height="${cell}" rx="3" ry="3" fill="${palette[lv]}" stroke="${stroke}" stroke-width="0.8">` +
        `<title>${d.date}: ${d.count} public events</title></rect>`;
    }).join("");

    const footerY = height - 6;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="GitHub public activity heatmap">` +
      `<rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="10" fill="${bg}" stroke="${border}"/>` +
      `${monthLabels.join("")}${dowLabels}${rects}` +
      `<text x="${x0}" y="${footerY}" font-size="9.5" fill="${text}">${totalEvents} public events (last ${HEATMAP_WEEKS} weeks)</text>` +
      `</svg>`;

    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  }

  function renderActivitySvg(series, isDark) {
    const width = 760;
    const height = 220;
    const padL = 42;
    const padR = 20;
    const padT = 26;
    const padB = 34;
    const plotW = width - padL - padR;
    const plotH = height - padT - padB;

    const bg = isDark ? "#0d1117" : "#ffffff";
    const border = isDark ? "#30363d" : "#e2e8f0";
    const grid = isDark ? "rgba(148,163,184,0.14)" : "rgba(100,116,139,0.14)";
    const text = isDark ? "#94a3b8" : "#64748b";
    const line = isDark ? "#818cf8" : "#4f46e5";
    const fill = isDark ? "rgba(129,140,248,0.18)" : "rgba(79,70,229,0.14)";

    const maxVal = Math.max(4, ...series.map((d) => d.count));
    const stepX = series.length > 1 ? plotW / (series.length - 1) : plotW;

    const points = series.map((d, idx) => {
      const x = padL + idx * stepX;
      const y = padT + plotH - (d.count / maxVal) * plotH;
      return { x: Number(x.toFixed(1)), y: Number(y.toFixed(1)), ...d };
    });

    const polyline = points.map((p) => `${p.x},${p.y}`).join(" ");
    const area = `${padL},${padT + plotH} ${polyline} ${padL + plotW},${padT + plotH}`;

    const gridLines = [0, 0.5, 1].map((ratio) => {
      const y = (padT + plotH - ratio * plotH).toFixed(1);
      const label = Math.round(ratio * maxVal);
      return `<line x1="${padL}" y1="${y}" x2="${padL + plotW}" y2="${y}" stroke="${grid}" stroke-dasharray="3 3"/>` +
        `<text x="${padL - 8}" y="${Number(y) + 3}" text-anchor="end" font-size="10" fill="${text}">${label}</text>`;
    }).join("");

    const labelIndices = [0, 9, 19, series.length - 1].filter((i) => i >= 0 && i < series.length);
    const xLabels = labelIndices.map((idx) => {
      const p = points[idx];
      return `<text x="${p.x}" y="${height - 10}" text-anchor="middle" font-size="10" fill="${text}">${p.date.slice(5)}</text>`;
    }).join("");

    const dots = points.map((p) =>
      `<circle cx="${p.x}" cy="${p.y}" r="${p.count > 0 ? 3 : 1.8}" fill="${line}">` +
      `<title>${p.date}: ${p.count} events</title></circle>`
    ).join("");

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="GitHub 30-day activity graph">` +
      `<rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="10" fill="${bg}" stroke="${border}"/>` +
      `<text x="${padL}" y="16" font-size="10" font-weight="600" fill="${text}">Public Activity (Last 30 Days)</text>` +
      `${gridLines}` +
      `<polygon points="${area}" fill="${fill}"/>` +
      `<polyline fill="none" stroke="${line}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" points="${polyline}"/>` +
      `${dots}${xLabels}</svg>`;

    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  }

  function applyStatsToDom(data) {
    if (!data) return;
    const reposEl = document.getElementById("gh-stat-repos");
    const starsEl = document.getElementById("gh-stat-stars");
    const aboutReposEl = document.getElementById("about-stat-repos");
    if (reposEl && Number.isFinite(data.repos)) reposEl.textContent = String(data.repos);
    if (starsEl && Number.isFinite(data.stars)) starsEl.textContent = String(data.stars);
    if (aboutReposEl && Number.isFinite(data.repos)) {
      aboutReposEl.dataset.counterTarget = String(data.repos);
      if (aboutReposEl.textContent && aboutReposEl.textContent !== "0+") {
        aboutReposEl.textContent = `${data.repos}+`;
      }
    }

    const langContainer = document.querySelector(".github-lang-chips");
    if (langContainer && Array.isArray(data.languages) && data.languages.length > 0) {
      langContainer.innerHTML = "";
      for (const lang of data.languages.slice(0, 4)) {
        const pill = document.createElement("span");
        pill.className = "github-lang-pill";

        const dot = document.createElement("span");
        dot.className = "github-lang-dot";
        dot.setAttribute("aria-hidden", "true");
        dot.style.background = LANG_COLORS[lang] || "#64748b";

        pill.appendChild(dot);
        pill.appendChild(document.createTextNode(lang));
        langContainer.appendChild(pill);
      }
    }
  }

  function setGitHubActivityImages() {
    const contribImg = document.getElementById("github-contrib-img");
    const activityImg = document.getElementById("github-activity-img");
    if (!contribImg || !activityImg) return;

    const isDark = document.documentElement.classList.contains("dark");
    const v = (window._ghSvgVersion ??= Math.floor(Date.now() / 3600000));

    const fallbackContribSvg = isDark
      ? `assets/github/github-contrib-dark.svg?v=${v}`
      : `assets/github/github-contrib-light.svg?v=${v}`;

    const fallbackActivitySvg = isDark
      ? `assets/github/github-activity-dark.svg?v=${v}`
      : `assets/github/github-activity-light.svg?v=${v}`;

    if (cachedData && Array.isArray(cachedData.heatmapDays) && cachedData.heatmapDays.length > 0) {
      contribImg.onerror = () => {
        contribImg.onerror = null;
        contribImg.src = fallbackContribSvg;
      };
      contribImg.src = renderHeatmapSvg(cachedData.heatmapDays, isDark);
    } else {
      contribImg.onerror = null;
      contribImg.src = fallbackContribSvg;
    }

    if (cachedData && Array.isArray(cachedData.dailyActivity) && cachedData.dailyActivity.length > 0) {
      activityImg.onerror = () => {
        activityImg.onerror = null;
        activityImg.src = fallbackActivitySvg;
      };
      activityImg.src = renderActivitySvg(cachedData.dailyActivity, isDark);
    } else {
      activityImg.onerror = null;
      activityImg.src = fallbackActivitySvg;
    }
  }

  window.setGitHubActivityImages = setGitHubActivityImages;

  async function fetchGitHubJson(url) {
    const res = await fetch(url, {
      headers: { Accept: "application/vnd.github+json" },
    });
    if (!res.ok) throw new Error(`GitHub API ${res.status}`);
    return res.json();
  }

  async function loadGitHubStats() {
    const localCache = readCache();
    if (localCache) {
      cachedData = localCache;
      applyStatsToDom(cachedData);
      setGitHubActivityImages();
      if (isFresh(localCache)) return;
    }

    try {
      const [user, repos, events] = await Promise.all([
        fetchGitHubJson(`https://api.github.com/users/${GITHUB_USERNAME}`),
        fetchGitHubJson(`https://api.github.com/users/${GITHUB_USERNAME}/repos?per_page=100&type=owner`),
        fetchGitHubJson(`https://api.github.com/users/${GITHUB_USERNAME}/events/public?per_page=100`),
      ]);

      const ownRepos = Array.isArray(repos) ? repos.filter((r) => r && !r.fork) : [];
      const stars = ownRepos.reduce((sum, r) => sum + (Number(r.stargazers_count) || 0), 0);

      const langCounts = Object.create(null);
      for (const r of ownRepos) {
        if (r.language) {
          langCounts[r.language] = (langCounts[r.language] || 0) + 1;
        }
      }
      const languages = Object.entries(langCounts)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 4)
        .map(([name]) => name);

      const countsByDate = aggregateEventsByDate(events);

      const freshData = {
        fetchedAt: Date.now(),
        repos: Number.isFinite(user?.public_repos) ? user.public_repos : ownRepos.length,
        stars,
        languages,
        heatmapDays: buildHeatmapDays(countsByDate),
        dailyActivity: buildActivitySeries(countsByDate),
      };

      cachedData = freshData;
      writeCache(freshData);
      applyStatsToDom(freshData);
      setGitHubActivityImages();
    } catch {
      // Keep stale cache or HTML/SVG fallbacks silently if rate-limited or offline
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => {
      setGitHubActivityImages();
      loadGitHubStats();
    });
  } else {
    setGitHubActivityImages();
    loadGitHubStats();
  }
})();
