// ============================================================
// Time Tracker — Background Service Worker
// ============================================================

const STORAGE_KEY = 'timeTrackerData';
const ALARM_NAME = 'timeTrackerSave';
const SAVE_INTERVAL_MINUTES = 0.5; // 30 seconds

let currentDomain = null;
let currentStartTime = null;
let isWindowFocused = true;

// ---- Helpers ------------------------------------------------

function getDomain(url) {
  try {
    const u = new URL(url);
    // Ignore chrome internal pages
    if (u.protocol === 'chrome:' || u.protocol === 'chrome-extension:' || u.protocol === 'about:') {
      return null;
    }
    return u.hostname;
  } catch {
    return null;
  }
}

function getTodayKey() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

async function loadData() {
  const result = await chrome.storage.local.get(STORAGE_KEY);
  return result[STORAGE_KEY] || { allTime: {}, daily: {} };
}

async function saveData(data) {
  await chrome.storage.local.set({ [STORAGE_KEY]: data });
}

// ---- Core Tracking ------------------------------------------

async function recordTime() {
  if (!currentDomain || !currentStartTime || !isWindowFocused) return;

  const now = Date.now();
  const elapsed = now - currentStartTime;
  currentStartTime = now; // reset for next interval

  if (elapsed < 500) return; // ignore tiny intervals
  if (elapsed > 30 * 60 * 1000) return; // ignore suspiciously long gaps (> 30 min)

  const data = await loadData();
  const today = getTodayKey();

  // All time
  if (!data.allTime[currentDomain]) data.allTime[currentDomain] = 0;
  data.allTime[currentDomain] += elapsed;

  // Daily
  if (!data.daily[today]) data.daily[today] = {};
  if (!data.daily[today][currentDomain]) data.daily[today][currentDomain] = 0;
  data.daily[today][currentDomain] += elapsed;

  // Prune daily data older than 30 days
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - 30);
  const cutoffKey = `${cutoff.getFullYear()}-${String(cutoff.getMonth() + 1).padStart(2, '0')}-${String(cutoff.getDate()).padStart(2, '0')}`;
  for (const key of Object.keys(data.daily)) {
    if (key < cutoffKey) delete data.daily[key];
  }

  await saveData(data);
}

async function switchTo(domain) {
  await recordTime(); // save time for the old domain
  currentDomain = domain;
  currentStartTime = domain ? Date.now() : null;
}

// ---- Event Listeners ----------------------------------------

chrome.tabs.onActivated.addListener(async (activeInfo) => {
  try {
    const tab = await chrome.tabs.get(activeInfo.tabId);
    await switchTo(getDomain(tab.url));
  } catch {
    await switchTo(null);
  }
});

chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
  if (changeInfo.url && tab.active) {
    await switchTo(getDomain(changeInfo.url));
  }
});

chrome.windows.onFocusChanged.addListener(async (windowId) => {
  if (windowId === chrome.windows.WINDOW_ID_NONE) {
    // All windows lost focus
    await recordTime();
    isWindowFocused = false;
  } else {
    isWindowFocused = true;
    try {
      const [tab] = await chrome.tabs.query({ active: true, windowId });
      if (tab) {
        currentDomain = getDomain(tab.url);
        currentStartTime = Date.now();
      }
    } catch {
      currentDomain = null;
      currentStartTime = null;
    }
  }
});

// ---- Alarm for periodic saving ------------------------------

chrome.alarms.create(ALARM_NAME, { periodInMinutes: SAVE_INTERVAL_MINUTES });

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === ALARM_NAME) {
    await recordTime();
  }
});

// ---- Message handler for popup ------------------------------

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === 'clearData') {
    currentDomain = null;
    currentStartTime = null;
    saveData({ allTime: {}, daily: {} }).then(() => {
      // Re-grab the current tab
      chrome.tabs.query({ active: true, currentWindow: true }).then(([tab]) => {
        if (tab) {
          currentDomain = getDomain(tab.url);
          currentStartTime = Date.now();
        }
        sendResponse({ success: true });
      });
    });
    return true; // async response
  }

  if (message.action === 'getCurrentDomain') {
    sendResponse({ domain: currentDomain, startTime: currentStartTime, focused: isWindowFocused });
    return false;
  }
});

// ---- Initialize on install / startup ------------------------

chrome.runtime.onInstalled.addListener(async () => {
  const data = await loadData();
  if (!data.allTime) await saveData({ allTime: {}, daily: {} });

  // Pick up current tab
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab) {
    currentDomain = getDomain(tab.url);
    currentStartTime = Date.now();
  }
});

chrome.runtime.onStartup.addListener(async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab) {
    currentDomain = getDomain(tab.url);
    currentStartTime = Date.now();
  }
});
