// ============================================================
// Time Tracker — Popup Script
// ============================================================

const STORAGE_KEY = 'timeTrackerData';
const PINNED_KEY = 'pinnedSites';

const CHART_COLORS = [
  '#06b6d4', // cyan-500
  '#3b82f6', // blue-500
  '#8b5cf6', // violet-500
  '#ec4899', // pink-500
  '#f43f5e', // rose-500
  '#f59e0b', // amber-500
  '#10b981', // emerald-500
  '#6366f1', // indigo-500
  '#14b8a6', // teal-500
  '#84cc16'  // lime-500
];

let activeTab = 'overview'; // overview | pinned | settings
let activeTimeRange = 'today'; // today | allTime
let chartSlices = [];
let pinnedSites = [];
let activePinnedSite = null; // domain currently being viewed in detail

// ---- DOM refs -----------------------------------------------

// Tabs
const navBtns = document.querySelectorAll('.nav-btn');
const tabViews = {
  overview: document.getElementById('viewOverview'),
  pinned: document.getElementById('viewPinned'),
  settings: document.getElementById('viewSettings')
};

// Overview Tab
const totalTimeEl = document.getElementById('totalTime');
const toggleBtns = document.querySelectorAll('.toggle-btn');
const toggleSlider = document.getElementById('toggleSlider');
const chartContainer = document.getElementById('chartContainer');
const timeChartCanvas = document.getElementById('timeChart');
const chartTooltip = document.getElementById('chartTooltip');
const siteList = document.getElementById('siteList');
const emptyStateOverview = document.getElementById('emptyStateOverview');

// Pinned Tab
const pinnedList = document.getElementById('pinnedList');
const emptyStatePinned = document.getElementById('emptyStatePinned');

// Settings Tab
const clearBtn = document.getElementById('clearBtn');
const confirmModal = document.getElementById('confirmModal');
const cancelClear = document.getElementById('cancelClear');
const confirmClear = document.getElementById('confirmClear');

// Detail Overlay
const siteDetailOverlay = document.getElementById('siteDetailOverlay');
const detailBackBtn = document.getElementById('detailBackBtn');
const detailFavicon = document.getElementById('detailFavicon');
const detailDomain = document.getElementById('detailDomain');
const detailPinBtn = document.getElementById('detailPinBtn');
const lineChartCanvas = document.getElementById('lineChart');
const lineChartTooltip = document.getElementById('lineChartTooltip');
const detailStats = document.getElementById('detailStats');

// ---- Helpers ------------------------------------------------

function formatTime(ms) {
  const totalSeconds = Math.floor(ms / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (hours > 0) return `${hours}h ${minutes}m`;
  if (minutes > 0) return `${minutes}m ${seconds}s`;
  return `${seconds}s`;
}

function formatTotalTime(ms) {
  const totalSeconds = Math.floor(ms / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  return `${hours}h ${minutes}m`;
}

function getTodayKey() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function getFaviconUrl(domain) {
  return `https://www.google.com/s2/favicons?domain=${domain}&sz=32`;
}

function formatShortDate(dateStr) {
  const [, m, d] = dateStr.split('-');
  const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  return `${months[parseInt(m) - 1]} ${parseInt(d)}`;
}

function getLast30Days() {
  const days = [];
  for (let i = 29; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    days.push(key);
  }
  return days;
}

// ---- Storage & Pinned Logic ---------------------------------

async function loadPinnedSites() {
  const result = await chrome.storage.local.get(PINNED_KEY);
  pinnedSites = result[PINNED_KEY] || [];
}

async function savePinnedSites() {
  await chrome.storage.local.set({ [PINNED_KEY]: pinnedSites });
}

async function togglePin(domain) {
  const idx = pinnedSites.indexOf(domain);
  if (idx === -1) {
    pinnedSites.push(domain);
  } else {
    pinnedSites.splice(idx, 1);
  }
  await savePinnedSites();
  updateDetailPinButton(); // update detail view if open
  await render(); // re-render to update lists
}

// ---- Detail Overlay Navigation ------------------------------

function closeDetailOverlay() {
  activePinnedSite = null;
  siteDetailOverlay.classList.remove('active');
}

function openDetailOverlay(domain) {
  activePinnedSite = domain;
  siteDetailOverlay.classList.add('active');

  // Update header
  detailDomain.textContent = domain;
  detailFavicon.innerHTML = `
    <img src="${getFaviconUrl(domain)}" alt="" onerror="this.style.display='none'; this.nextElementSibling.style.display='block';">
    <span class="fallback" style="display:none; color: var(--accent-1);">${domain.charAt(0).toUpperCase()}</span>
  `;

  updateDetailPinButton();
  renderDetailView(domain);
}

function updateDetailPinButton() {
  if (!activePinnedSite) return;
  const isPinned = pinnedSites.includes(activePinnedSite);
  detailPinBtn.classList.toggle('pinned', isPinned);
  detailPinBtn.innerHTML = `
    <svg viewBox="0 0 24 24" fill="${isPinned ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2">
      <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26" />
    </svg>
  `;
}

// ---- Detail View Rendering ----------------------------------

async function renderDetailView(domain) {
  const result = await chrome.storage.local.get(STORAGE_KEY);
  const data = result[STORAGE_KEY] || { allTime: {}, daily: {} };
  const days = getLast30Days();

  // Build data points
  const dataPoints = days.map(day => {
    const dayData = data.daily[day] || {};
    return { date: day, time: dayData[domain] || 0 };
  });

  // Add in-progress time for today
  try {
    const current = await new Promise((resolve) => {
      chrome.runtime.sendMessage({ action: 'getCurrentDomain' }, resolve);
    });
    if (current && current.domain === domain && current.startTime && current.focused) {
      const elapsed = Date.now() - current.startTime;
      if (elapsed > 0 && elapsed < 30 * 60 * 1000) {
        dataPoints[dataPoints.length - 1].time += elapsed;
      }
    }
  } catch { /* skip */ }

  drawLineChart(dataPoints);
  renderStats(dataPoints);
}

// ---- Line Chart Drawing -------------------------------------

let lineChartPoints = []; // for hover detection

function drawLineChart(dataPoints) {
  const canvas = lineChartCanvas;
  const dpr = window.devicePixelRatio || 1;
  const cssW = canvas.parentElement.clientWidth - 24; // account for padding
  const cssH = 200;

  canvas.width = cssW * dpr;
  canvas.height = cssH * dpr;
  canvas.style.width = cssW + 'px';
  canvas.style.height = cssH + 'px';

  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, cssW, cssH);

  const padding = { top: 20, right: 12, bottom: 32, left: 44 };
  const w = cssW - padding.left - padding.right;
  const h = cssH - padding.top - padding.bottom;

  const maxTime = Math.max(...dataPoints.map(d => d.time), 1);
  const niceMax = getNiceMax(maxTime);
  const yTicks = 4;

  // Grid lines and Y labels
  ctx.font = '10px Inter, sans-serif';
  ctx.textAlign = 'right';
  for (let i = 0; i <= yTicks; i++) {
    const val = (niceMax / yTicks) * i;
    const y = padding.top + h - (val / niceMax) * h;

    // Grid line
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padding.left, y);
    ctx.lineTo(cssW - padding.right, y);
    ctx.stroke();

    // Label
    ctx.fillStyle = '#52525b';
    ctx.fillText(formatTimeShort(val), padding.left - 6, y + 3);
  }

  // X labels (show every 5th day)
  ctx.textAlign = 'center';
  ctx.fillStyle = '#52525b';
  const numPoints = dataPoints.length;

  dataPoints.forEach((dp, i) => {
    if (i % 5 === 0 || i === numPoints - 1) {
      const x = padding.left + (i / (numPoints - 1)) * w;
      ctx.fillText(formatShortDate(dp.date), x, cssH - 6);
    }
  });

  // Build point coordinates
  lineChartPoints = dataPoints.map((dp, i) => ({
    x: padding.left + (i / (numPoints - 1)) * w,
    y: padding.top + h - (dp.time / niceMax) * h,
    date: dp.date,
    time: dp.time
  }));

  if (numPoints < 2) return;

  // Gradient fill under curve
  const gradient = ctx.createLinearGradient(0, padding.top, 0, padding.top + h);
  gradient.addColorStop(0, 'rgba(6, 182, 212, 0.25)');
  gradient.addColorStop(1, 'rgba(6, 182, 212, 0.02)');

  // Draw filled area
  ctx.beginPath();
  ctx.moveTo(lineChartPoints[0].x, padding.top + h); // bottom-left
  drawSmoothCurve(ctx, lineChartPoints);
  ctx.lineTo(lineChartPoints[lineChartPoints.length - 1].x, padding.top + h); // bottom-right
  ctx.closePath();
  ctx.fillStyle = gradient;
  ctx.fill();

  // Draw line
  ctx.beginPath();
  drawSmoothCurve(ctx, lineChartPoints);
  ctx.strokeStyle = '#06b6d4';
  ctx.lineWidth = 2.5;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.stroke();

  // Draw dots on non-zero data points
  lineChartPoints.forEach(pt => {
    if (pt.time > 0) {
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 3, 0, Math.PI * 2);
      ctx.fillStyle = '#06b6d4';
      ctx.fill();
      ctx.strokeStyle = '#09090b';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  });
}

function drawSmoothCurve(ctx, points) {
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 0; i < points.length - 1; i++) {
    const cp = (points[i + 1].x - points[i].x) / 3;
    ctx.bezierCurveTo(
      points[i].x + cp, points[i].y,
      points[i + 1].x - cp, points[i + 1].y,
      points[i + 1].x, points[i + 1].y
    );
  }
}

function getNiceMax(val) {
  if (val <= 0) return 60000;
  const ms = val;
  if (ms < 60000) return Math.ceil(ms / 10000) * 10000;
  if (ms < 3600000) return Math.ceil(ms / 300000) * 300000;
  return Math.ceil(ms / 1800000) * 1800000;
}

function formatTimeShort(ms) {
  const totalSeconds = Math.floor(ms / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  if (hours > 0) return `${hours}h`;
  return `${minutes}m`;
}

// ---- Stats --------------------------------------------------

function renderStats(dataPoints) {
  const total = dataPoints.reduce((sum, d) => sum + d.time, 0);
  const daysWithData = dataPoints.filter(d => d.time > 0).length;
  const avg = daysWithData > 0 ? total / daysWithData : 0;
  const peak = Math.max(...dataPoints.map(d => d.time));

  detailStats.innerHTML = `
    <div class="stat-card">
      <div class="stat-value">${formatTime(total)}</div>
      <div class="stat-label">Total (30d)</div>
    </div>
    <div class="stat-card">
      <div class="stat-value">${avg > 0 ? formatTime(avg) : '—'}</div>
      <div class="stat-label">Daily Avg</div>
    </div>
    <div class="stat-card">
      <div class="stat-value">${peak > 0 ? formatTime(peak) : '—'}</div>
      <div class="stat-label">Peak Day</div>
    </div>
  `;
}


// ---- Component Generators -----------------------------------

function createSiteItem(domain, time, isPinned, color, barWidth, index) {
  const item = document.createElement('div');
  item.className = 'site-item';
  // Stagger animation if it's the first render
  if (firstRender) {
    item.style.animationDelay = `${index * 0.04}s`;
  } else {
    // Disable animation class entirely for live updates
    item.style.animation = 'none';
    item.style.opacity = '1';
  }

  // Rank block or empty block depending on context
  let prefix = '';
  if (index !== null) {
      prefix = `<span class="site-rank">${index + 1}</span>`;
  }

  item.innerHTML = `
    ${prefix}
    <div class="site-favicon">
      <img src="${getFaviconUrl(domain)}" alt="" onerror="this.style.display='none'; this.nextElementSibling.style.display='block';">
      <span class="fallback" style="display:none; color: ${color}">${domain.charAt(0).toUpperCase()}</span>
    </div>
    <div class="site-info">
      <div class="site-name" title="${domain}">${domain}</div>
      <div class="site-bar-container">
        <div class="site-bar" style="width: ${barWidth}%; background-color: ${color}"></div>
      </div>
    </div>
    <span class="site-time">${formatTime(time)}</span>
    <button class="pin-btn ${isPinned ? 'pinned' : ''}" data-domain="${domain}" title="${isPinned ? 'Unpin site' : 'Pin site'}">
      <svg viewBox="0 0 24 24" fill="${isPinned ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2">
        <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26" />
      </svg>
    </button>
  `;

  // Item click -> open detail
  item.addEventListener('click', () => openDetailOverlay(domain));

  // Pin click -> toggle pin
  const pinBtn = item.querySelector('.pin-btn');
  pinBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    togglePin(domain);
  });

  return item;
}

// ---- Main Rendering -----------------------------------------

let firstRender = true;

async function render() {
  const result = await chrome.storage.local.get(STORAGE_KEY);
  const data = result[STORAGE_KEY] || { allTime: {}, daily: {} };

  // Common: Calculate current domain active time to add to totals
  let currentActiveDomain = null;
  let currentElapsed = 0;
  try {
    const current = await new Promise((resolve) => {
      chrome.runtime.sendMessage({ action: 'getCurrentDomain' }, resolve);
    });
    if (current && current.domain && current.startTime && current.focused) {
      const elapsed = Date.now() - current.startTime;
      if (elapsed > 0 && elapsed < 30 * 60 * 1000) {
        currentActiveDomain = current.domain;
        currentElapsed = elapsed;
      }
    }
  } catch { /* skip */ }

  if (activeTab === 'overview') {
    renderOverview(data, currentActiveDomain, currentElapsed);
  } else if (activeTab === 'pinned') {
    renderPinned(data, currentActiveDomain, currentElapsed);
  }

  // Update Detail View if it's currently open
  if (activePinnedSite) {
    renderDetailView(activePinnedSite);
  }
}

function renderOverview(data, currentDomain, currentElapsed) {
  let sites;
  if (activeTimeRange === 'today') {
    const today = getTodayKey();
    sites = data.daily[today] || {};
  } else {
    sites = data.allTime || {};
  }

  if (currentDomain) {
    sites = { ...sites };
    sites[currentDomain] = (sites[currentDomain] || 0) + currentElapsed;
  }

  const sorted = Object.entries(sites)
    .map(([domain, time]) => ({ domain, time }))
    .sort((a, b) => b.time - a.time);

  const total = sorted.reduce((sum, s) => sum + s.time, 0);
  totalTimeEl.textContent = formatTotalTime(total);

  // Default to empty state
  siteList.innerHTML = '';
  
  if (sorted.length === 0) {
    siteList.appendChild(emptyStateOverview);
    emptyStateOverview.classList.remove('hidden');
    chartContainer.classList.add('hidden');
    return;
  }

  emptyStateOverview.classList.add('hidden');
  chartContainer.classList.remove('hidden');

  const maxTime = sorted[0].time;

  // Draw doughnut chart
  const ctx = timeChartCanvas.getContext('2d');
  const dpr = window.devicePixelRatio || 1;
  timeChartCanvas.width = 200 * dpr;
  timeChartCanvas.height = 200 * dpr;
  timeChartCanvas.style.width = '200px';
  timeChartCanvas.style.height = '200px';
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, 200, 200);

  const centerX = 100, centerY = 100, radius = 90;
  let currentAngle = -0.5 * Math.PI;
  chartSlices = [];

  if (total > 0) {
    sorted.forEach(({ domain, time }, index) => {
      const color = CHART_COLORS[index % CHART_COLORS.length];
      const sliceAngle = (time / total) * 2 * Math.PI;

      ctx.beginPath();
      ctx.moveTo(centerX, centerY);
      ctx.arc(centerX, centerY, radius, currentAngle, currentAngle + sliceAngle);
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();

      ctx.strokeStyle = getComputedStyle(document.body).getPropertyValue('--bg-primary').trim();
      ctx.lineWidth = 2;
      ctx.stroke();

      chartSlices.push({ domain, time, startAngle: currentAngle, endAngle: currentAngle + sliceAngle, color });
      currentAngle += sliceAngle;
    });

    // Donut hole
    ctx.beginPath();
    ctx.arc(centerX, centerY, radius * 0.65, 0, 2 * Math.PI);
    ctx.fillStyle = getComputedStyle(document.body).getPropertyValue('--bg-primary').trim();
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  sorted.forEach(({ domain, time }, index) => {
    const color = CHART_COLORS[index % CHART_COLORS.length];
    const barWidth = Math.max((time / maxTime) * 100, 1);
    const isPinned = pinnedSites.includes(domain);
    const item = createSiteItem(domain, time, isPinned, color, barWidth, index);
    siteList.appendChild(item);
  });
}

function renderPinned(data, currentDomain, currentElapsed) {
  pinnedList.innerHTML = '';

  if (pinnedSites.length === 0) {
    pinnedList.appendChild(emptyStatePinned);
    emptyStatePinned.classList.remove('hidden');
    return;
  }

  emptyStatePinned.classList.add('hidden');

  // For pinned sites, we show their total time so far (allTime style)
  // or maybe today's time? Let's show today's time for consistency with "Tracking"
  const today = getTodayKey();
  const sites = data.daily[today] || {};
  
  if (currentDomain) {
    sites[currentDomain] = (sites[currentDomain] || 0) + currentElapsed;
  }

  const pinnedData = pinnedSites.map(domain => {
    return { domain, time: sites[domain] || 0 };
  }).sort((a, b) => b.time - a.time);

  const maxTime = Math.max(...pinnedData.map(d => d.time), 1);

  pinnedData.forEach(({ domain, time }, index) => {
    // Generate a consistent color based on domain string to avoid flickering colors
    let hash = 0;
    for (let i = 0; i < domain.length; i++) hash = domain.charCodeAt(i) + ((hash << 5) - hash);
    const color = CHART_COLORS[Math.abs(hash) % CHART_COLORS.length];
    
    const barWidth = Math.max((time / maxTime) * 100, 1);
    const item = createSiteItem(domain, time, true, color, barWidth, null); // null index removes rank number
    pinnedList.appendChild(item);
  });
}


// ---- Event Listeners ----------------------------------------

// Bottom Nav Logic
navBtns.forEach(btn => {
  btn.addEventListener('click', () => {
    const target = btn.dataset.tab;
    if (activeTab === target) return;

    // Update buttons
    navBtns.forEach(b => b.classList.remove('active'));
    btn.classList.add('active');

    // Hide all views, unhide target
    Object.values(tabViews).forEach(view => view.classList.remove('active'));
    tabViews[target].classList.add('active');

    activeTab = target;
    render(); // force re-render for new tab
  });
});

// Overview Time Toggle Logic
toggleBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    const view = btn.dataset.view;
    if (view === activeTimeRange) return;

    activeTimeRange = view;

    toggleBtns.forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');

    if (view === 'allTime') {
      toggleSlider.classList.add('right');
    } else {
      toggleSlider.classList.remove('right');
    }

    render();
  });
});

// Doughnut Chart Hover
timeChartCanvas.addEventListener('mousemove', (e) => {
  const rect = timeChartCanvas.getBoundingClientRect();
  const x = e.clientX - rect.left - 100;
  const y = e.clientY - rect.top - 100;

  const distance = Math.sqrt(x * x + y * y);

  if (distance < 58.5 || distance > 90) {
    chartTooltip.classList.add('hidden');
    return;
  }

  let mouseAngle = Math.atan2(y, x);
  if (mouseAngle < -0.5 * Math.PI) mouseAngle += 2 * Math.PI;

  const foundSlice = chartSlices.find(s => mouseAngle >= s.startAngle && mouseAngle < s.endAngle);

  if (foundSlice) {
    const containerRect = chartContainer.getBoundingClientRect();
    chartTooltip.textContent = `${foundSlice.domain}: ${formatTime(foundSlice.time)}`;
    chartTooltip.style.left = `${e.clientX - containerRect.left + 15}px`;
    chartTooltip.style.top = `${e.clientY - containerRect.top}px`;
    chartTooltip.style.borderLeft = `3px solid ${foundSlice.color}`;
    chartTooltip.classList.remove('hidden');
  } else {
    chartTooltip.classList.add('hidden');
  }
});

timeChartCanvas.addEventListener('mouseleave', () => {
  chartTooltip.classList.add('hidden');
});

// Line Chart Tooltip Hover
lineChartCanvas.addEventListener('mousemove', (e) => {
  if (lineChartPoints.length === 0) return;

  const rect = lineChartCanvas.getBoundingClientRect();
  const mx = e.clientX - rect.left;

  let nearest = null;
  let minDist = Infinity;
  lineChartPoints.forEach(pt => {
    const dist = Math.abs(pt.x - mx);
    if (dist < minDist) {
      minDist = dist;
      nearest = pt;
    }
  });

  if (nearest && minDist < 20) {
    const containerRect = lineChartCanvas.parentElement.getBoundingClientRect();
    const tooltipX = e.clientX - containerRect.left;
    const tooltipY = nearest.y;

    lineChartTooltip.innerHTML = `
      <div class="tooltip-date">${formatShortDate(nearest.date)}</div>
      <div class="tooltip-value">${nearest.time > 0 ? formatTime(nearest.time) : 'No data'}</div>
    `;
    lineChartTooltip.classList.remove('hidden');

    const ttW = lineChartTooltip.offsetWidth;
    let left = tooltipX - ttW / 2;
    if (left < 4) left = 4;
    if (left + ttW > containerRect.width - 4) left = containerRect.width - ttW - 4;

    lineChartTooltip.style.left = left + 'px';
    lineChartTooltip.style.top = (tooltipY - 44) + 'px';
  } else {
    lineChartTooltip.classList.add('hidden');
  }
});

lineChartCanvas.addEventListener('mouseleave', () => {
  lineChartTooltip.classList.add('hidden');
});

// Header Pin from Detail logic
detailPinBtn.addEventListener('click', () => {
  if (activePinnedSite) togglePin(activePinnedSite);
});

// Overlay Back logic
detailBackBtn.addEventListener('click', closeDetailOverlay);

// Clear data
clearBtn.addEventListener('click', () => {
  confirmModal.classList.add('active');
});

cancelClear.addEventListener('click', () => {
  confirmModal.classList.remove('active');
});

confirmClear.addEventListener('click', async () => {
  confirmModal.classList.remove('active');
  await chrome.runtime.sendMessage({ action: 'clearData' });
  render();
});

// Close modal on overlay click
confirmModal.addEventListener('click', (e) => {
  if (e.target === confirmModal) {
    confirmModal.classList.remove('active');
  }
});


// ---- Init ---------------------------------------------------

async function tick() {
  await render();
  firstRender = false;
}

async function init() {
  await loadPinnedSites();
  tick();
  setInterval(tick, 1000);
}

init();
