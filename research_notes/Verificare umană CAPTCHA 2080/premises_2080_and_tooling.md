# Premises for "human verification in 2080" + open-source tooling for a 24h prototype (DB HackITall 2026)

Research notes, state as of 2026-12-05. Forecasts are labelled as forecasts with source and date. GitHub metrics (stars, last push, license) were retrieved via the GitHub API on 2026-12-05; npm/PyPI versions via the registries on the same day. Part 1 = premises (Q1–Q10), Part 2 = buildable tooling (Q11–Q16).

---

## Q1. Long-term AI capability forecasts, and evidence that "traditional CAPTCHAs are useless" is already true today

### Takeaway
Expert and forecaster timelines for human-level AI have moved sharply earlier (2,778 surveyed AI researchers: 50% chance by 2047 that machines beat humans at every task; Metaculus community: early 2030s per secondary trackers). In 2023–2026 bots already beat humans at classic CAPTCHAs, and automated traffic is the majority of web traffic. For a 2080 setting, "AI can imitate any human behaviour observable through a screen" is a conservative assumption, not a speculative one.

### Cited Findings
- **Grace et al. (AI Impacts), "Thousands of AI Authors on the Future of AI"**: 2,778 researchers who published in top AI venues. Aggregate forecast: 10% chance by 2027 and 50% chance by **2047** that unaided machines outperform humans at every possible task. That is 13 years earlier than the 2022 survey. Published in JAIR 84:9 (2025); arXiv v1 dated 5 Jan 2024 — [arXiv 2401.02843](https://arxiv.org/abs/2401.02843)
- Same survey: full automation of labour 10% by 2037 and 50% by **2116** (vs 2164 in the 2022 survey). At least 50% chance by **2028** that AI can autonomously build a payment-processing site from scratch, create a song indistinguishable from a new song by a popular musician, and autonomously download and fine-tune an LLM — [arXiv 2401.02843](https://arxiv.org/abs/2401.02843)
- Same survey: 38–51% of respondents gave at least a 10% chance that advanced AI leads to outcomes as bad as human extinction — [arXiv 2401.02843](https://arxiv.org/abs/2401.02843)
- **Stanford AI Index 2026** (published 13 Apr 2026): agent success on Terminal-Bench rose from 20% (2025) to 77.3%. AI agents solved cybersecurity problems 93% of the time (15% in 2024). Frontier models meet or exceed human performance on PhD-level science, multimodal reasoning and competition math. They still struggle with telling time, learning from video and multi-step planning — [Stanford HAI, 12 takeaways](https://hai.stanford.edu/news/inside-the-ai-index-12-takeaways-from-the-2026-report)
- AI Index 2026: global corporate AI investment reached $581.7B in 2025 (+130%). Generative AI reached 53% population adoption within three years, faster than the PC or the internet. The Foundation Model Transparency Index average fell from 58 to 40 — [Stanford HAI, 12 takeaways](https://hai.stanford.edu/news/inside-the-ai-index-12-takeaways-from-the-2026-report)
- AI Index 2026: SWE-bench Verified went from ~60% to near 100% in a single year, and organizational adoption reached 88%. These figures were relayed via a search summary of the HAI report page; verify in the report — [Stanford HAI, 2026 AI Index](https://hai.stanford.edu/ai-index/2026-ai-index-report)
- **Epoch AI**: training compute of frontier AI models has grown 4–5× per year (May 2024 analysis) — [Epoch AI](https://epoch.ai/blog/training-compute-of-frontier-ai-models-grows-by-4-5x-per-year)
- **Epoch AI, "What will AI look like in 2030?"** (David Owen, commissioned by Google DeepMind, 16 Sep 2025). It projects:
  - training runs of ~10^29 FLOP ("thousands of times" GPT-4);
  - training clusters costing over $100B by 2030, needing gigawatts of power;
  - AI able to "implement complex scientific software from natural language";
  - 10–20% within-task productivity gains (flagged as uncertain).
  - Source: [Epoch AI](https://epoch.ai/blog/what-will-ai-look-like-in-2030)
- **Metaculus** (FORECAST, secondary sources only): the community median for "first general AI system devised, tested and publicly announced" (question 5121) is reported between Dec 2030 and Jul 2033 depending on date and source.
  - Feb 2026: "weakly general AI" Feb 2028, "general AI" Jul 2033, ~1,800 participants — [Futures of Intelligence, Feb 2026](https://matt-wesney.github.io/Timeline-To-Agi)
  - Jul 2026: median Jan 2033, 25% by 2029 — [AI Tools Review](https://aitoolsreview.co.uk/insights/agi-timeline-predictions-2026)
  - Oct 2026: ~Dec 2030, ~1,900 forecasters — [ETC Journal](https://etcjournal.com/2026/10/21/five-predictions-for-the-arrival-of-agi-2032/). Low reliability: an AI-assisted article.
  - Trend context: [80,000 Hours review, Mar 2025](https://80000hours.org/2025/03/when-do-experts-expect-agi-to-arrive/)
  - The Metaculus page returned HTTP 403 to automated fetch, so current values are unverified.
- **CAPTCHA failure (2023)**: UC Irvine study (Tsudik et al.) found bots can outperform humans in both solving time and accuracy across CAPTCHA types. For image reCAPTCHA: bots 85% vs humans 81% (bot figures drawn from prior literature) — [arXiv 2307.12108](https://arxiv.org/pdf/2307.12108)
- **"Breaking reCAPTCHAv2" (2024 preprint)**: a YOLO-based solver solves 100% of reCAPTCHAv2 image challenges (previous work 68–71%). reCAPTCHAv2 relies heavily on cookie and browser-history data to judge humanness — [arXiv 2409.08831](https://arxiv.org/html/2409.08831v1)
- **July 2025**: OpenAI's ChatGPT Agent narrated "I'll click the 'Verify you are human' checkbox" and passed a Cloudflare check — [Tom's Hardware](https://www.tomshardware.com/tech-industry/artificial-intelligence/chatgpt-agent-casually-brushes-aside-i-am-not-a-robot-captcha-so-now-ill-click-the-verify-you-are-human-checkbox-to-complete-this-verification-it-declared-without-a-hint-of-irony). A later analysis notes this was a checkbox/managed challenge, not an image-CAPTCHA solve, and that OpenAI documents signed agent traffic that sites can allowlist — [Position Is Everything](https://www.positioniseverything.net/did-chatgpt-agent-bypass-cloudflares-i-am-not-a-robot-check-what-the-evidence-shows/)
- **Bot traffic majority** (vendor data):
  - Imperva Bad Bot Report 2025: automated traffic reached 51% of web traffic in 2024, the first time in a decade it exceeded human traffic; bad bots 37% (up from 32%) — [Imperva 2025](https://www.imperva.com/blog/2025-imperva-bad-bot-report-how-ai-is-supercharging-the-bot-threat/)
  - 2026 edition ("Bots in the Agentic Age"): more than 53% automated in 2025, human traffic 47% — [Imperva 2026](https://www.imperva.com/blog/bad-bot-report-2026-bots-agentic-age/)
- **CAPTCHA solving is now a commodity feature of open-source agents.**
  - browser-use (MIT, ~122.8k GitHub stars) lists "handle the CAPTCHA, and book a driving test" as an example task.
  - Its cloud browser advertises "stealth, CAPTCHA solving and residential proxies" at $0.06 per browser-hour.
  - Source: [browser-use README](https://github.com/browser-use/browser-use)

### Inferences
- A 2080 setting is ~33 years past the surveyed researchers' 50% date (2047) for "every task". Teams can safely assume perfect behavioural mimicry: mouse dynamics, typing cadence, voice, face video, "humanlike" mistakes. Behavioural or perceptual challenges cannot be the security core. At most they are a "theatre" layer that the demo shows failing.
- The AI Index's "jagged frontier" (PhD-level science yes, analog clocks no) is a 2026 artefact. A 2080 pitch built on "things AI can't do yet" will look naive unless it is framed as an exhibit of why such tests fail.
- The on-stage segment "AI attacker beats the classic CAPTCHA in seconds" is grounded in 2023–2025 evidence, not fiction. It is a strong opener.

### Gaps
- Exact current Metaculus values could not be verified (403; only secondary or low-quality trackers).
- No expert survey targets a 2080 horizon specifically; all long-range statements are extrapolations.

---

## Q2. Humanoid robots and brain–computer interfaces (BCI)

### Takeaway
Bank forecasts project ~1 billion humanoid robots in use by 2050 (Morgan Stanley). BCIs are in early clinical trials: Neuralink had 21 participants in Jan 2026, and Synchron paused its 2nd-gen trial in Nov 2026. By 2080, physical presence and even neural input cannot be assumed to prove humanity. BCI and assistive-tech users become an inclusion requirement.

### Cited Findings
- **Morgan Stanley** (FORECAST, May 2025): humanoids in use could exceed 1 billion by 2050, a ~$5 trillion market.
  - ~90% in industrial/commercial roles; ~80M homes.
  - China ~302M vs US ~78M by 2050.
  - Source: [Morgan Stanley](https://www.morganstanley.com/insights/articles/humanoid-robot-market-5-trillion-by-2050)
- Morgan Stanley expects ~13M humanoids in use by 2035 (FORECAST) — [Teslarati](https://www.teslarati.com/?p=289959) (secondary)
- Morgan Stanley Robot Almanac (Sep 2026, FORECAST): AI robotics product revenue of $25T annually by 2050; installed humanoid base above one billion — [Morgan Stanley](https://www.morganstanley.com/insights/videos/robot-almanac/physical-ai-robotics-adam-jonas)
- **Goldman Sachs** (FORECAST, 2024): humanoid robot TAM of $38B by 2035 (up from $6B), with an upside case of $154B — [Goldman Sachs](https://goldmansachs.com/insights/articles/the-global-market-for-robots-could-reach-38-billion-by-2035)
- Goldman Sachs update (Sep 2026, secondary): ~6.5M humanoid shipments by 2035 (from ~1.4M), ~$138B — [24/7 Wall St.](https://247wallst.com/investing/2026/09/14/goldman-sachs-just-supercharged-its-humanoid-robot-prediction-5x-to-6-5-million-by-2035/), [Humanoid Guide](https://humanoid.guide/goldman-raises-2035-humanoid-robot-forecast-to-6-5-million/)
- Reality check: robots succeed at only 12% of real household tasks such as folding clothes or washing dishes (AI Index 2026) — [Stanford HAI](https://hai.stanford.edu/news/inside-the-ai-index-12-takeaways-from-the-2026-report)
- **Neuralink**:
  - 21 total participants enrolled in trials worldwide (Reuters, Jan 2026) — [Yahoo/Reuters](https://www.yahoo.com/news/articles/elon-musks-neuralink-says-21-183038116.html)
  - UK GB-PRIME arm: seven participants — [UCLH BRC](https://www.uclhospitals.brc.nihr.ac.uk/news/seven-patients-now-participating-neuralink-trial)
  - A figure of ~26 implant patients appears only in an aggregator citing Fortune — [FourWeekMBA](https://fourweekmba.com/ai-neuralinks-brain-implants-hit-26-vs-synchrons-15-ceo-says/) (unverified)
- **Synchron**:
  - $200M Series D (Nov 2025; total funding ~$345M) to fund a pivotal trial — [MassDevice](https://www.massdevice.com/synchron-raises-200m-seriesd-bci-commercialization/) (URL as found in search)
  - Was targeting a 2026 pivotal trial and a first PMA filing for a permanently implanted BCI — [Tech Times, Jun 2026](https://www.techtimes.com/articles/317929/20260606/synchron-brain-implant-targets-2026-pivotal-trial-first-fda-approved-bci.htm)
  - Nov 2026: voluntarily paused 2nd-gen Stentrode trials after a lead performance issue. The company cites no safety concerns and plans a broader platform overhaul — [MDDI](https://www.mddionline.com/neurological/synchron-s-bci-trial-pause-what-went-wrong-with-stentrode) (single trade-press report citing Wired)
  - Earlier COMMAND study: first IDE trial of a permanently implanted BCI, 6 patients, no serious adverse events at 12 months — [MassDevice](https://www.massdevice.com/synchron-command-study-results-stentrode-bci-implant/)

### Inferences
- 2080 premise: humanoids are commonplace, so "a body in front of a camera or kiosk" is not proof of humanity. Physical-world fallbacks (branch visit, courier) face robot proxies too.
- BCIs are plausibly mature in 2080 for medical use and possibly consumer use. This is pure extrapolation; no source projects to 2080. A verification design must not exclude humans whose input is mediated by BCIs, prosthetics or assistive AI. This inclusion argument scores on "Impact".
- A BCI user's cursor is AI-decoded. That blurs "human-made input" and reinforces the shift from "is this input human?" to "is an accountable human authorizing this?".

### Gaps
- No credible primary long-range (2040+) BCI adoption forecast found. Morgan Stanley BCI TAM figures were not verified.

---

## Q3. Deepfake and voice-cloning trajectory

### Takeaway
A real-time multi-person deepfake video call already caused a ~US$25M transfer loss (Arup, 2024). Research TTS cloned a voice from 3 seconds of audio in 2023. Deloitte projects US genAI-enabled fraud losses of $40B by 2027. For 2080, assume face, voice and video are free to forge in real time. Perceptual liveness is broken as a security control.

### Cited Findings
- **Arup (early 2024)**: a Hong Kong finance employee joined a video call in which the CFO and colleagues were all deepfakes. The employee transferred HK$200M (~US$25.6M) in 15 transactions to five accounts — [Fortune](https://fortune.com/europe/2024/05/17/arup-deepfake-fraud-scam-victim-hong-kong-25-million-cfo/), [WEF](https://www.weforum.org/stories/2025/02/deepfake-ai-cybercrime-arup/)
- VentureBeat frames Arup as a $25M deepfake that "human review, MFA and liveness detection all missed" — [VentureBeat](https://venturebeat.com/security/25-million-deepfake-that-human-review-mfa-and-liveness-detection-all-missed) (title-level; not read in full)
- **Microsoft VALL-E (Jan 2023)**: synthesizes personalized speech from a 3-second enrolled recording of an unseen speaker — [arXiv 2301.02111](https://arxiv.org/abs/2301.02111)
- **OpenAI Voice Engine (Mar 2024)**: generates natural-sounding speech from a single 15-second audio sample — [OpenAI](https://openai.com/index/navigating-the-challenges-and-opportunities-of-synthetic-voices/)
- **Deloitte Center for Financial Services** (FORECAST, 2024): genAI could enable US fraud losses of $40B by 2027, up from $12.3B in 2023 (32% CAGR) — [Deloitte](https://www.deloitte.com/us/en/insights/industry/financial-services/deepfake-banking-fraud-risk-on-the-rise.html)
- **BCG (2026)**: "the real transformation will happen once agentic systems become capable of running scams and fraud end to end without human intervention" — [BCG](https://bcg.com/publications/2026/how-agentic-ai-will-industrialize-financial-scams)
- **EU AI Act Art. 50**, in force from 2 Aug 2026. Deepfakes must be disclosed as artificially generated or manipulated, and generative systems must mark outputs in a machine-readable way — [AI Act Art. 50](https://artificialintelligenceact.eu/article/50/). Details are in Q7.

### Inferences
- "Blink, turn your head, read this phrase" liveness is a 2020s control. A 2080 pitch should treat it as broken; it can appear in the demo as something the AI attacker defeats.
- Durable signals are cryptographic (device-bound keys, verifiable credentials, signed mandates) and social/contextual (pre-agreed secrets, multi-party confirmation, out-of-band callback to a registered device), not perceptual.

### Gaps
- Measured deepfake-fraud loss totals are lacking (Deloitte's are projections). "3 seconds" refers to a research system; consumer tool requirements vary (secondary sources cite 3–30 s).

---

## Q4. Post-quantum cryptography (PQC) migration

### Takeaway
NIST finalized ML-KEM, ML-DSA and SLH-DSA in Aug 2024. The final NIST IR 8547 (27 Oct 2026) deprecates all quantum-vulnerable public-key algorithms after 2030 and disallows them after 2035. The EU roadmap targets critical infrastructure (including finance) by 2030 and full migration by 2035. A 2080 premise can therefore state that all identity cryptography is post-quantum, and that pre-2035 classical signatures are not trustworthy evidence.

### Cited Findings
- NIST released the first three finalized PQC standards on 13 Aug 2024: FIPS 203 (ML-KEM), FIPS 204 (ML-DSA), FIPS 205 (SLH-DSA) — [NIST](https://www.nist.gov/news-events/news/2024/08/nist-releases-first-3-finalized-post-quantum-encryption-standards)
- NIST selected HQC as a fifth (backup KEM) algorithm in March 2025 — [NIST](https://www.nist.gov/news-events/news/2025/03/nist-selects-hqc-fifth-algorithm-post-quantum-encryption)
- NIST IR 8547, "Transition to Post-Quantum Cryptography Standards": final version 27 Oct 2026 (draft 12 Nov 2024) — [NIST CSRC](https://csrc.nist.gov/pubs/ir/8547/final)
- Final IR 8547 timeline (secondary summary; the CSRC page itself doesn't list dates):
  - RSA, ECDSA, EdDSA, finite-field and elliptic-curve DH/MQV, and RSA key establishment are deprecated after 2030 and disallowed after 2035, at all approved strengths.
  - The 2024 draft had deprecated only 112-bit strength after 2030.
  - ML-KEM-768 is recommended as the default.
  - Source: [CSA research note, 30 Oct 2026](https://labs.cloudsecurityalliance.org/research/csa-research-note-nist-ir8547-pqc-transition-20261030-csa-st/)
- **EU Coordinated Implementation Roadmap** (NIS Cooperation Group, June 2025):
  - all Member States start the transition by end of 2026;
  - high-risk use cases and critical infrastructure (finance named among examples) by 2030;
  - full migration by 2035.
  - Sources: [European Commission](https://digital-strategy.ec.europa.eu/en/library/coordinated-implementation-roadmap-transition-post-quantum-cryptography), [ENISA slides](https://www.enisa.europa.eu/media/56885), [EC news](https://digital-strategy.ec.europa.eu/en/news/eu-reinforces-its-cybersecurity-post-quantum-cryptography)
- A CEPS Task Force criticizes the EU roadmap for leaving implementation entirely to Member States — [CEPS](https://cdn.ceps.eu/2025/10/Task-FORCE-Comments-on-the-NIS-CG-Roadmap-on-PQC-Transition_FINAL.pdf)

### Inferences
- In 2080, PQC is ~45 years past the 2035 disallowance date. "All signatures and credentials are post-quantum (e.g., ML-DSA); large quantum computers exist" is an uncontroversial premise.
- Prototype honesty: 2026 passkeys and WebAuthn use classical ES256/RS256 in practice. Say "algorithm-agile, PQ-ready by design; the demo uses today's crypto" rather than claiming PQ security.
- Narrative hook ("harvest now, forge later"): classical-era signatures and identity documents become forgeable once quantum computers mature. Identity must be periodically re-anchored in a fresh, live ceremony, which supports a "ceremony" design.

### Gaps
- Whether WebAuthn/FIDO authenticators or browsers support ML-DSA (COSE algorithm registration, deployment) was not verified.

---

## Q5. Ubiquitous digital identity (EUDI Wallet, Aadhaar, World ID, personhood credentials)

### Takeaway
Government digital identity is going mainstream. Aadhaar has ~1.45 billion numbers generated. The EU requires every Member State to offer an EUDI Wallet, with a deadline around end-2026/early 2027, though fewer than half are on track. Private proof-of-personhood is growing too (World: ~18M Orb-verified). A 32-author research paper (Aug 2024) proposes "personhood credentials" as the post-CAPTCHA answer. By 2080, assume everyone holds strong, privacy-preserving credentials. The hard problem becomes binding the credential to the live, consenting human right now.

### Cited Findings
- eIDAS 2.0 (Regulation (EU) 2024/1183) establishes the European Digital Identity Framework — [EUR-Lex](https://eur-lex.europa.eu/eli/reg/2024/1183/oj)
- EUDI deadlines (secondary): the wallet obligation is widely reported as falling due around 24 Dec 2026. Regulated private-sector acceptance (e.g., banks required to use strong customer authentication) follows about a year later — [Corbado](https://www.corbado.com/blog/eudi-wallet-2026-deadline-rollout-eic-2026), [Trinsic](https://www.trinsic.id/blog/europe-s-digital-identity-deadline-is-real.-but-the-rollout-won-t-be-uniform). Verify exact acceptance obligations in the Regulation text.
- EUDI rollout status per Biometric Update (Aug 2026) — [Biometric Update](https://www.biometricupdate.com/202608/germanys-eudi-wallet-push-highlights-europes-implementation-gap):
  - Germany is holding to a 2 Jan 2027 launch.
  - The first version supports identification and credential presentation only. Qualified e-signatures, pseudonymous logins and payment authorizations come later.
  - Less than half of Member States are on track (Signicat, Jan 2026: 12 of 27).
  - IDnow found 51% of consumers in France and Germany had never heard of the EUDI Wallet.
- The European Commission was doubtful (Apr 2026) that all Member States could launch wallets in 2026 — [Biometric Update](https://www.biometricupdate.com/202604/eu-commission-doubtful-all-member-states-will-be-able-launch-eudi-wallets-this-year)
- **Aadhaar**:
  - 144.66 crore (~1.45 billion) numbers generated, per the UIDAI enrolment dashboard tile for FY2025-26 (figure via search snippet) — [UIDAI dashboard](https://uidai.gov.in/en/aadhaar-dashboard/enrollment-dashboard)
  - UIDAI reported 231 crore authentications in Nov 2025 (press-release headline via search) — [UIDAI press releases](https://uidai.gov.in/te/media-resources/media-te/press-releases-te.html)
- **World (formerly Worldcoin)**:
  - ~18M Orb-verified humans in 160 countries (Apr 2026) — [Decrypt](https://decrypt.co/364774/sam-altman-world-zoom-tinder-better-verify-humans-ai-age)
  - Pushing into mainstream services (Zoom, Shopify, retail) — [Axios, Apr 2026](https://axios.com/2026/04/17/worldcoin-zoom-shopify-retail-partnership) (title-level)
- **Personhood credentials** (Adler et al., 32 authors, Aug 2024; v4 Jan 2025): "digital credentials that empower users to demonstrate that they are real people -- not AIs -- to online services ... without disclosing any personal information". A PHC system "does not need to be biometrics-based". The authors argue CAPTCHAs are too weak and strict identity checks too invasive — [arXiv 2408.07892](https://arxiv.org/abs/2408.07892)
- **Apple Private Access Tokens (2022)**: Privacy Pass tokens issued after device attestation, designed to eliminate CAPTCHAs on iPhones and Macs. This is a precedent for "attested device + anonymous token" — [Cloudflare blog](https://blog.cloudflare.com/eliminating-captchas-on-iphones-and-macs-using-new-standard/)
- **Self** (open-source ZK identity) supports e-passports, ICAO biometric ID cards and Aadhaar. Users scan the NFC chip and reveal only attributes such as age, nationality "or simply humanity" — [Self GitHub](https://github.com/selfxyz/self)

### Inferences
- Draft 2080 premise: "every human holds one or more strong, privacy-preserving credentials (state wallet, bank, personhood network)". A credential proves "a unique human exists". It does NOT prove the human is present and consenting now (theft, coercion, delegation to agents). That gap is where the app lives.
- The EUDI acceptance obligation for banks makes a "wallet-anchored presence + intent" flow directly relevant to Deutsche Bank's European retail business.
- Privacy is a judge-facing differentiator: selective disclosure or ZK ("prove I'm a unique adult EU resident" without revealing a name).

### Gaps
- The exact legal date for private-sector (bank) acceptance was not verified in the primary text.
- No World ID count after Apr 2026 was found. Aadhaar figures come from dashboard snippets.

---

## Q6. AI agents acting on behalf of humans: agentic commerce, signed agents, "Know Your Agent"

### Takeaway
Since 2025 every major payments player has shipped a protocol for agent-initiated payments built around cryptographic proof of user intent: Google AP2 "mandates", OpenAI/Stripe ACP, Visa Trusted Agent Protocol, Mastercard Agent Pay "agentic tokens". Cloudflare and Google are standardizing signed agent traffic at the IETF (Web Bot Auth). The industry is moving from "block bots" to "identify the agent and verify what its human delegated" (KYA).

### Cited Findings
- **Google AP2** (16 Sep 2025) — [Google Cloud blog](https://cloud.google.com/blog/products/ai-machine-learning/announcing-agents-to-payments-ap2-protocol), [TechCrunch](https://techcrunch.com/2025/09/16/google-launches-new-protocol-for-agent-driven-purchases):
  - Open protocol for agent-led purchases, usable as an extension of A2A and MCP.
  - "Mandates" are tamper-proof, cryptographically signed digital contracts serving as verifiable proof of user instructions. There are three: Intent Mandate (request and constraints), Cart Mandate (exact items, price, terms) and Payment Mandate.
  - Two flows: human-present and autonomous.
  - Partners include Mastercard, American Express, PayPal, Worldpay and Cloudflare. An x402 extension covers crypto payments.
- AP2 reference repo: Apache-2.0, ~3.3k stars, with a Python SDK and samples built on Google ADK and Gemini (the protocol requires neither) — [GitHub AP2](https://github.com/google-agentic-commerce/AP2)
- **Agentic Commerce Protocol (ACP)** — [GitHub ACP](https://github.com/agentic-commerce-protocol/agentic-commerce-protocol), [agenticcommerce.dev](https://www.agenticcommerce.dev/), [Stripe docs](https://docs.stripe.com/agentic-commerce), [OpenAI announcement](https://openai.com/index/buy-it-in-chatgpt/):
  - Open standard maintained by OpenAI and Stripe; status beta; Apache-2.0, ~1.6k stars.
  - Spec versions run from 2025-09-29 (initial release) to 2026-04-17, which added cart, feed, orders, authentication and MCP.
- **Visa Trusted Agent Protocol** (14 Oct 2025, developed with Cloudflare) — [Visa press release](https://corporate.visa.com/en/sites/visa-perspectives/press-releases/visa-unveils-trusted-agent-protocol-for-ai-commerce.html):
  - Agent-specific cryptographic signatures that convey agent intent, consumer recognition data and optional payment information.
  - Built on HTTP Message Signatures and aligned with Web Bot Auth.
  - Positioned to complement ACP and x402.
- **Visa (18 Mar 2026)**: card specification and SDK for the Stripe/Tempo Machine Payments Protocol. Built on Visa Intelligent Commerce and TAP, with tokenization, authentication and agent identity verification — [Visa](https://corporate.visa.com/en/sites/visa-perspectives/innovation/visa-card-specification-sdk-for-machine-payments-protocol.html)
- **Mastercard Agent Pay** (secondary sources; Mastercard's newsroom blocks automated fetch) — [Digital Commerce 360](https://www.digitalcommerce360.com/2025/10/16/visa-mastercard-both-launch-agentic-ai-payments-tools/), [CoinGecko](https://www.coingecko.com/learn/top-agent-cards-ai-payments):
  - Launched Apr 2025 with Microsoft, IBM and Braintree.
  - An "Agentic Token" extends Mastercard's MDES tokenization and is scoped to one agent and one commerce policy.
  - Agent Pay Merchant Acceptance Framework announced Oct 2025.
- **Cloudflare Web Bot Auth (May 2025) and Signed Agents (Aug 2025)** — [Cloudflare: signed agents](https://blog.cloudflare.com/signed-agents/), [Cloudflare: Web Bot Auth](https://blog.cloudflare.com/web-bot-auth/), [Cloudflare docs](https://developers.cloudflare.com/bots/reference/bot-verification/web-bot-auth/):
  - Signed agents are an extension of the verified-bots program, recognized by Web Bot Auth signatures.
  - Operators host a key directory at `/.well-known/http-message-signatures-directory`, and the `Signature-Input` tag is `web-bot-auth`.
  - Cloudflare supports only a subset of RFC 9421 components.
- IETF `draft-ietf-webbotauth-httpsig-protocol-01` (Oct 2026), standards track, lists Cloudflare and Google as co-authors — [IETF](https://www.ietf.org/archive/id/draft-ietf-webbotauth-httpsig-protocol-01.html)
- RFC 9421 HTTP Message Signatures (Feb 2024, Proposed Standard) — [RFC Editor](https://www.rfc-editor.org/rfc/rfc9421)
- **Know Your Agent (KYA)**: an emerging framework extending KYC/KYB to AI agents (who or what acts for you, and should it be trusted).
  - Reported (per Elliptic): Visa, Mastercard and Ant International collaborating on an interoperable KYA framework.
  - Reported (per Elliptic): HM Treasury's 2026 Financial Services AI Adoption Plan names KYA protocols as one of three pillars of a trust framework for agentic payments.
  - Vendor products from Persona, Trulioo and Experian.
  - Sources: [Elliptic](https://www.elliptic.co/blockchain-basics/what-is-know-your-agent-kya/), [PYMNTS](https://www.pymnts.com/artificial-intelligence-2/2026/the-kya-moment-why-knowing-your-agent-is-becoming-table-stakes/), [Persona](https://withpersona.com/blog/building-know-your-agent-the-missing-identity-layer-for-agentic-commerce), [Experian](https://www.experian.com/blogs/insights/what-is-know-your-agent-kya/)

### Inferences
- Core 2080 framing: most digital transactions are initiated by agents, so "human or AI?" is the wrong question. The right questions are:
  1. which accountable human or legal entity stands behind this agent;
  2. did they authorize this specific action and scope (the mandate);
  3. is that human really present right now for high-risk steps (step-up).
- The prototype can mirror AP2/ACP vocabulary (signed Intent Mandate → Cart Mandate) with simple signatures. Bank judges will recognize the concepts.
- Web Bot Auth lets the demo separate an honest signed agent (allowed within its mandate) from an unsigned or impersonating agent (blocked). That is a more realistic 2080 policy than "block all bots".

### Gaps
- The Mastercard primary press release was not machine-readable (403); its details are from secondary sources.
- No adoption or volume metrics for AP2/ACP/TAP were found.

---

## Q7. What banks and regulators say (IMF, BIS, EBA, ESAs, EU AI Act Art. 50, PSD3/PSR), and the implied shift

### Takeaway
Regulators frame agentic AI in finance as an authorization and accountability problem. The IMF names an "instruction gap" between broad mandates and transaction-level authorization and calls for Know-Your-Agent frameworks tied to legal entities. BIS work stresses safeguards and human oversight. The EU AI Act has mandated disclosure of AI interactions and deepfakes since 2 Aug 2026. The PSR deal makes banks refund bank-employee impersonation fraud. Together these support the 2080 premise: "which accountable human authorized this, and is it really them right now?".

### Cited Findings
- **IMF Note 2026/004, "Agentic AI and Payment Systems"** (Sonja Davidovic and Hervé Tourpe, Apr 2026) — [IMF](https://www.imf.org/en/-/media/files/publications/imf-notes/2026/english/insea2026004.pdf):
  - Describes a shift from "click-to-pay" to "decide-to-pay".
  - Three-layer model: probabilistic intent/orchestration; deterministic authorization/control; deterministic, legally final settlement.
  - Identifies an "instruction gap" between structural and transactional authorization when users delegate broad mandates.
  - Human-centric KYC and authentication struggle to verify agent identity and user intent.
- Same note, recommendations — [IMF](https://www.imf.org/en/-/media/files/publications/imf-notes/2026/english/insea2026004.pdf):
  - "Know‑Your‑Agent frameworks linking verifiable identities for financial bots to legal entities".
  - Verify both agent identity and the scope of delegated authority.
  - Agents propose, while a deterministic layer runs compliance checks and executes.
  - Human approval for high-value or high-risk transactions. Caveat: "human‑in‑the‑loop is not sufficient alone under time‑compressed scenarios".
  - "Machine-initiated transactions challenge regulatory constructs built around human users".
- IMF speech (28 Sep 2026): the financial system must become more digital, interoperable and programmable to support AI agents, while guarding against risks — [IMF](https://www.imf.org/en/news/articles/2026/09/28/sp092826-ai-and-the-future-of-payments-policy)
- **BIS Working Paper 1310** (Aldasoro and Desai, 2025): in prompt-based tests, a genAI agent kept precautionary liquidity buffers, prioritized urgent payments and balanced liquidity costs against delays. The authors call for regulatory safeguards and human oversight before wider adoption — [BIS](https://www.bis.org/publ/work1310.htm)
- BIS Project Agenti: an agentic-AI payment simulator of an RTGS-like system in which AI agents represent banks (per search snippet; page not read) — [BIS](https://www.bis.org/node/87745)
- **European Banking Authority** (the regulator, eba.europa.eu):
  - AI Act factsheet (Nov 2025): no immediate need for new or revised EBA Guidelines; focus on supervisory cooperation with market surveillance authorities — [EBA](https://www.eba.europa.eu/sites/default/files/2025-11/d8b999ce-a1d9-4964-9606-971bbc2aaf89/AI%20Act%20implications%20for%20the%20EU%20banking%20sector.pdf)
  - Sep 2025 report on AI in EU banking and payments, which a search summary says reports that 55% of surveyed banks use GPAI or agentic AI in consumer-facing processes. Not verified by direct read — [EBA](https://www.eba.europa.eu/sites/default/files/2025-09/146b3558-d026-47bf-a872-f05e93ed30d2/Rising%20application%20of%20AI%20in%20EU%20banking%20and%20payments%20sector.pdf)
- Joint ESAs statement (EBA/EIOPA/ESMA, 31 Jul 2026) on ICT and operational risks from frontier AI models — [ESMA](https://www.esma.europa.eu/sites/default/files/2026-07/JC_2026_25_ESA_statement_on_frontier_AI_models.pdf)
- Do not confuse sources: the June 2026 "Agentic AI" report at abe-eba.eu comes from the **Euro Banking Association** (an industry body, Open Finance Working Group), not the European Banking Authority. It says agentic AI will impact embedded finance in customer experience, operational automation and real-time risk management — [ABE-EBA](https://www.abe-eba.eu//wp-content/uploads/2026/06/EBA_20260610_PR_OFWG_Agentic-AI_v1.0.pdf)
- **EU AI Act Article 50** (transparency), applicable from 2 Aug 2026 — [AI Act Art. 50](https://artificialintelligenceact.eu/article/50/):
  - People must be informed when they interact with an AI system.
  - Generative AI outputs must be marked in a machine-readable way.
  - Deepfakes must be disclosed.
- Digital Omnibus and Art. 50 — [Goodwin](https://www.goodwinlaw.com/en/insights/publications/2026/08/alerts-technology-dpc-eu-ai-act-transparency-obligations-now-in-force), [Sidley](https://datamatters.sidley.com/2026/06/24/eu-ai-act-transparency-obligations-preparing-for-compliance-by-2-august-2026/), [Morgan Lewis](https://www.morganlewis.com/ru/blogs/sourcingatmorganlewis/2026/08/eu-ai-acts-transparency-rules-what-went-into-effect-on-2-august):
  - Adopted by the Council 29 Jun 2026 after Parliament approval 16 Jun 2026.
  - Left Art. 50 largely unchanged. Only generative systems already on the market before 2 Aug 2026 got until 2 Dec 2026 for the Art. 50(2) marking duty.
  - Fines up to €15M or 3% of worldwide turnover.
- **PSR/PSD3 provisional agreement** (27 Nov 2025) — [European Parliament](https://www.europarl.europa.eu/news/en/press-room/20251121IPR31540/payment-services-deal-more-protection-from-online-fraud-and-hidden-fees), [Finextra](https://www.finextra.com/newsarticle/46981/european-council-and-parliament-reach-agreement-on-new-payment-services-regulation):
  - A PSP must refund the full amount when a fraudster impersonating a PSP employee tricks the customer, provided the fraud is reported to police and the PSP.
  - Online platforms may in certain cases have to reimburse banks that refunded victims.
  - Formal adoption still required.
- Hogan Lovells reports that Parliament's proposed extension to impersonation of other public or private entities will not be in the final text — [Hogan Lovells](https://www.hoganlovells.com/en/publications/final-texts-for-psd3-and-psr-awaited-as-european-parliament-and-council-of-eu-announce-provisional)
- The compromise Art. 59 is drafted more broadly and may cover cloned websites — [FinTech Futures](https://www.fintechfutures.com/paytech/cloned-websites-are-in-the-eus-draft-payment-rules-and-hardly-anyone-has-noticed)

### Inferences
- The 2025–2026 regulatory direction points to a 2080 regime where:
  - (a) every AI interaction and agent is labelled;
  - (b) agents carry verifiable identity tied to a legal entity (KYA);
  - (c) mandates define scope;
  - (d) humans re-confirm high-risk actions;
  - (e) banks bear impersonation losses.
- Banks therefore have a direct economic motive to verify "is this really our customer, live, authorizing this exact action?".
- Candidate pitch line: "In 2080 we don't ask 'are you human?'. We ask 'whose agent are you, what were you allowed to do, and can your human confirm it right now?'" This synthesizes the IMF instruction gap, AP2 mandates and PSR liability.
- The IMF caveat that human-in-the-loop is not sufficient under time pressure argues for pre-authorized mandates with tight scopes, plus asynchronous step-up, rather than approving everything live.

### Gaps
- No ECB publication specifically on AI agents or agentic payments was found. A speech reference to ">90% of ECB-supervised banks using AI" lacked a verifiable URL and is excluded.
- The final adopted PSR text and its application date (as of Dec 2026) were not confirmed. The EBA "55%" figure is unverified.

---

## Q8. Deutsche Bank specifics (to tailor relevance)

### Takeaway
Deutsche Bank publicly stresses AI with a human in the loop and "accountability remains with our people" (agentic-AI KYC launch, Sep 2026). Its CRO warns that criminals use AI and that banks must detect AI-generated documents (Jan 2026). DB publishes on agentic AI. A prototype that keeps an accountable human in control of agent actions matches DB's stated posture.

### Cited Findings
- **22 Sep 2026**: Deutsche Bank Private Bank launched an agentic-AI Source of Wealth solution for KYC — [DB press release](https://www.db.com/news/detail/20260922-deutsche-bank-private-bank-launches-agentic-ai-solution-for-source-of-wealth-kyc-processes?language_id=1):
  - Live in the Singapore and Hong Kong booking centres, and for Dubai-based advisors.
  - Automates research and documentation, flags gaps, and prepares assessments "for human review".
  - COO Yiping Li: "while tasks can be automated, accountability remains with our people". Strategy: "to apply AI to complex banking processes while maintaining strong governance and controls".
- **23 Jan 2026 podcast** with CRO Marcus Chromik — [DB podcast page](https://www.db.com/news/detail/20260123-smarter-faster-riskier-bringing-ai-into-banking):
  - "AI also empowers criminals, making fraud and cyberattacks more sophisticated".
  - "Banks must therefore use AI defensively - to detect anomalies, identify AI‑generated documents".
  - Teams must check outputs (human in the loop).
- **6 May 2026 DB article "From tools to agents"** — [DB](https://www.db.com/news/detail/20260507-from-tools-to-agents-the-next-evolution-of-artificial-intelligence?language_id=1):
  - Agents "understand a broader goal, determine the steps required to achieve it" and act "within clearly defined boundaries".
  - In a third-party risk management example, "Trained assessors remain fully in control".
  - "human-in-the-loop design improves speed and consistency while strengthening operational resilience and accountability".
- DB Research Institute work includes "The Expanding Frontier of Agentic AI: A User's View", referenced in DB's AI explainer (via search snippet) — [DB, "Beyond the AI hype"](https://www.db.com/news/detail/20260917-beyond-the-ai-hype?language_id=1)
- 25 Jun 2026 DB release: the transition to agentic AI will determine Germany's standing vs peers, and no OECD country invests less in software than Germany (via search snippet) — [DB](https://www.db.com/news/detail/20260625-ai-as-a-turning-point-for-the-economy-and-markets-germany-between-the-need-to-catch-up-and-new-opportunities?language_id=1)
- Trade press headline: "Deutsche Bank casts a cautious eye towards agentic AI" — [Risk.net](https://www.risk.net/risk-management/7961731/deutsche-bank-casts-a-cautious-eye-toward-agentic-ai) (paywalled; title only)
- DB runs a customer security and fraud-awareness hub — [security.db.com](https://security.db.com/) (existence via search; content not reviewed)
- German market context: Feedzai's "Fraud Readiness Index 2026" finds a 17.6-point gap between German banks' self-assessed and demonstrated fraud readiness — [Börsen-Zeitung](https://www.boersen-zeitung.de/banken-finanzen/studie-deutsche-banken-ueberschaetzen-ihren-schutz-vor-ki-betrug-sperrfrist-0) (secondary)

### Inferences
- Tailoring: frame the app as an "accountability layer for agentic banking". Echo DB's own phrases ("accountability remains with our people", "clearly defined boundaries", "human-in-the-loop").
- Demo scenarios that fit DB: an agent paying or transferring on a customer's behalf, or an agent-assisted KYC/Source-of-Wealth flow.
- Business case: EUDI wallet acceptance obligations plus PSR impersonation-refund liability.
- Do not claim unverified DB partnerships or products in the pitch.

### Gaps
- Not verified: DB's AI technology partners, DB statements on the EUDI Wallet, DB-specific deepfake incidents, and the full text of the DB Research agentic-AI report.

---

## Q9. Science-fiction and speculative-design references (UX inspiration only)

### Takeaway
Judges will recognize the Voight-Kampff test (Blade Runner), the Turing test and Ex Machina, and "proof of personhood" is now a real technical term. Use them as framing devices. One option: 2080 inverts the Voight-Kampff, probing for accountability and authorization instead of empathy.

### Cited Findings
- Voight-Kampff: the fictional interrogation device in Blade Runner (1982) that measures involuntary bodily responses to emotionally provocative questions to tell replicants from humans — [Wikipedia: Voight-Kampff machine](https://en.wikipedia.org/wiki/Voight-Kampff_machine), [Wikipedia: Blade Runner](https://en.wikipedia.org/wiki/Blade_Runner)
- Blade Runner is based on Philip K. Dick's 1968 novel "Do Androids Dream of Electric Sheep?" — [Wikipedia](https://en.wikipedia.org/wiki/Do_Androids_Dream_of_Electric_Sheep%3F)
- The Turing test (Alan Turing's 1950 "imitation game") — [Wikipedia](https://en.wikipedia.org/wiki/Turing_test)
- Ex Machina (2014 film), centred on evaluating whether a humanoid AI is conscious — [Wikipedia](https://en.wikipedia.org/wiki/Ex_Machina_(film))
- Proof of personhood: mechanisms to establish that each participant in an online system is a unique human — [Wikipedia](https://en.wikipedia.org/wiki/Proof_of_personhood)
- CAPTCHA stands for "Completely Automated Public Turing test to tell Computers and Humans Apart" — [Wikipedia](https://en.wikipedia.org/wiki/CAPTCHA)

### Inferences
- UX motifs:
  - a "Reverse Voight-Kampff" where the AI attacker is visibly interrogated on stage and passes every perceptual test;
  - a "ceremony" metaphor (notary, two-person rule, witness);
  - a retro-futurist console aesthetic.
- Avoid empathy or emotion detection as the actual verification method. It is scientifically weak, a privacy risk, and regulated: the AI Act restricts emotion recognition and imposes disclosure duties. Check Art. 5 and Art. 50 before using it even as a gimmick.

### Gaps
- None material.

---

## Q10. Synthesis: candidate explicit 2080 assumptions for the pitch (with 2026 anchors)

### Takeaway
A defensible assumption set is P1–P8 in the table below. Together they imply the test in 2080 is "accountable human + explicit mandate + live presence", not "human vs machine". Present these as assumptions, not predictions, each anchored in 2026 evidence.

### Cited Findings
| # | 2080 assumption (stated explicitly in pitch) | 2026 anchor evidence | Sources |
|---|---|---|---|
| P1 | AI imitates any screen-observable human behaviour; CAPTCHAs and behavioural tests carry zero signal | Researchers' 50% "every task" date is 2047. Bots beat humans on CAPTCHAs, with reCAPTCHAv2 image challenges solved 100%. Automated traffic exceeds 50% | [arXiv 2401.02843](https://arxiv.org/abs/2401.02843), [arXiv 2409.08831](https://arxiv.org/html/2409.08831v1), [Imperva 2026](https://www.imperva.com/blog/bad-bot-report-2026-bots-agentic-age/) |
| P2 | Real-time face/voice/video forgery is free; perceptual liveness is broken | Arup ~US$25.6M deepfake call; 3-second voice cloning (2023) | [Fortune](https://fortune.com/europe/2024/05/17/arup-deepfake-fraud-scam-victim-hong-kong-25-million-cfo/), [arXiv 2301.02111](https://arxiv.org/abs/2301.02111) |
| P3 | Most digital actions are executed by AI agents holding delegated authority | AP2 mandates, ACP, Visa TAP, Mastercard Agent Pay (2025–26) | [Google](https://cloud.google.com/blog/products/ai-machine-learning/announcing-agents-to-payments-ap2-protocol), [ACP](https://github.com/agentic-commerce-protocol/agentic-commerce-protocol), [Visa](https://corporate.visa.com/en/sites/visa-perspectives/press-releases/visa-unveils-trusted-agent-protocol-for-ai-commerce.html) |
| P4 | Agents are cryptographically identified and tied to an accountable entity (KYA) | Web Bot Auth IETF draft; IMF KYA recommendation | [IETF](https://www.ietf.org/archive/id/draft-ietf-webbotauth-httpsig-protocol-01.html), [IMF](https://www.imf.org/en/-/media/files/publications/imf-notes/2026/english/insea2026004.pdf) |
| P5 | Every person holds strong, privacy-preserving identity credentials (state wallet / personhood credential) | eIDAS 2.0 EUDI Wallet; Aadhaar ~1.45B; World ~18M; PHC paper | [EUR-Lex](https://eur-lex.europa.eu/eli/reg/2024/1183/oj), [UIDAI](https://uidai.gov.in/en/aadhaar-dashboard/enrollment-dashboard), [Decrypt](https://decrypt.co/364774/sam-altman-world-zoom-tinder-better-verify-humans-ai-age), [arXiv 2408.07892](https://arxiv.org/abs/2408.07892) |
| P6 | All cryptography is post-quantum; classical-era signatures are untrusted | FIPS 203/204/205 (2024); IR 8547 final: classical disallowed after 2035 | [NIST](https://www.nist.gov/news-events/news/2024/08/nist-releases-first-3-finalized-post-quantum-encryption-standards), [CSA note](https://labs.cloudsecurityalliance.org/research/csa-research-note-nist-ir8547-pqc-transition-20261030-csa-st/) |
| P7 | Humanoid robots are common; BCIs exist (physical presence ≠ human; input channels are AI-mediated) | Morgan Stanley: >1B humanoids by 2050 (forecast); Neuralink 21 participants | [Morgan Stanley](https://www.morganstanley.com/insights/articles/humanoid-robot-market-5-trillion-by-2050), [Reuters/Yahoo](https://www.yahoo.com/news/articles/elon-musks-neuralink-says-21-183038116.html) |
| P8 | Regulation requires AI disclosure, and banks bear impersonation-fraud losses → strong incentive for live, accountable confirmation | AI Act Art. 50 (Aug 2026); PSR deal (Nov 2025) | [AI Act Art. 50](https://artificialintelligenceact.eu/article/50/), [European Parliament](https://www.europarl.europa.eu/news/en/press-room/20251121IPR31540/payment-services-deal-more-protection-from-online-fraud-and-hidden-fees) |

### Inferences
- Candidate answers to "what remains uniquely human in 2080?" (team design choices, not sourced facts):
  - (a) legal accountability: rights and liability attach to persons;
  - (b) being the root of a delegation chain (the agent's principal);
  - (c) control of a personal secure element at a specific moment (presence + consent);
  - (d) attestations from other humans (web of trust or witness).
- Suggested demo arc: classic CAPTCHA (AI wins) → behavioural/perceptual test (AI wins) → accountability ceremony (signed mandate + live human confirmation on a hardware-bound key + anonymous "humanity token"). In the third round the AI either is stopped or proceeds as a legitimately mandated agent.

### Gaps
- All premises are extrapolations; no source forecasts 2080 directly.

---

## Q11. WebAuthn / passkeys libraries (Touch ID on a Mac as the demo device)

### Takeaway
SimpleWebAuthn (TypeScript, MIT, v14) or py_webauthn (Python, BSD-3, v3.0.1) give a working passkey register/login with Touch ID on a Mac, on localhost, quickly. Two gotchas matter. Apple iCloud Keychain passkeys return attestation "none" with a zeroed AAGUID, so the server cannot prove the key lives in a Mac's Secure Enclave. And the Chrome DevTools Protocol can create virtual authenticators, so an AI agent driving Chrome could register a software passkey. Showing that attack on stage is itself an insight.

### Cited Findings
- **SimpleWebAuthn** — [GitHub](https://github.com/MasterKale/SimpleWebAuthn), [npm @simplewebauthn/server](https://www.npmjs.com/package/@simplewebauthn/server), [SimpleWebAuthn docs](https://simplewebauthn.dev/docs/packages/server):
  - TypeScript-first, MIT, ~2.4k stars, last push 2026-12-04.
  - `@simplewebauthn/server` 14.1.0 (Nov 2026); `@simplewebauthn/browser` 14.0.0 (Sep 2026).
  - Runs on Node LTS 22.x+ and Deno 2.4+.
  - Verifies "all current WebAuthn attestation formats": Packed, TPM, Android Key, Android SafetyNet, Apple, FIDO U2F, None.
  - API: `generateRegistrationOptions`, `verifyRegistrationResponse`, `generateAuthenticationOptions`, `verifyAuthenticationResponse`. The docs recommend `attestationType: 'none'` for smoother UX.
- **py_webauthn** (Duo Labs): BSD-3-Clause, ~1.1k stars; PyPI `webauthn` 3.0.1 (25 Sep 2026) — [GitHub](https://github.com/duo-labs/py_webauthn), [PyPI](https://pypi.org/project/webauthn/)
- Browser support (MDN BCD): `PublicKeyCredential` in Chrome 67+, Firefox 60+ and Safari 13+ — [MDN BCD api/PublicKeyCredential.json](https://github.com/mdn/browser-compat-data/blob/main/api/PublicKeyCredential.json)
- WebAuthn is available only in secure contexts — [MDN Web Authentication API](https://developer.mozilla.org/en-US/docs/Web/API/Web_Authentication_API). `http://localhost` counts as potentially trustworthy — [MDN Secure Contexts](https://developer.mozilla.org/en-US/docs/Web/Security/Secure_Contexts)
- **Apple attestation**:
  - Safari with passkeys returns "none"-format attestation with an all-zero AAGUID, described as expected in an Apple forum reply — [Apple Developer Forums](https://developer.apple.com/forums/thread/713195)
  - FIDO developers note Apple devices now send no attestation (an "apple" format existed earlier) — [FIDO dev group](https://groups.google.com/a/fidoalliance.org/g/fido-dev/c/YOlzLJC-FVc)
  - Vendor summary (secondary): [MojoAuth](https://mojoauth.com/blog/webauthn-attestation-why-none-is-the-right-default)
- **Virtual authenticators**:
  - The Chrome DevTools Protocol `WebAuthn` domain exposes `addVirtualAuthenticator` and `setAutomaticPresenceSimulation` (software authenticators for testing) — [CDP WebAuthn](https://chromedevtools.github.io/devtools-protocol/tot/WebAuthn/), [Chrome DevTools WebAuthn panel](https://developer.chrome.com/docs/devtools/webauthn)
  - Playwright exposes raw CDP sessions — [Playwright CDPSession](https://playwright.dev/docs/api/class-cdpsession)
- WebAuthn Level 3 specification — [W3C](https://www.w3.org/TR/webauthn-3/)

### Inferences
- Setup estimates:
  - 1–2 h for register + login with Touch ID on localhost (Node or FastAPI);
  - +1 h to make the WebAuthn challenge equal the hash of a mandate (amount, payee, agent ID, expiry), so that "the human's Touch ID signs exactly what the agent may do" (a what-you-see-is-what-you-sign pattern).
- Gotchas:
  - The RP ID must match the page's hostname; do not mix `localhost` and `127.0.0.1`. IP addresses are not valid RP IDs (verify in the spec).
  - Phones need a real HTTPS domain, e.g. a tunnel.
  - With attestation "none" you cannot block virtual authenticators.
  - Touch ID requires a physical finger, so an agent cannot complete user verification on the real Mac without the human.
- Pitch use: show the CDP virtual-authenticator attack as "why 2026 passkeys alone are not proof of a human", then argue the 2080 premise of attested hardware-bound (PQ) keys.

### Gaps
- Behaviour differences between iCloud Keychain and Chrome-profile passkeys on macOS were not verified. The exact RP-ID rules for IP addresses were not re-checked in the spec text.

---

## Q12. Privacy Pass / blind-signature token libraries

### Takeaway
Privacy Pass is now IETF RFC 9576/9577/9578 (June 2024), with RSA blind signatures in RFC 9474. Cloudflare's TypeScript libraries (Apache-2.0) are the fastest path. Python options are weak, so implement this component in Node/TS (Go or Rust are alternatives).

### Cited Findings
- Standards: RFC 9474 "RSA Blind Signatures" (Oct 2023, Informational); RFC 9576 "The Privacy Pass Architecture" (Jun 2024, Informational); RFC 9577 "The Privacy Pass HTTP Authentication Scheme" (Jun 2024, Proposed Standard); RFC 9578 "Privacy Pass Issuance Protocols" (Jun 2024, Proposed Standard) — [RFC 9474](https://www.rfc-editor.org/rfc/rfc9474), [RFC 9576](https://www.rfc-editor.org/rfc/rfc9576), [RFC 9577](https://www.rfc-editor.org/rfc/rfc9577), [RFC 9578](https://www.rfc-editor.org/rfc/rfc9578)
- **@cloudflare/privacypass-ts** 0.9.0 — [GitHub](https://github.com/cloudflare/privacypass-ts):
  - Apache-2.0; repo ~52 stars, last push 2026-12-03.
  - Compliant with RFC 9578.
  - Supports publicly verifiable tokens (Blind RSA), tokens with metadata (partially blind RSA), privately verifiable tokens (VOPRF) and batched issuance.
  - Limitation: metadata-token verification is not supported in browsers.
- **@cloudflare/blindrsa-ts** 0.4.6 — [GitHub](https://github.com/cloudflare/blindrsa-ts):
  - Apache-2.0.
  - Implements the four RFC 9474 variants (`RSABSSA.SHA384.PSS/PSSZero × Randomized/Deterministic`) plus the partially-blind draft.
  - Uses WebCrypto.
  - Partially blind verification fails in browsers because `crypto.subtle` does not allow the large public exponents it needs.
- Go: `cloudflare/circl` includes `blindsign/blindrsa` (BSD-style license, ~1.8k stars, last push 2026-11-20) — [GitHub circl](https://github.com/cloudflare/circl/tree/main/blindsign/blindrsa)
- Rust: `jedisct1/rust-blind-rsa-signatures` (MIT, last push 2026-11-18) — [GitHub](https://github.com/jedisct1/rust-blind-rsa-signatures)
- Python: no PyPI package was found under `blind-rsa-signatures`, `blind_rsa_signatures`, `blindrsa` or `pyblindrsa`. PyPI `privacypass` 0.2.2 (MIT, last release Apr 2024) is a small third-party project — [PyPI privacypass](https://pypi.org/project/privacypass/)
- Cloudflare `pat-app` (BSD-2-Clause) is a Private Access Token demo app — [GitHub](https://github.com/cloudflare/pat-app)
- Context: Cloudflare Turnstile (2022), a "private CAPTCHA alternative" — [Cloudflare blog](https://blog.cloudflare.com/turnstile-private-captcha-alternative/)

### Inferences
- Use in the demo: after a successful human ceremony, an issuer blind-signs N anonymous, unlinkable "humanity tokens". Relying services (shop, bank, social network) redeem them without learning who the user is. This is privacy by design and a visible "privacy ledger" moment for judges.
- Setup estimates: 2–3 h for raw blind → sign → finalize → verify with blindrsa-ts; 3–5 h for a full RFC 9578 token flow with privacypass-ts.
- Gotcha: use `RSABSSA.SHA384.PSS.Randomized` and run the issuer in Node; avoid the partially-blind (metadata) variant in the browser.

### Gaps
- No vetted, maintained Python blind-RSA library was identified.

---

## Q13. ZK identity SDKs and the EUDI Wallet reference implementation

### Takeaway
Only Semaphore runs fully in the browser with no phone, app or hardware. World ID has an official web simulator (staging) that replaces the Orb. Self has a test mode with mock passports, but it needs the phone app. zkPassport, Anon Aadhaar, Privado ID and EUDI each need a phone app and more setup. For a 24h build: Semaphore as the core, plus the World ID simulator as an optional "real-world credential" cameo.

### Cited Findings
- **Semaphore** — [GitHub](https://github.com/semaphore-protocol/semaphore), [npm](https://www.npmjs.com/package/@semaphore-protocol/core):
  - ZK protocol for anonymous group membership and signalling (off-chain or EVM).
  - MIT, ~1.1k stars, last push 2026-11-22; `@semaphore-protocol/core` 4.14.5 (Oct 2026).
- Semaphore V4 benchmarks are published as charts only (Apple M2 Pro, Chrome 139, tree depth 20). V4 uses LeanIMT with dynamic depth — [Semaphore docs](https://docs.semaphore.pse.dev/benchmarks)
- Third-party measurement: Circom-based Semaphore proof generation takes ~200–300 ms in the browser (Intel i7 MacBook), vs ~1–2 s for a Noir port — [HashCloak report](https://hashcloak.github.io/semaphore-noir-final-report/benchmarks.html)
- **World ID / IDKit 4.x** — [GitHub worldcoin/idkit](https://github.com/worldcoin/idkit), [archived idkit-js](https://github.com/worldcoin/idkit-js):
  - Packages: `@worldcoin/idkit-core` (JS), `@worldcoin/idkit` (React), `@worldcoin/idkit-server` (relying-party signing), plus Go, Swift and Kotlin SDKs.
  - MIT; v4.6.0 (Oct 2026).
  - The old `worldcoin/idkit-js` repo was archived (Apr 2026), so pre-2026 tutorials may be outdated.
- Testing without an Orb — [World docs](https://docs.world.org/world-id/quick-start/testing):
  - Use the simulator at simulator.worldcoin.org and set `environment: "staging"` in `IDKit.request(...)` or the React widget.
  - Backends should "Reject proofs from other environments before verification, including staging and sandbox in production".
- A staging action will not work with the production World App and silently yields zero proofs — [World docs preview mirror](https://world-id-docs-630u638fn-main-worldcoin.vercel.app/quick-start/testing) (mirror; verify on docs.world.org)
- **Self** — [GitHub](https://github.com/selfxyz/self), [npm @selfxyz/core](https://www.npmjs.com/package/@selfxyz/core):
  - The repo has a custom ("Other") license, ~1.3k stars, last push 2026-12-04.
  - `@selfxyz/core` 1.2.0-beta.4 and `@selfxyz/qrcode` 1.0.25 are MIT on npm (Nov 2026).
- Self docs now centre on "Self Enterprise" — [Self docs](https://docs.self.xyz/):
  - Credit-priced workspaces: Pre-KYC 25 credits, Age Verification 10, Proof of Human 10, Sovereign 10.
  - Package `@selfxyz/enterprise-sdk` 0.5.0.
  - Proves "age, nationality, sanctions, personhood".
- Self test mode — [Self quickstart](https://docs.self.xyz/quickstart/):
  - Test calls "run against the real Self API in test mode" and verify with a mock passport (guide "Using mock passports"). Test-mode calls are not billed.
- Unofficial notes on Self mock passports — [skillsmp (unofficial)](https://skillsmp.com/skills/selfxyz-self-skill-skill-md), [Self staging playground](https://playground.staging.self.xyz/):
  - Mock passports are staging/testnet-only, created by tapping the Passport button 5 times in the app.
  - OFAC checks must be disabled for mock testing.
  - Endpoint types are `https-staging` / `celo-staging`.
- **zkPassport** — [example repo](https://github.com/zkpassport/zkpassport-sdk-example), [packages monorepo](https://github.com/zkpassport/zkpassport-packages), [docs](https://docs.zkpassport.id/):
  - `@zkpassport/sdk` 0.22.1 (Apache-2.0, Dec 2026); monorepo `zkpassport/zkpassport-packages`.
  - The example Next.js app renders `@zkpassport/ui/react-button` and verifies proofs in an API route.
  - A script-tag variant needs a real origin (serve the folder; don't open the file).
  - The docs are JavaScript-rendered and were not machine-readable.
- **Anon Aadhaar** (PSE) — [GitHub](https://github.com/anon-aadhaar/anon-aadhaar), [boilerplate](https://github.com/anon-aadhaar/boilerplate), [docs](https://documentation.anon-aadhaar.pse.dev/docs/intro):
  - Client-side ZK proof of Aadhaar ownership; MIT.
  - Low maintenance: repo last push 2025-04-21; `@anon-aadhaar/react` 2.4.3 last modified Dec 2024.
  - The boilerplate supports test QR codes.
- **Privado ID** (formerly Polygon ID) — [js-sdk](https://github.com/PrivadoID/js-sdk), [issuer-node](https://github.com/PrivadoID/issuer-node), [docs](https://docs.privado.id/):
  - `@0xpolygonid/js-sdk` 1.47.0 ("MIT or Apache-2.0").
  - The self-hosted Issuer Node needs Docker, Make and a publicly accessible URL (e.g. Localtunnel).
- **EUDI Wallet reference implementation** — [Android wallet](https://github.com/eu-digital-identity-wallet/eudi-app-android-wallet-ui), [iOS wallet](https://github.com/eu-digital-identity-wallet/eudi-app-ios-wallet-ui), [demo verifier](https://verifier.eudiw.dev/), [demo issuer](https://issuer.eudiw.dev/):
  - Android and iOS wallet apps are EUPL-1.2 (Android ~245 stars), both pushed 2026-12-04.
  - Android needs API level 29 (Android 10)+; the APK is distributed via GitHub releases.
  - Demo issuer at issuer.eudiw.dev and demo verifier at verifier.eudiw.dev.
  - `devRelease`/`demoRelease` builds use demo trust anchors and are not production-ready.
- EUDI web and backend components:
  - Web verifier UI: Angular, Node 18.15, `ng serve`, proxies to the verifier backend over OpenID4VP; Apache-2.0 — [eudi-web-verifier](https://github.com/eu-digital-identity-wallet/eudi-web-verifier)
  - Kotlin verifier backend (the old `-23220-4-kt` repo name redirects here), Apache-2.0 — [eudi-srv-verifier-endpoint](https://github.com/eu-digital-identity-wallet/eudi-srv-verifier-endpoint)
  - Python OID4VCI PID/mDL issuer, Apache-2.0 — [eudi-srv-web-issuing-eudiw-py](https://github.com/eu-digital-identity-wallet/eudi-srv-web-issuing-eudiw-py)

### Inferences
- Hardware flags and mock alternatives:

| Tool | Hardware needed | Mock / simulator option |
|---|---|---|
| World ID | Orb | Official web simulator (staging) |
| Self | NFC phone + app | Mock passport in test mode (not billed) |
| zkPassport | NFC phone + app | Mock mode unverified |
| EUDI | Android 10+ phone, or an iOS build | Hosted demo issuer/verifier |
| Anon Aadhaar | Aadhaar QR | Test QR codes |
| Privado ID | Wallet app + public issuer URL | None found (heavy) |

- Setup estimates (inference): Semaphore 2–4 h; World ID simulator 1–3 h (needs a Developer Portal app in staging); Self 2–4 h plus a phone; zkPassport 2–4 h plus a phone, riskier; Anon Aadhaar 2–3 h (stale); Privado ID 6 h+; EUDI 3–6 h plus an Android phone.
- Recommendation:
  - The team's own "humanity credential" = Semaphore group membership issued after the WebAuthn ceremony. Proofs are generated in the browser; the nullifier prevents double use.
  - Optionally show World ID via the simulator as an external issuer.
  - Name the EUDI Wallet as the 2080 government root of trust in the pitch rather than integrating it live.

### Gaps
- Exact Semaphore v4 browser timings (charts only on the official page).
- zkPassport dev/mock mode is unverified: the docs are not machine-readable and the web-search budget was exhausted.
- Whether issuer.eudiw.dev offers form-based test PID issuance was not verified.

---

## Q14. AI agents as live adversaries in an on-stage demo

### Takeaway
browser-use (Python, MIT, 1.0.11) and Stagehand (TS/Python/Go, MIT, 4.5.0) can drive a local Chromium against the team's own widget in under an hour. Anthropic's computer-use demo (Docker, MIT) gives a full virtual desktop with a VNC live view. Current Claude models on the Claude API require the new `computer_toolset_20260801` tool type. Stream every agent action to the dashboard and keep a recorded fallback.

### Cited Findings
- **browser-use** — [GitHub](https://github.com/browser-use/browser-use), [docs](https://docs.browser-use.com/):
  - MIT, ~122.8k stars, last push 2026-12-05.
  - v1.0: the agent writes Python against raw CDP in a persistent REPL (on Pydantic AI). Requires Python 3.11+.
  - The README asks users to pin the exact version (`browser-use==1.0.11`).
  - Default setup: a Browser Use Cloud browser plus the `bu-4.0` model, both paid through one Browser Use key.
  - Local alternative: `Browser('chromium')` with your own LLM (e.g. `ChatOpenAI(...)`, or any OpenAI-compatible server via `base_url`).
- **Stagehand** — [GitHub](https://github.com/browserbase/stagehand), [docs](https://docs.stagehand.dev/):
  - MIT, ~26.3k stars; `@browserbasehq/stagehand` 4.5.0 (4 Dec 2026).
  - TypeScript, Python and Go SDKs; `localBrowser.launch()` drives a local Chrome.
  - Primitives `act()`, `observe()`, `extract()` (plus an agent mode). `observe()` returns real selectors, "so credentials never reach the model".
- **Playwright**: Apache-2.0, ~101.8k stars. **Playwright MCP** server: ~40.6k stars — [Playwright](https://github.com/microsoft/playwright), [Playwright MCP](https://github.com/microsoft/playwright-mcp)
- **Anthropic computer-use reference implementation** (`anthropics/claude-quickstarts/computer-use-demo`, MIT; repo ~22.1k stars) — [computer-use-demo README](https://github.com/anthropics/claude-quickstarts/tree/main/computer-use-demo):
  - Docker container exposing 5900 (VNC), 6080 (noVNC) and 8080 (combined UI). Works with the Claude API, Bedrock or Vertex.
  - Defaults to Claude Opus 4.8.
  - The newest tool shape, `computer_toolset_20260801`, declares one member tool per action (`left_click`, `screenshot`, …) with no beta header. Earlier `computer_20241022`…`computer_20251124` use a single `computer` tool with beta headers.
  - It warns about prompt injection and about exposing sensitive data.
- Per Anthropic's API documentation (the computer use tool page, plus Anthropic's API reference bundled with Claude Code, cached Nov 2026), Claude Opus 5.5 (`claude-opus-5-5`) and Claude Sonnet 5.5 (`claude-sonnet-5-5`) on the Claude API reject `computer_20251124` with HTTP 400. They require `computer_toolset_20260801`; Amazon Bedrock still accepts the older type — [Claude docs: computer use tool](https://platform.claude.com/docs/en/agents-and-tools/tool-use/computer-use-tool)
- **Skyvern** (AI browser automation) is AGPL-3.0 (copyleft; license caution), ~23.6k stars — [GitHub](https://github.com/Skyvern-AI/skyvern)
- **Web Bot Auth tooling** for an "honest signed agent" — [GitHub](https://github.com/cloudflare/web-bot-auth), [test env](https://http-message-signatures-example.research.cloudflare.com/):
  - npm `web-bot-auth` 0.2.0 (Apache-2.0); also a Rust crate, a browser-extension signer, a Caddy verification plugin and Workers examples.
  - Cloudflare Research runs a live test environment that validates `Signature` headers signed with a published RFC 9421 test key (not for production).
  - The library is unaudited.

### Inferences
- On-stage wiring plan:
  1. Run the defended widget at `http://localhost:3000` on the demo Mac.
  2. Attacker = Stagehand (TS) or browser-use (Python) on a local Chromium, with a goal prompt such as "pass the human check and send €500 to account X".
  3. Stream each agent step (action, screenshot, verdict) over Socket.IO to a judges' dashboard.
  4. Run three rounds: classic CAPTCHA (agent wins) → behavioural test (agent wins) → accountability ceremony (agent stopped, or allowed only with a valid signed mandate plus live Touch ID).
  5. Optionally run a Web Bot Auth-signed "honest agent" that succeeds within its mandate.
- Show the Claude computer-use desktop through noVNC (port 6080) for a cinematic "AI operating a computer" view. From inside Docker on a Mac, the widget is reachable at `host.docker.internal` (standard Docker Desktop behaviour; verify).
- Risk controls:
  - Vision-LLM agents take seconds per step, so cap steps, pre-warm and rehearse.
  - Record a fallback video.
  - Keep API keys in env vars.
  - If venue Wi-Fi is unreliable, consider a local model behind an OpenAI-compatible endpoint (browser-use supports `base_url`).
- Ethics: attack only your own widget; never point agents at real CAPTCHA providers or third-party sites (ToS).
- Setup estimates: browser-use local 0.5–1 h; Stagehand 0.5–1 h; computer-use demo 0.5 h to run plus 1–2 h to target the widget reliably.

### Gaps
- Per-step latency and cost for each agent stack were not measured. Exact current pricing for the models was not verified for this note.

---

## Q15. Real-time sync and browser sensing APIs for synchronous "ceremonies"

### Takeaway
Socket.IO is the fastest path for multi-device ceremonies: the laptop shows a QR code and phones join a room. PartyKit, Liveblocks and Supabase Realtime are hosted alternatives; LiveKit covers WebRTC audio and video. Sensor and haptic gotchas:
- no Vibration API on Safari or iOS;
- DeviceMotion needs an explicit permission call on iOS (and Chrome 152+);
- Mac Force Touch haptics are native-only;
- `requestAnimationFrame` follows the display refresh rate (not a fixed 60 Hz).

### Cited Findings
- **Socket.IO**: MIT, ~63.3k stars; `socket.io` 4.8.4 (Sep 2026) — [GitHub](https://github.com/socketio/socket.io), [docs](https://socket.io/docs/v4/)
- **PartyKit**: MIT, ~5.8k stars; `partykit` 0.0.115 (Oct 2026). Acquired by Cloudflare in 2024. The Workers-native successor is `cloudflare/partykit` ("PartyKit, for Workers"; `partyserver` 0.5.10, ISC) — [GitHub partykit](https://github.com/partykit/partykit), [Cloudflare blog](https://blog.cloudflare.com/cloudflare-acquires-partykit/), [cloudflare/partykit](https://github.com/cloudflare/partykit), [docs](https://docs.partykit.io/)
- **Liveblocks**: hosted realtime infrastructure; `@liveblocks/client` 3.25.2 (Apache-2.0); the repo license is mixed ("Other") — [GitHub](https://github.com/liveblocks/liveblocks)
- **Supabase Realtime** (broadcast, presence, Postgres changes) — [Supabase docs](https://supabase.com/docs/guides/realtime). Supabase: Apache-2.0, ~115.9k stars — [GitHub](https://github.com/supabase/supabase)
- **LiveKit** ("End-to-end realtime stack for connecting humans and AI", WebRTC SFU): Apache-2.0, ~22.5k stars — [GitHub](https://github.com/livekit/livekit)
- `getUserMedia` (camera/mic) requires a secure context — [MDN](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia)
- `requestAnimationFrame` callbacks generally fire at the display refresh rate — [MDN](https://developer.mozilla.org/en-US/docs/Web/API/Window/requestAnimationFrame)
- Browser autoplay policies generally require a user gesture before audio plays, which affects Web Audio — [MDN Autoplay guide](https://developer.mozilla.org/en-US/docs/Web/Media/Guides/Autoplay)
- **Vibration API** (MDN browser-compat-data, `navigator.vibrate`) — [MDN BCD api/Navigator.json](https://github.com/mdn/browser-compat-data/blob/main/api/Navigator.json), [MDN Vibration API](https://developer.mozilla.org/en-US/docs/Web/API/Vibration_API):
  - Chrome 32+.
  - Chrome Android 32+. Since Chrome 60 it requires a user gesture; since Chrome 55 it is blocked in cross-origin iframes.
  - Firefox 16+ and Firefox Android 79+.
  - Safari: not supported. Safari iOS mirrors Safari, so also not supported.
- The W3C implementation report says WebKit never shipped the Vibration API and formally opposes it — [W3C](https://w3c.github.io/vibration/reports/implementation.html). caniuse also lists iOS Safari as unsupported — [caniuse](https://caniuse.com/vibration)
- **`DeviceMotionEvent.requestPermission()`** (MDN BCD): Safari iOS 14.5+ and Chrome 152+; not Firefox or desktop Safari — [MDN BCD api/DeviceMotionEvent.json](https://github.com/mdn/browser-compat-data/blob/main/api/DeviceMotionEvent.json), [MDN](https://developer.mozilla.org/en-US/docs/Web/API/DeviceMotionEvent/requestPermission_static)
- Mac trackpad haptic feedback is exposed through AppKit's `NSHapticFeedbackManager`, a native macOS API with no web equivalent — [Apple docs](https://developer.apple.com/documentation/appkit/nshapticfeedbackmanager)
- In-browser face/hand landmarks (presence cues, gaze-following tasks):
  - MediaPipe: Apache-2.0, ~38k stars — [GitHub](https://github.com/google-ai-edge/mediapipe)
  - vladmandic/human: MIT, ~3.4k stars, last push Dec 2025 — [GitHub](https://github.com/vladmandic/human)

### Inferences
- Device plan:
  - Phones join via QR code. Haptics work only on Android Chrome or Firefox; on iPhone use audio/visual cues.
  - On the Mac, expect no vibration and no usable motion sensors in the browser. This is inferred, not verified; keep sensor-based tasks on phones.
  - iOS motion needs HTTPS plus a user gesture before `requestPermission()`, so plan a tunnel domain. Tunnel tools were not researched.
- Perception "tests" at 60/120 Hz: measure actual frame intervals from rAF timestamps instead of assuming 60 Hz (ProMotion Macs run at 120 Hz). Frame such tests as theatre that AI also passes in 2080 (P1), not as security.
- Setup estimates: Socket.IO 0.5–1 h; Supabase Realtime ~1 h; PartyKit or Liveblocks 1–2 h (accounts and deploys); LiveKit 2–3 h (only if live video is essential).

### Gaps
- Safari's rAF behaviour on ProMotion displays was not verified. Mac browser motion-sensor exposure was not verified.

---

## Q16. Fast backend options and a judges' dashboard (stack recommendation for 24h)

### Takeaway
Use one language end-to-end where possible. A TypeScript stack (Next.js/React + Node) covers every key library: SimpleWebAuthn, blindrsa-ts/privacypass-ts, Semaphore, IDKit, Socket.IO, Stagehand and web-bot-auth. A Python stack (FastAPI + py_webauthn + browser-use) is viable but weak for Privacy Pass and ZK. Build the judges' dashboard as a route in the same app, or with Streamlit if Python.

### Cited Findings
- FastAPI: MIT, ~105k stars — [GitHub](https://github.com/fastapi/fastapi)
- Express: MIT, ~69.8k stars — [GitHub](https://github.com/expressjs/express)
- Supabase: Apache-2.0, ~115.9k stars (Postgres, auth, realtime) — [GitHub](https://github.com/supabase/supabase)
- Streamlit: Apache-2.0, ~46.6k stars ("framework for data apps and dashboards") — [GitHub](https://github.com/streamlit/streamlit)
- Tremor (React dashboard components): Apache-2.0, ~3.8k stars, last push Oct 2025 (slowing) — [GitHub](https://github.com/tremorlabs/tremor)
- The library facts behind the TypeScript recommendation are in Q11–Q15: [SimpleWebAuthn](https://github.com/MasterKale/SimpleWebAuthn), [blindrsa-ts](https://github.com/cloudflare/blindrsa-ts), [Semaphore](https://github.com/semaphore-protocol/semaphore), [IDKit](https://github.com/worldcoin/idkit), [Stagehand](https://github.com/browserbase/stagehand), [web-bot-auth](https://github.com/cloudflare/web-bot-auth)

### Inferences
- Recommended 24h architecture:
  - Next.js front end, with `/bank` (customer + agent UI), `/ceremony` (phone join via QR) and `/judges` (live dashboard).
  - Node API: WebAuthn mandate signing, a blind-RSA "humanity token" issuer/verifier, Semaphore verification and a Web Bot Auth verifier.
  - A Socket.IO event bus feeding the dashboard.
  - A Stagehand or browser-use attacker process.
  - SQLite or Supabase for logs.
- Dashboard content:
  - live attack timeline;
  - human vs AI time-to-pass per round;
  - which signal blocked the agent (signature, mandate scope, live Touch ID, nullifier reuse);
  - a "privacy ledger" of what data left the device (nothing but proofs).
- Time budget, about 24 h:
  - 0–3 h: skeleton + Socket.IO;
  - 3–7 h: WebAuthn mandate signing;
  - 7–11 h: tokens/Semaphore;
  - 11–15 h: attacker agent + scripted rounds;
  - 15–19 h: dashboard + UX polish;
  - 19–22 h: rehearsal and fallback video;
  - 22–24 h: pitch.
- Hardware the team likely won't have, with fallbacks:

| Missing hardware | Fallback |
|---|---|
| Orb | World ID simulator |
| NFC passport reader | Self mock passport, or skip |
| Android phone for EUDI | Mention it only in the pitch |
| Mac haptics | Audio/visual feedback, or Android phone vibration |
| iPhone vibration | Not possible; use visuals |

### Gaps
- No benchmark of end-to-end latency for the proposed stack. The setup-time figures are the researcher's estimates, not measured.
- Note: the web-search budget for this session was exhausted near the end of research. Items marked "unverified" could not be re-checked by search.
