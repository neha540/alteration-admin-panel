// Preloaded basic/unclaimed listings are directory entries, not studio
// applications: they never count as awaiting review or notifications.
// Once the owner claims one (claimStatus 'claimed'), it becomes a real
// application and counts in Awaiting review until approved/declined.
export const isPreloadedUnclaimed = (s) => Boolean(
  s && (s.preloadedUnclaimed === true ||
    ((s.isPreloaded || String(s.id || '').startsWith('std_directory_') || String(s.id || '').startsWith('std_preload_')) &&
      s.claimStatus !== 'claimed' && !s.isClaimed))
);

export const isAwaitingReview = (s) => Boolean(
  s && !isPreloadedUnclaimed(s) &&
  (s.awaitingReview === true ||
    ['In review', 'Pending', 'in_review'].includes(s.status || s.reviewStatus))
);
