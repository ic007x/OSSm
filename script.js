// PR Manager - Main JavaScript File
// Handles GitHub/GitLab API calls, CSV management, and UI updates

// ==========================================
// Configuration & State
// ==========================================

const API_BASE = {
  github: 'https://api.github.com',
  gitlab: 'https://gitlab.com/api/v4'
};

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
  // Check for admin status
  checkAdminStatus();

  // Load contributors from CSV/localStorage
  await loadContributorsFromCSV();

  // Set up event listeners
  setupEventListeners();

  // Show appropriate section
  showSection('onboarding');

  // Initialize elements references after DOM is ready
  elements.inviteForm = document.getElementById('inviteForm');
  elements.onboardingSection = document.getElementById('onboardingSection');
  elements.dashboardSection = document.getElementById('dashboardSection');
  elements.contributorsSection = document.getElementById('contributorsSection');
  elements.emptyState = document.getElementById('emptyState');
  elements.refreshBtn = document.getElementById('refreshBtn');
  elements.toast = document.getElementById('toast');
  elements.adminModal = document.getElementById('adminModal');
  elements.adminForm = document.getElementById('adminForm');
  elements.themeToggle = document.querySelector('.theme-toggle');
  elements.moonIcon = document.getElementById('moon-icon');
  elements.sunIcon = document.getElementById('sun-icon');

  // Set up event listeners
  setupEventListeners();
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

  // Close admin modal on outside click
  elements.adminModal.addEventListener('click', (e) => {
    if (e.target === elements.adminModal) {
      closeAdminModal();
    }
  });
}

// ==========================================
// Check Admin Status
// ==========================================

function checkAdminStatus() {
  // Check for admin token in localStorage or query param
  const adminToken = localStorage.getItem('pr_manager_admin_token');
  const urlParams = new URLSearchParams(window.location.search);
  const isAdminFromQuery = urlParams.get('admin') === 'true';

  if (adminToken || isAdminFromQuery) {
    state.isAdmin = true;
    // If we have a token, verify it
    if (adminToken) {
      validateAdminToken(adminToken);
    } else {
      // Just show admin features for demo purposes
      state.isAdmin = true;
      elements.adminModal.style.display = 'block';
    }
  }
}

// ==========================================
// Toggle Theme
// ==========================================

function toggleTheme() {
  const html = document.documentElement;
  const currentTheme = html.getAttribute('data-theme');
  const newTheme = currentTheme === 'dark' ? 'light' : 'dark';

  html.setAttribute('data-theme', newTheme);

  // Update icons
  if (newTheme === 'dark') {
    elements.moonIcon.style.display = 'none';
    elements.sunIcon.style.display = 'block';
  } else {
    elements.moonIcon.style.display = 'block';
    elements.sunIcon.style.display = 'none';
  }

  // Save preference
  localStorage.setItem('pr_theme', newTheme);
}

// ==========================================
// Handle Invite Form Submission
// ==========================================

async function handleInviteSubmit(e) {
  e.preventDefault();

  const inviteCode = document.getElementById('inviteCode').value.trim();
  const githubUsername = document.getElementById('githubUsername').value.trim();
  const gitlabUsername = document.getElementById('gitlabUsername').value.trim();

  // Validate inputs
  if (!inviteCode || !githubUsername) {
    showToast('Please fill in all required fields', 'error');
    return;
  }

  // Show loading state
  elements.onboardingSection.style.display = 'none';
  elements.dashboardSection.style.display = 'block';
  elements.contributorsSection.innerHTML = `
    <div class="empty-state">
      <svg viewBox="0 0 24 24"><path d="M10 20v-6h4v6h5v-8h3L12 3 2 12h3v8zM6 10h4v2H6v-2zm0 4h4v2H6v-2zm0-8h4v2H6V6zm4 8c-1.1 0-2-.9-2-2v-4c0-1.1.9-2 2-2h4c1.1 0 2 .9 2 2v4c0 1.1-.9 2 2 2h-4c-1.1 0-2-.9-2-2z"/></svg>
      <h3>Fetching your contributions...</h3>
      <p>Please wait while we fetch your GitHub and GitLab data</p>
    </div>
  `;

  // Process the user data
  await processUserData(inviteCode, githubUsername, gitlabUsername);
}

// ==========================================
// Process User Data
// ==========================================

async function processUserData(inviteCode, githubUsername, gitlabUsername) {
  try {
    // Parse GitHub username from URL if needed
    const githubUser = parseGitHubUsername(githubUsername);
    const gitlabUser = parseGitLabUsername(gitlabUsername);

    // Fetch GitHub data
    const githubData = await fetchGitHubData(githubUser);

    // Fetch GitLab data
    const gitlabData = await fetchGitLabData(gitlabUser);

    // Create or update contributor
    const contributor = {
      id: Date.now(),
      inviteCode,
      githubUsername: githubUser,
      githubProfile: `https://github.com/${githubUser}`,
      gitlabUsername: gitlabUser,
      gitlabProfile: gitlabUser ? `https://gitlab.com/${gitlabUser}` : null,
      ...githubData,
      ...gitlabData,
      lastUpdated: new Date().toISOString()
    };

    // Add to contributors state
    state.contributors.push(contributor);

    // Save to CSV
    await saveContributorsToCSV();

    // Render contributors
    renderContributors();

    // Show success toast
    showToast('Your contributions have been fetched successfully!', 'success');

  } catch (error) {
    console.error('Error processing user data:', error);
    showToast(error.message || 'An error occurred while fetching your contributions', 'error');

    // Show empty state on error
    elements.contributorsSection.innerHTML = `
      <div class="empty-state">
        <svg viewBox="0 0 24 24"><path d="M10 20v-6h4v6h5v-8h3L12 3 2 12h3v8zM6 10h4v2H6v-2zm0 4h4v2H6v-2zm0-8h4v2H6V6zm4 8c-1.1 0-2-.9-2-2v-4c0-1.1.9-2 2-2h4c1.1 0 2 .9 2 2v4c0 1.1-.9 2 2 2h-4c-1.1 0-2-.9-2-2z"/></svg>
        <h3>Error fetching contributions</h3>
        <p>${error.message || 'Please check your inputs and try again'}</p>
      </div>
    `;
  }
}

// ==========================================
// Fetch GitHub Data
// ==========================================

async function fetchGitHubData(username) {
  const url = `${API_BASE.github}/users/${username}/pulls?state=all`;

  try {
    const response = await fetch(url, {
      headers: {
        'Accept': 'application/vnd.github.v3+json'
      }
    });

    if (response.status === 404) {
      throw new Error(`User ${username} not found on GitHub`);
    }

    if (response.status === 403) {
      throw new Error('API rate limit exceeded or access denied');
    }

    if (!response.ok) {
      throw new Error(`GitHub API error: ${response.status}`);
    }

    const pulls = await response.json();

    const issuesUrl = `${API_BASE.github}/users/${username}/issues?state=all`;
    const issuesResponse = await fetch(issuesUrl, {
      headers: {
        'Accept': 'application/vnd.github.v3+json'
      }
    });

    const issues = issuesResponse.ok ? await issuesResponse.json() : [];

    const prCount = pulls.length;
    const issueCount = issues.length;

    let reviewCount = 0;
    if (pulls.length > 0) {
      reviewCount = 0; // Placeholder
    }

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

async function fetchGitLabData(username) {
  if (!username) {
    return { prCount: 0, issueCount: 0, reviewCount: 0, gitlabUser: null };
  }

  const mrUrl = `${API_BASE.gitlab}/projects/-/merge_requests?author_username=${username}&state=all`;

  try {
    const response = await fetch(mrUrl, {
      headers: {
        'Accept': 'application/json'
      }
    });

    if (response.status === 404) {
      return { prCount: 0, issueCount: 0, reviewCount: 0, gitlabUser: username };
    }

    if (response.status === 401 || response.status === 403) {
      return { prCount: 0, issueCount: 0, reviewCount: 0, gitlabUser: username, noToken: true };
    }

    if (!response.ok) {
      throw new Error(`GitLab API error: ${response.status}`);
    }

    const mergeRequests = await response.json();
    const mrCount = mergeRequests.length;

    const issuesUrl = `${API_BASE.gitlab}/projects/-/issues?author_username=${username}&state=all`;
    const issuesResponse = await fetch(issuesUrl, {
      headers: {
        'Accept': 'application/json'
      }
    });

    const issueCount = issuesResponse.ok ? (await issuesResponse.json()).length : 0;

    const reviewCount = mrCount > 0 ? mrCount : 0;

    return {
      prCount: mrCount,
      issueCount,
      reviewCount,
      gitlabUser: username
    };

  } catch (error) {
    console.error('GitLab API error:', error);
    throw error;
  }
}

// ==========================================
// Load Contributors from CSV/localStorage
// ==========================================

async function loadContributorsFromCSV() {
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
  await saveContributorsToCSV();
}

// ==========================================
// Save Contributors to CSV/localStorage
// ==========================================

async function saveContributorsToCSV() {
  const csvRows = [
    'github_username,full_name,github_profile_url,gitlab_username,gitlab_profile_url,pr_count,issue_count,review_count,last_updated'
  ];

  state.contributors.forEach(contributor => {
    const row = [
      contributor.githubUsername,
      contributor.fullName || '',
      contributor.githubProfile || '',
      contributor.gitlabUsername || '',
      contributor.gitlabProfile || '',
      contributor.prCount || 0,
      contributor.issueCount || 0,
      contributor.reviewCount || 0,
      contributor.lastUpdated || new Date().toISOString()
    ].map(field => `"${field}"`).join(',');

    csvRows.push(row);
  });

  const csvContent = csvRows.join('\n');

  localStorage.setItem('pr_contributors', JSON.stringify({ contributors: state.contributors }));

  console.log('CSV would be committed to GitHub repo:');
  console.log(csvContent);
}
