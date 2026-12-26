// Per-mode configuration. Everything mode-specific lives here; the engine is shared.
export const MODES = {
  basic: {
    id: 'basic',
    title: 'LONGSHOT',
    tagline: 'Say what nobody else would.',
    shareHeader: 'LONGSHOT 👑',
    meterIcon: '👑',
    allLabel: 'All packs',
    howTo: 'Launch the king up the tower: the less obvious your correct answer, the higher he flies.',
  },
  football: {
    id: 'football',
    title: 'LONGSHOT FOOTBALL',
    tagline: 'Name the player nobody else would.',
    shareHeader: 'LONGSHOT FOOTBALL ⚽',
    meterIcon: '🏆',
    allLabel: 'All football',
    howTo: 'Launch your player up the floodlights: the less obvious your correct football answer, the higher he flies.',
  },
};

// Reaction lines on the reveal card, picked at random per tier.
export const REACTIONS = {
  basic: {
    retry: ['Not on the list, try again', 'Nope. Try again', 'The court says no. Again!', 'Not this time. Another go', 'Into the moat. Try again', 'Denied. Go again'],
    invalid: ['Nope. The court is not amused.', 'The jester laughed. Not with you.', 'That one got thrown in the moat.', 'Respectfully… no.', 'The scribes refuse to write that down.'],
    skip: ['Fled the throne room. Noted.', 'A tactical retreat, your majesty.', 'The court pretends it never happened.', 'Brave. Not smart, but brave.'],
    timeout: ['The hourglass won. Again.', 'Asleep on the throne?', 'Too slow, your highness.'],
    ambiguous: ['Hmm, which one did you mean?', 'The court needs clarification.', 'Speak clearly, subject!'],
    obvious: ['Bruh.', 'Wow. So did everyone else.', 'Peak potato energy.', 'The whole village said that one.', 'Groundbreaking. Truly.', 'Yawn. Next.'],
    common: ['Okay, okay. Respectable.', 'Solid. Not spicy, but solid.', 'Mid, but the honest kind of mid.', 'Fine. The court nods politely.'],
    niche: ['Oh, someone did their reading.', 'Spicy! The court leans in.', "Now we're talking.", 'Look at you, being interesting.'],
    deep: ['Ayo, chill.', 'Who taught you that?!', 'The royal librarian just fainted.', 'Okay, nerd. Respect.', 'Hold on, that is actually right?!'],
    king: ['AYO, CHILL OUT, YOUR MAJESTY. 👑', 'Bow down. Everyone, bow down.', 'Nobody on Earth says that. Except you.', 'Unhinged. Correct. Crowned.', 'Fetch the crown, we have a winner.'],
  },
  football: {
    retry: ['Not on the list, try again', 'Offside! Go again', 'Wide of the post. Again!', "Flag's up. Try again", 'Hits the bar! Go again', 'VAR says no. Another shot'],
    invalid: ['Offside. Flag is up.', 'VAR has looked at it… no goal.', 'Straight into row Z.', 'The ref is not having that.', 'Booked for that answer.'],
    skip: ['Substituted yourself. Bold.', 'Hoofed it into the stands.', 'Pass. Literally.', 'The bench is that way.'],
    timeout: ['Full time, and you never had a shot.', 'Timewasting! The ref blew up.', 'Stoppage time is over, mate.'],
    ambiguous: ['VAR check in progress…', 'Which one, though?', 'The ref wants a clearer answer.'],
    obvious: ['Bruh. A tap-in from one yard.', 'The whole pub shouted that.', 'Easiest assist of all time.', 'Even the mascot knew that one.', 'Pass back to the keeper. Safe.'],
    common: ['Tidy. Bread-and-butter football.', 'Decent finish, nothing fancy.', 'Solid shift in midfield.', 'The manager gives a little nod.'],
    niche: ['Ooh, a proper ball-knower.', 'Lovely through ball, that.', 'Now that is a scout answer.', 'The commentators are impressed.'],
    deep: ['Ayo, chill! Ball knowledge!', 'From the halfway line?!', 'Are you a stats channel?', 'Deep cut. The away end is stunned.', 'Somebody give this person a clipboard.'],
    king: ["AYO, CHILL! Absolute screamer! 🏆", 'Top bins. Into the history books.', 'Nobody saw that coming. Not even the keeper.', 'From his own half! Trophy cabinet, please.', 'Get this answer in a museum.'],
  },
};

const recent = [];
/** Random line that hasn't been used lately, so the jokes don't repeat. */
function fresh(list, rng) {
  const unused = list.filter((l) => !recent.includes(l));
  const pool = unused.length ? unused : list.filter((l) => l !== recent[recent.length - 1]);
  const line = (pool.length ? pool : list)[Math.floor(rng() * (pool.length || list.length))];
  recent.push(line);
  if (recent.length > 24) recent.shift();
  return line;
}

/** A known trap's reason in at most 8 words, for the ticking clock. The full reason waits for the reveal. */
export function shortWhy(why, max = 8) {
  const words = (s) => s.trim().split(/\s+/).filter(Boolean).length;
  const full = (why || '').trim();
  if (!full) return '';
  if (words(full) <= max) return full;
  const clause = full.split(/[.;:,(–]/)[0].trim();
  return words(clause) >= 3 && words(clause) <= max ? `${clause}.` : 'Good try, but a known trap.';
}

export function reactionFor(mode, tier, timedOut = false, rng = Math.random, ambiguous = false, skipped = false) {
  const set = REACTIONS[mode] || REACTIONS.basic;
  const list = skipped ? set.skip : timedOut ? set.timeout : ambiguous ? set.ambiguous : (set[tier] || set.invalid);
  return fresh(list, rng);
}

/** Short line shown when a wrong answer can be retried. */
export function retryLine(mode, rng = Math.random) {
  const list = (REACTIONS[mode] || REACTIONS.basic).retry;
  return fresh(list, rng);
}

export function getMode(id) {
  return MODES[id] || MODES.basic;
}
