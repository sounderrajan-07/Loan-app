// Pure helpers for the staff mobile bottom navigation (<768px).
// Kept dependency-free so the slot/badge/grouping rules are node-testable.

/** Badge text for a count: hidden at 0/invalid, "9+" above 9. */
export function formatBadgeCount(count) {
  const n = Number(count);
  if (!Number.isFinite(n) || n <= 0) return null;
  const floored = Math.floor(n);
  return floored > 9 ? '9+' : String(floored);
}

/**
 * Bottom-nav slot selection: first four visible items + "More" only when
 * the role sees more than five items. With five or fewer, show them all.
 */
export function getBottomNavSlots(items) {
  const list = Array.isArray(items) ? items : [];
  if (list.length <= 5) {
    return { slots: [...list], moreItems: [], showMore: false };
  }
  return { slots: list.slice(0, 4), moreItems: list.slice(4), showMore: true };
}

/**
 * Group the "More" items under the sidebar section labels, preserving
 * group order and dropping groups with nothing left to show.
 * `groups` is [{ label, items }] in sidebar order.
 */
export function groupMoreItems(groups, moreItems) {
  const moreIds = new Set((moreItems || []).map((item) => item.id));
  return (groups || [])
    .map((group) => ({
      label: group.label,
      items: (group.items || []).filter((item) => moreIds.has(item.id)),
    }))
    .filter((group) => group.items.length > 0);
}
