/** Centralized user-visible copy for Scrip Web guided setup, errors, health, and updates (Section 8.3–8.5, 9, Tracks M3). */

export const COPY = Object.freeze({
  privacy: Object.freeze({
    paragraph1Prefix:
      "Your notes stay in your private GitHub repo. This website does not store them. " +
      "To find topics in your notes, Scrip sends them to Google's Gemini. " +
      "On Google's free tier, Google may use that text to improve its products, and people may review it. " +
      "If that is not OK, turn on billing for your Gemini key; paid use is not used that way. ",
    termsLinkLabel: "Read Google's terms",
    paragraph2:
      "The access key you give this website can read your private notes and post to your issues. " +
      "Keep it private and let it expire.",
  }),

  welcome: Object.freeze({
    eyebrow: "GUIDED SETUP",
    title: "Your private daily reading agent.",
    lines: Object.freeze([
      "Scrip picks three AI, ML, or finance reads each morning and saves your short reflections.",
      "Your open questions shape what Scrip finds for you tomorrow.",
      "Everything lives in your own private GitHub repo at zero cost.",
    ]),
    needs: "You need: a free GitHub account and a free Google account. About 10 minutes. Three short trips to GitHub.",
    startBtn: "START",
    signInLink: "Already set up? Sign in",
    advancedLink: "I know what I'm doing (README)",
  }),

  steps: Object.freeze([
    Object.freeze({
      id: "step1",
      number: 1,
      total: 6,
      timeLeft: "About 8 min left",
      title: "Make your private copy",
      intro: "First, copy the Scrip template into your own GitHub account.",
      instructions: Object.freeze([
        "Click Open GitHub below.",
        "Keep yourself as the owner and name it scrip.",
        "Choose Private so nobody else can read your notes.",
        "Click Create repository, then type your repo name below.",
      ]),
      openBtn: "Open GitHub",
      repoLabel: "Your repository (username/name)",
      repoPlaceholder: "yourname/scrip",
      honestLimit: "We can't verify this repo yet until you connect your access key in step 3.",
      nextBtn: "I created it",
      stuck: Object.freeze([
        "Can't see the Private option? Personal GitHub accounts get free private repos — check that you are signed in.",
        "Repo name taken? Any name works, like scrip-reading. Just type username/scrip-reading below.",
        "Created it under an organization? Scrip works with personal accounts only. Create it under your own username.",
      ]),
    }),
    Object.freeze({
      id: "step2",
      number: 2,
      total: 6,
      timeLeft: "About 6 min left",
      title: "Add your free Gemini key",
      intro:
        "A secret is a private setting that only your repo can read. This website never sees your key.",
      actions: Object.freeze({
        getKeyBtn: "Get a free key",
        copyNameBtn: "Copy GEMINI_API_KEY",
        openSecretsBtn: "Open the secrets page",
      }),
      honestLimit: "We'll check the key for you in step 4.",
      nextBtn: "I added it",
      stuck: Object.freeze([
        "Where do I paste it? On GitHub, put GEMINI_API_KEY in Name and your Google key in Secret, then click Add secret.",
        "Google AI Studio asks for a project? Click Create API key in a new project — no credit card is needed.",
        "Made a typo? You can update GEMINI_API_KEY on the same secrets page anytime.",
      ]),
    }),
    Object.freeze({
      id: "step3",
      number: 3,
      total: 6,
      timeLeft: "About 4 min left",
      title: "Connect this website",
      intro:
        "An access key lets this website read your private repo and post comments. Choose how long it lasts below (default 90 days).",
      instructions: Object.freeze([
        "Click Create access key below (permissions are pre-filled).",
        "Under Repository access, choose Only select repositories and pick your Scrip repo.",
        "Leave everything else unchanged, click Generate token, and paste it below.",
      ]),
      createKeyBtn: "Create access key",
      tokenLabel: "Paste your GitHub access key",
      checkBtn: "Save and check",
      stuck: Object.freeze([
        "Key can't see your repo? Make sure you chose Only select repositories and picked your Scrip repo.",
        "Repo is public? Open Settings, General, Danger Zone, Change visibility, and choose Private.",
        "GitHub rejected the key? Check for extra spaces or generate a fresh one.",
      ]),
    }),
    Object.freeze({
      id: "step4",
      number: 4,
      total: 6,
      timeLeft: "About 3 min left",
      title: "Check everything",
      intro: "We'll ask your repo to test itself. This takes about a minute.",
      runCheckBtn: "Run self-check",
      retryBtn: "Check again",
      polling: "Waiting for your repo to reply (checking every 4 seconds)...",
      nextBtn: "Continue",
      stuck: Object.freeze([
        "No reply after 3 minutes? Open your repo's Actions tab to see if workflows are enabled.",
        "Gemini check failed? Verify GEMINI_API_KEY in Settings, Secrets and variables, Actions.",
        "Sample feed warning? That is non-blocking — you can still continue.",
      ]),
    }),
    Object.freeze({
      id: "step5a",
      number: 5,
      total: 6,
      timeLeft: "About 2 min left",
      title: "What are you curious about?",
      intro: "Pick one interest or combine both. You can adjust the split later with /split.",
      trackCards: Object.freeze([
        Object.freeze({
          id: "ai-ml",
          title: "AI and Machine Learning",
          desc: "LLMs, agents, ML systems, and research papers from verified blogs and arXiv.",
        }),
        Object.freeze({
          id: "finance",
          title: "Finance and Markets",
          desc: "Macro, central banking, markets, valuation, and quant research.",
        }),
        Object.freeze({
          id: "both",
          title: "Both",
          desc: "Mix AI & ML and Finance in your daily picks, steered to your chosen split.",
        }),
      ]),
      splitHeading: "How much of each?",
      splitPresets: Object.freeze([
        Object.freeze({ id: "50-50", label: "50 / 50", aiMlPct: 50 }),
        Object.freeze({ id: "70-30", label: "70 / 30 (More AI & ML)", aiMlPct: 70 }),
        Object.freeze({ id: "30-70", label: "30 / 70 (More Finance)", aiMlPct: 30 }),
      ]),
      nextBtn: "Continue",
      stuck: Object.freeze([
        "Not sure? Pick Both at 50/50 — you can rebalance anytime by commenting /split ai-ml 70 on any Scrip issue.",
        "Single-track setups only fetch feeds and papers for that track.",
      ]),
    }),
    Object.freeze({
      id: "step5b",
      number: 6,
      total: 6,
      timeLeft: "About 1 min left",
      title: "Make it yours",
      intro: "Choose your starting feeds and topics for each track. You can change any of these later.",
      trackPresets: Object.freeze({
        "ai-ml": Object.freeze([
          Object.freeze({
            id: "default",
            title: "AI & ML default",
            desc: "Eight verified AI/ML blogs plus arXiv cs.LG, cs.AI, cs.CL, and stat.ML papers.",
          }),
          Object.freeze({
            id: "research-only",
            title: "Research only",
            desc: "arXiv AI and ML papers only plus any feeds you add.",
          }),
        ]),
        finance: Object.freeze([
          Object.freeze({
            id: "india",
            title: "India first",
            desc: "Five Indian finance sources plus two global feeds (80/20 mix).",
            defaultMix: "india_heavy",
          }),
          Object.freeze({
            id: "global",
            title: "Global",
            desc: "Fewer sources for now, so expect more research papers.",
            defaultMix: "global_heavy",
          }),
          Object.freeze({
            id: "blank",
            title: "Start blank",
            desc: "arXiv research papers only plus any feeds you add.",
            defaultMix: "balanced",
          }),
        ]),
      }),
      regionMixOptions: Object.freeze([
        Object.freeze({ id: "india_heavy", label: "India first (80/20)" }),
        Object.freeze({ id: "balanced", label: "Balanced (50/50)" }),
        Object.freeze({ id: "global_heavy", label: "Global first (20/80)" }),
      ]),
      levelOptions: Object.freeze([
        "learning the basics",
        "curious generalist",
        "experienced",
      ]),
      interestsPlaceholders: Object.freeze({
        "ai-ml": "Example: LLMs, agents, inference efficiency, and mechanistic interpretability",
        finance: "Example: Indian banking, bond yields, and valuation case studies",
      }),
      startBtn: "Start my Scrip",
      progressRunning: "Setting up your Scrip and fetching your first picks (about 3 to 5 minutes)",
      progressSlow: "Taking longer than usual — you can check live progress in your Actions tab.",
      progressConfirming: "Confirming your first picks...",
      stuck: Object.freeze([
        "Pick at least 3 topics per active track to enable Start my Scrip.",
        "Extra sources must be HTTPS RSS or Atom feed URLs (up to 5).",
        "Taking more than 5 minutes? Check the Actions tab for Scrip On Setup.",
      ]),
    }),
  ]),

  // Section 8.4 verbatim error recovery table (zero emoji)
  errors: Object.freeze({
    repoNotFound: Object.freeze({
      message: "We can't find that repo. Check the spelling, or that you created it under your own account.",
      fix: "Check the username/repo spelling in Step 1 and try again.",
    }),
    repoPublic: Object.freeze({
      message:
        "Your repo is public, so anyone could read your notes. " +
        "On GitHub open Settings, then General, then Danger Zone, then Change visibility, and choose Private. " +
        "Then press Check again.",
      fix: "Change visibility to Private in GitHub Settings, then press Check again.",
    }),
    repoOrgOwned: Object.freeze({
      message: "Scrip works with personal accounts only. Create the copy under your own username.",
      fix: "Go back to Step 1 and create the copy under your personal username.",
    }),
    wrongUser: Object.freeze({
      message: "This key belongs to a different GitHub account. Create it while signed in as the repo owner.",
      fix: "Sign into GitHub as the repo owner and create a new access key.",
    }),
    tokenCannotSeeRepo: Object.freeze({
      message: "Your key can't see this repo. Make a new key and choose this repo under 'Only select repositories'.",
      fix: "Click Create access key and select your Scrip repo under Only select repositories.",
    }),
    tokenRejected: Object.freeze({
      message: "GitHub rejected the key. It may have a typo or have expired. Make a new one.",
      fix: "Generate a fresh access key and paste it without extra spaces.",
    }),
    tokenCannotWriteIssues: Object.freeze({
      message: "Your key can read but not write. Make a new key with Issues set to Read and write.",
      fix: "Click Create access key and keep Issues set to Read and write.",
    }),
    geminiSecretMissing: Object.freeze({
      message: "The secret `GEMINI_API_KEY` isn't set. Add it, then check again.",
      fix: "Open your repo secrets page, add GEMINI_API_KEY, then press Check again.",
    }),
    geminiKeyInvalid: Object.freeze({
      message: "Your Gemini API key was rejected by Google AI Studio.",
      fix: "Create a valid key in Google AI Studio, update GEMINI_API_KEY, and check again.",
    }),
    geminiModelUnavailable: Object.freeze({
      message: "A configured Gemini model is unavailable for your key.",
      fix: "Check your Google AI Studio key access or update Scrip to the latest release.",
    }),
    geminiRateLimited: Object.freeze({
      message: "Google is busy. Wait a minute and press Check again.",
      fix: "Wait one minute and click Check again.",
    }),
    sampleFeedFailed: Object.freeze({
      message: "One news source didn't answer. Scrip will retry daily.",
      fix: "Warning only — you can continue.",
    }),
    timedOut: Object.freeze({
      message: "Your repo didn't answer in time.",
      fix: "Open your Actions tab to check if workflows are enabled or still running, then retry.",
    }),
    offline: Object.freeze({
      message: "You're offline. We'll retry when you're back.",
      fix: "Reconnect to the internet and press Retry.",
    }),
  }),

  health: Object.freeze({
    running: (timeStr) => `Scrip is running. Last run ${timeStr} today`,
    failed: "Last run failed. See why",
    noRunYet: "No run yet today",
    waiting: "Waiting for today's run",
  }),

  update: Object.freeze({
    bannerText: (version) => `Scrip ${version} is available. What's new`,
    buttonLabel: "UPDATE",
    dialogTitle: (version) => `Update Scrip to ${version}?`,
    polling: "Posting /update and waiting for Scrip to confirm...",
    success: (version) => `Updated! Your next run will use ${version}.`,
  }),

  deliveryTime: Object.freeze({
    eyebrow: "CHANGE DELIVERY TIME",
    title: "Pick when your daily picks arrive",
    note: "GitHub schedules run in UTC (times landing on :00 or :30 UTC move 3 minutes earlier to avoid peak delays). Regions with daylight saving time shift by an hour.",
    editBtn: "Edit daily.yml on GitHub",
  }),

  expiredKey: Object.freeze({
    eyebrow: "ACCESS KEY EXPIRED",
    title: "Your access key has expired. Make a new one (30 seconds)",
    desc: "Choose how long your new access key lasts (30, 90, or 180 days) to keep your private repo safe.",
    createBtn: "Create a new access key",
    signInBtn: "Back to Sign In",
  }),


  handoff: Object.freeze({
    cardTitle: "Use Scrip on another device",
    createBtn: "Create link",
    doneBtn: "Done",
    warning:
      "Send the link and the code in different ways, for example the link in a message and the code read aloud. Anyone with both can use your key. Delete the message afterwards.",
    honestScope:
      'All devices share one key. "Sign out" removes the key from this device only. To cut off every device, delete the key in GitHub.',
    tokenSettingsLabel: "Manage your GitHub tokens",
    pasteLabel: "Have a link from another device?",
    pastePlaceholder: "Paste the #connect=... link here",
    wrongCode: "That code doesn't match. Check it and try again.",
    expired: "This link expired. Make a new one on your other device.",
    locked: "Too many wrong codes for this link. Make a new link on your other device.",
    cryptoUnavailable:
      "Multi-device hand-off is unavailable in this browser because WebCrypto (crypto.subtle) is not enabled.",
    lifetimeNote: (days) =>
      `You'll sign in again after ${days} days. To avoid making a new key, use 'Use Scrip on another device'.`,
    passwordManagerHint:
      "GitHub shows a key only once. To use Scrip on another device, use 'Use Scrip on another device' in Settings, or save the key in your password manager.",
  }),

  firstUseTour: Object.freeze({
    welcomeBanner: "Your first picks are in. Open one to start.",
    skipBtn: "Skip tour",
    cards: Object.freeze([
      Object.freeze({ title: "Read one thing", body: "Pick one article or paper from TODAY. Skip anything that does not interest you." }),
      Object.freeze({ title: "Write two lines", body: "Jot down what clicked and what stayed fuzzy. Scrip saves it as a clean Markdown note." }),
      Object.freeze({ title: "Your gaps shape tomorrow", body: "Every gap becomes a curiosity thread that steers tomorrow's picks." }),
    ]),
    homeScreenTip: "Tip: On your phone, tap Share -> Add to Home Screen to open Scrip like an app.",
  }),
});
