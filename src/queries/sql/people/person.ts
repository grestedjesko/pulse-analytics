// A person is the identified user (session.distinct_id, set by identify) or,
// for anonymous traffic, the session itself. Identified users get a separate
// session per device and per salt period, so counting by session overcounts them.
export function personKey(sessionAlias = 'session') {
  return `coalesce(${sessionAlias}.distinct_id, ${sessionAlias}.session_id::text)`;
}

export function assertTimezone(timezone: string) {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: timezone });
  } catch {
    throw new Error(`Invalid time zone "${timezone}".`);
  }
}
