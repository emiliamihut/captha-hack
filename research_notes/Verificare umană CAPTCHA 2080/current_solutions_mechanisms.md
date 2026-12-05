# How today's CAPTCHA / bot-detection / human-verification products work: signals, architectures, trust models (as of Dec 2026)

Legend used below: **[OLDER]** = source predates 2023 (still the canonical description unless noted). **[VENDOR CLAIM]** = marketing or self-reported number, not independently verified. **[SNIPPET]** = taken from a search-result summary of the cited page, not from a full fetch of that page. **[3RD-PARTY RE]** = reverse-engineering writeup by scraping/bypass vendors, not confirmed by the product vendor.

## 1. Google reCAPTCHA v2 / v3 / Enterprise (since Apr 2026 part of "Google Cloud Fraud Defense"): what feeds the risk score, how v3 scoring works, what Enterprise adds

### Takeaway
reCAPTCHA is a Google-hosted risk engine. A JS or mobile SDK collects passive client telemetry, Google issues an encrypted token, and the site's backend gets a 0.0–1.0 score plus reason codes. Visible challenges (checkbox, image grids, and since July 2026 a QR-code "human in the loop" challenge on the user's phone) are only one way to act on that score. Google does not publish its signal list. What is documented or established in court: a `_GRECAPTCHA` cookie, IP, referrer, OS and browser data, mouse movements and keystrokes, dwell time, device settings and a unique ID. Academic work finds that v2 leans heavily on cookies and browser history. Since 22 Apr 2026 reCAPTCHA is the "core bot defense pillar" of Google Cloud Fraud Defense, which adds AI-agent identification (Web Bot Auth, SPIFFE), an agent policy engine and the QR challenge.

### Cited Findings
**v3 scoring mechanics**
- v3 returns a score from 0.0 to 1.0: "1.0 is very likely a good interaction, 0.0 is very likely a bot". The default threshold is 0.5. Google suggests running without enforcement first and reviewing traffic in the admin console. — [Google reCAPTCHA v3 docs](https://developers.google.com/recaptcha/docs/v3)
- Scores adapt to each site: "reCAPTCHA learns by seeing real traffic on your site", so staging and production scores can differ. The v3 page does **not** list the signals behind the score. — [Google reCAPTCHA v3 docs](https://developers.google.com/recaptcha/docs/v3)
- Developers tag each execution with an "action" name (for example `submit`). Actions drive "adaptive risk analysis based on each action's context" and a per-action breakdown. The backend must check that the returned action matches the one expected. — [Google reCAPTCHA v3 docs](https://developers.google.com/recaptcha/docs/v3)
- Tokens "expire after two minutes". Verification returns `success`, `score`, `action`, `challenge_ts`, `hostname` and `error-codes`. — [Google reCAPTCHA v3 docs](https://developers.google.com/recaptcha/docs/v3)
- Google recommends loading v3 "in the background of pages for analytics" and on many actions. This maximises telemetry. Low scores should lead to step-up responses (2FA, email verification, moderation) rather than outright blocks. — [Google reCAPTCHA v3 docs](https://developers.google.com/recaptcha/docs/v3)

**Platform and architecture (Enterprise → Fraud Defense)**
- Current docs call it "a fraud and abuse prevention platform for bot, account, and transaction protection across the agentic web". Each assessment returns a 0.0–1.0 risk score with reason codes. The client gets an encrypted token, and the backend submits it via `assessments.create`. Client SDKs "collect signals as the page or app loads". There are three tiers (Essentials, Premium, Enterprise), plus "password defense" and MFA, and Enterprise can tune a site-specific model. — [Fraud Defense / reCAPTCHA overview](https://docs.cloud.google.com/recaptcha/docs/overview)
- Release-note timeline:
  - 20 Feb 2025: "reCAPTCHA SMS defense (formerly SMS toll fraud protection)" reaches GA.
  - 28 Aug 2025: "Transaction Defense Reasons" reaches GA.
  - 28 Oct 2025: policy-based challenge keys reach GA. They trigger challenges by score threshold and difficulty.
  - 30 Jan 2026: the updated Mobile SDK "improves the risk score".
  - 22 Apr 2026: "reCAPTCHA is part of Google Cloud Fraud Defense".
  - 24 Jul 2026: Policy Engine, Universal keys and challenge policies enter Preview, along with an "AI-resistant QR code challenge".
  - 29 Jul 2026: an Agent overview dashboard distinguishes "verified agents from suspected agents".
  - 25 Aug 2026: iOS SDK 18.10.0-beta01 adds macOS desktop and tvOS.
  - Source: [reCAPTCHA release notes](https://docs.cloud.google.com/recaptcha/docs/release-notes)
- The Fraud Defense launch post (22 Apr 2026, Google Cloud Next '26) says:
  - Fraud Defense is "a comprehensive platform designed to verify the legitimacy of bots, humans, and AI agents", and "reCAPTCHA will continue to be the core bot defense pillar".
  - A new dashboard covers agentic activity: "integrating with industry standards such as Web Bot Auth and SPIFEE [sic, SPIFFE], as well as using traditional methods, to identify, classify, and analyze agentic traffic, and connecting agent and human identities".
  - A policy engine can "allow and block agents and users based on conditions that include risk scores, automation types, and agent identity".
  - A "new QR code-based challenge" requests "humans to be in the loop" in order "to prove human presence".
  - Signals are described only as "the same global signals that protect Google's own ecosystem" and a "massive fraud intelligence graph".
  - Source: [Google Cloud blog, Fraud Defense launch](https://cloud.google.com/blog/products/identity-security/introducing-google-cloud-fraud-defense-the-next-evolution-of-recaptcha)
- **[VENDOR CLAIM]** The same post says the graph "protects 50% of Fortune 100 companies and over 14 million domains" and reports a "51% average reduction" in account takeover (ATO). It also says existing reCAPTCHA customers are "automatically Fraud Defense customers, with no migration required… no change to pricing". — [Google Cloud blog](https://cloud.google.com/blog/products/identity-security/introducing-google-cloud-fraud-defense-the-next-evolution-of-recaptcha)
- InfoQ reports that Fraud Defense delivers risk scores and reason codes through the existing reCAPTCHA APIs. **[SNIPPET]** — [InfoQ, May 2026](https://infoq.com/news/2026/05/cloud-fraud-defense-recaptcha/)

**What Enterprise adds beyond bot scoring**
- **Account defender:**
  - Builds "a site-specific behavioral model" of each user "over a period of time". It needs the script on all pages ("passive collection of horizontal telemetry data"), action names (`LOGIN`, `PASSWORD_RESET`…), a stable `accountId` (deterministic encryption or HMAC-SHA256 recommended), and annotations (`CORRECT_PASSWORD`, `PASSED_TWO_FACTOR`, `LEGITIMATE`/`FRAUDULENT`).
  - Labels: `SUSPICIOUS_LOGIN_ACTIVITY`, `SUSPICIOUS_ACCOUNT_CREATION`, `RELATED_ACCOUNTS_NUMBER_HIGH` and `PROFILE_MATCH`. `PROFILE_MATCH` means a trusted device profile, established after MFA.
  - The Enterprise ATO score uses `riskReasons` such as `CLIENT_HISTORICAL_BOT_ACTIVITY`, `ACCOUNT_IN_LARGE_RELATED_GROUP`, `CLIENT_ACCESSED_MANY_ACCOUNTS` and `DISPOSABLE_EMAIL_DOMAIN`, and `trustReasons` such as `ACCOUNT_HISTORY_REPUTABLE`. Suggested thresholds are 0.5, 0.7 and 0.9.
  - Source: [Account defender docs](https://docs.cloud.google.com/recaptcha/docs/account-defender)
- **Password leak detection ("password defense"):**
  - The client computes a username SHA-256 hash prefix (the "First 26 bits"), which partitions the breach database, and a Scrypt credential hash, which it encrypts.
  - Google returns `reencryptedUserCredentialsHash` and `encryptedLeakMatchPrefixes`, and the client compares locally.
  - Google describes this as "secure multi-party computation (MPC)". With the Docker container, credentials are "never read or decrypted by Google". A 500 ms timeout is recommended.
  - Source: [Password defense docs](https://docs.cloud.google.com/recaptcha/docs/check-passwords)

**What data/signals are known to feed it**
- The FAQ describes `_GRECAPTCHA` as "a necessary cookie… for the purpose of providing its risk analysis". `www.recaptcha.net` can be used to avoid other google.com cookies. Since **2 Apr 2026** customers are "the sole data controller", Google acts as processor, and references to Google's Privacy Policy and Terms were removed from the badge. — [reCAPTCHA FAQ](https://docs.cloud.google.com/recaptcha/docs/faq)
- The Austrian Federal Administrative Court (2024) listed data reCAPTCHA processes (non-exhaustive): "IP address, referrer URL, information about the operating system and browser", cookies, "mouse movements and keystrokes", dwell time, device settings, and "a unique user identification number, which marks the terminal equipment". — [Scheja & Partners, 16 Apr 2026](https://scheja-partners.de/en/insights/recaptcha-from-data-transfer-to-processing-by-a-processor-is-everything-gdpr-compliant-now-hardly/)
- Google's app-store disclosure guides list IP addresses, SDK version and package name for the Android SDK. For the Apple SDK they list device identifiers, crash logs and interaction data. **[SNIPPET]** — [Android disclosure](https://docs.cloud.google.com/recaptcha/docs/disclosure-requirements-android); [Apple privacy details](https://docs.cloud.google.com/recaptcha/docs/apple-privacy-details)
- **[OLDER, 2020]** reCAPTCHA terms said the service sends device and application data to Google, used "for improving reCAPTCHA and general security" and not for personalized advertising. Privacy researchers questioned whether this data was fully walled off. — [The Register, Nov 2020](https://www.theregister.com/2020/11/02/google_ad_privacy/)
- ETH Zurich (Plesner, Vontobel, Wattenhofer; arXiv Sep 2024) solved **100%** of reCAPTCHA v2 image challenges with a fine-tuned YOLOv8, compared with about 68–71% in prior work. They suggest v2 relies heavily on cookie and browser-history data to judge humanness. They also used a VPN, simulated mouse movement and real browser data. — [arXiv 2409.08831](https://arxiv.org/abs/2409.08831v1); [HTML](https://arxiv.org/html/2409.08831v1)
- "Dazed & Confused" (Searles, Prapty, Tsudik; 13 months, more than 3,600 real users on a live university account-creation and password-recovery service) finds "no security" at "immense cost" and concludes "reCAPTCHAv2 and similar reCAPTCHA technology should be deprecated". — [arXiv 2311.10911](https://arxiv.org/abs/2311.10911)
- **[OLDER, competitor]** Cloudflare's 2022 Turnstile launch post contrasts Turnstile with reCAPTCHA, which it says may weigh Google cookies in risk scoring. — [Cloudflare blog, 2022](https://blog.cloudflare.com/turnstile-private-captcha-alternative/)
- The W3C accessibility note says the v2 checkbox "became a prodigious collector of user data well beyond mouse movement and keyboard navigation". — [W3C, Inaccessibility of CAPTCHA](https://www.w3.org/TR/turingtest/)

### Inferences
- reCAPTCHA's real discriminator is Google's visibility into identity, reputation and behavior: cookies and history, IP reputation, cross-site and in-site behavioral baselines, and an account/device graph. The puzzle is not the discriminator. The implicit trust assumption is that "humans carry long-lived, consistent, reputation-rich browser/device identities; bots don't." An AI that perfectly imitates a human while running on a real, aged, logged-in consumer device inherits that reputation.
- The July 2026 QR challenge is effectively Google conceding that in-browser tests can no longer separate humans from agents. It moves the test to possession and presence: a second device, presumably held by a human. That is not a test of cognition.
- Account defender and password defense check account integrity (cross-account patterns, breached credentials), not humanness. They stay useful even when AI imitates humans perfectly, because they look for scale patterns (many accounts, one client) rather than "human-likeness".
- The "action" design plus "learns from real traffic" means scoring is relative to the site's own population. An AI fleet that becomes a large share of a site's traffic could in principle shift the baseline (data-poisoning risk). This is inference only, not documented.

### Gaps
- Google publishes no feature list, model description or false-positive rates. The current FAQ does not say whether Google-account sign-in state affects scores. Cloudflare (2022, a competitor) and ETH (2024) suggest cookies and history matter, but there is no first-party confirmation.
- The QR challenge's mechanics are not documented beyond a screenshot: what runs on the phone (app, camera, attestation?) and what it verifies.
- Secondary sources (e.g., [Radware cyberpedia](https://www.radware.com/cyberpedia/bot-management/recaptcha/)) report the free tier cut from 1M to 10k assessments per month after the move to Google Cloud. I could not verify this on Google's own pages.
- I could not confirm whether Google still uses solved image challenges for labeling, the "labor farm" critique in Dazed & Confused, from a first-party source.

## 2. Challenge-centric products: Cloudflare Turnstile, hCaptcha (incl. Enterprise/passive), Friendly Captcha (PoW), Arkose Labs (MatchKey, cost-to-attack), AWS WAF CAPTCHA

### Takeaway
All of these use passive environment and behavior signals plus ML to decide whether to challenge. They then impose cost (proof-of-work or proof-of-space, Arkose's "cost-proofing") or serve rotating puzzles tuned to current ML weaknesses. Vendors increasingly admit in writing that puzzles do not prove humanness. AWS: "Many puzzles have been solved using machine learning and artificial intelligence". Friendly Captcha: "bots can solve CAPTCHAs using the proof-of-work system". The stated goal is now raising attacker cost, not telling minds apart.

### Cited Findings
**Cloudflare Turnstile**
- **[OLDER, 2022]** Turnstile runs "small non-interactive JavaScript challenges" to gather signals about the browser environment:
  - It names "proof-of-work, proof-of-space, probing for web APIs", plus challenges that detect "browser quirks and human behavior". Difficulty is tuned per request, challenges "rotate… in and out as they become more or less effective", and ML models look for features of visitors who previously passed.
  - Private Access Tokens are "built directly into Turnstile": "Rather than interrogating a device directly, we ask the device vendor to do it for us."
  - It examines "headers, user agent, and browser characteristics". It claims it never looks for or uses cookies.
  - A token "can only be validated once" via `siteverify`.
  - Source: [Cloudflare blog, Turnstile launch](https://blog.cloudflare.com/turnstile-private-captcha-alternative/)
- Widget modes:
  - **Managed**: "Automatically chooses between non-interactive or checkbox challenge based on visitor risk level". There are no images or text to decipher.
  - **Non-Interactive**: the visitor is never prompted.
  - **Invisible**: no widget at all. The site "must reference Cloudflare's Turnstile Privacy Addendum".
  - The decision is opaque: "Cloudflare uses the information from the visitor to decide if an interactive challenge should be used."
  - Source: [Turnstile widget docs](https://developers.cloudflare.com/turnstile/concepts/widget/)
- Cloudflare says its challenges use no CAPTCHA puzzles or visual tests. They are "lightweight, privacy-preserving" client-side signal checks, and most visitors pass without interaction. — [Cloudflare Challenges docs](https://developers.cloudflare.com/cloudflare-challenges/)
- In July 2025 OpenAI's ChatGPT Agent was widely reported clicking Cloudflare's "Verify you are human" checkbox and narrating that the step was "necessary to prove I'm not a bot". — [Tom's Hardware](https://www.tomshardware.com/tech-industry/artificial-intelligence/chatgpt-agent-casually-brushes-aside-i-am-not-a-robot-captcha-so-now-ill-click-the-verify-you-are-human-checkbox-to-complete-this-verification-it-declared-without-a-hint-of-irony)
  - One analysis argues this was a single observed session, not a general defeat. — [Position Is Everything](https://www.positioniseverything.net/did-chatgpt-agent-bypass-cloudflares-i-am-not-a-robot-check-what-the-evidence-shows/)
  - Other users report the agent getting stuck on the same check. — [OpenAI community](https://community.openai.com/t/chatgpt-agent-not-passing-cloudflare-verification-for-chatgpt-com/1336765)

**hCaptcha (incl. Enterprise / passive)**
- hCaptcha Enterprise:
  - "Enterprise risk scores go beyond detecting humanity, targeting both human and automated abuse". Scores reflect "the likelihood of fraudulent or malicious behavior", come with "score reasons", and models are customised per site and flow using "thousands of data points" **[VENDOR CLAIM]**.
  - Features: a rules engine tested against historical data, Risk Insights (e.g., "VPN or proxy usage"), email-domain scores, and phishing and cloned-page detection.
  - Privacy features: "Private Learning" on anonymized data, pre-blinded transaction fields, an in-browser "Secure Enclave" sandbox, and a first-party proxy.
  - Agents: it claims "visibility and control over AI agents on your site, including agents that try to hide from detection", plus Web Bot Auth verification.
  - Source: [hCaptcha Enterprise overview](https://docs.hcaptcha.com/ent_overview)
- Enterprise offers a "Passive" mode and a "99.9% Passive" No-CAPTCHA mode. **[SNIPPET] [VENDOR CLAIM]** The signal list is not public. — [hcaptcha.com](https://hcaptcha.com/)
- hCaptcha post of 23 Feb 2026:
  - It "uses many different challenges at any time". Challenges that show higher automation solve rates are "rapidly discarded or updated". It "has always supported passive and invisible abuse detection".
  - "There is no substitute for an active challenge in high abuse scenarios."
  - Real-person use of browser agents "is still minimal as of February 2026".
  - **[VENDOR CLAIM]** "70-90% reductions in total attack volume".
  - Source: [hCaptcha blog, Feb 2026](https://www.hcaptcha.com/post/hcaptcha-captchas-are-highly-effective-against-bots-and-agents-in-2026)

**Friendly Captcha (proof-of-work)**
- The PoW mechanism:
  - The server issues puzzle `p`, and the client searches for a nonce `q` such that the first 4 bytes of hash(p‖q), read as a 32-bit integer, fall below threshold T.
  - The work is "split into multiple smaller cryptographic puzzles" to reduce variance and allow a progress bar. Verification costs the server one hash.
  - The goal is to make automated solving "computationally expensive and slow, rather than impossible", and the FAQ admits "bots can solve CAPTCHAs using the proof-of-work system".
  - The page contains math errors in its probability examples.
  - Source: [Friendly Captcha PoW explainer](https://friendlycaptcha.com/insights/proof-of-work-captcha/)
- v2 sets puzzle difficulty from a risk score. Signals include IP intelligence, browser identification, VPN and proxy detection, "bot and AI-agent detection" and behavioral risk. Risk Intelligence data is a paid add-on. "Friendly Guard" applies the same risk-scaled PoW to incoming requests. **[SNIPPET]** — [Friendly Captcha dev docs](https://developer.friendlycaptcha.com/llms-full.txt); [Friendly Guard](https://developer.friendlycaptcha.com/docs/v2/friendly-guard/)
- **[VENDOR CLAIM]** "No cookies", "GDPR-compliant" and "WCAG 2.2 Level AA" are asserted without linked audits. — [Friendly Captcha PoW explainer](https://friendlycaptcha.com/insights/proof-of-work-captcha/)

**Arkose Labs (MatchKey / FunCaptcha lineage, "cost-to-attack")**
- MatchKey (blog of 3 Jun 2026):
  - A key image shown each round defines the correct answer, rather than a fixed class, so an object can be right in one round and wrong in the next. This defeats static answer inventories.
  - There are "more than fifty puzzle types" (object detection, counting, location and orientation matching, spatial reasoning, plus physics-, time- and illusion-based tasks). A single session mixes puzzle types, and perturbations "invisible to humans" target multimodal models.
  - Per-round solve times, answer patterns, failure signatures and abandonment feed a detection model.
  - No bot or human solve rates are published, and "cost more than it's worth" is not quantified **[VENDOR CLAIM]**.
  - Source: [Arkose blog, Inside MatchKey](https://www.arkoselabs.com/blog/matchkey-architecture-agentic-ai)
- An Arkose post of 27 May 2026 admits that a narrow solving space "can be exhausted by a sufficiently capable model given enough sessions". The defense is "solving-space diversity", and behavioral signals inside the challenge are the "last line of defense". — [Arkose blog, AI-resistant design](https://www.arkoselabs.com/blog/ai-resistant-challenge-design-matchkey)
- Arkose's CEO describes the design philosophy as "cost-proofing" rather than human-proofing. The CAPTCHA's purpose is an economic deterrent, not an insurmountable barrier. **[SNIPPET]** — [Arkose news](https://www.arkoselabs.com/news/the-curious-case-of-the-bizarre-disappearing-captcha); [Arkose blog, cost-proof not Turing test](https://www.arkoselabs.com/blog/captcha-a-cost-proof-solution-not-a-turing-test)
- **[VENDOR CLAIM]** The Arkose site (Dec 2026) promotes "Titan", "Device ID" ("Recognizes returning devices across sessions") and agent data:
  - "66% of AI agent sessions looked like ordinary Chrome and nearly half showed no ID" (16–22 Nov 2026).
  - "Meta Muse signing 40% of its sessions with Web Bot Auth, while four other agents still sign none".
  - Source: [Arkose Labs site; this URL served the site index when fetched](https://www.arkoselabs.com/blog/captcha-a-cost-proof-solution-not-a-turing-test)

**AWS WAF CAPTCHA and Challenge**
- **Challenge** "runs a silent challenge that requires the client session to verify that it's a browser, and not a bot", in the background. **CAPTCHA** requires a puzzle. Both need HTTPS and browser secure contexts to obtain tokens, and both cost extra. — [AWS WAF docs](https://docs.aws.amazon.com/waf/latest/developerguide/waf-captcha-and-challenge.html)
- AWS states plainly: "CAPTCHA puzzles can't weed out all unwanted requests. Many puzzles have been solved using machine learning and artificial intelligence… some organizations supplement automated techniques with human intervention." CAPTCHA remains useful "to prevent less sophisticated bot traffic and to increase the resources required for large-scale operations". — [AWS WAF CAPTCHA puzzles](https://docs.aws.amazon.com/waf/latest/developerguide/waf-captcha-puzzle.html)
- Puzzles are randomly generated and rotated, with new types added regularly. The script also "gathers data about the client to ensure that the task is being completed by a human and to prevent replay attacks". Audio and visual puzzles are offered with screen-reader and keyboard support, and WCAG conformance is claimed. — [AWS WAF CAPTCHA puzzles](https://docs.aws.amazon.com/waf/latest/developerguide/waf-captcha-puzzle.html)

### Inferences
- Proof-of-work and proof-of-space prove only that some compute was spent. They are species-neutral: a server-side AI pays the cost, often more cheaply than human attention. PoW is an economic speed bump and rate limiter, not a humanness test.
- Rotating puzzles assume a capability gap between humans and ML models. Vendors explicitly run an arms race of retiring puzzles that models learn to solve. In the hackathon's 2080 premise (no gap), this category collapses entirely. Its residual value is the behavioral telemetry gathered during the challenge, plus cost.
- The "managed" checkbox in Turnstile and hCaptcha is mainly a telemetry-collection and friction step, not a cognitive test. The ChatGPT Agent episode shows that clicking it is trivial when the environment looks clean.
- Arkose's own framing ("cost-proofing", plus the admission that a narrow solving space can be exhausted) matches the economic reading: these products price attacks rather than verify humans.

### Gaps
- Turnstile's current challenge internals are public only at the 2022 blog level. There are no published challenge-rate or false-positive numbers.
- hCaptcha passive-mode signals and score semantics are not in public docs.
- Arkose figures circulating in search results (bots solving under 1% of AI-resistant challenges vs over 92% of unaltered ones; "more than 100 days of human labor") could not be located on the pages fetched. Treat as unverified.
- AWS WAF token details (cookie name, immunity time) and puzzle examples were not fetched.

## 3. Enterprise bot-management platforms: DataDome, HUMAN Security, Kasada, Akamai Bot Manager, Imperva (plus Cloudflare Bot Management)

### Takeaway
These edge or CDN-integrated platforms combine five layers:
1. Passive network-level fingerprints: TLS (JA3/JA4), HTTP/2, header order, IP reputation.
2. Obfuscated client-side "sensor" scripts, often virtual-machine (VM) protected, rotating and carrying proof-of-work, that probe the browser for automation artifacts.
3. Behavioral telemetry: mouse, touch and keyboard event streams.
4. Server-side ML trained on cross-customer traffic.
5. Since 2025, "agent trust" layers: cryptographic agent identity (Web Bot Auth) plus intent and behavior scoring.

Their core trust assumption is that automation leaks tool artifacts. The 2026 research in §9 shows the leaked signal is usually an automation-framework artifact, not anything about the mind behind it.

### Cited Findings
**Cloudflare Bot Management (reference architecture)**
- Detection engines:
  - **Heuristics** run on all requests against "a growing database of malicious fingerprints".
  - **JavaScript Detections** "identifies headless browsers and other malicious fingerprints" via invisible injected JS (no PII, per Cloudflare).
  - **Adaptive Intelligence (ML)** "accounts for the majority of all bot detections". It is supervised and outputs a score from 1 to 99, using features from "headers, session characteristics, and browser signals".
  - **Anomaly Detection** (unsupervised per-site baselines) is deprecated.
  - The `__cf_bm` cookie smooths scores across a session.
  - Source: [Cloudflare bot detection engines](https://developers.cloudflare.com/bots/concepts/bot-detection-engines/)
- JA4 Signals (12 Aug 2024): "inter-request features computed based on the last hour of all traffic that Cloudflare sees globally" per JA4 fingerprint. Examples: `browser_ratio_1h`, `cache_ratio_1h`, `h2h3_ratio_1h`, `reqs_quantile_1h`, `heuristic_ratio_1h`, `uas_rank_1h`. Cloudflare concedes "Fingerprints can be easily spoofed". — [Cloudflare blog, JA4 Signals](https://blog.cloudflare.com/ja4-signals/)

**DataDome**
- **[VENDOR CLAIM] [SNIPPET]** Agent Trust management:
  - It argues that user-agent and IP identity are easily faked and cites "80% of AI agents don't properly identify themselves".
  - Each agent gets a dynamic **Trust Score** combining "identification strength and fraud history", which is continuously updated with intent signals. Signals include request patterns, protocol signals (e.g., MCP servers) and behavioral fingerprints, such as how agents handle JavaScript, cookies and challenges. It uses Web Bot Auth for cryptographic identification.
  - Scale claims: "5 trillion signals daily", "85,000+ customer-centric models", under 2 ms decisions, and a false-positive rate below 0.01%.
  - Sources: [DataDome AI agent detection](https://datadome.co/agent-trust-management/ai-agent-detection/); [Agent Trust Score docs](https://docs.datadome.co/docs/agent-trust-score); [Why DataDome detects intent](https://datadome.co/agent-trust-management/why-datadome-detects-intent-stop-fraud-ai-era/); [Agentic commerce security](https://datadome.co/agent-trust-management/agentic-commerce-security/)
- DataDome threat research (2024) describes the classic Chrome DevTools Protocol (CDP) tell. A serialization side-effect reveals that a CDP client sent `Runtime.enable`. Bot developers responded by automating through low-level CDP commands that avoid `Runtime.enable`. **[SNIPPET]** — [DataDome, new headless Chrome & CDP signal](https://datadome.co/threat-research/how-new-headless-chrome-the-cdp-signal-are-impacting-bot-detection/)
- A later DataDome post says browser vendors are "quietly making automation harder to detect". **[SNIPPET]** — [DataDome threat research](https://datadome.co/threat-research/how-browser-vendors-are-quietly-making-automation-harder-to-detect/)
- DataDome has a changelog entry titled "VM-based obfuscation" (client-script protection). Title only, not fetched. — [DataDome changelog](https://datadome.co/changelog/vm-based-obfuscation/)

**HUMAN Security (PerimeterX "Bot Defender" lineage)**
- The "press and hold" Human Challenge is a simple front end. Behind it, the browser is issued "a proof-of-work challenge" that adapts to risk and watches for solves via API calls or CAPTCHA-solving automation, and it "collects data related to the solvers' actions". The architecture is Sensor (client JS), Detector (server ML) and Enforcer. **[SNIPPET]** — [HUMAN Challenge docs](https://docs.humansecurity.com/docs/human-challenge); [HUMAN Challenge FAQ](https://humansecurity.com/learn/resources/human-challenge-faq)
- **[3RD-PARTY RE]** Scraping vendors claim the press-and-hold measures hold timing, mouse velocity and animation-frame timing. They say the Detector also uses TLS handshake data, IP reputation, headers and browser fingerprints. — [Scrappey](https://scrappey.com/qa/web-automation/how-perimeterx-detects-bots)
- AgenticTrust launched 30 Jul 2025 inside HUMAN Sightline, to "detect and classify AI agents, verify trust level, and govern" their actions. Cryptographic verification for Amazon Bedrock AgentCore Browser was announced 3 Dec 2025. HUMAN also open-sourced "HUMAN Verified AI Agent", which uses HTTP Message Signatures (RFC 9421) with OWASP's Agent Name Service. — [HUMAN press release, Jul 2025](https://www.humansecurity.com/newsroom/first-adaptive-trust-layer-for-agentic-ai-era/); [HUMAN press release, Dec 2025](https://www.humansecurity.com/newsroom/human-delivers-cryptographic-verification-amazon-bedrock-agentcore-browser/); [HUMAN Verified AI Agent](https://www.humansecurity.com/learn/blog/human-verified-ai-agent-open-source/)
- **[VENDOR CLAIM]** HUMAN reports agentic-traffic growth in 2025 as both 7,851% and 6,900% in different posts. The figures conflict. — [HUMAN blog, AgenticTrust](https://www.humansecurity.com/learn/blog/agentictrust-govern-ai-agents/)

**Kasada**
- **[3RD-PARTY RE]** No CAPTCHA is shown. The page loads `p.js`, which calls `/mfc` and receives proof-of-work difficulty and a sub-challenge count. `ips.js` (described as about 477 KB) sets up "a complete virtual machine environment within the browser" running obfuscated bytecode that rotates over time. A SHA-256 PoW result travels in the `x-kpsdk-cd` header, is single-use, and is solved as sequential sub-challenges. The VM's purpose is to show the code "was actually executed in a real browser environment". — [Roundproxies, how Kasada works](https://roundproxies.com/blog/how-kasada-works/); [mirror of emro.cat writeup](https://fooqux.com/article/4682)
- **[VENDOR CLAIM]** Kasada says its "proof of work challenge exponentially increases the difficulty level along with the number of abusive requests over time". — [Kasada API security checklist](https://www.kasada.io/api-security/api-security-checklist/)
- **[VENDOR CLAIM] [SNIPPET]** Kasada says its obfuscation "cannot be reverse engineered using open source or off-the-shelf JavaScript deobfuscation tools". — [Kasada](https://www.kasada.io/?p=3343)
- Kasada launched "AI Agent Trust" on 21 Jan 2026 to verify AI agents and apply policy controls for agentic commerce. — [BusinessWire](https://www.businesswire.com/news/home/20260121445905/en/Kasada-Launches-AI-Agent-Trust-to-Secure-Agentic-Commerce)
- Kasada says it is a Leader in the "Forrester Wave: Bot and Agent Trust Management Software, Q2 2026". The analyst category name itself now includes "Agent Trust". — [Kasada product page](https://www.kasada.io/product/)
- **Related prior art, not Kasada:** a Shape Security patent (now F5), "Proof-of-work based on runtime compilation" (US11095443B1; priority Oct 2019, granted Aug 2021) **[OLDER]**:
  - The server splits generated code into shuffled blocks. The client must try permutations, compiling and executing them in the JS engine/JIT until one yields a key.
  - The server's cost is constant while the client's is O(t), which the patent says reduces the advantage of specialized hardware.
  - Difficulty rises for suspicious clients and falls when a legitimate user would notice delay (about 500 ms).
  - Source: [Google Patents US11095443](https://patents.google.com/patent/US11095443)

**Akamai Bot Manager**
- Official detection categories:
  - Akamai-validated bots and custom-categorized bots.
  - **Transparent detection**: bots that don't self-identify, caught via "dozens of anomalies, such as 'out-of-order headers'" with calibrated risk scoring.
  - **Active detection**: "an interaction to confirm the request comes from a web browser that a person typically uses".
  - **Behavioral detection** (Premier only): "human-specific movement patterns and interaction details" on login and checkout endpoints.
  - Source: [Akamai TechDocs, detection methods](https://techdocs.akamai.com/cloud-security/docs/detection-methods)
- The product page lists ML behavior analytics, browser and device fingerprinting, HTTP anomaly detection and headless detection. Gray-area traffic gets a secondary reCAPTCHA or "crypto challenge". **[SNIPPET]** — [Akamai Bot Manager](https://www.akamai.com/products/bot-manager)
- **[3RD-PARTY RE]** The `_abck` cookie and a JS "sensor data" payload check that the runtime produced believable environment, timing and challenge data. — [Scrapfly](https://scrapfly.io/blog/posts/akamai-bot-manager-understanding-abck-cookies-and-sensor-data)
- Akamai research, 19 Aug 2026 (proof of concept, not production):
  - Bot Manager Premier collects "sequences of mouse events (movements, clicks, and scrolls)".
  - Agents don't hover, click "precisely", and show "long, irregular pauses". **63.2% of agentic requests had zero mouse events.**
  - The model is a self-supervised masked-autoencoder transformer (about 44k parameters; about 3.5M unlabeled sequences) followed by an MLP trained on 2,190 labeled agent sequences. ROC-AUC is 0.981.
  - Source: [Akamai, part 1](https://www.akamai.com/blog/security-research/2026/aug/identifying-agentic-automation-behavioral-telemetry)
- Akamai part 2 (27 Aug 2026):
  - Request-level agent recall is 92.4% at 94.7% human specificity.
  - Session-level recall is only 52.6% overall, or 97.9% on "evaluable" sessions. 46.3% of sessions never had a request with five or more mouse events.
  - Estimated operational precision is about 15% at 1% agent prevalence and about 48% at 5%. The model is "designed for observability, not blocking".
  - Agents studied: Perplexity Comet (about 86% of data), OpenAI Atlas and the Claude Chrome extension. Akamai notes OpenAI discontinued Atlas after the research.
  - Source: [Akamai, part 2](https://www.akamai.com/blog/security-research/2026/aug/identifying-agentic-automation-behavioral-telemetry-part-2)

**Imperva (Advanced Bot Protection, ex-Distil lineage)**
- **[SNIPPET] [OLDER]** "Client classification" runs sequential layers. Client-technology fingerprinting checks JavaScript support, which JS engine is used, and cookie support. — [Imperva blog, client classification](https://imperva.com/blog/?p=6740)
- **[SNIPPET]** "Advanced Browser Validation" checks that each browser has the correct JavaScript engine, is formatted correctly, and that its components behave as they should (a consistency check). Per-site behavioral anomaly analysis runs as devices roam the site. — [Imperva ABP datasheet](https://www.imperva.com/resources/datasheets/Advanced-Bot-Protection.pdf)
- **[SNIPPET] [VENDOR CLAIM]** The "Hi-Def Fingerprint" analyses more than 200 device attributes beyond IP and headers. — [Imperva blog, Hi-Def fingerprinting](https://www.imperva.com/blog/the-evolution-of-hi-def-fingerprinting-in-bot-mitigation/)

### Inferences
- These platforms share a trust model: legitimate traffic comes from mainstream browsers on consumer devices, driven by physical input devices, with consistent fingerprints and a normal network position. Automation is caught by inconsistencies (claimed Chrome but non-Chrome TLS or HTTP/2, CDP side-effects, headless quirks), missing human input streams, or aggregate anomalies.
- Under perfect imitation (an AI driving a real browser through OS-level or hardware input, with human-like motor and timing synthesis, on a residential connection), the artifact layers go silent. What remains is economics (PoW, rate limits), reputation (IP, device, account history) and declared identity (Web Bot Auth). This is why every vendor added "agent trust" in 2025–26.
- Akamai's operational-precision estimate (about 15% at 1% prevalence) shows the base-rate problem. Even good behavioral classifiers produce mostly false positives when true agents are rare. That makes "observability, not blocking" the honest posture.
- Obfuscated VMs and rotating client code raise the cost of reverse engineering but don't change what is measured. They protect the integrity of the sensor, not the validity of the "human" inference.

### Gaps
- Kasada's internals are known only from bypass-vendor reverse engineering. Kasada publishes little technical detail.
- I did not verify HUMAN's corporate history (White Ops rebranded to HUMAN, merged with PerimeterX) in this session. Search summaries were inconsistent.
- I did not verify Imperva's current product details or Thales ownership in this session.
- No independent accuracy or false-positive data exists for any of these vendors. All numbers are self-reported.

## 4. Device attestation and anonymous tokens: Apple Private Access Tokens / Privacy Pass (RFC 9576/9577/9578), Android Play Integrity, Apple App Attest / DeviceCheck

### Takeaway
These systems change the question from "is this behavior human?" to "is this a genuine, unmodified device and app in a vendor ecosystem, with an account in good standing, used at a normal rate?" They rely on hardware roots of trust (Secure Enclave, hardware-backed key attestation, locked bootloader), platform-account reputation, and attester-side rate limiting. Privacy comes from blind signatures or VOPRFs. None of them claims to prove a human is present. Apple says only that the client "was able to pass an attestation check".

### Cited Findings
**Privacy Pass architecture (RFC 9576, June 2024)**
- There are four roles:
  - **Client**.
  - **Attester**: "attests to properties of Clients for the purposes of token issuance".
  - **Issuer**.
  - **Origin**: "consumes tokens… to make authorization decisions".
  - Redemption is specified in RFC 9577 and issuance in RFC 9578.
  - Source: [RFC 9576](https://www.rfc-editor.org/rfc/rfc9576.html)
- Attestation can be "solving a CAPTCHA, presenting device-level evidence, or proving account or regional state". It follows the Verifier concepts of RATS (RFC 9334). — [RFC 9576](https://www.rfc-editor.org/rfc/rfc9576.html)
- Trust chain: Origins trust Issuers, and Issuers trust Attesters. Clients trust Attesters not to misuse their information, and "Clients assume that Issuers and Origins are malicious". The design aims for Origin-Client, Issuer-Client, Attester-Origin and redemption-context unlinkability. — [RFC 9576](https://www.rfc-editor.org/rfc/rfc9576.html)
- Deployment models: shared, joint Attester/Issuer, joint Origin/Issuer, and split. Rate limiting can sit at the Client, Attester or Issuer. Tokens aren't bound to clients, so hoarding and sharing attacks are possible. — [RFC 9576](https://www.rfc-editor.org/rfc/rfc9576.html)
- §5.1 "Discriminatory treatment": Origins could admit only Clients able to attest. §5.2 "Centralization": privacy with few participants concentrates power. — [RFC 9576](https://www.rfc-editor.org/rfc/rfc9576.html)

**Privacy Pass issuance (RFC 9578, June 2024)**
- Token type `0x0001` is VOPRF(P-384, SHA-384) and privately verifiable (only the Issuer can verify). Type `0x0002` is Blind RSA (2048-bit) and publicly verifiable by anyone with the Issuer public key. — [RFC 9578](https://www.rfc-editor.org/rfc/rfc9578.html)
- A token contains `token_type`, a 32-byte client nonce, `challenge_digest`, `token_key_id` and an authenticator. In the public variant "the Issuer does not learn the Origin". Clients truncate `token_key_id` so Issuers can't use it to tag clients. — [RFC 9578](https://www.rfc-editor.org/rfc/rfc9578.html)

**Apple Private Access Tokens (PATs) [OLDER, 2022, still the canonical description]**
- "The attester performs device attestation, using certificates stored in the device's Secure Enclave, and verifies that the account is in good standing." The attester "can also perform rate-limiting, to recognize if the client device is following normal patterns, or may have been compromised or used as part of a farm of devices." — [WWDC22, Replace CAPTCHAs with PATs](https://developer.apple.com/videos/play/wwdc2022/10077/)
- PATs require iOS 16 or macOS Ventura with an Apple ID signed in, and "This Apple ID is only used for attestation, and is not shared". Tokens "use RSA Blind Signatures". Servers "cannot discover client identities or recognize clients over time". The launch issuers were Fastly and Cloudflare. Each issuer must be "a large service that work with at least hundreds of servers" so that issuer choice doesn't fingerprint sites. — [WWDC22](https://developer.apple.com/videos/play/wwdc2022/10077/)
- Servers send a `PrivateToken` HTTP authentication challenge, which must come from a first-party domain. The token "should not block your main page load, but instead be treated as an optional way to trust a client". Tokens are one-time use. — [WWDC22](https://developer.apple.com/videos/play/wwdc2022/10077/)
- Apple frames the intuition as follows: a real user has an iPhone, iPad or Mac, unlocked it with "their password, Touch ID, or Face ID", is signed in with an Apple ID, and launched a "code-signed app". The talk presents these as hard for bots to imitate, not as a published attester checklist. — [WWDC22](https://developer.apple.com/videos/play/wwdc2022/10077/)
- Data split: the website sees only URL and IP. The attester (Apple) sees device data but not the website or the IP. The issuer (Cloudflare) knows the site but nothing about the device. — [Cloudflare blog, Jun 2022](https://blog.cloudflare.com/eliminating-captchas-on-iphones-and-macs-using-new-standard/)

**Android Play Integrity API**
- The verdict JSON has five parts:
  - `requestDetails`: package, `requestHash` or `nonce`, timestamp.
  - `appIntegrity`: `PLAY_RECOGNIZED` / `UNRECOGNIZED_VERSION` / `UNEVALUATED`, plus the certificate digest.
  - `accountDetails`: `appLicensingVerdict` = `LICENSED` / `UNLICENSED` / `UNEVALUATED`.
  - `deviceIntegrity`.
  - `environmentDetails`.
  - Source: [Play Integrity verdicts](https://developer.android.com/google/play/integrity/verdicts)
- Device labels:
  - `MEETS_DEVICE_INTEGRITY`: "genuine and certified Android device". "On Android 13 and higher, there is hardware-backed proof that the device bootloader is locked and the loaded Android OS is a certified device manufacturer image."
  - `MEETS_BASIC_INTEGRITY` (optional): an unlocked bootloader is allowed.
  - `MEETS_STRONG_INTEGRITY`: on Android 13+, security updates in the last year for all partitions.
  - `MEETS_VIRTUAL_INTEGRITY`: Google Play Games for PC emulator.
  - An empty verdict means signs of attack (API hooking), root, or a non-physical device.
  - Source: [Play Integrity verdicts](https://developer.android.com/google/play/integrity/verdicts)
- Opt-in signals:
  - `recentDeviceActivity` counts token requests per app per device in the last hour. LEVEL_1 is 10 or fewer (standard API) and LEVEL_4 is more than 50, aimed at "hyperactive devices that could be an indication of an active attack".
  - `deviceRecall` (beta) gives 3 developer bits per device that persist across reinstall.
  - `appAccessRiskVerdict` flags apps that are `CAPTURING`, `CONTROLLING` or drawing `OVERLAYS` (prefixed `KNOWN_` or `UNKNOWN_`). It "excludes any verified accessibility services".
  - `playProtectVerdict` runs from `NO_ISSUES` to `HIGH_RISK`.
  - Source: [Play Integrity verdicts](https://developer.android.com/google/play/integrity/verdicts)

**Apple App Attest / DeviceCheck [OLDER, 2021, canonical]**
- "At the heart of App Attest is a secure key pair and an attestation, signed by Apple, certifying that the key pair originates from a genuine Apple device." The private key lives in the Secure Enclave. The attestation "follows the Web Authentication standard" and includes a risk metric receipt. Later assertions carry a monotonically increasing counter for replay protection. — [WWDC21, Mitigate fraud with App Attest and DeviceCheck](https://developer.apple.com/videos/play/wwdc2021/10244/)
- The server learns that "the request came from a genuine Apple device, running your genuine application, and that the payload has not been tampered with". Attestations "are anonymous and include no hardware identifiers". — [WWDC21](https://developer.apple.com/videos/play/wwdc2021/10244/)
- The App Attest Risk Metric gives the "approximate number of keys created on a device for your app", which counters one device minting many keys. DeviceCheck stores "two bits of information and a timestamp" per device per developer. These persist "across app reinstallation, device transfer between users, and even 'Erase all contents and settings'". — [WWDC21](https://developer.apple.com/videos/play/wwdc2021/10244/)

### Inferences
- Attestation proves provenance and integrity of hardware and software, plus (for PATs) an account in good standing and a normal rate of use. An AI agent operating a genuine phone with a real account passes every one of these checks. They bound the scale of abuse (devices × accounts × rate limits) rather than verifying humanity. The documented attack is device farms, which is why Apple's attester rate-limits and Android exposes `recentDeviceActivity`.
- Of everything here, Play Integrity's `appAccessRiskVerdict` (`CONTROLLING`/`CAPTURING` apps) comes closest to detecting "something other than the user is driving this device". Banks use this kind of signal against remote access tools (RATs). It explicitly whitelists verified accessibility services, so accessibility and anti-automation conflict at the OS level.
- Privacy Pass gives the cleanest separation of "who you are" from "that you passed a check". But the trust root is whoever runs the Attester (Apple, Google, a CAPTCHA vendor). In an AI-imitation world, the Attester's check becomes the weak link, whether it is a CAPTCHA, device integrity or account standing.

### Gaps
- Apple does not publish its attester's exact checks or rate-limit thresholds (e.g., per-origin limits).
- I did not fetch RFC 9577 (HTTP auth scheme) or the IETF rate-limited-token draft, so I cannot cite their mechanisms here.
- I did not research whether non-Apple platforms (Android, Windows) shipped PAT-equivalent attesters by late 2026.
- I did not look for public data on how many Turnstile or Fastly requests are satisfied by PATs.

## 5. WebAuthn / passkeys attestation: what it actually proves

### Takeaway
WebAuthn proves possession of a private key scoped to an origin. Optionally it also proves a "test of user presence" (a touch or gesture) and "user verification" (a local PIN or biometric). Attestation proves the provenance and characteristics of the authenticator, such as its model. It never proves humanness, and user verification "does not give the Relying Party a concrete identification of the user". Synced passkeys from Apple and Google typically return no attestation at all.

### Cited Findings
- WebAuthn Level 3 became a W3C Recommendation on **25 Aug 2026**. — [W3C WebAuthn L3](https://www.w3.org/TR/webauthn-3/)
- Attestation provides "verifiable evidence as to the origin of an authenticator and the data it emits". The Relying Party (RP) receives information "such as attestation regarding the provenance and characteristics of the authenticator". — [W3C WebAuthn L3](https://www.w3.org/TR/webauthn-3/)
- A "Test of User Presence" is "a simple form of authorization gesture and technical process where a user interacts with an authenticator" (typically touching it). It yields a Boolean and "does not constitute user verification". User Verification is the process by which "an authenticator locally authorizes" the operation, and it "does not give the Relying Party a concrete identification of the user". — [W3C WebAuthn L3](https://www.w3.org/TR/webauthn-3/)
- With `none` attestation conveyance, the client must "Replace potentially uniquely identifying information with non-identifying versions". An all-zero AAGUID with "packed" format and no `x5c` indicates self attestation. — [W3C WebAuthn L3](https://www.w3.org/TR/webauthn-3/)
- Apple passkeys return `fmt: none` and an all-zero AAGUID. **[SNIPPET]** — [Apple Developer Forums](https://developer.apple.com/forums/thread/713195)
- Sync providers generally return no attestation data. The AAGUID is a claim unless backed by a valid attestation signature. Levels are summarised as: "none" gives a label only, "self" proves possession of a key, and trusted attestation lets you verify the authenticator model. **[SNIPPET]** — [Yubico RP guidance](https://developers.yubico.com/Passkeys/Passkey_relying_party_implementation_guidance/Attestation); [Corbado](https://www.corbado.com/blog/restrict-passkey-authenticators-aaguid); [web.dev on AAGUID](https://web.dev/articles/webauthn-aaguid)
- A Google developer thread said passkeys on Android "will not initially have any attestation". **[SNIPPET]** — [FIDO dev group](https://groups.google.com/a/fidoalliance.org/g/fido-dev/c/nhpxExcofb8)
- Enterprises use attestation to restrict which FIDO2 hardware models are allowed (e.g., Microsoft Entra's attestation requirements for security-key vendors). **[SNIPPET]** — [Microsoft Learn](https://learn.microsoft.com/en-us/entra/identity/authentication/concept-fido2-hardware-vendor)
- Apple App Attest reuses the WebAuthn attestation format to prove "genuine Apple device + genuine app". This illustrates that attestation is a statement about the device, not the person. — [WWDC21](https://developer.apple.com/videos/play/wwdc2021/10244/)
- The W3C accessibility note recommends WebAuthn and cryptographic attestation as CAPTCHA alternatives, partly because users "are free to choose among a variety of authentication devices". — [W3C, Inaccessibility of CAPTCHA](https://www.w3.org/TR/turingtest/)

### Inferences
- User presence (UP) is a physical gesture. Anything that can actuate the authenticator satisfies it: a robotic finger, or an AI with OS-level control of a platform authenticator where no verification is required. UP proves "someone or something touched the key", not "a human".
- User verification (UV) is the strongest widely deployed "a specific enrolled human approved this" primitive: a local biometric or PIN. Even so, it proves only that the enrolled person, or someone holding their PIN, approved this particular ceremony. Nothing stops a verified human from then delegating the session to an AI agent. This is why BioCatch says delegation needs "cryptographic delegation records" (§6).
- For a hackathon "human vs AI" boundary test, WebAuthn shifts the question from "is this a human?" to "is this the same accountable key-holder as before?". That holds up well against AI imitation, but it is an identity and continuity property, not a humanness property.

### Gaps
- I did not retrieve the spec's full attestation-type definitions (Basic, AttCA, AnonCA) or its §14 privacy text, because the page is too long. FIDO Metadata Service (MDS) mechanics were not researched.
- I found no data on what share of RPs enforce attestation in 2026.

## 6. Banking behavioral biometrics: BioCatch, BehavioSec (LexisNexis), Callsign, ThreatMetrix — features, RAT / mule / social-engineering detection, accuracy data

### Takeaway
Banking-grade systems model how a session is performed (physiological: typing cadence, pointer curvature, touch pressure, phone angle and motion) and in what cognitive state (hesitation, coached or guided input, copy-paste, unfamiliarity with one's own data). They compare this against both the individual's own profile and population fraud patterns, and add device, network and consortium intelligence (ThreatMetrix). They detect RATs through input-modality anomalies, for example mouse-driven patterns on a mobile device. In Nov 2026 BioCatch explicitly positioned behavior as the way to spot AI agents. Visa agreed to buy BioCatch for $2.4B in Aug 2026. I found no independent, published accuracy or false-positive data for any of these vendors.

### Cited Findings
**BioCatch**
- RAT detection signals:
  - "Mouse-driven interaction patterns on mobile and non-human movement signals".
  - Session behavior consistent with screen broadcast or remote viewing.
  - "Repeated presence of remote-access tooling within sessions".
  - "Irregular click timing, erratic scrolling, abnormal interactions, and input anomalies".
  - It "differentiates passive screen-sharing from active device-control" via guided navigation, copy-and-paste, resolution changes and expert shortcuts.
  - **[VENDOR CLAIM]** "16 billion and counting" sessions analysed, "3,000 plus" signals, "more than half a billion" customers protected.
  - Source: [BioCatch remote access attacks](https://www.biocatch.com/use-case/customer-protection/remote-access-attacks)
- BioCatch markets detection of "hesitation, confusion, and external pressure" (scam and social-engineering indicators) before a high-risk payment is authorized. **[SNIPPET]** — [BioCatch](https://www.biocatch.com/?hsLang=en)
- A 2023 BioCatch brief lists hesitation, remote access tools and copy-paste activity among fraudulent behavioral attributes. **[SNIPPET]** — [BioCatch Connect brief 2023](https://www.biocatch.com/hubfs/BioCatch_Connect_SolutionBrief_2023.pdf?hsLang=en)
- Mule-account detection:
  - Indicators include many users on one account, failed logins, password resets, and quick logins with little activity. **[SNIPPET]** — [BioCatch mule accounts](https://www.biocatch.com/use-case/financial-crimes/mule-accounts)
  - BioCatch patent US 12,380,455 B2 (Aug 2025) flags a mule when funds move onward and the account was accessed through a remote-access channel. **[SNIPPET]** — [USPTO Official Gazette](https://patentsgazette.uspto.gov/week31/OG/html/1537-1/US12380455-20250805.html)
- **[OLDER, 2014–2017]** "Invisible challenges" inject barely noticeable UI perturbations: nudge the cursor a few pixels, change scroll speed, move a field. The system checks whether the user reacts as they did to past challenges. The vendor said this defeats replay attacks. Parameter counts were reported as "more than 500" and later 2,000. **[SNIPPET]** — [Biometric Update, 2014](https://www.biometricupdate.com/201407/biocatch-flags-bank-fraud-attempts-using-physiological-and-congitive-behavioral-analysis); [Telecoms.com](https://www.telecoms.com/security/biocatch-invisible-biometrics-and-mobile-security); [TechCrunch](https://techcrunch.com/?p=1179478)
- BioCatch on AI agents (19 Nov 2026):
  - Agents "fill fields with uniform timing or inject text all at once", "click precisely where they intend to", and "take the most efficient path through every screen". Human cursors "drift and curve", and humans reread fields and fix typos.
  - Touch pressure, phone angle and motion are harder to fake.
  - Fraudsters may add "random pauses".
  - Proposed method: first detect whether an agent is driving, then check whether it matches an agent the customer authorized. Example signals: a mobile-claimed session with no touch, data-center or residential-proxy traffic, repeated attempts to add a payee.
  - Behavior cannot prove authorization. That requires "cryptographic delegation records" and revocation.
  - In a BioCatch-sponsored Datos survey of 155 executives, 18% can distinguish authorized agents from malicious automation in real time.
  - Source: [BioCatch blog, Nov 2026](https://www.biocatch.com/blog/ai-agents-leave-tracks-why-behavior-remains-one-of-the-best-ways-to-spot-them)
- Visa will acquire BioCatch for **$2.4B cash**, announced 3 Aug 2026, with close expected Q2 2027. BioCatch serves 350 banking clients and 760M users and had $185M ARR in 2025. Visa frames the deal around AI-scaled fraud ("AI is enabling these attacks at unprecedented scale"). — [Biometric Update, Aug 2026](https://www.biometricupdate.com/202608/visa-acquires-behavioral-biometrics-pioneer-biocatch-amid-fraud-prevention-build-up); [Forrester](https://www.forrester.com/blogs/visa-to-acquire-behavioral-biometrics-specialist-biocatch-for-2-4-billion/); [BankInfoSecurity, "How AI agents helped seal Visa's $2.4B BioCatch deal"](https://www.bankinfosecurity.com/how-ai-agents-helped-seal-visas-24b-biocatch-deal-a-32423)

**BehavioSec (LexisNexis Risk Solutions)**
- LexisNexis BehavioSec analyses typing rhythms, mouse movements and touch gestures, with an explicit aim of reducing false positives. It is delivered alongside ThreatMetrix through the Dynamic Decision Platform. **[SNIPPET]** — [LexisNexis BehavioSec](https://risk.lexisnexis.com/global/en/products/behaviosec); [BehavioSec brochure](https://risk.lexisnexis.com/global/-/media/files/product%20pages/brochure/lnrs_behaviosec_brochure_final.pdf)
- **[OLDER, 2013]** BehavioSec researchers tested keystroke dynamics for continuous authentication on 99 users over 10 weeks. They argued that standard metrics such as FAR and EER are ill-suited to continuous authentication. **[SNIPPET]** — [Continuous Authentication Using Behavioral Biometrics](https://www.academia.edu/47852955/Continuous_Authentication_Using_Behavioral_Biometrics)

**Callsign**
- **[OLDER, 2021]** Visa chose Callsign as its "preferred behavioral biometric and device intelligence identity partner". Visa distributed Callsign's behavioral-biometric and device-fingerprinting tools to its financial institutions, PSPs and merchants across Europe. — [Biometric Update, Oct 2021](https://www.biometricupdate.com/202110/visa-selects-callsign-to-deliver-behavioral-biometrics-device-intelligence)
- Mastercard's behavioral-biometrics acquisition was NuData Security in 2017, not Callsign. **[OLDER]** — [Biometric Update, 2017](https://www.biometricupdate.com/201703/mastercard-to-acquire-nudata-security-to-boost-iot-payment-security)

**ThreatMetrix (LexisNexis)**
- The Digital Identity Network unifies devices, location, behavior, anonymized PII and historical risk associations, using "globally shared intelligence from millions of daily consumer interactions" (logins, payments, new accounts). Signals are matched across customers into "LexID Digital", and ML is trained "on billions of global transactions". Tokenization and hashing are used to protect PII. **[SNIPPET] [VENDOR CLAIM]** — [LexisNexis ThreatMetrix](https://risk.lexisnexis.com/global/en/products/threatmetrix)
- **[OLDER]** Patents describe "hundreds of user device attributes", such as browser, OS, JavaScript version, language, plugins, fonts, IP and geolocation, used to build a persistent device ID. They also note that such fingerprints require parameters to stay "relatively stable". **[SNIPPET]** — [US Patent 10019744](https://image-ppubs.uspto.gov/dirsearch-public/print/downloadPdf/10019744); [US Patent 9213990](https://image-ppubs.uspto.gov/dirsearch-public/print/downloadPdf/9213990)

**Accuracy and false-positive data**
- The only quantified, method-disclosed numbers I found come from Akamai's proof of concept on behavioral telemetry for agents (not a banking product). Request-level recall is 92.4% at 94.7% specificity, and estimated operational precision is about 15% at 1% prevalence. — [Akamai part 2](https://www.akamai.com/blog/security-research/2026/aug/identifying-agentic-automation-behavioral-telemetry-part-2)
- DataDome's "less-than-0.01% false positive rate" is a vendor claim with no methodology. — [DataDome AI agent detection](https://datadome.co/agent-trust-management/ai-agent-detection/)

### Inferences
- Banking behavioral biometrics rest on three separable assumptions:
  1. Each genuine account holder has a stable individual behavioral signature. This is personal, not merely "human-like".
  2. Fraud contexts (coaching by a scammer on the phone, unfamiliarity with "own" data, remote control) produce distinctive cognitive and input traces.
  3. Automation and remote control leave input-modality artifacts.
- Under perfect AI imitation of humans, (3) breaks first. (2) degrades, because an AI can emulate hesitation; BioCatch itself notes fraudsters add "random pauses". (1) is the most durable: to imitate a specific person's micro-behavior, an attacker needs that person's behavioral data, not just generic human-likeness. Individual-profile matching survives where "is it human?" fails.
- BioCatch's own conclusion is that behavior cannot prove authorization and that cryptographic delegation records are needed. This is the same shift seen in the bot market: from "detect humans" to "verify accountable identities and delegations".

### Gaps
- No independent, peer-reviewed accuracy, FAR/FRR or false-positive data was found for BioCatch, BehavioSec, Callsign or ThreatMetrix. Vendor case studies with numbers were not located in this session.
- Callsign's current feature set and ownership status could not be verified from primary sources.
- I did not verify which specific "cognitive" features BioCatch uses in 2026, such as active-call detection, segmented typing or "data familiarity". Public pages describe them only generically.

## 7. Common technical layers across vendors (TLS/JA3/JA4, HTTP/2, browser fingerprinting, IP reputation, headless detection, JS challenge VMs, consistency checks, ML scoring, device graphs)

### Takeaway
Nearly every vendor stacks the same layers:
- **(a)** Passive connection fingerprints: the TLS ClientHello (JA3, now JA4), HTTP/2 SETTINGS, WINDOW_UPDATE, PRIORITY and pseudo-header order, and header order.
- **(b)** IP and ASN reputation, proxy and VPN detection.
- **(c)** Active JS probes in obfuscated or VM-protected scripts: headless and CDP artifacts, API probing, PoW.
- **(d)** Cross-layer consistency checks, e.g., "claims Chrome, but the TLS or JS engine isn't Chrome".
- **(e)** Behavioral event telemetry.
- **(f)** Supervised ML trained on aggregate cross-customer traffic.
- **(g)** Device and identity graphs or consortia.

Every layer measures properties of the software stack, network position or history. None measures cognition.

### Cited Findings
- **TLS JA3 → JA4.** JA3 hashed extensions in wire order, so Chrome's extension shuffling broke it. JA4 hashes the "sorted list of extensions", adds ALPN and covers QUIC. Cloudflare publishes per-JA4 aggregate "Signals Intelligence" and concedes "Fingerprints can be easily spoofed". — [Cloudflare blog, JA4 Signals](https://blog.cloudflare.com/ja4-signals/); [Cloudflare JA3/JA4 docs](https://developers.cloudflare.com/bots/concepts/ja3-ja4-fingerprint/)
- JA4 (TLS client) is not patented, while the other JA4+ variants are under the FoxIO License 1.1. **[SNIPPET]** — [FoxIO JA4 repo](https://github.com/FoxIO-LLC/ja4)
- Auth0 added JA4 to its bot model to tell real Chrome from scripts claiming to be Chrome **[SNIPPET]**. — [Auth0 blog](https://auth0.com/blog/strengthening-bot-detection-ja4-signals/)
- The ClientHello is client-controlled, so attackers can mimic browser fingerprints. **[SNIPPET]** — [OWASP slides](https://owasp.org/www-chapter-czech-republic/slides/ja3_ja4_hashes.pdf)
- A 2026 arXiv paper studies TLS-fingerprint bot detection. Title only, not read. — [arXiv 2602.09606](https://arxiv.org/html/2602.09606)
- **HTTP/2 fingerprinting [OLDER, 2017].** Akamai's Elad Shuster (Black Hat EU 2017) proposed passive fingerprints built from SETTINGS, WINDOW_UPDATE, PRIORITY and pseudo-header order, collected at connection start. Default values differ per implementation. — [Black Hat EU 2017 slides](https://www.blackhat.com/docs/eu-17/materials/eu-17-Shuster-Passive-Fingerprinting-Of-HTTP2-Clients.pdf)
- **Header-order and HTTP anomalies.** Akamai's transparent detection looks for "dozens of anomalies, such as 'out-of-order headers'". — [Akamai TechDocs](https://techdocs.akamai.com/cloud-security/docs/detection-methods)
- **Browser and device fingerprinting.** Examples: Imperva's "Hi-Def" fingerprint with 200+ attributes ([Imperva](https://www.imperva.com/blog/the-evolution-of-hi-def-fingerprinting-in-bot-mitigation/)); ThreatMetrix's fonts, plugins, JS version, language and geolocation ([US Patent 9213990](https://image-ppubs.uspto.gov/dirsearch-public/print/downloadPdf/9213990)); Turnstile's "headers, user agent, and browser characteristics" ([Cloudflare 2022](https://blog.cloudflare.com/turnstile-private-captcha-alternative/)).
- **IP reputation, proxies and VPNs.** Examples: Friendly Captcha's risk signals ([dev docs](https://developer.friendlycaptcha.com/llms-full.txt)); hCaptcha Risk Insights "VPN or proxy usage" ([hCaptcha](https://docs.hcaptcha.com/ent_overview)); BioCatch's data-center or residential-proxy signal ([BioCatch](https://www.biocatch.com/blog/ai-agents-leave-tracks-why-behavior-remains-one-of-the-best-ways-to-spot-them)).
- **Headless and CDP detection.**
  - Cloudflare's JavaScript Detections target headless browsers. — [Cloudflare](https://developers.cloudflare.com/bots/concepts/bot-detection-engines/)
  - The `Runtime.enable` serialization trick was a key CDP tell. It weakened after bots stopped calling `Runtime.enable`, after a V8 change, and after it was documented in anti-detect test suites. **[SNIPPET]** — [DataDome](https://datadome.co/threat-research/how-new-headless-chrome-the-cdp-signal-are-impacting-bot-detection/); [Castle](https://blog.castle.io/why-a-classic-cdp-bot-detection-signal-suddenly-stopped-working-and-nobody-noticed/); [Castle on anti-detect frameworks](https://blog.castle.io/from-puppeteer-stealth-to-nodriver-how-anti-detect-frameworks-evolved-to-evade-bot-detection/)
- **JS challenge VMs and proof-of-work.**
  - Kasada: rotating bytecode VM plus SHA-256 PoW. **[3RD-PARTY RE]** — [Roundproxies](https://roundproxies.com/blog/how-kasada-works/)
  - DataDome: "VM-based obfuscation". — [DataDome changelog](https://datadome.co/changelog/vm-based-obfuscation/)
  - HUMAN: PoW behind press-and-hold. — [HUMAN docs](https://docs.humansecurity.com/docs/human-challenge)
  - Akamai: "crypto challenge". — [Akamai](https://www.akamai.com/products/bot-manager)
  - Turnstile: PoW and proof-of-space. — [Cloudflare](https://blog.cloudflare.com/turnstile-private-captcha-alternative/)
  - Shape/F5: runtime-compilation PoW patent. — [US11095443](https://patents.google.com/patent/US11095443)
- **Consistency checks.** Imperva's "Advanced Browser Validation" checks for the correct JS engine and that components behave as expected. — [Imperva datasheet](https://www.imperva.com/resources/datasheets/Advanced-Bot-Protection.pdf)
- **ML risk scoring.** Cloudflare's supervised ML produces a score from 1 to 99 and "accounts for the majority of all bot detections". — [Cloudflare](https://developers.cloudflare.com/bots/concepts/bot-detection-engines/) reCAPTCHA returns 0.0–1.0 with reason codes. — [Google](https://docs.cloud.google.com/recaptcha/docs/overview)
- **Device and identity graphs.**
  - ThreatMetrix Digital Identity Network and LexID Digital. — [LexisNexis](https://risk.lexisnexis.com/global/en/products/threatmetrix)
  - Google's "fraud intelligence graph" and account defender's `RELATED_ACCOUNTS_NUMBER_HIGH` / `CLIENT_ACCESSED_MANY_ACCOUNTS`. — [Google blog](https://cloud.google.com/blog/products/identity-security/introducing-google-cloud-fraud-defense-the-next-evolution-of-recaptcha); [Account defender](https://docs.cloud.google.com/recaptcha/docs/account-defender)
  - Hardware-anchored per-device bits: Play Integrity `deviceRecall` and DeviceCheck. — [Android](https://developer.android.com/google/play/integrity/verdicts); [WWDC21](https://developer.apple.com/videos/play/wwdc2021/10244/)
- **2026 academic evidence on what actually separates AI agents from humans.**
  - FP-Agent (arXiv, May 2026; 7 AI browsing agents vs humans on a honey site): "browser fingerprints provide limited discriminative power when shared by multiple AI browsing agents", while "Behavioral fingerprints… are distinctive" (typing, scrolling, mouse). "FP-Agent detects all seven AI browsing agents, whereas Cloudflare detects only one." — [arXiv 2605.01247](https://arxiv.org/abs/2605.01247)
  - "On the Internet, Nobody Knows You're an LLM Bot" (Laperdrix, Maurice, Rudametkin et al., Jun 2026; 6 web agents vs CAPTCHAs, PoW, robots.txt and Cloudflare's free tools) finds three things. "Some Web Agents were able to bypass all evaluated anti-bot mechanisms". "All evaluated Web Agents can be distinguished both from humans and from one another" via network, HTTP and browser fingerprinting. "Stealth and anti-detection mechanisms often increase detectability rather than decrease it." — [arXiv 2606.30119](https://arxiv.org/abs/2606.30119)
  - "What Does It Take to Detect an AI Agent?" (Jul 2026): binary human/bot classifiers misclassified 34.5–39.1% of real agents as human, while adding an "agent" class gave agent F1 = 1.000. The signal is "a browser-automation artifact, not evidence of agent reasoning": Playwright does not emit raw pointer-move and wheel-delta streams, and this survived GAN-generated and replayed-human trajectories. Two features, `mouse_event_rate` and `teleport_click_ratio`, gave 100% agent recall at 0.994 precision. — [arXiv 2607.26935](https://arxiv.org/abs/2607.26935)
  - "Known By Their Actions" (Oxford, May 2026) argues that UI action traces can reveal which LLM is driving a browser agent. Title and abstract only. **[SNIPPET]** — [arXiv 2605.14786](https://arxiv.org/abs/2605.14786)

### Inferences
- The decisive detection signals today are implementation artifacts: the automation framework (Playwright's missing pointer streams, CDP side-effects), the network stack (TLS or HTTP/2 not matching the claimed browser) and the hosting environment (data-center IPs, remote-browser vendors). The 2026 papers say so explicitly ("not evidence of agent reasoning").
- In the hackathon's 2080 world, an AI that controls a genuine browser through OS or hardware input, on residential networks, with human-calibrated motor noise, would erase layers (a), (c), (d) and largely (e). What remains is (b) reputation, (f) aggregate anomaly at population scale, and (g) identity and device graphs. All of these are about history and scale, not humanness.
- "Stealth increases detectability" points to a design principle: consistency is hard to fake across many layers at once. A test spanning many independent channels (network, device, motor, cognitive, temporal, social) raises an imitator's cost more than any single channel does.

### Gaps
- None of the 2026 papers were read in full. Agent names and some numbers come from abstracts.
- There is no public, quantitative comparison of vendors' detection rates against modern agents beyond FP-Agent's single Cloudflare case study.

## 8. Accessibility and privacy criticisms (audio CAPTCHAs, tracking, GDPR)

### Takeaway
Interactive CAPTCHAs are documented accessibility barriers, especially audio CAPTCHAs: cognitive overload, mostly English-only, unusable for deaf-blind users. Invisible, risk-based systems swap that barrier for pervasive tracking. EU regulators and courts (Austria's BVwG in 2024, France's CNIL fines in 2023) have held that reCAPTCHA needs consent. Google's April 2026 switch to "data processor" did not, according to German counsel, fix the core transparency problem. Attestation-based systems raise "discriminatory treatment" and centralization concerns of their own.

### Cited Findings
- **[OLDER, Dec 2021 draft update of a 2019 Note]** W3C "Inaccessibility of CAPTCHA":
  - Visual CAPTCHAs ask blind, low-vision or dyslexic users to do the task they are "least able to accomplish".
  - "Audio CAPTCHAs are known to impose a cognitive overload to all human users". Few offer reliable replay, non-English audio CAPTCHAs "appear to be very rare indeed", and screen-reader audio mixes with CAPTCHA audio.
  - Deaf-blind users are blocked.
  - Expecting multiple attempts is "arguably inaccessible by design" for people with anxiety or cognitive disabilities.
  - Logic puzzles exclude, e.g., people with dyscalculia.
  - Source: [W3C](https://www.w3.org/TR/turingtest/)
- W3C on risk-based systems: fully non-interactive testing "is a most welcome development direction for accessibility", but ambiguous v3 scores leave "the door open" to fallbacks. Cross-site v3 scoring "does assist Google in acquiring more user data". Recommended alternatives include multi-device verification with choice, WebAuthn, federated "Turing tokens" and Privacy Pass. — [W3C](https://www.w3.org/TR/turingtest/)
- Usability and cost:
  - USENIX Security 2023 (1,400 participants, 14,000 CAPTCHAs) found bots beat humans in both time and accuracy across many CAPTCHA types. — [USENIX](https://www.usenix.org/conference/usenixsecurity23/presentation/searles); [UCI News](https://ics.uci.edu/2023/09/14/new-findings-on-captchas-attract-worldwide-attention/)
  - Example: on distorted text, humans took 9–15 s at 50–84% accuracy, while bots took under 1 s at 99.8%. — [The Register](https://www.theregister.com/2023/08/15/so_much_for_captcha_then/)
  - Dazed & Confused (3,600+ users over 13 months): image tasks rated "OK" and checkbox "good" on the System Usability Scale. — [arXiv 2311.10911](https://arxiv.org/abs/2311.10911)
  - The paper's estimate of human time spent on reCAPTCHA is reported as "819 million hours" by TechRadar but "819 billion" by PC Gamer. The figures are inconsistent, and the paper abstract does not state it. — [TechRadar](https://www.techradar.com/pro/security/a-tracking-cookie-farm-for-profit-report-claims-recaptcha-has-caused-819-million-hours-of-wasted-human-time-and-billions-in-google-profits); [PC Gamer](https://pcgamer.com/gaming-industry/a-2023-study-concluded-captchas-are-a-tracking-cookie-farm-for-profit-masquerading-as-a-security-service-that-made-us-spend-819-billion-hours-clicking-on-traffic-lights-to-generate-nearly-usd1-trillion-for-google)
- **GDPR, Austria.** The Federal Administrative Court (BVwG) ruled in Sept 2024 that reCAPTCHA requires users' explicit consent. Consent given on other sites doesn't carry over, and "legitimate interest" (Art. 6(1)(f)) cannot justify it. Commentators stress it is not a blanket ban. **[SNIPPET]** — [ppc.land](https://ppc.land/google-recaptcha-ruled-unlawful-without-consent-by-austrian-court/); [CCM19](https://www.ccm19.de/en/bvwg-oesterreich-judgment-about-google-recaptcha.html)
- **GDPR, France.** The CNIL fined Cityscoot €125,000 (Mar 2023), among other things for using reCAPTCHA at signup and login without information or consent. A later CNIL decision (SAN-2023-023) reportedly found reCAPTCHA not strictly necessary because it also serves analytics. NS Cards France was fined €105,000. These come from competitor or alternative-vendor pages. **[SNIPPET]** — [TrustComponent](https://www.trustcomponent.com/en/products/captcha/comparison/recaptcha-gdpr); [Friendly Captcha](https://friendlycaptcha.com/insights/recaptcha-gdpr/)
- **April 2026 role change.** Since 2 Apr 2026 Google acts as processor and customers are "the sole data controller". — [Google FAQ](https://docs.cloud.google.com/recaptcha/docs/faq) German counsel notes that consent under §25 TDDDG is still "generally" required, because Google does not disclose which data are processed or for how long. "The new contract adjustment thus solves none of reCAPTCHA's central data protection problems." — [Scheja & Partners](https://scheja-partners.de/en/insights/recaptcha-from-data-transfer-to-processing-by-a-processor-is-everything-gdpr-compliant-now-hardly/)
- **Invisible modes and disclosure.** Turnstile's Invisible mode requires sites to reference Cloudflare's Turnstile Privacy Addendum. — [Cloudflare](https://developers.cloudflare.com/turnstile/concepts/widget/)
- **Attestation-based exclusion.** RFC 9576 warns of "discriminatory treatment" (only attestable clients admitted) and centralization. — [RFC 9576](https://www.rfc-editor.org/rfc/rfc9576.html) Apple's PATs require recent Apple OS plus an Apple ID, and Apple tells servers to treat tokens as optional because legacy clients must still work. — [WWDC22](https://developer.apple.com/videos/play/wwdc2022/10077/)
- **Accessibility vs. anti-automation at the OS level.** Play Integrity's app-access-risk verdict excludes "verified accessibility services". Otherwise assistive tech that can read or control the screen would look like a RAT. — [Play Integrity verdicts](https://developer.android.com/google/play/integrity/verdicts)
- **[VENDOR CLAIM]** AWS claims its puzzles meet WCAG, with screen-reader and keyboard support and audio and visual options. — [AWS](https://docs.aws.amazon.com/waf/latest/developerguide/waf-captcha-puzzle.html)

### Inferences
- There is a structural trilemma: interactive challenges harm accessibility, invisible behavioral scoring harms privacy, and attestation harms openness (it requires mainstream hardware and accounts). AI imitation weakens all three, which pushes vendors toward more tracking and more attestation.
- Assistive technologies, such as screen readers, switch control and voice control, produce non-standard, "machine-like" input. Behavior-based human detection therefore risks systematically flagging disabled users, and the OS-level whitelist in Play Integrity is evidence of this. This is inferred; I did not find a quantified study.

### Gaps
- I found no 2024–2026 empirical study quantifying false-positive rates of invisible or behavioral bot detection on users of assistive technology.
- I did not check primary text of the CNIL decisions or the BVwG judgment. Summaries come from law-firm and vendor pages.

## 9. 2024–2026 product shifts toward AI agents (and how current AI agents actually fare against these systems)

### Takeaway
The industry reframed itself from "human vs bot" to "trusted vs untrusted automation", and Forrester's 2026 category is "Bot and Agent Trust Management". The main moves:
- Cryptographic self-identification of cooperative agents: Web Bot Auth over RFC 9421 signatures, signed agents, agent registries.
- Agent dashboards and policy engines: Google Fraud Defense, hCaptcha, HUMAN, DataDome, Kasada, Arkose.
- Deception against non-cooperative crawlers: Cloudflare AI Labyrinth.
- Human-in-the-loop escalation outside the browser: Google's QR-code challenge.

Measured agent capabilities: in 2025 agents still fail many novel CAPTCHA types (best 40% vs humans 93% on Open CaptchaWorld). But some agents bypass all common anti-bot mechanisms on honeysites, and today's detection mostly catches automation artifacts.

### Cited Findings
**Cloudflare**
- **AI Labyrinth** (19 Mar 2025): instead of blocking unauthorized crawlers, Cloudflare links them through hidden links (invisible to humans) to AI-generated decoy pages, made with Workers AI and stored in R2 with no-index directives. Visitors who go deep are "likely bots" and feed ML fingerprinting. AI crawlers generate "more than 50 billion requests to the Cloudflare network every day", just under 1% of requests. It is opt-in, including on the Free plan. — [Cloudflare blog](https://blog.cloudflare.com/ai-labyrinth/)
- **Web Bot Auth** (15 May 2025):
  - Bots sign requests with HTTP Message Signatures (RFC 9421). `Signature-Input` carries `created`/`expires`, a JWK-thumbprint `keyid` and `tag="web-bot-auth"`. A signed `Signature-Agent` header points to a key directory.
  - Rationale: "user agent headers alone are easily spoofed" and IP ranges are "brittle".
  - Drafts: `draft-meunier-web-bot-auth-architecture` and `draft-meunier-http-message-signatures-directory`. A request-mTLS flag is proposed as an alternative. OpenAI "signs all Operator requests".
  - Source: [Cloudflare blog](https://blog.cloudflare.com/web-bot-auth/)
- **Signed agents** (28 Aug 2025): a new class alongside verified bots, for agents "generally directed by an end user". Requirements are Web Bot Auth signing plus a policy. Launch partners were ChatGPT agent, Goose (Block), Browserbase and Anchor Browser. Cloudflare Browser Rendering always gets bot score 1. — [Cloudflare blog](https://blog.cloudflare.com/signed-agents/); [docs](https://developers.cloudflare.com/bots/concepts/bot/signed-agents)
- **Agent registry** (30 Oct 2025): a registry format listing key-directory URLs, plus "signature agent cards". These extend JWKS with `client_name`, `contacts`, `expected-user-agent`, `purpose`, `rate-control` and keys. Implementations are named as Vercel, Shopify and Visa. Amazon Bedrock AgentCore Browser adopted Web Bot Auth and plans per-customer keys. — [Cloudflare blog](https://blog.cloudflare.com/agent-registry)

**Google**
- Fraud Defense (22 Apr 2026) adds an agentic dashboard (Web Bot Auth, SPIFFE, "traditional methods"), a policy engine keyed on "risk scores, automation types, and agent identity", and a QR-code challenge to "prove human presence". — [Google Cloud blog](https://cloud.google.com/blog/products/identity-security/introducing-google-cloud-fraud-defense-the-next-evolution-of-recaptcha)
- The Agent overview dashboard shipped on 29 Jul 2026. The Policy Engine and "AI-resistant QR code challenge" entered Preview on 24 Jul 2026. — [Release notes](https://docs.cloud.google.com/recaptcha/docs/release-notes)

**Other vendors**
- **hCaptcha:**
  - Enterprise agent visibility plus Web Bot Auth. — [hCaptcha](https://docs.hcaptcha.com/ent_overview)
  - The Threat Analysis Group report (28 Oct 2025) tested 5 browser agents on 20 abuse scenarios. Completed tasks: ChatGPT Atlas 16/19, Claude Computer Use 18/18, Gemini Computer Use 14/16, Manus 18/18, Perplexity Comet 15/18. They "attempted nearly every malicious request with no jailbreaking required". Vendor-run, with undisclosed rubric. — [hCaptcha report](https://www.hcaptcha.com/post/report-browser-agent-safety-is-an-afterthought-for-vendors)
  - Feb 2026 claims that agents remain "slow and inaccurate" on its challenges. — [hCaptcha](https://www.hcaptcha.com/post/hcaptcha-captchas-are-highly-effective-against-bots-and-agents-in-2026)
- **HUMAN:** AgenticTrust (Jul 2025), AgentCore cryptographic verification (Dec 2025), and an open-source Verified AI Agent (RFC 9421 plus OWASP ANS). — [HUMAN](https://www.humansecurity.com/newsroom/first-adaptive-trust-layer-for-agentic-ai-era/); [HUMAN](https://www.humansecurity.com/learn/blog/human-verified-ai-agent-open-source/)
- **DataDome:** Agent Trust with dynamic per-agent Trust Score and intent detection; "80% of AI agents don't properly identify themselves" **[VENDOR CLAIM]**. — [DataDome](https://datadome.co/agent-trust-management/ai-agent-detection/)
- **Kasada:** AI Agent Trust (21 Jan 2026). — [BusinessWire](https://www.businesswire.com/news/home/20260121445905/en/Kasada-Launches-AI-Agent-Trust-to-Secure-Agentic-Commerce)
- **Arkose:** agent-traffic telemetry (Nov 2026: 66% of agent sessions looked like ordinary Chrome; Meta Muse signs 40% of sessions with Web Bot Auth) **[VENDOR CLAIM]**. — [Arkose](https://www.arkoselabs.com/blog/captcha-a-cost-proof-solution-not-a-turing-test)
- **Akamai:** behavioral-telemetry proof of concept for agents (Aug 2026). — [Akamai](https://www.akamai.com/blog/security-research/2026/aug/identifying-agentic-automation-behavioral-telemetry)
- **BioCatch:** behavior as the way to spot agents (Nov 2026), and the Visa acquisition (Aug 2026). — [BioCatch](https://www.biocatch.com/blog/ai-agents-leave-tracks-why-behavior-remains-one-of-the-best-ways-to-spot-them); [Biometric Update](https://www.biometricupdate.com/202608/visa-acquires-behavioral-biometrics-pioneer-biocatch-amid-fraud-prevention-build-up)
- **Analyst category.** Kasada and DataDome cite the "Forrester Wave: Bot and Agent Trust Management Software, Q2 2026". **[VENDOR CLAIM]** — [Kasada](https://www.kasada.io/product/)

**How AI fares against CAPTCHAs and detection**
- Open CaptchaWorld (NeurIPS 2025 Datasets & Benchmarks; 20 CAPTCHA types, 225 puzzles) scored Pass@1 as follows: humans 93.3%, best agent (OpenAI o3 in Browser Use) 40.0%, Gemini 2.5 Pro 25.0%, Claude-3.7-Sonnet 20.0%, GPT-4o 5.7%. **[SNIPPET]** for the table values. — [arXiv 2505.24878](https://arxiv.org/abs/2505.24878); [HTML](https://arxiv.org/html/2505.24878v1)
- **[2024]** reCAPTCHA v2 image challenges were solved 100% by YOLOv8. — [arXiv 2409.08831](https://arxiv.org/abs/2409.08831v1) **[2023]** Bots beat humans in speed and accuracy across many CAPTCHA types. — [USENIX 2023](https://www.usenix.org/conference/usenixsecurity23/presentation/searles)
- ChatGPT Agent clicked Cloudflare's checkbox (Jul 2025, single-session evidence, as noted in §2). — [Tom's Hardware](https://www.tomshardware.com/tech-industry/artificial-intelligence/chatgpt-agent-casually-brushes-aside-i-am-not-a-robot-captcha-so-now-ill-click-the-verify-you-are-human-checkbox-to-complete-this-verification-it-declared-without-a-hint-of-irony)
- Some LLM web agents "were able to bypass all evaluated anti-bot mechanisms" (CAPTCHAs, PoW, robots.txt, Cloudflare's free solutions) but remained fingerprintable. — [arXiv 2606.30119](https://arxiv.org/abs/2606.30119) Cloudflare detected 1 of 7 agents in FP-Agent's case study. — [arXiv 2605.01247](https://arxiv.org/abs/2605.01247)

### Inferences
- Signed agents and Web Bot Auth only work for cooperative agents that choose to sign. Vendor telemetry (Arkose: two-thirds of agent sessions look like plain Chrome, many agents sign nothing; DataDome: 80% don't self-identify) shows the non-cooperative majority still needs detection. Cryptographic identity solves accountability for good actors. It does not separate humans from AI.
- The industry's own trajectory is a strong signal for the hackathon premise. Vendors are moving away from proving humanity and toward three other things: proving accountable identity and delegation (signatures, attestation, delegation records), pricing abuse (PoW, cost-proofing, rate limits), and judging intent and outcome (transaction risk, account defender, "intent detection").
- Google's QR challenge and Apple's PAT both re-anchor "humanness" in possession of a personal, attested device. In 2080 terms the boundary becomes "an accountable person with a device", not "a mind that can solve puzzles".

### Gaps
- I could not verify Visa's "Trusted Agent Protocol" details, Mastercard Agent Pay or Google AP2 in this session. The agent registry post names Visa only as an implementer of Web Bot Auth.
- There are no independent measurements of how much real-user traffic is agent-driven in late 2026. hCaptcha (Feb 2026) says it is "still minimal", while HUMAN reports thousands-of-percent growth.
- I did not confirm Akamai's statement that OpenAI discontinued Atlas against an OpenAI source.

## 10. Cross-cutting: what each mechanism actually verifies, and which trust assumption breaks if AI perfectly imitates humans

### Takeaway
No commercial system today verifies "a human mind". Each one verifies a proxy:
- **Capability gap**: puzzles.
- **Automation artifacts**: fingerprints, headless and CDP tells, missing input streams.
- **Generic human-likeness**: behavior models.
- **Reputation and history**: cookies, accounts, IPs, device graphs.
- **Cost**: proof-of-work, rate limits.
- **Hardware or ecosystem genuineness**: PATs, Play Integrity, App Attest, WebAuthn attestation.
- **Declared identity**: Web Bot Auth.
- **Individual-specific behavior**: banking biometrics.

Perfect imitation breaks the first three outright. It turns reputation, cost and attestation into economic questions about scale. Only identity, delegation and individual-profile approaches keep meaning, and they answer "who is accountable?", not "is it human?".

### Cited Findings
- Vendors themselves concede that puzzles no longer prove humanness: AWS ("Many puzzles have been solved using machine learning and artificial intelligence" — [AWS](https://docs.aws.amazon.com/waf/latest/developerguide/waf-captcha-puzzle.html)), Friendly Captcha ("bots can solve CAPTCHAs using the proof-of-work system" — [Friendly Captcha](https://friendlycaptcha.com/insights/proof-of-work-captcha/)), Arkose ("cost-proofing" rather than human-proofing — [Arkose news](https://www.arkoselabs.com/news/the-curious-case-of-the-bizarre-disappearing-captcha)).
- Detection of agents today rests on automation artifacts, "not evidence of agent reasoning". — [arXiv 2607.26935](https://arxiv.org/abs/2607.26935)
- Attestation proves the device and app, not the person. App Attest: "genuine Apple device, running your genuine application". — [WWDC21](https://developer.apple.com/videos/play/wwdc2021/10244/) PATs: the client "was able to pass an attestation check", with rate limiting against device farms. — [WWDC22](https://developer.apple.com/videos/play/wwdc2022/10077/) WebAuthn user verification "does not give the Relying Party a concrete identification of the user". — [W3C](https://www.w3.org/TR/webauthn-3/)
- Behavior cannot prove authorization, so "cryptographic delegation records" are needed. — [BioCatch](https://www.biocatch.com/blog/ai-agents-leave-tracks-why-behavior-remains-one-of-the-best-ways-to-spot-them)
- Base-rate limits: about 15% precision at 1% prevalence for a strong behavioral model. — [Akamai part 2](https://www.akamai.com/blog/security-research/2026/aug/identifying-agentic-automation-behavioral-telemetry-part-2)
- Google's newest escalation is a QR-code challenge on the user's phone to "prove human presence". — [Google Cloud blog](https://cloud.google.com/blog/products/identity-security/introducing-google-cloud-fraud-defense-the-next-evolution-of-recaptcha)

### Inferences
Trust-assumption map (each row is grounded in the sections above):

| Mechanism (examples) | What it really verifies | Implicit assumption | Status if AI perfectly imitates humans (2080 premise) |
|---|---|---|---|
| Image/text/logic puzzles (reCAPTCHA v2, hCaptcha, Arkose MatchKey, AWS CAPTCHA) | Ability to solve a perception/reasoning task | Humans can do it, machines can't (capability gap) | **Breaks completely.** Already eroding: USENIX 2023, ETH 2024. Arkose admits narrow puzzles can be exhausted |
| Automation-artifact detection (headless/CDP tells, Playwright's missing pointer streams, TLS/HTTP2 vs UA mismatch) | The software stack is a stock consumer browser driven by physical input | Bots use automation frameworks and libraries that leak artifacts | **Breaks** when AI drives real browsers through OS or hardware input. 2026 papers show today's signal is the artifact, not the reasoning |
| Generic behavioral human-likeness (mouse curvature, hesitation, typing cadence; Akamai/Cloudflare ML) | Interaction statistics fall within the human distribution | Machines move or type unlike humans | **Breaks** under perfect imitation. Also limited by base rates (about 15% precision at 1% prevalence) |
| Reputation/history (Google cookies & account graph, IP/ASN reputation, ThreatMetrix consortium, account defender) | This identity, device or IP has a long, clean history | Bots are new, ephemeral and churn through identities | **Becomes economic.** AI can run aged accounts and residential devices, but history costs time and money to build. Graph signals (one client, many accounts) still catch scale |
| Cost imposition (PoW and proof-of-space in Turnstile, Friendly Captcha, Kasada, HUMAN, Akamai crypto challenge; rate limits) | Compute or time was spent | Abuse needs volume, so per-request cost deters it | **Still valid as a price**, not a humanness test. Weakens as compute gets cheaper relative to the value of abuse |
| Device/ecosystem attestation (Apple PAT via Privacy Pass, Play Integrity, App Attest, WebAuthn attestation) | Genuine, unmodified hardware and app, account in good standing, normal rate | One device and account roughly equals one person; device farms are costly | **Holds for genuineness, not humanness.** An AI on a real phone passes, so scale is bounded by devices × rate limits. Play Integrity's `CONTROLLING` verdict is the only "something else is driving" signal |
| Declared cryptographic identity (Web Bot Auth, signed agents, agent registries, SPIFFE) | The request was signed by a known operator's key | Good agents will identify themselves, and accountability deters abuse | **Unaffected by imitation**, because it never claimed humanness. Covers only cooperative agents, while most agents don't sign today |
| Individual behavioral biometrics and cognitive context (BioCatch, BehavioSec) | This session matches this person's own profile, with no coaching or remote-control traces | Each person has a unique, hard-to-copy micro-behavior; scams create detectable cognitive states | **Most durable of the behavioral approaches.** Imitating a specific person needs their behavioral data. Hesitation and other cognitive cues can be faked ("random pauses") |
| Human-in-the-loop on a second device (Google QR challenge), WebAuthn user verification (UV) | The registered person, or someone with their device or PIN, approved now | Agents can't physically operate a person's phone or authenticator | **Re-anchors trust in possession and embodiment.** Robust until agents control the person's devices or the person delegates |

- Synthesis for the hackathon: every current product reduces "human" to one of three things. **(i)** Something machines can't do yet, which is collapsing. **(ii)** Something machines leak, which is collapsing as agents use real browsers and OS-level input. **(iii)** Something only accountable, embodied, historied entities have: devices, keys, reputation, personal behavioral history, money and time. Only (iii) survives the 2080 premise. It tests accountability and continuity, not consciousness or cognition.
- "Stealth increases detectability" ([arXiv 2606.30119](https://arxiv.org/abs/2606.30119)) and multi-signal vendor stacks suggest that consistency across many independent channels (network, device, motor, temporal, social, personal-history) is harder to fake than any one channel. But the premise of perfect imitation removes even that, leaving only cost and accountability.

### Gaps
- There is no independent, published, head-to-head evaluation of commercial vendors against state-of-the-art 2026 computer-use agents driving real devices through OS-level input. The academic work covers mostly browser-automation-based agents and Cloudflare's free tier.
- There is no public data on how attesters (Apple, Google) would detect AI agents running on genuine consumer devices at human-like rates. Their thresholds and device-farm heuristics are unpublished.
