// Story angles for the Friday writer. Each post gets one angle (a situation workout-goers
// recognise themselves in), so posts in a week, and across weeks, do not retell the same idea.
// Add new entries freely: the picker rotates through the pool, least-recently-used first.

const GYM = [
  { id: 'no_idea', text: 'NOT KNOWING WHAT TO DO. You are ready: shoes on, time set aside. But when it comes to the actual session you have no idea what to do today, so you drift between machines hoping something occurs to you.' },
  { id: 'tired_choosing', text: 'TIRED OF CHOOSING. You decide things all day at work. By the time you reach the gym your head is empty and one more decision (chest or legs? which weight? how many sets?) feels like too much. You just want someone to say "do this".' },
  { id: 'bored', text: 'THE SAME OLD ROUTINE. You have done the same few exercises for months. You know them by heart, none of it excites you any more, and looking for something new feels like homework, so you do the same thing again. The turn: something new that still fits your gear and time, picked for you.' },
  { id: 'one_thing', text: 'ONLY ONE THING YOU KNOW. You have no idea what you want to do today, only what you do not want: not another leg day, no running, nothing with burpees. Knowing what you do not want is not a plan. The turn: a session built around your preferences and the gear you have.' },
  { id: 'lost_coach', text: 'THE COACH IS GONE. For a long time someone else decided: a coach, or a friend who just said "we are doing legs". Now you train alone and the freedom feels like a weight. The turn: something that decides the way they used to.' },
  { id: 'cant_build', text: 'NOT EXPERIENCED ENOUGH TO BUILD YOUR OWN. You do not know enough to put a session together, or to scale one you saw online: how many sets, what weight, what to swap when the gear is not there. The fear is doing it wrong. The turn: a session that already fits your level and equipment.' },
  { id: 'hardest_decision', text: 'THE HARDEST DECISION IS MADE. You already did the hard part: you decided to train, packed the bag, got there, got changed. And now you are standing in the gym with no plan, about to waste all that effort. The turn: that effort deserves a plan waiting for it.' },
  { id: 'wrong_workout', text: 'THE WORKOUT THAT DOES NOT FIT. You saved a workout from the internet. It needs a rack, a sled and ninety minutes; you have a bench and half an hour. Adapting it takes longer than doing it. The turn: workouts matched to your equipment and your time from the start.' },
  { id: 'short_on_time', text: 'SHORT ON TIME. All you have is a slot between work and everything else, and you could spend half of it working out what to do. The turn: none of that time is wasted on deciding. (Do not name how long the slot is: the length of the workout is the time they have.)' },
  { id: 'comeback', text: 'STARTING OVER. A busy few weeks or a break, and the longer you stay away the bigger restarting feels. You do not even know what a reasonable first session back looks like. The turn: an easy way back, already decided.' },
  { id: 'week_chaos', text: 'A WEEK WITHOUT A SHAPE. You mean to train three or four times, but nothing is planned, so it happens on whichever days the guilt wins. The turn: sessions scheduled around your week, so "when" and "what" are settled before you get there.' },
  { id: 'plan_in_notes', text: 'THE PLAN IN YOUR NOTES APP. You wrote a workout in your phone weeks ago. Now you are between sets, thumb-scrolling past crossed-out lines and half-remembered weights, and it does not feel like a plan any more. The turn: nothing to dig through, today\'s session is just there.' },
  { id: 'gym_buddy_cancelled', text: 'THE TRAINING PARTNER CANCELLED. You had a plan only because someone was going to say what you were doing. They bailed an hour ago and you are at the gym anyway with nothing but good intentions. The turn: you still get told what to do.' },
  { id: 'new_gym', text: 'A GYM YOU DO NOT KNOW. New gym, new city or a day pass: you do not know where anything is or what they have, and you spend the first ten minutes walking around. The turn: a session you can follow wherever you are.' },
  { id: 'peak_hour_crowd', text: 'THE CROWDED FLOOR. It is busy, your plan needed the one rack that is taken, and now you are improvising around other people. The turn: a session decided for you, without a fight over the equipment.' },
  { id: 'lunch_break', text: 'THE LUNCH-BREAK SESSION. A tight gap in the middle of the workday, a bag in the locker, and the clock already ticking while you stand there thinking. The turn: you press start before you finish your thought.' },
  { id: 'before_work', text: 'THE EARLY ALARM. You got up early for this, and you are fighting your own brain the whole way there. The last thing you want is another decision at that hour. The turn: nothing to figure out, just show up.' },
  { id: 'new_year_energy', text: 'THE FIRST WEEK ENERGY. Motivation is high, and so is the pressure to do it perfectly: the right split, the right numbers. You spend the motivation on planning. The turn: spend it on training instead.' },
  { id: 'friend_advice', text: 'TOO MANY OPINIONS. A friend swears by one programme, a video says the opposite, a forum says both are wrong. You know more about what people argue about than about what to do today. The turn: one session, already chosen.' },
  { id: 'rest_day_doubt', text: 'IS TODAY A REST DAY? You are not sure whether to train, what to train, or whether yesterday still counts. You decide to start tomorrow. The turn: a clear answer on what to do today.' },
];

const TRAVEL_ROOM = [
  { id: 'free_slot', text: 'THE FREE SLOT. A packed day of meetings, one free gap, a hotel room with a bit of floor and nothing else. Not knowing what you can even do with no equipment is what makes you skip it.' },
  { id: 'no_gear_no_idea', text: 'NO GEAR, NO IDEA. In a hotel room with nothing to lift you do not know what counts as a real workout, or how to make bodyweight work hard enough. You end up doing a few push-ups and calling it a day. The turn: a proper session built for exactly this.' },
  { id: 'trainer_not_here', text: 'YOUR TRAINER IS NOT HERE. At home, a coach or a training partner decides what you do. On this trip you are alone in a hotel room, and without them you do not know where to start. The turn: it decides the way they would.' },
  { id: 'too_tired_to_think', text: 'TOO TIRED TO THINK. After a long day of meetings and a late dinner you want to move, but one more decision is more than you can face. The turn: nothing to figure out, just press start.' },
  { id: 'hotel_floor_space', text: 'THE SQUARE METRE OF FLOOR. Between the bed and the desk you have almost no space and you cannot picture a workout that fits. The turn: a session built to fit exactly that.' },
  { id: 'thin_walls', text: 'THE THIN WALLS. You want to move but do not want to wake the room next door with jumping, so you do nothing. The turn: a session that works in a hotel room.' },
  { id: 'dinner_after', text: 'BEFORE THE CLIENT DINNER. Forty minutes before you have to be presentable, wanting to move but not to arrive sweaty or wrecked. The turn: something short, already chosen.' },
  { id: 'airbnb_stay', text: 'A TEMPORARY HOME. A flat or a rented room for a work stint, nothing familiar, no routine yet. The turn: a session that does not need your routine or your gear.' },
];

const TRAVEL_JET = [
  { id: 'broken_streak', text: 'THE BROKEN STREAK. You told yourself you would keep training on this trip. It is day four, you have skipped everything, the guilt is louder than the tiredness, and starting again feels like a big deal. The turn: it does not have to be big, just something gentle and already decided.' },
  { id: 'wrong_hour', text: 'AWAKE AT THE WRONG HOUR. You wake up jet-lagged, body clock off, wanting to move but not wreck the day, and with no idea what is sensible after a long flight. The turn: something gentle, short, already chosen for you.' },
  { id: 'back_after_flights', text: 'BACK AFTER THE TRAVEL DAYS. Two days of airports and cramped seats, no training since, and now the first morning in the hotel. You are unsure how easy to go. The turn: an easy restart, decided for you.' },
  { id: 'long_layover', text: 'THE LONG LAYOVER. Hours between flights, a hotel nearby, and energy that is not tired and not awake. You have time, and no idea what to do with it. The turn: something gentle, already decided.' },
  { id: 'new_timezone', text: 'THE WRONG TIMEZONE. It is 5 am here and 11 pm at home. You are wide awake, and unsure whether to move or lie there. The turn: a quiet session, chosen for you.' },
];

const HUMOUR = [
  { id: 'scroll_loop', text: 'THE SEARCH THAT EATS THE PLAN. You scroll the evening before to plan tomorrow\'s session, and forty minutes later you have watched cooking videos and still have no plan.' },
  { id: 'dumbbell_staring', text: 'THE STARING CONTEST. Standing in front of the dumbbells, chest or legs, then both, then neither, until someone needs the bench.' },
  { id: 'start_monday', text: 'THE "I WILL START MONDAY" PROMISE (you tell yourself this, but write it to "you"). Every Monday a brand new plan that lasts until Wednesday.' },
  { id: 'same_three', text: 'THE SAME THREE EXERCISES. Rearranging the same plan and calling it a new programme.' },
  { id: 'wish_someone_said', text: 'WISHING SOMEONE JUST SAID "DO THIS". Not a lecture, not a menu, just a sentence.' },
];

// A narrative lens per reel, rotated like the angles, so two reels do not feel like the same template.
export const STYLES = [
  { id: 'monologue', text: 'a dry inner monologue, short sentences, one thought after the other.' },
  { id: 'two_voices', text: 'a conversation between you and your own brain, alternating lines, the brain being a little lazy and funny.' },
  { id: 'countdown_excuses', text: 'a quick list of excuses that gets more absurd, then the one line that cuts through them.' },
  { id: 'pov', text: 'a "POV:" style opening, then the story as it unfolds second by second.' },
  { id: 'time_stamps', text: 'the story told through times of the day (only times, no workout numbers), each scene a moment later.' },
  { id: 'deadpan_narrator', text: 'a deadpan narrator describing what you are doing as if it were a nature documentary.' },
  { id: 'confession', text: 'a quiet admission in the second person ("Be honest with yourself.") that becomes relief.' },
];

// "pov" addresses the viewer as "you", so it is not offered to first-person (testimony) reels.
export function pickStyle(recent, voice = 'you', rng = Math.random) {
  const pool = voice === 'testimony' ? STYLES.filter((a) => a.id !== 'pov') : STYLES;
  const age = (a) => { const i = recent.indexOf(a.id); return i === -1 ? Infinity : i; };
  const best = Math.max(...pool.map(age));
  const ties = pool.filter((a) => age(a) === best);
  return ties[Math.floor(rng() * ties.length)];
}

// Voice of a reel: the default speaks to the viewer ("you"); a testimony reel is told in first person
// ("I"), all the way through. It is a way to vary the feed, used logically: reels only (a story told by
// someone), at most one per week and never twice within the last three reels, and it stays a story about
// the situation, never a review or a claim of results.
// recent: voice ids of the latest reels, most recent first (this week's included).
export function pickVoice(plan, recent) {
  if (!plan.kind.startsWith('reel')) return 'you';
  return recent.slice(0, 3).includes('testimony') ? 'you' : 'testimony';
}

function poolFor(plan) {
  if (plan.kind === 'reel_workout') return GYM;
  if (plan.kind === 'reel_travel') return plan.variant === 'jet_lag' ? TRAVEL_JET : TRAVEL_ROOM;
  if (plan.kind === 'carousel_humour') return HUMOUR;
  return null;
}

// recent: angle ids, most recent first. taken: ids already used by other posts this week (any pool).
// Picks the angle used longest ago (never used first), random among ties.
export function pickAngle(plan, recent, taken, rng = Math.random) {
  const pool = poolFor(plan);
  if (!pool) return null;
  const free = pool.filter((a) => !taken.has(a.id));
  const from = free.length ? free : pool;
  const age = (a) => { const i = recent.indexOf(a.id); return i === -1 ? Infinity : i; };
  const best = Math.max(...from.map(age));
  const ties = from.filter((a) => age(a) === best);
  return ties[Math.floor(rng() * ties.length)];
}

// How a testimony reel opens and moves, rotated like angles and styles so first-person reels do not all
// start with the same time anchor. Each text is a direction, never wording to copy.
export const OPENERS = [
  { id: 'time_anchor', text: 'open with a loose time reference of your own (a weekday, a season, "back when I started this job", "last time I was away"), never the same phrase twice, then tell it as a past-tense anecdote.' },
  { id: 'in_the_moment', text: 'open in the middle of the moment, present tense ("So I\'m standing there with my bag, and...").' },
  { id: 'admission', text: 'open with a small admission about yourself ("I\'m the kind of person who...", "Okay, I almost skipped it."), then explain how it came to that.' },
  { id: 'habit', text: 'open with something you always do ("Every time I walk in, I do the same thing."), then the one time it broke down.' },
  { id: 'outcome_first', text: 'open with how it ended ("I almost went home without training."), then rewind to how it happened.' },
  { id: 'detail_first', text: 'open with one concrete object or detail ("My gym bag. Packed since Sunday."), then widen out into the story.' },
  { id: 'overheard', text: 'open with something someone said to you or something you told yourself, in quotes-free speech ("A friend asked what I was training. I had no answer."), then the story.' },
  { id: 'question_to_self', text: 'open with a question you asked yourself ("Why do I do this every time?"), then show what you did.' },
];

export function pickOpener(recent, rng = Math.random) {
  const age = (a) => { const i = recent.indexOf(a.id); return i === -1 ? Infinity : i; };
  const best = Math.max(...OPENERS.map(age));
  const ties = OPENERS.filter((a) => age(a) === best);
  return ties[Math.floor(rng() * ties.length)];
}
