/**
 * Every value marked "(default)" in docs/05-rules.md, as listed in docs/10-decisions.md.
 * The owner may change any of these; keep all rule code reading from here.
 */
export const rules = {
  /** §1 Accounts and sign-in */
  accounts: {
    passwordMinLength: 8,
    code: {
      digits: 6,
      ttlMinutes: 10,
      maxWrongTries: 3,
      maxSendsPerHour: 5,
    },
    /**
     * Signed in until Sign out, or this many hours without use, by account type. 30 days for everyone, as in 0.1
     * (owner, 2026-11-16); kept per type so a shorter time for children on shared computers is a one-line change.
     */
    sessionIdleHours: { parent: 30 * 24, self_managed: 30 * 24, parent_managed: 30 * 24 },
    /** Failed password attempts allowed per username/email before sign-in is paused. */
    signInFailures: { max: 10, windowMinutes: 15 },
    /** The step between password and code (or sign-up and verify) expires after this. */
    pendingStepMinutes: 30,
    /**
     * Ages from the date of birth. A self-managed learner under `adult` needs a parent's consent (editions §2.4,
     * M10). "For me" starts at 13 (owner, 2026-11-16); younger learners are set up by a parent. Children a parent
     * adds are `child.min`–`child.max` years old.
     */
    ages: {
      adult: 18,
      learner: { min: 13, max: 120 },
      child: { min: 3, max: 18 },
      /** False stops every under-18 "For me" sign-up (as before M10). */
      under18SelfSignUp: true,
    },
  },

  /**
   * Requests allowed per client IP address in a fixed window (release plan, Phase 1 item 5). These stop
   * scripted guessing and email flooding; real families stay far below them. Per-account limits (code sends,
   * wrong passwords) still apply on top.
   */
  rateLimits: {
    signIn: { max: 30, windowMinutes: 15 },
    codeEntry: { max: 30, windowMinutes: 15 },
    codeSend: { max: 20, windowMinutes: 60 },
    signUp: { max: 10, windowMinutes: 60 },
    passwordReset: { max: 10, windowMinutes: 60 },
    getAccess: { max: 5, windowMinutes: 60 },
    contact: { max: 5, windowMinutes: 60 },
  },

  /**
   * AI cost controls (release plan, Phase 1 item 4). Daily limits are per family, counted in the family's time zone.
   * The monthly budget itself is the AI_MONTHLY_BUDGET_USD setting, so it can change without a release.
   */
  aiLimits: {
    /** Messages a parent sends in track chats (new tracks and updates) per day. */
    chatTurnsPerDay: 40,
    // No daily limit on exams written (owner, 2026-12-10): the allowance and the monthly budget stop them anyway.
    /** The owner is emailed when the month's spend reaches this share of the budget, and again at 100%. */
    budgetWarnAt: 0.8,
    /** While the monthly budget is used up, paused exam writing is retried this often (marking never pauses). */
    budgetRetryMinutes: 60,
    /**
     * AI allowance per account holder for the whole demo (0.2 plan, M7): a running total, not per month. The owner can
     * raise it for one account (parents.ai_limit_usd / students.ai_limit_usd, `npm run ai:allowance`).
     * $5 from 2026-11-16 (owner; was $10): about 15–35 exams with unlimited flashcard practice (README "Running costs").
     */
    perAccountUsd: 5,
    /** The sidebar tracker turns amber from this share of the allowance, and red at 100%. */
    allowanceWarnAt: 0.8,
  },

  /**
   * Closed beta (docs/release-plan.md, Phase 1 item 1) until 0.2, which opens sign-up on both paths (owner,
   * 2026-11-15). Set inviteOnly back to true to close it again: invitations still work.
   */
  access: {
    inviteOnly: false,
    /**
     * Sign-up bot check (owner, 2026-12-12, after spam sign-ups on 2026-12-09): a hidden field people never fill in,
     * and a form sent sooner than this after the page opened is refused.
     */
    signUpMinSeconds: 3,
    /** An invitation link works once, for this many days. */
    invitationDays: 14,
  },

  /**
   * Parent consent for under-18 self-managed learners (editions §2.4, M10). The owner chose to let them practise
   * while consent is pending; "block_until_consent" stops practice until the parent agrees.
   */
  consent: {
    under18Mode: "practise_while_pending" as "practise_while_pending" | "block_until_consent",
    /** The link in the parent's email works for this many days; the learner can send a new one. */
    linkDays: 7,
    /** One reminder to the parent if they haven't answered. */
    reminderAfterDays: 3,
    /** With no answer after this many days, practice pauses until the parent agrees. */
    pauseAfterDays: 30,
  },

  /** Background jobs (exam writing, marking, flashcards, pool top-ups). */
  jobs: {
    /**
     * A job still "running" after this long is taken to have hung and goes back to the queue. Must stay above the
     * longest a job can take: an AI call is cut off after `aiCallTimeoutMinutes` and tried at most twice, and a
     * writer retries a bad reply once, so about 4 x 8 = 32 minutes.
     */
    staleMinutes: 45,
    /** How often the worker looks for hung jobs. */
    sweepEveryMinutes: 5,
    /** One AI request is cut off after this long (the SDK's own default is 10 minutes, retried twice). */
    aiCallTimeoutMinutes: 8,
    /** A job that takes longer than this is logged as slow. */
    slowLogSeconds: 30,
  },

  /**
   * Question pool (roadmap 23, owner 2026-11-18): questions are written in batches and each exam is picked from the
   * track's unused ones with the usual adaptive plan, so exams are ready at once and cost less. Missed questions come
   * back after `rules.exam.repeatWindowExams` exams in new words (written in the next top-up), never word for word.
   */
  pool: {
    /** A top-up brings the unused questions up to about this many exams' worth, and no further. */
    examsAhead: 2,
    /** At most this many questions in one AI call. */
    batchMax: 20,
    /** Top up in the background when fewer unused questions than this remain. */
    lowWater: 10,
    /**
     * Unused questions each topic keeps in stock, by strength, so the next exam's plan can be met without writing
     * while the learner waits (2026-11-20: exam 15 waited 72 s with 150 unused questions, none on the weak topic).
     * A top-up writes only what brings topics up to these and the pool up to `examsAhead`; before, every top-up
     * wrote a full batch and unused questions piled up.
     */
    stockPerTopic: { needs_work: 5, not_tested: 3, strong: 2, revision: 1 },
    /** Also top up when this many missed questions are waiting for a new wording. */
    rewordAfterMisses: 5,
    /** The track's latest prompts the writer is told not to repeat. */
    avoidRecent: 80,
  },

  /**
   * 0.3 Flashcards (docs/plan-0.3-flashcards.md; owner approved the defaults, 2026-11-16). Practice only: cards
   * never change scores, topic strength or goals.
   */
  flashcards: {
    /** Starter deck when a track is created or gets new topics: cards per active topic, and at most this many. */
    starterPerTopic: 6,
    starterMax: 60,
    /** Revision topics (after a restart) get this many each. */
    revisionPerTopic: 2,
    /** A deck never grows past this. */
    deckMax: 200,
    /** After a marked exam, up to this many missed questions (on topics needing work) become cards. */
    missedPerExam: 3,
    /** Cards written when a learner practises and too few are due. */
    topUp: 10,
    /** About this many cards in a session. */
    sessionSize: 10,
    /** Days until a card is due again, by Leitner box 1–5 ("Got it" moves up a box, "Not yet" back to box 1). */
    boxDays: [1, 2, 4, 8, 16],
    /** Points for finishing a session of at least `minCards` cards; at most `maxSessionsPerDay` count per track. */
    points: { perSession: 5, minCards: 8, maxSessionsPerDay: 2 },
    /**
     * Exams and cards rarely repeat each other's wording (owner, 2026-11-16: "rarely", not "never"). The writers are
     * asked to avoid it; an exam paper or a batch of cards with more near-copies than this is written again once,
     * and kept after that. Near-copy: at least `similarity` of the words are shared (after case and punctuation).
     */
    repeats: { maxPerWrite: 1, similarity: 0.8 },
    /** Card lengths the writer must keep to (characters). */
    maxFront: 200,
    maxAnswer: 120,
    maxExplanation: 300,
  },

  /**
   * Pictures (docs/plan-wrong-answer-visuals.md; owner 2026-11-28): after questions or cards are written, the AI
   * draws a short animated picture for those a picture helps. Shown under a wrong answer on the marked paper and on a
   * card's answer side. Drawn with Opus for now; usage to be reviewed after some exams.
   */
  visuals: {
    enabled: true,
    /** Questions and cards described to the AI in one call. */
    batchMax: 10,
    effort: "medium" as "low" | "medium" | "high",
    /** Limits every scene must keep to (domain/visualScene.ts). */
    maxSteps: 5,
    maxItems: 40,
    maxCaption: 140,
    maxLabel: 24,
  },

  /** A drawing per track, on its cards and beside its name (owner, 2027-01-02; domain/trackCover.ts). */
  covers: { enabled: true, effort: "medium" as "low" | "medium" | "high", maxShapes: 40, maxTexts: 3, maxText: 4 },

  /** §3 Goals: "score X / 10 or better in N exams in a row" */
  goal: {
    defaultThreshold: 8, // X
    defaultRunLength: 3, // N
    /**
     * 0.2 (owner, 2026-11-15): the goal also needs every active topic covered. "all_strong": every topic strong
     * (§4). "all_tested": no topic untested and none needing work. "off": the score run only, as in 0.1.
     */
    coverage: "all_strong" as "all_strong" | "all_tested" | "off" | "all_mastered",
    /**
     * Topic mastery (owner, 2026-12-11; docs/plan-topic-mastery.md): tracks created from now on also need every topic
     * mastered, not only strong. Older tracks keep `coverage` (their tracks.goal_coverage is null).
     */
    newTrackCoverage: "all_mastered" as "all_strong" | "all_tested" | "off" | "all_mastered",
  },

  /**
   * Question angles (owner, 2026-12-11; docs/plan-topic-mastery.md): what a question asks of a fact. Papers stay
   * multiple choice and short answers; the angle decides which. A topic climbs the `ladder`: its next question takes
   * the first angle it hasn't answered right yet, so papers move from recognising facts to recalling, applying and
   * explaining them. A topic gets its angles in this order, and a topic answered right at every angle cycles through
   * them again.
   */
  angles: {
    ladder: ["recognise", "recall", "apply", "explain", "exception", "assertion_reason", "picture"] as const,
    /** The type each angle is asked as. "apply" may be either: it follows the paper's type mix. */
    type: {
      recognise: "multiple_choice",
      recall: "short",
      apply: "either",
      explain: "short",
      exception: "multiple_choice",
      assertion_reason: "multiple_choice",
      picture: "multiple_choice",
    } as Record<string, "multiple_choice" | "short" | "either">,
    /** Picture questions are drawn with the question (a figure in the stem); off turns the angle into "apply". */
    pictures: true,
    /** Never on a track's first exam (one picture costs more to write). */
    picturesFromExam: 2,
  },

  /**
   * Topic mastery (owner, 2026-12-11): a topic is mastered when it is strong (§4) and has been answered right at each
   * of `requiredAngles` with a question of at least `minDifficulty`. Tracks whose goal coverage is "all_mastered"
   * need every active topic mastered.
   */
  mastery: {
    requiredAngles: ["recall", "apply", "explain"] as const,
    minDifficulty: 3,
    /**
     * Faster mastery on mastery tracks (owner, 2026-12-12; research "Faster track mastery"): required angles are asked
     * hard from the start, exam 1 counts, and a slot on a topic not yet mastered takes its next missing angle, which
     * sets the question's type. Multiple choice stays at least `minMultipleChoiceShare` of a paper.
     */
    fast: { enabled: true, minMultipleChoiceShare: 0.3 },
  },

  /**
   * Checkpoints (owner, 2026-12-12; docs/plan-checkpoints.md): now and then an exam with two written answers, each
   * covering two topics already tried. The learner types the answer, adds photos of working on paper, or both; the AI
   * marks it point by point. A topic whose points are all met counts as an "explain" answer (rules.mastery).
   */
  checkpoint: {
    enabled: true,
    /** Every nth exam of a track (4, 8, 12…), once `minTopicsTried` topics have been answered. */
    every: 4,
    minTopicsTried: 3,
    /** Multiple choice and short answers on a checkpoint: none (owner, 2026-12-12: "1 or 2 descriptive questions only"). */
    otherQuestions: 0,
    /** Written answers on a checkpoint, each covering `topicsPerAnswer` topics. */
    written: 2,
    topicsPerAnswer: 2,
    /** Marks per written answer: one per marking point. */
    marks: 3,
    /** Written answers are at least this difficult, so a fully met topic counts towards mastery. */
    minDifficulty: 3,
    maxPhotos: 3,
    maxPhotoBytes: 10 * 1024 * 1024,
    maxTextLength: 2000,
    /** Shown on Today's card. */
    minutes: 15,
  },

  /**
   * Learn first (owner, 2026-12-30; docs/plan-learn-first.md): a chapter not taught in class yet is taught in parts of a
   * few topics, each followed by an easier exam. The aim is a basic to average understanding, so its goal is low.
   */
  learnFirst: {
    enabled: true,
    topicsPerPart: 3,
    checksPerTopic: 2,
    /** The exam after a part: its length, how much is multiple choice (owner, 2027-01-02: half; was 0.7), and how much is on the part just taught. */
    questions: 10,
    multipleChoiceShare: 0.5,
    newPartShare: 0.6,
    /**
     * Once every part is taught, and in a round on weak topics (owner, 2027-01-02): exams between the easier ones and
     * normal ones, mostly answers from memory.
     */
    bridge: { multipleChoiceShare: 0.3, minDifficulty: 2, maxDifficulty: 3 },
    /**
     * "Basics done" (owner, 2027-01-02): a bridge exam at `threshold` or more, with at least `shortShare` of its short
     * answers right, on this many different days, and every topic answered right once.
     */
    goal: { threshold: 5, exams: 2, shortShare: 0.5 },
    /** The first normal exams after it stay at the bridge level: after the chapter, and after a round on weak topics (mostly on those). */
    gentleExams: { chapter: 2, weakRound: 1 },
    /**
     * Recall (owner, 2027-01-02; domain/recall.ts): short questions from memory after a part's lessons. A miss comes
     * back after `gap` other questions until right `rightAfterMiss` times; after `maxMisses` it waits for another day.
     * Missed facts return after `days` (the learner's days), at most `perDay` a day.
     */
    recall: { factsPerTopic: 2, maxAnswer: 120, maxTyped: 300, gap: 3, rightAfterMiss: 2, maxMisses: 4, days: [1, 3, 7], perDay: 6, triesPerDay: 2 },
    /** About how long a part's lessons take, shown on the card. */
    minutesPerPart: 20,
    /** A topic's explanation, characters in all. */
    maxExplain: 900,
    /**
     * "Teach me this first" on a track with some progress teaches its weakest topics instead of the whole chapter (owner,
     * 2026-12-31): after this many normal exams, with this share of the topics asked, `topics` of them at a time.
     */
    weak: { afterExams: 3, askedShare: 0.5, topics: 3, mistakesPerTopic: 4 },
    /**
     * Fast + Learner Track (owner, 2027-01-02): the same lessons at speed, with a shorter exam after each part, then Fast
     * Track exams by themselves: no "Basics done" and no second day.
     */
    quick: { questions: 6 },
  },

  /**
   * How long each track type takes (owner, 2027-01-02), shown when choosing one and on "Your plan". Estimates: two
   * finished 12-topic tracks took 8 and 10 exams of 5 to 7 minutes.
   */
  trackTypes: {
    /** Fast Track in one go, hours per topic (from, to). */
    fastHoursPerTopic: [1 / 6, 1 / 4] as const,
    /** A part on Fast + Learner Track, and the exams after the parts, per topic. */
    quickMinutesPerPart: 30,
    quickExamMinutesPerTopic: 10,
    /** A part on Learner Track, its exam included. */
    learnerMinutesPerPart: 35,
  },

  /**
   * Expected score (owner, 2027-01-02; domain/expectedScore.ts): what the learner would get if the exam on the chapter were
   * now. Each topic's last `window` answers, multiple choice weighing less than typed ones, pulled towards `prior` by
   * `priorWeight` answers' worth; a topic never asked counts as `unasked`. Set by replaying marked exams; on
   * 2027-01-02 `window` went from 8 to 5 and `priorWeight` from 1.5 to 1, as old mistakes held the score down (§4a).
   */
  expectedScore: { enabled: true, window: 5, multipleChoiceWeight: 0.7, prior: 0.6, priorWeight: 1, unasked: 0.3, max: 0.95 },

  /** §2 Tracks */
  track: {
    maxTopics: 12,
    maxNameLength: 80,
  },

  /** Track chat (2e, 2f, 2j) */
  chat: {
    maxFilesPerMessage: 10,
    maxPdfBytes: 15 * 1024 * 1024,
    /** Images are resized in the browser to this long edge before upload. */
    imageMaxEdgePx: 2000,
  },

  /** §4 Building exams */
  exam: {
    maxQuestions: 10,
    /** Owner decision (M3): multiple choice and short answers only in 0.1. */
    types: ["multiple_choice", "short"] as const,
    minMultipleChoiceShare: 0.5,
    /** Share of questions per topic strength in later exams. */
    mix: { needsWork: 0.5, notTested: 0.3, strong: 0.2 },
    revisionQuestionsPerExam: 2,
    /** No identical question within this many exams, unless it is a deliberate retry of a miss. */
    repeatWindowExams: 3,
    /**
     * End-game papers (owner, 2026-12-02): near the end of a track, when only a few active topics aren't strong yet,
     * the next exam is a short paper on those topics plus `strongQuestions` repeats from strong ones. "A few" grows
     * with the track: `topicsLeftShare` of its active topics, rounded, and never fewer than `minTopicsLeft` (10 or 12
     * topics: 2; 13 or 14: 3). The topics left get `questionsPerTopicLeft` each, at least `minWeakQuestions` in all.
     * The score is out of 10 as usual (rules §6) and counts towards the goal. Not used while coverage is "off".
     */
    endGame: { enabled: true, minTopicsLeft: 2, topicsLeftShare: 0.2, minStrongTopics: 2, questionsPerTopicLeft: 2, minWeakQuestions: 4, strongQuestions: 2 },
  },

  /**
   * Test prep (owner, 2026-12-10; docs/plan-test-prep.md): on a track that reached its goal, the learner presses
   * Test prep before a real test. Round 1 is a paper on the topics hardest over the track's whole history (every
   * miss counts, recent ones more: each exam back weighs `recencyDecay` as much), with up to `retries` new wordings
   * of questions missed before and `harderShare` of harder questions on topics never missed (more when the hard topics
   * are few: none gets over `maxPerTopic`).
   *
   * Then practice rounds until ready, with no limit on rounds (owner, 2026-12-10): every weak topic (missed in its last
   * `weakWindow` answers, or never answered) must be answered right `clearStreak` times in a row; each round asks `perTopic` questions on each
   * topic not yet cleared (`round.min` to `round.max` questions, topped up with cleared topics). A topic missed in
   * `stuckAfter` rounds in a row gets a "How it works" note and one question a level easier (easier questions don't
   * count towards clearing). When every weak topic is cleared, a mock test of `mock.questions` on all topics: at the
   * track's goal score or above the learner is ready; mock tests keep coming (practice on what they missed first)
   * until one gets full marks. The sheet lists the points most often got wrong, from the latest `sheet.missesRead`
   * misses; it is written again when the first mock test opens.
   */
  /**
   * A fact from history before an exam paper (owner, 2026-12-11; defaults). Shown before every `everyNthExam`th exam
   * on a track (never the first, never a test prep round), at most once a day per track, each fact once.
   */
  facts: {
    enabled: true,
    everyNthExam: 3,
    /** Shown on the marking page (owner, 2026-12-12), picked only for a paper handed in this recently. */
    pickWithinMinutes: 10,
    /** Facts written per topic, and per track in all. */
    perTopic: 2,
    maxPerTrack: 12,
    /** Written once the track has this many marked exams, so a track given up after one exam costs nothing. */
    afterExams: 1,
    maxTitle: 70,
    maxBody: 420,
    /** Wikimedia Commons: candidates shown to the AI, and the licences a picture may have. */
    pictureCandidates: 5,
    licences: ["public domain", "pd", "cc0", "cc by", "cc by-sa"],
    /** Pause between Commons requests (their rate limits). */
    commonsDelayMs: 1500,
  },

  testPrep: {
    questions: 10,
    retries: 2,
    /** At most this many questions on one topic; the rest go to harder questions on the other topics. */
    maxPerTopic: 4,
    harderShare: 0.1,
    recencyDecay: 0.85,
    clearStreak: 2,
    /** A topic is weak when missed in its last this-many answers before test prep (owner, 2026-12-10; was: ever missed). */
    weakWindow: 5,
    perTopic: 2,
    round: { min: 4, max: 10 },
    stuckAfter: 2,
    mock: { questions: 10 },
    sheet: { minPoints: 3, maxPoints: 8, missesRead: 24 },
  },

  /** §4 Topic strength */
  topicStrength: {
    window: 5, // last N questions on the topic
    minAnswered: 3,
    strongShare: 0.8,
    /**
     * Once strong, a topic stays strong until its share of the last `window` falls below this (owner, 2026-12-02):
     * one miss (3 of 5) no longer undoes it, only a second (2 of 5). Checked after each exam, as marking does.
     */
    keepStrongShare: 0.6,
  },

  /**
   * The missing piece (owner, 2026-12-02): after each marked exam, a topic that keeps slipping is checked for a
   * repeated mistake, and the parent is emailed when one is found and again when the topic turns strong. A topic is
   * checked when the track has had `warmupExams` marked exams, the topic isn't strong, the newest exam missed it,
   * and its last `window` answers hold at least `minMisses` misses from at least `minMissExams` different exams.
   * The AI then decides whether those misses share one mistake. A topic checked with no shared mistake isn't checked
   * again for `cooldownExams` exams. One open missing piece per track at a time; up to `maxMisses` misses are sent.
   */
  missingPiece: {
    enabled: true,
    warmupExams: 5,
    window: 8,
    minMisses: 2,
    minMissExams: 2,
    cooldownExams: 3,
    maxMisses: 8,
    /** The AI reads the topic's last `maxMisses` misses that have an answer, looking back over this many misses. */
    recentMissesRead: 30,
  },

  /** §5 Paper layout */
  paper: {
    minFontPx: 16,
  },

  /**
   * §5a Rushed papers (owner, 2026-11-26): a paper can be handed in only with at least this share of its questions
   * really answered (blank and keyboard-mash answers don't count), and not before this many seconds per answer
   * since it was started.
   */
  rushGuard: {
    minAnsweredShare: 0.5,
    minSecondsPerAnswer: 10,
    /** A checkpoint's written answer takes longer to write (owner, 2026-12-12). */
    minSecondsPerWritten: 60,
  },

  /** §6 Marking */
  marks: {
    multipleChoice: 1,
    short: 1,
    /** Written answers on a checkpoint use rules.checkpoint.marks. */
    long: { min: 2, max: 3 },
    scoreOutOf: 10,
  },

  /**
   * Humanities marking (owner, 2026-12-15): on these subjects a short answer is marked for its idea, not the textbook's
   * wording; any valid point that is true and relevant counts, even if the chapter doesn't give it; a question asking
   * for several things gets a mark per part. Matched against the subject in the track name ("Geography: …"), case
   * ignored, when the track has no stored style.
   */
  subjects: {
    humanities: ["Geography", "History", "Civics", "History and civics", "Political science", "Economics", "Social", "Social studies", "Social science", "Social sciences", "SST", "EVS", "Environmental studies", "Sociology"],
    /**
     * Second languages (owner, 2026-12-26; docs/plan-second-language.md): written in the language itself; a question on a
     * form (spelling, gender, sandhi…) needs that form right, a question on meaning is marked for the idea. English is
     * not listed: it is the learners' first language at school. The value is the language's code, for the page's `lang`.
     */
    languages: {
      Hindi: "hi", हिंदी: "hi", हिन्दी: "hi", Sanskrit: "sa", संस्कृत: "sa", Marathi: "mr", मराठी: "mr", Bengali: "bn", Gujarati: "gu", Punjabi: "pa",
      Tamil: "ta", Telugu: "te", Kannada: "kn", Malayalam: "ml", French: "fr", German: "de", Spanish: "es",
    } as Record<string, string>,
    /** Most parts (marks) a humanities or language short answer may ask for. */
    maxShortParts: 3,
  },

  /** §6a "Check this mark again" (owner, 2026-12-31): once per question, on demand. */
  recheck: {
    enabled: true,
    /** Checks a learner's exams can have in 24 hours, whoever asks. */
    perDay: 20,
    /** Characters in "Why do you think it's right?". */
    maxNote: 300,
  },

  /** §7 Suggestions on the Today tab */
  suggestions: {
    max: 3,
    order: ["nearestTestDate", "longestSincePractice", "mostWeakTopics"] as const,
  },

  /** §8 Points and levels */
  points: {
    finishExam: 10,
    perCorrect: 2,
    perCorrectCap: 20,
    perExtraCorrectVsLast: 5,
    weakTopicBecomesStrong: 10,
    perfectBonus: 10,
    streak: { firstExamOfDay: 5, fromDay: 7, firstExamOfDayLong: 10 },
    /** Full points for the first N exams a day; after that only correct answers score. */
    fullPointsExamsPerDay: 5,
    levels: [
      { name: "Explorer", at: 500 },
      { name: "Trailblazer", at: 2_000 },
      { name: "Champion", at: 5_000 },
      { name: "Mastermind", at: 10_000 },
      { name: "All-rounder", at: 20_000 },
    ],
  },

  /** §9 Activity charts */
  activity: {
    barDays: 7,
    gridWeeks: 26,
    /** Shade index for 0, 1, 2, 3 and 4+ exams. */
    maxShade: 4,
    /**
     * Time spent writing exams: the gap between two moves on a paper (start, each answer saved, submit) counts up to
     * this many minutes, so a paper left open overnight doesn't count the night (owner, 2026-11-24). Lessons too: the
     * gap between two moves on their pages (owner, 2027-01-01).
     */
    writingGapMinutes: 15,
    /** Roughly how long an exam takes, a question: "10 questions, about 10 min" on its card. */
    minutesPerQuestion: 1,
    /** Lines on the Activity page at a time; "Show earlier" adds as many. */
    logPage: 30,
  },

  /**
   * Daily email to parents about yesterday's practice (owner, 2026-12-17; docs/plan-daily-email.md). Parked: built
   * but off until the owner turns it on. Sent at `sendHour` in the recipient's time zone, covering the day before;
   * after `latestHour` a missed day is skipped rather than sent late. No email on a day nobody practised.
   */
  dailyEmail: {
    enabled: true,
    sendHour: 7,
    latestHour: 12,
    tickMinutes: 15,
    /** From this many marked exams on a track in a day, a line compares the first 3 with the last 3. */
    firstLastFrom: 6,
    /** Scores per row in the email's score strip. */
    stripPerRow: 10,
  },
} as const;

export type Rules = typeof rules;
