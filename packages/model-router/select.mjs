// The smallest preferred route for each benchmark category. A different
// destination requires a new policy decision, never an automatic fallback.
const preferred = new Map([
  ["documentation", "google-fast"],
  ["backend_change", "instinct"],
  ["failed_test", "instinct"],
  ["architecture_decision", "google-plan"]
]);

const waiting = reason => ({ route: "waiting", reason });
const count = n => Number.isSafeInteger(n) && n >= 0;
const named = value => typeof value === "string" && value.trim().length > 0;

/**
 * Pure proposal only. The coordinator supplies trusted policy checks for this
 * exact checkout, tool set, destination and action, plus a registry snapshot.
 * activeTasks excludes the proposed run. retries is zero for the first attempt.
 * retrySafe certifies a repeatable, non-destructive failure with known effects.
 * A provider still needs the separate dispatch gate.
 */
export function selectRoute(input) {
  const fixture = input?.fixture;
  if (!named(fixture?.id) || !["low", "medium"].includes(fixture.risk) ||
      !preferred.has(fixture.category)) {
    return waiting("unsupported_or_sensitive_work");
  }
  if (input.destinationAllowed !== true || input.checkoutAllowed !== true ||
      input.toolsAllowed !== true || input.approved !== true) {
    return waiting("policy_denied");
  }
  if (!count(input.activeTasks) || input.activeTasks >= 2) return waiting("capacity");
  if (!count(input.retries) || input.retries > 2 ||
      (input.retries > 0 && input.retrySafe !== true)) {
    return waiting("retry_denied");
  }
  if (input.deterministic === true) return { route: "script" };
  if (input.deterministic !== false || !Array.isArray(input.candidates)) {
    return waiting("missing_route_context");
  }

  const route = preferred.get(fixture.category);
  const matches = input.candidates.filter(candidate => candidate?.route === route);
  if (matches.length !== 1) return waiting("missing_or_ambiguous_route");
  const [candidate] = matches;
  if (candidate.enabled !== true || candidate.access !== true ||
      candidate.approved !== true || !named(candidate.model)) {
    return waiting("unavailable_route");
  }
  if (candidate.extraCost !== 0) return waiting("unknown_or_extra_cost");
  if (!count(candidate.quotaRemaining) || candidate.quotaRemaining === 0) {
    return waiting("quota_unavailable");
  }
  if (!Array.isArray(candidate.passedFixtures) || !candidate.passedFixtures.includes(fixture.id)) {
    return waiting("unverified_fixture");
  }
  return { route, model: candidate.model };
}
