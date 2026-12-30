// PR Manager - Main JavaScript File
// Handles GitHub/GitLab API calls, CSV management, and UI updates

// ==========================================
// Configuration & State
// ==========================================

const API_BASE = {
  github: 'https://api.github.com',
  gitlab: 'https://gitlab.com/api/v4'
};

// Valid invite codes. Add or remove codes here to control access.
// Kept in the client on purpose: the site has no backend.
const INVITE_CODES = [
  'OSS-INVITE-001',
  'OSS-INVITE-002',
  'OSS-INVITE-003'
];

const state = {
  isAdmin: false,
  contributors: [],
  currentInviteCode: null,
  apiTokens: {
    github: null,
    gitlab: null
  }
};

// ==========================================
// DOM Elements
// ==========================================

const elements = {
  inviteForm: null,
  onboardingSection: null,
  dashboardSection: null,
  contributorsSection: null,
  emptyState: null,
  refreshBtn: null,
  toast: null,
  adminModal: null,
  adminForm: null,
  themeToggle: null,
  moonIcon: null,
  sunIcon: null
};

// ==========================================
// Initialize the Application
// ==========================================

async function init() {
  // Initialize element references first — listeners need them
  elements.inviteForm = document.getElementById('inviteForm');
  elements.onboardingSection = document.getElementById('onboardingSection');
  elements.dashboardSection = document.getElementById('dashboardSection');
  elements.contributorsSection = document.getElementById('contributorsSection');
  elements.emptyState = document.getElementById('emptyState');
  elements.loadingState = document.getElementById('loadingState');
  elements.refreshBtn = document.getElementById('refreshBtn');
  elements.addContributorBtn = document.getElementById('addContributorBtn');
  elements.toast = document.getElementById('toast');
  elements.adminModal = document.getElementById('adminModal');
  elements.adminForm = document.getElementById('adminForm');
  elements.themeToggle = document.querySelector('.theme-toggle');
  elements.moonIcon = document.getElementById('moon-icon');
  elements.sunIcon = document.getElementById('sun-icon');

  // Restore theme preference before anything paints
  applyStoredTheme();

  // Load contributors from CSV/localStorage
  await loadContributorsFromCSV();

  // Set up event listeners
  setupEventListeners();

  // Decide which section to show
  if (state.contributors.length > 0) {
    showSection('dashboard');
    renderContributors();
  } else {
    showSection('onboarding');
  }

  // Admin status check last so elements exist
  checkAdminStatus();
}

// ==========================================
// Setup Event Listeners
// ==========================================

function setupEventListeners() {
  // Invite form submission
  elements.inviteForm.addEventListener('submit', handleInviteSubmit);

  // Refresh button
  elements.refreshBtn.addEventListener('click', handleRefreshClick);

  // Theme toggle
  elements.themeToggle.addEventListener('click', toggleTheme);

  // Admin form
  elements.adminForm.addEventListener('submit', handleAdminFormSubmit);

  // Open admin modal from the dashboard
  if (elements.addContributorBtn) {
    elements.addContributorBtn.addEventListener('click', openAdminModal);
  }

  // Close admin modal on outside click
  elements.adminModal.addEventListener('click', (e) => {
    if (e.target === elements.adminModal) {
      closeAdminModal();
    }
  });
}

// ==========================================
// Sections
// ==========================================

function showSection(name) {
  const isOnboarding = name === 'onboarding';
  elements.onboardingSection.style.display = isOnboarding ? 'block' : 'none';
  elements.dashboardSection.classList.toggle('active', !isOnboarding);
  elements.dashboardSection.style.display = isOnboarding ? 'none' : 'block';
}

// ==========================================
// Admin Modal
// ==========================================

function openAdminModal() {
  elements.adminModal.classList.add('active');
  elements.adminModal.style.display = 'block';
}

function closeAdminModal() {
  elements.adminModal.classList.remove('active');
  elements.adminModal.style.display = 'none';
}

// ==========================================
// Check Admin Status
// ==========================================

function checkAdminStatus() {
  const urlParams = new URLSearchParams(window.location.search);
  const isAdminFromQuery = urlParams.get('admin') === 'true';

  if (isAdminFromQuery) {
    state.isAdmin = true;
    openAdminModal();
  }
}

// ==========================================
// Toggle Theme
// ==========================================

function toggleTheme() {
  const html = document.documentElement;
  const currentTheme = html.getAttribute('data-theme');
  const newTheme = currentTheme === 'dark' ? 'light' : 'dark';

  applyTheme(newTheme);
  localStorage.setItem('pr_theme', newTheme);
}

function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);

  if (elements.moonIcon && elements.sunIcon) {
    elements.moonIcon.style.display = theme === 'dark' ? 'none' : 'block';
    elements.sunIcon.style.display = theme === 'dark' ? 'block' : 'none';
  }
}

// Respect an explicit saved choice, otherwise follow the OS preference.
function applyStoredTheme() {
  const saved = localStorage.getItem('pr_theme');
  if (saved === 'dark' || saved === 'light') {
    applyTheme(saved);
    return;
  }

  const prefersDark = window.matchMedia &&
    window.matchMedia('(prefers-color-scheme: dark)').matches;
  applyTheme(prefersDark ? 'dark' : 'light');
}

// ==========================================
// Handle Refresh Button Click
// ==========================================

async function handleRefreshClick() {
  // Check if we have contributors to refresh
  if (state.contributors.length === 0) {
    showToast('No contributors to refresh. Please add a user first.', 'info');
    return;
  }

  if (elements.refreshBtn.disabled) return;

  // Show loading state
  elements.refreshBtn.disabled = true;
  elements.refreshBtn.classList.add('loading');
  const label = elements.refreshBtn.querySelector('.text');
  const originalLabel = label ? label.textContent : 'Refresh Data';
  if (label) label.textContent = 'Refreshing...';

  const githubPat = state.apiTokens.github || null;
  const gitlabPat = state.apiTokens.gitlab || null;
  let hasErrors = false;

  // Refresh every contributor; each one fetches its own sources in parallel
  for (const contributor of state.contributors) {
    try {
      const githubData = contributor.githubUsername
        ? await fetchGitHubData(contributor.githubUsername, githubPat)
        : { prCount: 0, issueCount: 0, reviewCount: 0 };

      const { usernames: gitlabUsernames } = parseGitLabData(contributor.gitlabUsername || '');
      let gitlabPr = 0;
      let gitlabIssue = 0;
      let gitlabReview = 0;

      if (gitlabUsernames.length > 0) {
        const results = await Promise.all(
          gitlabUsernames.map(u => fetchGitLabData(u, gitlabPat))
        );
        results.forEach(r => {
          gitlabPr += r.prCount || 0;
          gitlabIssue += r.issueCount || 0;
          gitlabReview += r.reviewCount || 0;
        });
      }

      contributor.prCount = githubData.prCount + gitlabPr;
      contributor.issueCount = githubData.issueCount + gitlabIssue;
      contributor.reviewCount = githubData.reviewCount + gitlabReview;
      contributor.lastUpdated = new Date().toISOString();
    } catch (error) {
      console.error(`Error refreshing ${contributor.githubUsername}:`, error);
      hasErrors = true;
    }
  }

  await saveContributorsToCSV(githubPat);
  renderContributors();

  elements.refreshBtn.disabled = false;
  elements.refreshBtn.classList.remove('loading');
  if (label) label.textContent = originalLabel;

  showToast(
    hasErrors ? 'Refresh complete with some errors' : 'Data refreshed successfully!',
    hasErrors ? 'error' : 'success'
  );
}

// ==========================================
// Handle Invite Form Submission
// ==========================================

async function handleInviteSubmit(e) {
  e.preventDefault();

  const inviteCode = document.getElementById('inviteCode').value.trim();
  const githubUsername = document.getElementById('githubUsername').value.trim();
  const gitlabUsernamesInput = document.getElementById('gitlabUsernames').value.trim();

  // Validate invite code against the known list
  if (!isValidInviteCode(inviteCode)) {
    showToast('That invite code is not valid. Check the code and try again.', 'error');
    return;
  }

  if (!githubUsername) {
    showToast('Please enter your GitHub username', 'error');
    return;
  }

  // Optional tokens — held in memory only, never persisted
  const githubTokenInput = document.getElementById('githubToken');
  const gitlabTokenInput = document.getElementById('gitlabToken');
  state.apiTokens.github = githubTokenInput && githubTokenInput.value.trim() || null;
  state.apiTokens.gitlab = gitlabTokenInput && gitlabTokenInput.value.trim() || null;

  state.currentInviteCode = inviteCode;

  // Show loading state
  showSection('dashboard');
  showLoadingState();

  // Process the user data
  await processUserData(inviteCode, githubUsername, gitlabUsernamesInput);
}

function isValidInviteCode(code) {
  if (!code) return false;
  return INVITE_CODES.some(c => c.toLowerCase() === code.toLowerCase());
}

function showLoadingState() {
  const table = elements.contributorsSection.querySelector('table');
  if (table) table.style.display = 'none';
  if (elements.emptyState) elements.emptyState.style.display = 'none';
  if (elements.loadingState) elements.loadingState.style.display = 'block';
}

function hideLoadingState() {
  if (elements.loadingState) elements.loadingState.style.display = 'none';
}

// ==========================================
// Process User Data
// ==========================================

async function processUserData(inviteCode, githubUsername, gitlabUsernamesInput) {
  try {
    // Parse GitHub username from URL if needed
    const githubUser = parseGitHubUsername(githubUsername);
    if (!githubUser) {
      throw new Error('That GitHub username or profile URL does not look valid');
    }

    // Parse GitLab data supporting single or multiple organizations
    const gitlabParsed = parseGitLabData(gitlabUsernamesInput);
    const gitlabUsernames = gitlabParsed.usernames;
    const gitlabProfiles = gitlabParsed.profiles;

    const githubPat = state.apiTokens.github || null;
    const gitlabPat = state.apiTokens.gitlab || null;

    // Fetch GitHub data
    const githubData = await fetchGitHubData(githubUser, githubPat);

    // Fetch GitLab data for each organization and aggregate
    const gitlabCounts = { prCount: 0, issueCount: 0, reviewCount: 0 };
    let gitlabNotice = null;

    if (gitlabUsernames.length > 0) {
      const results = await Promise.all(
        gitlabUsernames.map(username => fetchGitLabData(username, gitlabPat))
      );

      results.forEach(result => {
        gitlabCounts.prCount += result.prCount || 0;
        gitlabCounts.issueCount += result.issueCount || 0;
        gitlabCounts.reviewCount += result.reviewCount || 0;
        if (result.noToken) gitlabNotice = result.notice;
      });
    }

    const gitlabUser = gitlabUsernames.length > 0 ? gitlabUsernames[0] : null;
    const gitlabProfile = gitlabUsernames.length > 0
      ? (gitlabProfiles[0] || `https://gitlab.com/${gitlabUsernames[0]}`)
      : null;

    // Create or update contributor (replace any existing row for the same GitHub user)
    const contributor = {
      id: Date.now(),
      inviteCode,
      githubUsername: githubUser,
      githubProfile: `https://github.com/${githubUser}`,
      gitlabUsername: gitlabUsernames.length > 1
        ? formatGitLabForCSV(gitlabUsernames, gitlabProfiles)
        : (gitlabUser || ''),
      gitlabProfile,
      prCount: (githubData.prCount || 0) + gitlabCounts.prCount,
      issueCount: (githubData.issueCount || 0) + gitlabCounts.issueCount,
      reviewCount: (githubData.reviewCount || 0) + gitlabCounts.reviewCount,
      lastUpdated: new Date().toISOString()
    };

    const existingIndex = state.contributors.findIndex(
      c => (c.githubUsername || '').toLowerCase() === githubUser.toLowerCase()
    );
    if (existingIndex >= 0) {
      contributor.id = state.contributors[existingIndex].id;
      state.contributors[existingIndex] = contributor;
    } else {
      state.contributors.push(contributor);
    }

    // Save to CSV (GitHub or localStorage)
    await saveContributorsToCSV(githubPat);

    // Render contributors
    renderContributors();

    // Show success toast
    if (gitlabNotice) {
      showToast(`Contributions fetched. ${gitlabNotice}`, 'info');
    } else {
      showToast('Your contributions have been fetched successfully!', 'success');
    }

  } catch (error) {
    console.error('Error processing user data:', error);
    showToast(error.message || 'An error occurred while fetching your contributions', 'error');

    // Recover back to onboarding so the user can fix their input
    hideLoadingState();
    state.contributors.length > 0 ? renderContributors() : showSection('onboarding');
  }
}

// ==========================================
// Show Toast
// ==========================================

let toastTimer = null;

function showToast(message, type) {
  if (!elements.toast) return;

  elements.toast.textContent = message;
  elements.toast.className = 'toast show' + (type ? ` ${type}` : '');
  if (type === 'info') {
    elements.toast.classList.add('success');
  }

  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    elements.toast.className = 'toast';
  }, 4500);
}

// ==========================================
// Username parsing
// ==========================================

// Accepts "name", "https://github.com/name", "@name", or "github.com/name"
function parseGitHubUsername(input) {
  if (!input) return '';
  let value = input.trim();
  if (value.startsWith('@')) value = value.slice(1);

  const urlMatch = value.match(/https?:\/\/(?:www\.)?github\.com\/([^/?#\s]+)/i)
    || value.match(/^(?:www\.)?github\.com\/([^/?#\s]+)/i);

  if (urlMatch) value = urlMatch[1];
  return value.replace(/[^A-Za-z0-9-]/g, '');
}

// Accepts "name", "https://gitlab.com/name", or comma-separated lists of either
function parseGitLabUsername(input) {
  if (!input) return '';
  let value = input.trim();
  if (value.startsWith('@')) value = value.slice(1);

  const urlMatch = value.match(/https?:\/\/(?:www\.)?gitlab\.com\/([^/?#\s]+)/i)
    || value.match(/^(?:www\.)?gitlab\.com\/([^/?#\s]+)/i);

  if (urlMatch) value = urlMatch[1];
  return value.replace(/[^A-Za-z0-9_.-]/g, '');
}

// ==========================================
// Render Contributors Table
// ==========================================

function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatLastUpdated(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';

  const diffMinutes = Math.floor((Date.now() - date.getTime()) / 60000);
  if (diffMinutes < 1) return 'Just now';
  if (diffMinutes < 60) return `${diffMinutes}m ago`;
  if (diffMinutes < 60 * 24) return `${Math.floor(diffMinutes / 60)}h ago`;
  return date.toLocaleDateString();
}

function renderContributors() {
  const table = elements.contributorsSection.querySelector('table');
  const tbody = table ? table.querySelector('tbody') : null;
  if (!tbody) return;

  hideLoadingState();

  if (state.contributors.length === 0) {
    if (table) table.style.display = 'none';
    if (elements.emptyState) elements.emptyState.style.display = 'block';
    return;
  }

  if (table) table.style.display = '';
  if (elements.emptyState) elements.emptyState.style.display = 'none';

  tbody.innerHTML = '';

  state.contributors.forEach(contributor => {
    const row = document.createElement('tr');

    const { usernames: gitlabUsers } = parseGitLabData(contributor.gitlabUsername || '');

    const githubCell = contributor.githubUsername
      ? `<a href="https://github.com/${escapeHtml(contributor.githubUsername)}" target="_blank" rel="noopener">@${escapeHtml(contributor.githubUsername)}</a>`
      : '—';

    const gitlabCell = gitlabUsers.length > 0
      ? gitlabUsers.map(u =>
          `<a href="https://gitlab.com/${escapeHtml(u)}" target="_blank" rel="noopener">@${escapeHtml(u)}</a>`
        ).join(', ')
      : 'Not linked';

    const profileName = contributor.fullName || contributor.githubUsername || 'Contributor';

    row.innerHTML = `
      <td><strong>${escapeHtml(profileName)}</strong></td>
      <td>${githubCell}</td>
      <td>${gitlabCell}</td>
      <td>${contributor.prCount || 0}</td>
      <td>${contributor.issueCount || 0}</td>
      <td>${contributor.reviewCount || 0}</td>
      <td>${formatLastUpdated(contributor.lastUpdated)}</td>
    `;

    tbody.appendChild(row);
  });
}

// ==========================================
// Admin Form Submit
// ==========================================

async function handleAdminFormSubmit(e) {
  e.preventDefault();

  const inviteCode = document.getElementById('adminInviteCode').value.trim();
  const githubUsername = document.getElementById('adminGitHub').value.trim();
  const gitlabUsername = document.getElementById('adminGitLab').value.trim();
  const fullName = document.getElementById('adminFullName').value.trim();

  if (!inviteCode || !githubUsername || !fullName) {
    showToast('Please fill in all required fields', 'error');
    return;
  }

  if (!isValidInviteCode(inviteCode)) {
    showToast('That invite code is not on the allowed list', 'error');
    return;
  }

  elements.adminForm.reset();
  closeAdminModal();

  showSection('dashboard');
  showLoadingState();

  await processUserData(inviteCode, githubUsername, gitlabUsername);

  // Store the display name for newly added rows
  const githubUser = parseGitHubUsername(githubUsername);
  const match = state.contributors.find(
    c => (c.githubUsername || '').toLowerCase() === githubUser.toLowerCase()
  );
  if (match) {
    match.fullName = fullName;
    await saveContributorsToCSV(state.apiTokens.github || null);
    renderContributors();
  }

  // If the modal was opened from onboarding, ensure the dashboard is visible
  showSection('dashboard');
}

// ==========================================
// Parse GitLab data supporting single or multiple organizations
// ==========================================

function parseGitLabData(gitlabData) {
  if (!gitlabData) {
    return { usernames: [], profiles: [] };
  }

  // Check if it's a JSON array format (new multi-organization format)
  if (gitlabData.startsWith('[')) {
    try {
      const parsed = JSON.parse(gitlabData);
      if (Array.isArray(parsed)) {
        return {
          usernames: parsed.map(item => {
            if (typeof item === 'string') return item;
            if (item.username) return item.username;
            return '';
          }).filter(x => x),
          profiles: parsed.map(item => {
            if (typeof item === 'string') return item;
            if (item.profile) return item.profile;
            if (item.username) return `https://gitlab.com/${item.username}`;
            return '';
          }).filter(x => x)
        };
      }
    } catch (e) {
      console.error('Error parsing GitLab data JSON:', e);
    }
  }

  // Fallback: comma-separated format (legacy). Each entry may be a username or URL.
  const parts = gitlabData.split(',').map(p => parseGitLabUsername(p)).filter(p => p);

  return {
    usernames: parts,
    profiles: parts.map(p => `https://gitlab.com/${p}`)
  };
}

// ==========================================
// Format GitLab data for CSV (supports multiple organizations)
// ==========================================

function formatGitLabForCSV(usernames, profiles) {
  // Store as JSON array for multi-organization support
  if (usernames.length > 1) {
    const entries = usernames.map((username, i) => ({
      username,
      profile: profiles[i] || `https://gitlab.com/${username}`
    }));
    return JSON.stringify(entries);
  } else if (usernames.length === 1) {
    // Single organization - store as simple string for backward compatibility
    return usernames[0] || '';
  }
  return '';
}

// ==========================================
// Fetch GitHub Data
// ==========================================

// Counts PRs authored, issues authored, and PRs reviewed by a GitHub user.
// Uses the Search API because /users/{name}/pulls only returns recent PRs
// and is unavailable for some accounts.
async function fetchGitHubData(username, pat) {
  const headers = {
    'Accept': 'application/vnd.github.v3+json',
  };

  // Add PAT authentication if provided
  if (pat) {
    headers['Authorization'] = `token ${pat}`;
  }

  async function searchCount(query) {
    const url = `${API_BASE.github}/search/issues?q=${encodeURIComponent(query)}&per_page=1`;
    const response = await fetch(url, { headers });

    if (response.status === 422) {
      // Unprocessable query (bad username syntax) — treat as zero
      return 0;
    }

    if (response.status === 403 || response.status === 429) {
      const rateLimitRemaining = response.headers.get('x-ratelimit-remaining');
      if (rateLimitRemaining === '0') {
        throw new Error('GitHub rate limit exceeded. Add a GitHub token above and try again.');
      }
      throw new Error('GitHub access denied. Check your token permissions.');
    }

    if (!response.ok) {
      throw new Error(`GitHub API error: ${response.status}`);
    }

    const data = await response.json();
    return data.total_count || 0;
  }

  try {
    // Verify the account exists first so a typo gives a clear message
    const userResponse = await fetch(`${API_BASE.github}/users/${username}`, { headers });
    if (userResponse.status === 404) {
      throw new Error(`User ${username} not found on GitHub`);
    }
    if (userResponse.status === 403) {
      throw new Error('GitHub rate limit reached. Add a GitHub token above and try again.');
    }
    if (!userResponse.ok) {
      throw new Error(`GitHub API error: ${userResponse.status}`);
    }

    const [prCount, issueCount, reviewCount] = await Promise.all([
      searchCount(`author:${username} type:pr`),
      searchCount(`author:${username} type:issue`),
      searchCount(`reviewed-by:${username} type:pr`)
    ]);

    return {
      prCount,
      issueCount,
      reviewCount,
      githubUser: username
    };

  } catch (error) {
    console.error('GitHub API error:', error);
    throw error;
  }
}

// ==========================================
// Fetch GitLab Data
// ==========================================

// Counts GitLab merge requests, issues, and reviews for a user.
//
// GitLab's /merge_requests?author_username= endpoint returns 401 on
// gitlab.com, so we use the public user-events feed instead. That feed is
// capped at the most recent activity, so a token-enabled lookup is not
// available here without a project context; we surface a notice when the
// public feed is used.
async function fetchGitLabData(username, pat) {
  if (!username) {
    return { prCount: 0, issueCount: 0, reviewCount: 0, gitlabUser: null };
  }

  const headers = {
    'Accept': 'application/json'
  };

  // Add PAT authentication if provided
  if (pat) {
    headers['Private-Token'] = pat;
  }

  try {
    // Resolve the numeric user id — events are keyed by id, not username
    const userResponse = await fetch(
      `${API_BASE.gitlab}/users?username=${encodeURIComponent(username)}`,
      { headers }
    );

    if (!userResponse.ok) {
      throw new Error(`GitLab API error: ${userResponse.status}`);
    }

    const users = await userResponse.json();
    if (!Array.isArray(users) || users.length === 0) {
      throw new Error(`User ${username} not found on GitLab`);
    }

    const userId = users[0].id;

    async function countEvents(action, targetType) {
      const url = `${API_BASE.gitlab}/users/${userId}/events?action=${action}&target_type=${targetType}&per_page=100`;
      const response = await fetch(url, { headers });

      if (!response.ok) {
        throw new Error(`GitLab API error: ${response.status}`);
      }

      const events = await response.json();
      return Array.isArray(events) ? events.length : 0;
    }

    const [mrCount, issueCount] = await Promise.all([
      countEvents('created', 'merge_request'),
      countEvents('created', 'issue')
    ]);

    return {
      prCount: mrCount,
      issueCount,
      reviewCount: 0,
      gitlabUser: username,
      noToken: !pat,
      notice: pat
        ? null
        : 'GitLab counts reflect recent public activity only. Add a GitLab token for full counts.'
    };

  } catch (error) {
    console.error('GitLab API error:', error);
    throw error;
  }
}

// ==========================================
// Load Contributors from CSV/localStorage
// ==========================================

// Parse the CSV file published in the repo so every visitor sees the same
// contributors. Falls back to localStorage when the file is unreachable.
function parseCSV(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (char === '"' && next === '"') {
        field += '"';
        i++;
      } else if (char === '"') {
        inQuotes = false;
      } else {
        field += char;
      }
      continue;
    }

    if (char === '"') {
      inQuotes = true;
    } else if (char === ',') {
      row.push(field);
      field = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && next === '\n') i++;
      row.push(field);
      field = '';
      if (row.some(cell => cell !== '')) rows.push(row);
      row = [];
    } else {
      field += char;
    }
  }

  if (field !== '' || row.length > 0) {
    row.push(field);
    if (row.some(cell => cell !== '')) rows.push(row);
  }

  return rows;
}

function csvToContributors(text) {
  const rows = parseCSV(text);
  if (rows.length < 2) return [];

  // Header may carry a BOM from the first column
  const header = rows[0].map(h => h.replace(/^\uFEFF/, '').trim());

  const index = name => header.indexOf(name);
  const idx = {
    github: index('github_username'),
    fullName: index('full_name'),
    githubProfile: index('github_profile_url'),
    gitlab: index('gitlab_username'),
    gitlabProfile: index('gitlab_profile_url'),
    pr: index('pr_count'),
    issue: index('issue_count'),
    review: index('review_count'),
    updated: index('last_updated')
  };

  const contributors = [];

  rows.slice(1).forEach(row => {
    const cell = i => (i >= 0 && row[i] != null ? row[i].trim() : '');

    const githubUsername = cell(idx.github);
    if (!githubUsername) return;

    contributors.push({
      id: Date.now() + contributors.length,
      fullName: cell(idx.fullName),
      githubUsername,
      githubProfile: cell(idx.githubProfile) || `https://github.com/${githubUsername}`,
      gitlabUsername: cell(idx.gitlab),
      gitlabProfile: cell(idx.gitlabProfile) || null,
      prCount: parseInt(cell(idx.pr), 10) || 0,
      issueCount: parseInt(cell(idx.issue), 10) || 0,
      reviewCount: parseInt(cell(idx.review), 10) || 0,
      lastUpdated: cell(idx.updated)
    });
  });

  return contributors;
}

async function loadContributorsFromCSV() {
  // First try the published CSV so all visitors share one source of truth
  try {
    const response = await fetch(`data/contributors.csv?t=${Date.now()}`, { cache: 'no-store' });
    if (response.ok) {
      const text = await response.text();
      const fromRepo = csvToContributors(text);
      if (fromRepo.length > 0) {
        state.contributors = fromRepo;
        return;
      }
    }
  } catch (error) {
    console.warn('Could not load data/contributors.csv, falling back to local data:', error);
  }

  // Fallback: data saved in this browser only
  const stored = localStorage.getItem('pr_contributors');
  if (stored) {
    try {
      const parsed = JSON.parse(stored);
      state.contributors = parsed.contributors || [];
      return;
    } catch (e) {
      console.error('Error parsing stored contributors:', e);
    }
  }

  state.contributors = [];
}

// ==========================================
// Save Contributors to GitHub CSV (with localStorage fallback)
// ==========================================

async function saveContributorsToCSV(pat) {
  const csvRows = [
    'github_username,full_name,github_profile_url,gitlab_username,gitlab_profile_url,pr_count,issue_count,review_count,last_updated'
  ];

  state.contributors.forEach(contributor => {
    const { usernames, profiles } = parseGitLabData(contributor.gitlabUsername || '');

    const row = [
      contributor.githubUsername,
      contributor.fullName || '',
      contributor.githubProfile || '',
      // Store as JSON array for multi-organization support, or simple string for backward compatibility
      formatGitLabForCSV(usernames, profiles),
      // Profile URL(s) - use first profile primarily
      profiles.length > 0 ? profiles[0] : '',
      contributor.prCount || 0,
      contributor.issueCount || 0,
      contributor.reviewCount || 0,
      contributor.lastUpdated || new Date().toISOString()
    ].map(field => `"${field}"`).join(',');

    csvRows.push(row);
  });

  const csvContent = csvRows.join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });

  // Try to commit to GitHub if PAT is provided
  if (pat) {
    try {
      // Owner/repo comes from the Pages URL (user.github.io/repo) or falls back
      const repoInfo = getRepoInfo();

      if (!repoInfo) {
        throw new Error('Could not determine repository from the current URL');
      }

      const apiBase = `https://api.github.com/repos/${repoInfo}`;
      const authHeaders = {
        'Authorization': `token ${pat}`,
        'Accept': 'application/vnd.github.v3+json'
      };

      // Which branch are we publishing from?
      const branch = 'gh-pages';

      // Current file SHA (null when the file does not exist yet)
      const readResponse = await fetch(
        `${apiBase}/contents/data/contributors.csv?ref=${branch}`,
        { headers: authHeaders }
      );
      let sha = null;
      if (readResponse.status === 200) {
        sha = (await readResponse.json()).sha;
      } else if (readResponse.status !== 404) {
        throw new Error('Failed to check file existence');
      }

      // Commit through the Contents API — one request instead of five
      const commitResponse = await fetch(`${apiBase}/contents/data/contributors.csv`, {
        method: 'PUT',
        headers: { ...authHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: `Update contributors.csv - ${state.contributors.length} contributors`,
          content: b64EncodeChars(csvContent),
          branch,
          ...(sha ? { sha } : {})
        })
      });

      if (!commitResponse.ok) {
        const detail = await commitResponse.text();
        throw new Error(`GitHub commit failed: ${commitResponse.status} ${detail.slice(0, 120)}`);
      }

      console.log('CSV successfully committed to GitHub repo');
      return; // Success, exit early
    } catch (error) {
      console.error('GitHub commit failed, falling back to localStorage:', error);
      // Fall through to localStorage fallback
    }
  }

  // Fallback: Save to localStorage
  localStorage.setItem('pr_contributors', JSON.stringify({ contributors: state.contributors }));

  console.log('CSV saved to localStorage (GitHub commit attempted but not available)');
}

// Helper function to base64 encode UTF-8 content for the GitHub API
function b64EncodeChars(s) {
  const bytes = new TextEncoder().encode(s);
  let binary = '';
  bytes.forEach(byte => { binary += String.fromCharCode(byte); });
  return btoa(binary);
}

// Works out "owner/repo" from a GitHub Pages URL:
//   <user>.github.io/<repo>/  ->  <user>/<repo>
//   <user>.github.io/         ->  <user>/<user>.github.io
function getRepoInfo() {
  const host = window.location.hostname;
  const segments = window.location.pathname.split('/').filter(Boolean);

  if (host.endsWith('.github.io')) {
    const owner = host.replace('.github.io', '');
    const repo = segments.length > 0 ? segments[0] : `${owner}.github.io`;
    return `${owner}/${repo}`;
  }

  if (host.includes('github.com')) {
    return segments.slice(0, 2).join('/');
  }

  return null;
}
