// The path people take, in order. The server accepts only these names.
export const FUNNELS = {
  'Making a jar': ['home', 'new', 'new_edited', 'jar_made', 'own_started', 'own_sealed', 'link_shared', 'let_in'],
  'Joining a friend': ['join_shown', 'join_started', 'join_sent', 'member', 'opened'],
  'Creating an account': ['account', 'login_asked', 'login_done'],
};
export const EXTRA = ['home_how', 'home_world', 'home_end', 'own_shown', 'waiting', 'personal_link', 'not_member', 'bad_link', 'privacy', 'terms', 'report', 'other'];
export const STEPS: string[] = [...Object.values(FUNNELS).flat(), ...EXTRA];
export const SOURCES = ['direct', 'tiktok', 'instagram', 'reddit', 'google', 'other'];
export const DEVICES = ['phone', 'desktop'];
export const LABELS: Record<string, string> = {
  home: 'Start page', new: 'Opened “Make a jar”', new_edited: 'Started typing', jar_made: 'Made the jar', own_started: 'Started own predictions', own_sealed: 'Sealed own predictions', link_shared: 'Shared the link', let_in: 'Let someone in',
  join_shown: 'Opened a friend’s link', join_started: 'Started typing', join_sent: 'Sent predictions', member: 'Was let in', opened: 'Read the open jar',
  account: 'Opened sign-in', login_asked: 'Asked for a link', login_done: 'Signed in',
  home_how: 'Start page: how it works', home_world: 'Start page: globe', home_end: 'Start page: the end', own_shown: 'Own prediction form', waiting: 'Waiting to be let in', personal_link: 'Saved personal link', not_member: 'Closed jar, not let in', bad_link: 'Broken link', privacy: 'Privacy', terms: 'Terms', report: 'Report a jar', other: 'Somewhere else',
};
