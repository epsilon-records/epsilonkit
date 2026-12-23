// Shallow polling avoids recursive FSEvents churn; two-second discovery complements immediate EpsilonKit mutation notifications.
export const WORKTREE_BASE_POLL_INTERVAL_MS = 2_000
