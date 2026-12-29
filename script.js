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

  // Initialize references after DOM is ready (in init())
  // Refresh button will be referenced via elements.refreshBtn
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
// Handle Refresh Button Click
// ==========================================

function handleRefreshClick() {
  // Check if we have contributors to refresh
  if (state.contributors.length === 0) {
    showToast('No contributors to refresh. Please add a user first.', 'info');
    return;
  }

  // Show loading state
  elements.refreshBtn.disabled = true;
  elements.refreshBtn.innerHTML = `
    <span class="spinner"></span>
    Refreshing data...
  `;

  // Track completion
  let completed = 0;
  let total = state.contributors.length;
  let hasErrors = false;

  // Refresh data for each contributor
  state.contributors.forEach(contributor => {
    // Fetch GitHub data
    const githubPat = state.apiTokens.github;
    fetchGitHubData(contributor.githubUsername, githubPat)
      .then(githubData => {
        // Update contributor with GitHub data
        contributor.prCount = githubData.prCount;
        contributor.issueCount = githubData.issueCount;
        contributor.reviewCount = githubData.reviewCount;
        completed++;
        checkCompletion();
      })
      .catch(error => {
        console.error(`Error fetching GitHub data for ${contributor.githubUsername}:`, error);
        completed++;
        hasErrors = true;
        checkCompletion();
      });

    // Fetch GitLab data for all organizations
    const { usernames: gitlabUsernames, profiles: gitlabProfiles } = parseGitLabData(
      contributor.gitlabUsername || ''
    );

    let gitlabCompleted = 0;
    let gitlabTotal = gitlabUsernames.length || 1; // At least 1 to trigger completion

    // If no GitLab organizations, just mark as complete
    if (gitlabUsernames.length === 0) {
      gitlabCompleted = gitlabTotal;
    }

    // Fetch data for each GitLab organization
    gitlabUsernames.forEach((username, index) => {
      fetchGitLabData(username, githubPat)
        .then(gitlabData => {
          // Aggregate counts across all organizations
          contributor.prCount = (contributor.prCount || 0) + (gitlabData.prCount || 0);
          contributor.issueCount = (contributor.issueCount || 0) + (gitlabData.issueCount || 0);
          contributor.reviewCount = (contributor.reviewCount || 0) + (gitlabData.reviewCount || 0);
          gitlabCompleted++;
          checkCompletion();
        })
        .catch(error => {
          console.error(`Error fetching GitLab data for ${username}:`, error);
          gitlabCompleted++;
          hasErrors = true;
          checkCompletion();
        });
    });

    // If there were no usernames, complete immediately
    if (gitlabUsernames.length === 0) {
      checkCompletion();
    }
  });

  // Check completion status
  let isRefreshDone = false;
  
  function checkCompletion() {
    if (completed >= total && !isRefreshDone) {
      isRefreshDone = true;
      // Save updated CSV
      const pat = state.apiTokens.github;
      saveContributorsToCSV(pat).then(() => {
        // Reload page to show updated data
        showToast(hasErrors ? 'Refresh complete with some errors' : 'Data refreshed successfully!', 'success');
        elements.refreshBtn.disabled = false;
        elements.refreshBtn.innerHTML = 'Refresh Data';
        setTimeout(() => { window.location.reload(); }, 2000);
      });
    }
  }
}

// ==========================================
// Handle Invite Form Submission
// ==========================================

async function handleInviteSubmit(e) {
  e.preventDefault();

  const inviteCode = document.getElementById('inviteCode').value.trim();
  const githubUsername = document.getElementById('githubUsername').value.trim();
  const gitlabUsernamesInput = document.getElementById('gitlabUsernames').value.trim();

  // Parse GitLab usernames (comma-separated or single)
  const gitlabUsernames = gitlabUsernamesInput
    ? gitlabUsernamesInput.split(',').map(s => s.trim()).filter(s => s)
    : [];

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

    // Parse GitLab data supporting single or multiple organizations
    const gitlabParsed = parseGitLabData(gitlabUsername);
    const gitlabUsernames = gitlabParsed.usernames;
    const gitlabProfiles = gitlabParsed.profiles;

    // Get PAT from state (set during admin flow or token entry)
    const pat = state.apiTokens.github || null;

    // Fetch GitHub data
    const githubData = await fetchGitHubData(githubUser, pat);

    // Fetch GitLab data for each organization
    const gitlabCounts = {
      prCount: 0,
      issueCount: 0,
      reviewCount: 0
    };

    // If no GitLab usernames, set defaults
    if (gitlabUsernames.length === 0) {
      gitlabUser = null;
      gitlabProfile = null;
    } else {
      // Fetch data for each GitLab organization
      await Promise.all(gitlabUsernames.map(async (username, index) => {
        const gitlabData = await fetchGitLabData(username, pat);
        gitlabCounts.prCount += gitlabData.prCount || 0;
        gitlabCounts.issueCount += gitlabData.issueCount || 0;
        gitlabCounts.reviewCount += gitlabData.reviewCount || 0;
      }));

      // Use the first username/profile for backward compatibility in the contributor object
      gitlabUser = gitlabUsernames[0];
      gitlabProfile = gitlabProfiles[0] || `https://gitlab.com/${gitlabUsernames[0]}`;
    }

    // Create or update contributor
    const contributor = {
      id: Date.now(),
      inviteCode,
      githubUsername: githubUser,
      githubProfile: `https://github.com/${githubUser}`,
      gitlabUsername: gitlabUser,
      gitlabProfile: gitlabProfile,
      // Use aggregated counts from all GitLab organizations
      prCount: githubData.prCount + gitlabCounts.prCount,
      issueCount: githubData.issueCount + gitlabCounts.issueCount,
      reviewCount: githubData.reviewCount + gitlabCounts.reviewCount,
      lastUpdated: new Date().toISOString()
    };

    // Add to contributors state
    state.contributors.push(contributor);

    // Save to CSV (GitHub or localStorage)
    await saveContributorsToCSV(pat);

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

  // Fallback: comma-separated format (legacy)
  const parts = gitlabData.split(',').map(p => p.trim()).filter(p => p);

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

async function fetchGitHubData(username, pat) {
  const url = `${API_BASE.github}/users/${username}/pulls?state=all`;

  const headers = {
    'Accept': 'application/vnd.github.v3+json',
  };

  // Add PAT authentication if provided
  if (pat) {
    headers['Authorization'] = `token ${pat}`;
  }

  try {
    const response = await fetch(url, { headers });

    if (response.status === 404) {
      throw new Error(`User ${username} not found on GitHub`);
    }

    if (response.status === 403) {
      const rateLimitRemaining = response.headers.get('x-ratelimit-remaining');
      throw new Error(rateLimitRemaining === '0' 
        ? 'API rate limit exceeded. Please try again tomorrow.'
        : 'Access denied. Check your PAT permissions.');
    }

    if (!response.ok) {
      throw new Error(`GitHub API error: ${response.status}`);
    }

    const pulls = await response.json();

    const issuesUrl = `${API_BASE.github}/users/${username}/issues?state=all`;
    const issuesResponse = await fetch(issuesUrl, { headers });

    const issues = issuesResponse.ok ? await issuesResponse.json() : [];

    const prCount = pulls.length;
    const issueCount = issues.length;

    let reviewCount = 0;
    if (pulls.length > 0) {
      // Fetch reviews for each PR to get accurate review count
      let totalReviews = 0;
      for (const pull of pulls.slice(0, 30)) { // Limit to first 30 to avoid pagination
        const reviewsUrl = `${API_BASE.github}/repositories/${username}/${pull.base.repo.full_name}/pulls/${pull.number}/reviews`;
        const reviewsResponse = await fetch(reviewsUrl, { headers });
        if (reviewsResponse.ok) {
          const reviews = await reviewsResponse.json();
          totalReviews += reviews.filter(r => r.state === 'COMMENT' || r.state === 'APPROVED' || r.state === 'CHANGES_REQUESTED').length;
        }
      }
      reviewCount = totalReviews;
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

  const mrUrl = `${API_BASE.gitlab}/projects/-/merge_requests?author_username=${username}&state=all`;

  try {
    const response = await fetch(mrUrl, { headers });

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
    const issuesResponse = await fetch(issuesUrl, { headers });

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
      // Get the current file SHA from the repo
      const repoInfo = window.location.hostname.replace('github.com', '');
      const apiBase = `https://api.github.com/re/${repoInfo}`;

      // Get current file SHA
      const readResponse = await fetch(`${apiBase}/contents/data/contributors.csv`, {
        headers: {
          'Authorization': `token ${pat}`,
          'Accept': 'application/vnd.github.v3+json'
        }
      });

      let sha;
      if (readResponse.status === 200) {
        const data = await readResponse.json();
        sha = data.sha;
      } else if (readResponse.status === 404) {
        // File doesn't exist yet, we'll create it
        sha = null;
      } else {
        throw new Error('Failed to check file existence');
      }

      // Determine the branch (default to main)
      const defaultBranchResponse = await fetch(`${apiBase}/git/ref/heads/main`, {
        headers: {
          'Authorization': `token ${pat}`,
          'Accept': 'application/vnd.github.v3+json'
        }
      });
      const branchData = await defaultBranchResponse.json();
      const branch = branchData.object.type === 'commit' ? 'main' : 'master';

      // Get the commit SHA for the branch
      const commitShaResponse = await fetch(`${apiBase}/git/${branch}SHA`, {
        headers: {
          'Authorization': `token ${pat}`,
          'Accept': 'application/vnd.github.v3+json'
        }
      });
      const commitSha = commitShaResponse.ok ? (await commitShaResponse.json()).sha : null;

      // Create a new tree with the updated CSV file
      const baseTreeResponse = await fetch(`${apiBase}/git/trees/${commitSha}?recursive`, {
        headers: {
          'Authorization': `token ${pat}`,
          'Accept': 'application/vnd.github.v3+json'
        }
      });
      const treeData = await baseTreeResponse.json();

      const newTreeEntries = treeData.tree.map(entry => ({
        path: entry.path,
        mode: '100644',
        type: 'blob',
        sha: entry.sha
      }));
      newTreeEntries.push({
        path: 'data/contributors.csv',
        mode: '100644',
        type: 'blob',
        content: b64EncodeChars(csvContent)
      });

      // Create the tree
      const treeResponse = await fetch(`${apiBase}/git/trees`, {
        method: 'POST',
        headers: {
          'Authorization': `token ${pat}`,
          'Accept': 'application/vnd.github.v3+json',
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          tree: newTreeEntries,
          base_tree: commitSha
        })
      });

      const treeResult = await treeResponse.json();
      const newTreeSha = treeResult.tree.sha;

      // Create a new commit
      const commitMessage = `Update contributors.csv - ${state.contributors.length} contributors`;

      const commitResponse = await fetch(`${apiBase}/git/commits`, {
        method: 'POST',
        headers: {
          'Authorization': `token ${pat}`,
          'Accept': 'application/vnd.github.v3+json',
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          message: commitMessage,
          tree: newTreeSha,
          parents: [commitSha]
        })
      });

      const commitResult = await commitResponse.json();

      // Update the reference to point to the new commit
      await fetch(`${apiBase}/git/refs/heads/main`, {
        method: 'PATCH',
        headers: {
          'Authorization': `token ${pat}`,
          'Accept': 'application/vnd.github.v3+json',
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          sha: commitResult.sha,
          force: false
        })
      });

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

// Helper function to base64 encode content for GitHub API
function b64EncodeChars(s) {
  return btoa(encodeURIComponent(s).replace(/%([0-9a-fA-F]{2})/g, match, chr => chr.charCodeAt(0).toString(16).toUpperCase()));
}
