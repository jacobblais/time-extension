# Time Tracker Extension

A modern, sleek Chrome browser extension that helps you track your browsing habits and manage your time effectively. Time Tracker monitors the time you spend on each website and presents the data in an intuitive, beautifully designed dashboard.

## Features

- **Accurate Time Tracking:** Runs a background service worker to continuously monitor active tabs and measure the time spent on each website accurately.
- **Modern Dashboard:** A popup interface featuring a responsive and engaging design.
- **Dynamic Doughnut Chart:** Visualize your time distribution with an interactive doughnut chart that updates in real-time as you browse.
- **Dual Views:** Easily switch between **"Today"** and **"All Time"** statistics to analyze your daily habits or long-term trends.
- **Data Management:** Includes functionality to clear your browsing data entirely if you want a fresh start, complete with a confirmation modal to prevent accidental data loss.

## Tech Stack

- **Core:** HTML, Javascript
- **Styling (CSS):** Vanilla CSS with modern flexbox/grid layouts and clean typography (Inter font).
- **Chrome APIs:** `chrome.tabs`, `chrome.storage`, `chrome.alarms` via Manifest V3 background service worker.

## Installation

To install the extension locally in your Chrome browser:

1. Clone or download this repository to your local machine.
2. Open Google Chrome and navigate to `chrome://extensions/`.
3. Enable **Developer mode** using the toggle switch in the top right corner.
4. Click the **Load unpacked** button.
5. Select the `time-extension` directory where you saved the files.
6. The extension will now appear in your extensions list. Pin it to your toolbar for quick access!

## Usage

1. **Browse Normally:** Once installed, just browse the web! The extension runs quietly in the background.
2. **View Stats:** Click the Time Tracker icon in your Chrome toolbar to open the dashboard.
3. **Toggle Views:** Click "Today" or "All Time" to change what data you are viewing.
4. **Clear Data:** Click the trash can icon in the top right of the popup to clear all tracked time.

## Permissions Required
- `tabs`: Required to detect which website you are currently viewing and whether the tab is active.
- `storage`: Required to save your browsing time data locally on your device.
- `alarms`: Used in the background script to periodically flush data or perform tracking checks.
