// The path people take, in order. The server accepts only these names.
export const FUNNELS = {
  'Reading the start page': ['home', 'home_how', 'home_world', 'home_end'],
  'Making a jar': ['home', 'new', 'new_edited', 'jar_made', 'own_started', 'own_sealed', 'link_shared', 'let_in'],
  'Joining a friend': ['join_shown', 'join_started', 'join_sent', 'member', 'opened'],
  'Creating an account': ['account', 'login_asked', 'login_done'],
};
export const EXTRA = ['own_shown', 'waiting', 'personal_link', 'not_member', 'bad_link', 'privacy', 'terms', 'report', 'other'];
// Everyone on the site, whichever way they came in: the steps that count as reaching a row, then the places
// someone can still be before the next row. Leaving and errors are counted in both.
export const WHOLE_SITE: [string, string[], string[]][] = [
  ['Came to the site', ['home', 'join_shown'], ['home_how', 'home_world', 'home_end', 'new']],
  ['Started typing', ['new_edited', 'join_started'], []],
  ['Made a jar or sent predictions', ['jar_made', 'join_sent'], ['own_shown', 'own_started', 'own_sealed', 'link_shared', 'personal_link', 'let_in', 'waiting', 'member']],
  ['Read an open jar', ['opened'], []],
];
export const STEPS: string[] = [...Object.values(FUNNELS).flat(), ...EXTRA];
export const SOURCES = ['direct', 'tiktok', 'instagram', 'reddit', 'google', 'other'];
export const DEVICES = ['phone', 'desktop'];
export const LABELS: Record<string, string> = {
  home: 'Start page', new: 'Opened “Make a jar”', new_edited: 'Started typing', jar_made: 'Made the jar', own_started: 'Started own predictions', own_sealed: 'Sealed own predictions', link_shared: 'Shared the link', let_in: 'Let someone in',
  join_shown: 'Opened a friend’s link', join_started: 'Started typing', join_sent: 'Sent predictions', member: 'Was let in', opened: 'Read the open jar',
  account: 'Opened sign-in', login_asked: 'Asked for a link', login_done: 'Signed in',
  home_how: 'Start page: how it works', home_world: 'Start page: globe', home_end: 'Start page: the end', own_shown: 'Own prediction form', waiting: 'Waiting to be let in', personal_link: 'Saved personal link', not_member: 'Closed jar, not let in', bad_link: 'Broken link', privacy: 'Privacy', terms: 'Terms', report: 'Report a jar', other: 'Somewhere else',
};
