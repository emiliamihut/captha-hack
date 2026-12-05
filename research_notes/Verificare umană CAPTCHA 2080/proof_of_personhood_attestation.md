# Proof-of-Personhood, Personhood Credentials and Cryptographic Attestation: Distinguishing Humans from AI (state of play, December 2026)

Scope and conventions: the notes are in English (the final report will be in Romanian). All dates are absolute. Sources from before 2023 are marked **[pre-2023]**. "Approach cards" (what it proves / what it does NOT prove / attacks / privacy cost / 24h-demo feasibility) appear under the Inferences of each question. Library names that were **not** checked in this session are marked "(unverified)". The question running through all of this: which mechanisms stay sound when AI behavior can no longer be told apart from human behavior?

---

## Q1. The "Personhood credentials" paper (Adler, Hitzig, Jain et al., 2024): argument, the two properties, issuers, risks

### Takeaway
Personhood credentials (PHCs) are privacy-preserving digital credentials that let someone prove to a service that they are a real person, not an AI, without saying who they are. The paper rests on two properties. **Credential limits**: an issuer gives at most one credential per person. **Unlinkable pseudonymity**: each service sees a different pseudonym, which the issuer cannot trace and services cannot link to each other. The argument is that AI defeats CAPTCHAs and other behavioral defenses while full ID verification is too invasive, so PHCs issued by *multiple* trusted issuers (governments or others) are the middle path. The authors say plainly that the open risks are equitable access, free expression, concentration of power, and robustness, especially the selling or lending of credentials ("authentication farms").

### Cited Findings
- **Bibliographic facts.** Full title: "Personhood credentials: Artificial intelligence and the value of privacy-preserving tools to distinguish who is real online". arXiv 2408.07892 (cs.CY). v1 15 Aug 2024; v2 23 Aug 2024; v3 26 Aug 2024; v4 (current) 17 Jan 2025. 32 authors, starting with Steven Adler, Zoë Hitzig and Shrey Jain, and including Wayne Chang, Renée DiResta, Wendy Seltzer, Divya Siddarth, Tobin South, Manu Sporny, Andrew Trask and Zoe Weinberg — [arXiv abstract](https://arxiv.org/abs/2408.07892)
- **Affiliations.** OpenAI; Microsoft; Harvard Society of Fellows; Harvard Berkman Klein Center; MIT; a16z crypto; UL Research Institutes; Tucows; SpruceID; Digital Bazaar; American Enterprise Institute; University of Oxford; UC Berkeley (CHAI; School of Information); OpenMined; Partnership on AI; Collective Intelligence Project; Decentralized Identity Foundation; Goodfire; ex/ante; Mina Foundation; eGovernments Foundation; University of Minnesota Law School; Decentralization Research Center. The corresponding authors use openai.com (Hitzig) and microsoft.com (Jain) addresses — [arXiv HTML v4](https://arxiv.org/html/2408.07892v4)
- **Definition.** PHCs are "digital credentials that empower users to demonstrate that they are real people—not AIs—to online services", issuable by "a range of trusted institutions—governments or otherwise" — [arXiv HTML v4](https://arxiv.org/html/2408.07892v4). The abstract adds that a PHC system "could be local or global, and does not need to be biometrics-based" — [arXiv abstract](https://arxiv.org/abs/2408.07892)
- **Property 1, credential limits.** "The issuer of a PHC gives at most one credential to an eligible person." — [arXiv HTML v4](https://arxiv.org/html/2408.07892v4)
- **Property 2, unlinkable pseudonymity.** "PHCs let a user interact with services anonymously through a service-specific pseudonym"; activity is "untraceable by the issuer and unlinkable across service providers." — [arXiv HTML v4](https://arxiv.org/html/2408.07892v4)
- **Why AI breaks existing defenses.** (a) *Indistinguishability*: "Distinguishing AI-powered users on the Internet is becoming increasingly difficult", because AI can produce human-like content, avatars and actions, including solving CAPTCHAs. (b) *Scalability*: costs keep falling at every capability level, and open-weights models widen access. "Existing countermeasures to automated deception—such as CAPTCHAs—are inadequate against sophisticated AI", and stringent identity verification is often insufficiently private — [arXiv HTML v4](https://arxiv.org/html/2408.07892v4)
- **Issuers.** Governments are one option, e.g. "states could offer a PHC to any holder of their state's tax identification number". NGOs and other institutions are also possible. The paper favors *multiple* issuers: "Having multiple trusted PHC issuers within a single ecosystem promotes choice" and "reduces the risks associated with a single centralized issuer". It argues against both unlimited credentials and a single global credential, preferring a bound of one credential per person *per issuer* — [arXiv HTML v4](https://arxiv.org/html/2408.07892v4)
- **Risks the paper names.** Equitable access; free expression, which depends on "confidence in the privacy of PHCs"; "Checks on power of service providers and PHC issuers"; and "Robustness to attack and error by different actors in the PHC ecosystem" — [arXiv HTML v4](https://arxiv.org/html/2408.07892v4)
- **Transfer and theft.** The paper proposes expiry or periodic re-authentication. It warns that credentials which can be lent or sold lead to "authentication farms", which erode the credential's signal of personhood — [arXiv HTML v4](https://arxiv.org/html/2408.07892v4)
- **Mechanism and building blocks.** Credentials are "verified through zero-knowledge proofs". Building blocks cited: W3C Verifiable Credentials and DIDs, EUDI privacy-preserving wallets, British Columbia's Person Credential, Estonia's national ID card (noted as having different goals), and blockchain proof-of-personhood systems — [arXiv HTML v4](https://arxiv.org/html/2408.07892v4)
- **Recommendations.** (1) Invest in developing and piloting PHC systems, possibly building incrementally on digital driver's licenses. (2) Encourage adoption, e.g. decide which services should accept PHCs in place of ID checks. (3) Re-examine remote identity-verification standards, **especially selfie-based checks, given AI spoofing**. (4) Study how common deceptive accounts are, using standardized measurement. (5) Set norms and standards for *agentic AI users*, including "trust infrastructure for AI agents" analogous to HTTPS — [arXiv HTML v4](https://arxiv.org/html/2408.07892v4)
- **Follow-up work.** A human-centered design follow-up paper exists: "Personhood Credentials: Human-Centered Design Recommendation Balancing Security, Usability, and Trust" (arXiv 2502.16375) — [arXiv](https://arxiv.org/html/2502.16375v1). It was not read in detail.
- **Evidence for recommendation (3), image-based KYC is already beatable.** In Feb 2024, 404 Media used an AI-generated British passport image from the "OnlyFake" service to pass OKX's KYC. IDs cost about $15, and OKX called fake-ID bypass an industry-wide problem — [Benzinga](https://benzinga.com/markets/cryptocurrency/24/02/36950776/ai-generated-fake-ids-bypass-crypto-exchange-kyc-checks-okx-says-industry-wide-issue); [Cointelegraph](https://cointelegraph.com/news/ai-generated-fake-ids-pass-crypto-exchange-kyc-onlyfake). Intel 471 assesses that OnlyFake was probably not true deepfake technology — [Intel 471](https://www.intel471.com/blog/can-deepfakes-bypass-online-id-verifications). One 2026 report says the operator of an AI fake-ID platform pleaded guilty. This is a single source — [eSecurityPlanet](https://www.esecurityplanet.com/fr/threats/operator-of-ai-fake-id-platform-pleads-guilty/)

### Inferences
- The PHC framing is exactly the "stop testing behavior" move the hackathon brief describes. The scarce resource stops being "the ability to act human", which AI will have in 2080 by assumption, and becomes "a credential whose issuance is limited". Soundness then survives perfect imitation **if and only if** two conditions hold. (a) Issuance is anchored in something AI cannot mass-produce: in-person presence, a government register, or a chip-signed document. (b) The credential cannot be cheaply transferred to an AI operator. The paper itself flags (b) as the weak point.
- "One per person *per issuer*" means a person with k issuers can hold up to k credentials. This deliberately trades some Sybil resistance for pluralism and resilience, and it matches Vitalik's 2025 "pluralistic identity" (Q2).
- For a bank such as Deutsche Bank, KYC already delivers "credential limits". What is missing is "unlinkable pseudonymity", since bank identity today is maximally linkable. A credible hackathon story: *the bank as one PHC issuer among several*, issuing an unlinkable, per-service personhood token derived from its KYC record.
- Recommendation (3) argues against any design that relies on selfies or document photos. Cryptographic roots are preferable: NFC chip signatures, EUDI PID, or in-person issuance.

### Gaps
- Only the first ~100k of 282k characters of the paper's HTML were read. It is not verified whether the paper discusses World ID or Semaphore by name, or the exact wording of its full risk taxonomy.
- No formal EFF or Access Now response to the PHC paper was found (see Q3 for the general Access Now/EFF position on biometric ID).

---

## Q2. Vitalik Buterin's proof-of-personhood essays and the taxonomy (biometric, social-graph, government-ID, aggregated)

### Takeaway
Vitalik's 2023 essay ("What do I think about biometric proof of personhood?") splits proof of personhood (PoP) into **social-graph** and **biometric** approaches, and further divides biometrics into general hardware (smartphone) and specialized hardware (the Orb). It scores them on privacy, accessibility, decentralization and security against fakes, and concludes that none is ideal: "treat these three techniques as complementary, and combine them all". His June 2025 essay goes further. Even ZK-wrapped ID (World ID, ZK passports, EU digital ID) carries risk, mostly *because* it enforces one identity per person. He recommends "pluralistic identity". Aggregated-score systems (Gitcoin Passport, now Human Passport) put that pluralism into practice, at the cost of weaker guarantees.

### Cited Findings
- **2023 essay basics.** Dated 24 Jul 2023. It names two main forms of PoP, social-graph-based (existing users vouch for newcomers, often with penalties for false vouching) and biometric, and notes that most projects combine both. Examples: **Proof of Humanity** (video upload, vouching, deposit, Kleros court challenges); **BrightID** (verification parties and vouching); **Idena** (a time-bound captcha game); **Circles** (a trust graph verified from each user's own position). Government IDs (passports, credit cards) are discussed as the incumbent alternative. The comparison covers three paradigms: social-graph, general-hardware biometric, and specialized-hardware biometric — [Vitalik 2023](https://vitalik.eth.limo/general/2023/07/24/biometric.html)
- **Orb flow as described in 2023.** The user's app generates a key pair. At the Orb the user shows a QR code with the public key while the Orb scans the iris. The Orb checks that the user is human and has not registered before, then signs a specialized hash of the iris scan, which goes into a database. The database was centralized at the time, with on-chain storage planned. The hash uses machine-learned Gabor filters so repeated scans of one iris give similar outputs. Users later prove with a ZK-SNARK that they hold a registered key, without revealing which one — [Vitalik 2023](https://vitalik.eth.limo/general/2023/07/24/biometric.html)
- **Risks Vitalik lists:**
  - *Privacy:* the registry can reveal whether a scanned person has a World ID; iris hashes may leak a little medical or demographic data; mitigations are fuzzy extractors and MPC storage.
  - *Accessibility:* a few hundred Orbs versus billions of smartphones.
  - *Centralization:* top-level governance, specialized hardware (Tools for Humanity is the only Orb maker), and proprietary algorithms; the source is mostly public, but the license restricts forking.
  - *Hardware trust:* a backdoored Orb could mint fake identities; mitigations are IAEA-style audits and making World IDs distinguishable by manufacturer or Orb.
  - *Security:* 3D-printed "fake people", **selling or renting IDs**, phone hacking, and **government coercion, including covert scanning at borders**; mitigations are re-registration that cancels the prior ID and keys locked in trusted hardware.

  — [Vitalik 2023](https://vitalik.eth.limo/general/2023/07/24/biometric.html)
- **Comparison table (2023):**

  | Criterion | Social-graph | General-HW biometric | Specialized-HW biometric |
  |---|---|---|---|
  | Privacy | low | fairly low | fairly high |
  | Accessibility/scalability | fairly low | high | medium |
  | Decentralization robustness | fairly high | fairly high | fairly low |
  | Security against fake people | high (if done well) | low | medium |

  — [Vitalik 2023](https://vitalik.eth.limo/general/2023/07/24/biometric.html)
- **2023 conclusion.** No ideal form exists. Use biometric bootstrapping in the short term, with social-graph methods taking more responsibility over time. He calls for open source, third-party audits and more alternatives in each category, and notes that having *no* PoP also carries risks. His own case for PoP rests mostly on spam resistance and on limiting wealth and governance concentration; AI appears mainly as Worldcoin's motivation and as a deepfake threat to biometrics — [Vitalik 2023](https://vitalik.eth.limo/general/2023/07/24/biometric.html)
- **2025 essay ("Does digital ID have risks even if it's ZK-wrapped?", 28 Jun 2025).** ZK-wrapped ID (World ID, ZK-passport tools, a Taiwan government project, EU digital ID) is gaining ground. ZK solves the "least authority" problem, but "the bulk of these risks comes specifically from attempting to uphold a one-identity-per-person property". Key points:
  - "In the real world, pseudonymity generally requires having multiple accounts", so one-per-person systems risk "a world where all of your activity must de-facto be under a single public identity".
  - Coercion is not solved by ZK: "A government could force someone to reveal their secret", and "employers can easily make revealing your full public profile a condition of employment".
  - Proof of wealth "is insufficient for too many use cases".
  - The theoretical ideal is "N identities at a cost of N²". The realistic answer is "pluralistic identity", either explicit (social-graph) or implicit (several ZK-ID types, none with near-total market share).

  — [Vitalik 2025](https://vitalik.eth.limo/general/2025/06/28/zkid.html)
- **Aggregated scores: Human Passport (formerly Gitcoin Passport / Passport XYZ).** Acquired by Holonym Foundation (per the source, December 2024) and now part of the human.tech suite. It was the first aggregate PoP product. Credentials ("stamps") are combined into a "Unique Humanity Score" per wallet; the default passing score is 20, and projects can also use "Passport Models" (ML Sybil-risk models) or require specific stamps — [ethereum.org](https://ethereum.org/developers/tools/human-passport/); [human.tech](https://www.human.tech/blog/human-passport-proof-of-personhood-and-sybil-resistance-for-web3)
- **Score tuning.** Stamp weights are adjusted over time; for example, the POAP and GitHub stamps were found easy to abuse. This comes from an undated reference sheet — [Notion reference sheet](https://app.notion.com/p/This-is-a-reference-sheet-for-people-who-want-to-protect-their-projects-from-bots-and-Sybils-1e9abe540a8f805995e3ce4e0f744ff3)
- **Holonym stamp.** Holonym's ZK government-ID verification is pitched as strong, private Sybil resistance; phone-number verification is offered as a lighter option — [Holonym on Medium](https://medium.com/holonym/using-holonym-gitcoin-passport-for-private-sybil-resistance-and-the-public-good-c0a0e9c46272)
- **Government-ID ZK wrappers** (details in Q4): ZKPassport (Noir/UltraHonk, 120+ countries), Anon Aadhaar (UIDAI RSA signature), Rarimo (on-chain passport registry), Self — [Ethereum IPTF private identity overview](https://iptf.ethereum.org/use-cases/private-identity/)
- **Academic critiques of PoP in practice.** A Harvard Ash Center paper (Ohlhaver et al., 2024) reports that after humans were verified, hidden "pools" quickly emerged, mostly controlled by "puppeteers" who at best paid participants to periodically prove uniqueness — [Ash Center PDF](https://ash.harvard.edu/wp-content/uploads/2024/06/proof-of-personhood_ohlhaver.pdf). An older review of social ("subjective") Sybil-resistance approaches: "Who Watches the Watchmen?" (2020) **[pre-2023]** — [arXiv 2008.05300](https://arxiv.org/pdf/2008.05300)

### Inferences
- **Working taxonomy for the report (late 2026):**
  1. Specialized-hardware biometrics (World/Orb).
  2. General-hardware biometrics (selfie/face liveness): weakest against AI, see OnlyFake and the PHC paper's recommendation (3).
  3. Social graph and vouching (BrightID/Aura, Proof of Humanity, Circles), plus synchronous ceremonies (Idena).
  4. Government-document ZK wrappers (Self, ZKPassport, Rarimo, Anon Aadhaar; the EUDI Wallet with ZKP).
  5. Aggregators (Human Passport).
  6. Personhood-adjacent device attestation (Privacy Pass/PATs, Play Integrity, WebAuthn); see Q6.
  7. Delegation and accountability layers (Web Bot Auth, AP2, AgentKit); see Q9.
- Under the 2080 premise ("AI imitates humans perfectly"), only categories whose root of trust is **not behavioral** remain sound in principle: 1 (if the sensors cannot be spoofed), 3 (if humans can still verify each other physically), 4, and to some degree 6. Idena-style "AI-hard puzzles" fail by assumption; AI already solves 63–75% of flips (Q8).
- Vitalik's "N identities at cost N²" is a useful design target for the hackathon. A scheme could let a human derive several unlinkable pseudonyms per context, with a rising cost per additional one (stake, re-verification), instead of a hard global "1".
- **Approach card: aggregated score (Human Passport).**
  - *Proves:* a wallet has collected enough weighted signals.
  - *Does NOT prove:* uniqueness or humanity; it is probabilistic.
  - *Attacks:* stamp farming and buying cheap stamps (POAP/GitHub abuse).
  - *Privacy cost:* medium; it links many Web2/Web3 accounts to one wallet.
  - *24h demo:* feasible via the Human Passport API (endpoint names not verified this session).

### Gaps
- No 2026 Vitalik essay updating this taxonomy was found.
- Current Circles v2 and Proof of Humanity v2 status was not researched in depth (only Vitalik's 2023 descriptions are cited).
- Human Passport acquisition date: the source says December 2024. Some coverage may date it to early 2025; this was not reconciled.

---

## Q3. World (formerly Worldcoin) World ID: Orb iris codes, ZK proofs, nullifiers, World ID 4.0, regulation and black markets

### Takeaway
World ID is the largest deployed biometric PoP: nearly 18 million Orb-verified humans in roughly 160 countries as of April 2026. Each person is enrolled once at an Orb and then proves "a unique verified human, once per app action" with ZK proofs and per-action nullifiers. The 2026 "World ID 4.0" release replaced the legacy Semaphore-style identity commitment with a design based on a distributed OPRF network (TACEO), plus AMPC (secret-shared iris codes) and personal custody of biometric data. Regulators have repeatedly ordered suspensions or deletions: Hong Kong 2024, Germany (BayLDA) 2024, Spain and Portugal, Brazil 2025, Kenya 2025, Indonesia 2025, Colombia and Thailand 2025. The main criticisms are consent obtained through crypto incentives, centralized proprietary hardware, and markets for verified accounts. In March 2026 World launched AgentKit, which lets verified humans delegate their World ID to AI agents.

### Cited Findings
**Mechanism (legacy and 4.0)**
- **Legacy (3.0) glossary.** The identity commitment is "a hash of a user's secret identity nullifier and trapdoor, which is inserted into the Merkle Tree", and is no longer used in 4.0. A nullifier is "a unique identifier for a combination of a user, `app_id`, and `action`". A "signal" is tamper-proof data bound to the proof (e.g., a vote). In 4.0 the Merkle root is encoded inside the ZKP. Credentials are signed attestations (issuer, subject, validity window, claim commitments). Issuers must be registered in a `CredentialSchemaIssuerRegistry`. In 4.0 the "App ID" is renamed "RP ID" — [World docs glossary](https://docs.world.org/world-id/further-reading/protocol-internals)
- **Semaphore lineage.** World's `walletkit-core` crate can use the Semaphore Rust library (`semaphore_rs`: `generate_nullifier_hash`, `generate_proof`) behind a feature flag for v3 proofs — [docs.rs walletkit-core](https://docs.rs/crate/walletkit-core/0.17.1/source/src/v3/proof.rs)
- **4.0 nullifiers via distributed OPRF.** The `world-id-proof` crate generates nullifiers by running a distributed OPRF across a set of OPRF nodes for each proof request. A threshold sets the minimum number of node responses needed for a valid nullifier — [docs.rs world-id-proof nullifier](https://docs.rs/world-id-proof/0.5.4/world_id_proof/nullifier); [docs.rs oprf_query](https://docs.rs/crate/world-id-proof/0.8.1/source/src/oprf_query.rs)
- **World ID 4.0 announcement (17 Apr 2026)**, "the most significant World ID protocol upgrade yet". Its components:
  - one-time-use nullifiers per interaction, so interactions cannot be linked;
  - **TACEO's OPRF Network**, a set of independent nodes, "ensuring no single party controls proof generation";
  - **anonymized multi-party computation (AMPC)**, which receives anonymous fragments of the user's iris code at first verification;
  - **personal custody**: the Orb sends the photos and code to the user's device and then deletes them;
  - multi-key support, key rotation, recovery and session management, and a "human continuity" concept;
  - IDKit for integrations;
  - a standalone World ID app in public beta, with the World ID SDK being open-sourced so any app can act as an authenticator;
  - **AgentKit** for "human-backed AI".

  — [World announcement](https://world.org/blog/announcements/world-id-full-stack-proof-of-human)

**Scale and adoption**
- "Nearly 18 million people have verified their humanness at an Orb", across 160 countries (17 Apr 2026) — [World](https://world.org/blog/announcements/world-id-full-stack-proof-of-human). A conflicting April 2026 figure of "over 26 million verified" appears in secondary press — [Glitchwire](https://glitchwire.com/news/world-id-becomes-a-full-stack-proof-of-human/). Treat 18M (World's own figure) as authoritative.
- November 2025 coverage put sign-ups at about 17.5M against a billion-user ambition — [Slashdot/Bloomberg summary](https://tech.slashdot.org/story/25/11/11/158200/sam-altmans-worldcoin-project-struggles-toward-billion-user-ambition-with-175-million-sign-ups)
- Consumer integrations in 2026 include dating (Tinder, in select markets), gaming and event tickets — [World blog](https://world.org/blog/announcements/online-dating-gaming-event-tickets-proof-of-human-everyday-life)
- History: Worldcoin stopped offering Orb verification in India, Brazil and France in December 2023 — [TechCrunch](https://techcrunch.com/2023/12/20/worldcoin-is-no-longer-offering-orb-verification-in-india-brazil-and-france). It rebranded to "World" and showed a new Orb in October 2024 — [TechCrunch](https://techcrunch.com/2024/10/17/sam-altmans-worldcoin-becomes-world-and-shows-new-iris-scanning-orb-to-prove-your-humanity)

**AgentKit (agent delegation)**
- Launched as a beta on 17 Mar 2026 and integrated with Coinbase's x402 payment protocol. Verified World ID holders register agents under their World ID, and websites then see that a unique verified human backs the agent, proven with ZK — [The Block](https://www.theblock.co/news/ecosystems/2026-03-17-sam-altman-world-identity-toolkit-ai-bots-coinbase-x402-protocol-393920); [The Defiant](https://thedefiant.io/news/infrastructure/world-launches-agentkit-to-let-ai-agents-carry-proof-of-human-backing)
- "A single human is allowed to delegate their World ID to as many agents as they want" — [The Register (skeptical)](https://www.theregister.com/2026/03/17/worldcoin_identity_ai_agents_whatever/). Access expanded on 24 Jun 2026 to agents including Claude Code, Codex and Cursor — [HackerNoon](https://hackernoon.com/world-expands-agentkit-so-ai-agents-can-prove-a-unique-human-is-behind-them)
- Critique: the delegation is broad and "does not prove that the human authorized the specific action the agent is taking" — [DEV Community](https://dev.to/thesythesis/the-binding-47b6)

**Regulatory actions (chronological)**
- **Hong Kong (PCPD), 22 May 2024.** After 10 covert visits to 6 premises (Dec 2023 to Jan 2024), the commissioner found breaches of Data Protection Principles 1(1)–(3), 2(2), 5 and 6. Collection of face and iris data was found unnecessary and excessive, and unfair, partly because there was no Chinese-language privacy notice or consent form. An enforcement notice ordered the scanning to stop. About 8,302 people had been scanned — [PCPD press release](https://www.pcpd.org.hk/english/news_events/media_statements/press_20240522.html); [PCPD findings](https://www.pcpd.org.hk/english/enforcement/commissioners_findings/files/r24_01335_e.pdf); [HKFP](https://hongkongfp.com/2024/05/22/hong-kong-orders-crypto-project-worldcoin-to-halt-operations-in-city-over-excessive-data-collection/); [LegCo paper](https://legco.gov.hk/yr2025/english/panels/ca/papers/ca20250217cb2-247-3-e.pdf)
- **Spain (AEPD) and Portugal (CNPD).** Both imposed temporary bans or suspensions; Spain's High Court rejected Worldcoin's appeal against the temporary ban — [Reuters factbox via Yahoo](https://tech.yahoo.com/general/articles/factbox-scrutiny-iris-scanning-crypto-102600350.html); [Tempo list of 8 countries](https://en.tempo.co/read/2004666/these-are-8-countries-banning-worldcoin-from-spain-to-indonesia). AEPD later announced that Worldcoin must delete all iris codes stored since the start of the project — [AEPD press note](https://www.aepd.es/prensa-y-comunicacion/notas-de-prensa/worldcoin-tendra-que-eliminar-todos-los-codigos-de-iris)
- **Germany (BayLDA, lead EU authority), 19 Dec 2024.** World was ordered to implement a GDPR-compliant deletion procedure within one month. The erasure obligation covers iris codes collected from 24 Jul 2023 to 13 Dec 2024. A **reprimand under Art. 32 GDPR for storing iris codes as plain text in a database from 24 Jul 2023 to 14 May 2024**. Explicit consent is required for certain future processing. World appealed, saying it is "anonymous by design" — [BayLDA press release](https://lda.bayern.de/media/pm/pm2024_08_en.pdf); [EDPB-hosted decision](https://edpb.europa.eu/system/files/2025-02/decision1594_0.pdf); [TechCrunch](https://techcrunch.com/2024/12/19/worldcoin-must-let-europeans-comprehensively-delete-their-data-under-privacy-order); [The Block](https://www.theblock.co/amp/post/331713/german-authority-orders-eyeball-scanning-world-project-to-delete-data-after-investigation); [Biometric Update](https://www.biometricupdate.com/202412/world-does-not-comply-with-gdpr-says-german-regulator)
- **Brazil (ANPD), early 2025.** Ordered World to stop offering tokens or any other compensation in exchange for biometric data, because payment undermines free consent — [CoinGeek](https://coingeek.com/worldcoin-ordered-to-suspend-incentives-for-biometric-data/)
- **Kenya (High Court), 5 May 2025.** Justice Roselyne Aburili, in a case brought by the Katiba Institute, ordered the data deleted within 7 days under the Data Protection Commissioner's supervision. Grounds: no adequate DPIA, invalid consent, and use of crypto inducements. Further collection is barred without a DPIA and valid consent — [The Block](https://www.theblock.co/news/regulation/2025-05-06-kenya-court-rules-against-sam-altmans-world-orders-data-deletion-and-halts-biometrics-collection-353182); [Nation](https://nation.africa/kenya/news/why-court-ordered-worldcoin-to-delete-kenyans-biometric-data--5029678). A single outlet reports compliance — [Techpoint](https://techpoint.africa/news/worldcoin-deletes-kenyans-data/)
- **Indonesia (Komdigi), May 2025.** Permits were frozen. Local entity PT Terang Bulan Abadi was not registered as an electronic system operator, and World was using a registration (TDPSE) belonging to a different entity, PT Sandina Abadi Nusantara. The ministry also cited public reports of "suspicious activity" and called the freeze preventive. World said it had paused voluntarily — [Antara](https://en.antaranews.com/news/353861/indonesia-suspends-worldcoin-world-id-operations-over-public-concerns); [Jakarta Post](https://www.thejakartapost.com/business/2025/05/05/govt-suspends-sam-altmans-biometric-identity-project-over-legal-concerns); [Cointelegraph](https://cointelegraph.com/news/indonesia-suspend-world-id-registration-rule-violation)
- **Colombia (SIC), Oct–Nov 2025.** Ordered an immediate and permanent shutdown and deletion of sensitive data, affecting about 2 million users. Sources disagree on the exact date — [CADE](https://cadeproject.org/updates/colombia-orders-worldcoin-shutdown-over-biometric-data-violations/)
- **Thailand, Oct–Nov 2025.** Regulators raided a "Worldcoin exchange" service in Bangkok on 24 Oct 2025 and made arrests. World was then told to halt operations and delete the biometric data of about 1.2 million people. World paused verification and denied wrongdoing — [Biometric Update](https://www.biometricupdate.com/202510/worldcoin-exchange-in-thailand-raided-by-regulators-arrest-made); [Invezz](https://invezz.com/news/2025/11/26/thailand-asks-worldcoin-to-suspend-operations-and-delete-all-user-data/)

**Attacks, black markets and abuse**
- **2023 black-market reports.** A Chinese outlet (BlockBeats), via Gizmodo, reported that buyers in China paid about $30 for iris scans or verified accounts sourced from people in Cambodia and Kenya. Worldcoin said the real issue was verified World IDs being handed to third parties, in "a few hundred instances" — [Gizmodo](https://gizmodo.com/worldcoin-black-market-iris-data-identity-orb-1850454037); [Biometric Update](https://www.biometricupdate.com/202305/worldcoin-may-have-a-biometric-data-black-market-problem). Worldcoin's countermeasure: re-scanning at an Orb lets a user reclaim a sold World ID — [The Block](https://www.theblock.co/post/231433/worldcoin-iris-black-market). A co-founder denied a market for *biometric data* specifically — [Unchained](https://unchainedcrypto.com/theres-not-a-black-market-for-biometric-data-worldcoin-cofounder-says/)
- **Later allegation.** Investigator ZachXBT flagged a "black market for verified accounts" (secondary report, not independently confirmed) — [Stocktwits](https://stocktwits.com/news-articles/markets/cryptocurrency/sam-altman-openai-worldcoin-black-market-speculation/cZB8ziyRedh)
- **Orb operator compromise (May 2023).** Password-stealing malware on several operators' devices gave access to the operator dashboard. Worldcoin said no personal data was exposed and added 2FA — [TechCrunch](https://techcrunch.com/2023/05/12/hackers-stole-passwords-of-worldcoin-orb-operators). Separately, CertiK found a flaw that let unverified people become Orb operators; it was fixed — [Decrypt](https://decrypt.co/151279/worldcoin-bug-allowed-anyone-become-orb-operator-certik?amp=1)
- **Recruitment practices [pre-2023].** MIT Technology Review (6 Apr 2022) interviewed more than 35 people in six countries and reported deceptive marketing, collection of more personal data than disclosed, and no meaningful informed consent. About 450,000 people had been scanned in 24 countries by March 2022 — [MIT Technology Review](https://www.technologyreview.com/2022/04/06/1048981/worldcoin-cryptocurrency-biometrics-web3/)
- **Structural criticism.** Critics say World is a central point of failure, requires blind trust in one company, and exploits vulnerable and developing nations — [Computerworld](https://www.computerworld.com/article/4160511/world-id-expands-its-proof-of-human-vision-for-the-ai-era.html). They also argue biometric ID cannot be decentralized while it relies on proprietary hardware and closed pipelines; World replies that it "does not use centralized biometric infrastructure" — [Cointelegraph](https://cointelegraph.com/news/world-biometric-id-decentralization-criticism). Background position: Access Now's #WhyID open letter (2019, co-signed by EFF) called for a moratorium on biometrics in digital ID programs **[pre-2023]** — [Access Now](https://www.accessnow.org/whyid/); [Biometric Update](https://www.biometricupdate.com/201910/digital-rights-groups-call-for-moratorium-on-biometrics-in-digital-id-systems)

### Inferences
- **Approach card: World ID.**
  - *Proves:* the holder of this key was enrolled once, at some point, by an Orb that judged a live human with a not-yet-seen iris to be present; and that the holder has not already used this `app_id`+`action`, via the nullifier.
  - *Does NOT prove:* that a human is present *now*; that the person acting is the person enrolled, since keys can be sold, rented or coerced (the "authentication farm" problem); the person's identity (by design); or that the Orb hardware is honest, which requires trusting TfH.
  - *Attacks:* buying or renting verified accounts (reported in 2023); paying people to enroll (the incentive problem regulators cite in Brazil and Kenya); compromised operators; a malicious or backdoored Orb minting identities (Vitalik); coercion and covert scanning.
  - *Privacy cost:* the highest among the options, because the biometric anchor (iris) cannot be revoked. The plaintext storage found by BayLDA (2023–2024) shows real-world practice lagged the claims. AMPC and personal custody (4.0) reduce this but rest on World's own statements.
  - *24h demo:* integrating "Verify with World ID" through IDKit is feasible. Real proofs need Orb-verified users; a staging simulator is commonly used, but this was not verified in this session.
- For a European bank, World ID carries large regulatory and reputational risk: the lead EU authority (BayLDA) issued an adverse decision, and Spain, Portugal and Hong Kong imposed bans. It is better cited as a reference design (nullifier per action, OPRF, AMPC) than adopted.
- The AgentKit critique (unlimited agents per human, no per-action authorization) points to a hackathon improvement: **rate-limit per human across all their agents** (a per-epoch nullifier, as in RLN, Q4) and **bind each agent action to a signed mandate** (AP2-style, Q9).

### Gaps
- No primary source was opened for the Philippines National Privacy Commission action (reported in aggregator coverage as an October 2025 cease-and-desist); treat as unverified.
- Exact dates for Spain and Portugal: aggregator summaries conflict (2024 vs 2025 for Portugal's 90-day order). Verify against the AEPD and CNPD primary texts.
- The outcome of World's appeal against BayLDA was not found.
- No independent audit of the 4.0 OPRF/AMPC security claims was found. The exact 4.0 nullifier formula was not available in the docs read.
- Rigorous 2025–2026 evidence on current black-market prices or volumes for World IDs was not found.

---

## Q4. ZK machinery for a prototype: Semaphore, RLN, anonymous credentials (BBS+/CL), Privacy Pass, zk proofs over ICAO 9303 e-passports

### Takeaway
Two families of tools deliver "one human, one token per context, without revealing identity". (1) **Group membership plus scope-bound nullifiers.** Semaphore proves "I am in the set of verified humans" and outputs a nullifier that is deterministic per (identity, scope), so it blocks double use in a context and stays unlinkable across contexts. RLN extends this to "N messages per epoch", and a violation reveals the secret key so the user can be slashed. (2) **Blind or anonymous tokens and credentials.** Privacy Pass (RFC 9578; VOPRF or blind RSA) issues unlinkable one-time tokens. BBS signatures provide unlinkable selective disclosure. Both connect to issuance anchored in real documents, through zk proofs over e-passport chips (Self, ZKPassport, Rarimo, Anon Aadhaar) or EUDI credentials (Google's longfellow-zk). The weak spot of passport ZK: proofs that rely only on Passive Authentication can be made by anyone who has read your passport's chip data. Active or Chip Authentication is needed to bind the proof to the physical chip.

### Cited Findings
**Semaphore (v4)**
- Semaphore is a ZK protocol that lets a user prove group membership and send a message (vote or endorsement) without revealing which member they are, while preventing double-signaling. Off-chain JS libraries create identities, groups and proofs; on-chain Solidity contracts manage groups and verify proofs. The circuit is in circom (`semaphore.circom`). A trusted-setup ceremony with more than 400 participants finished on 13 Jul 2024. Audits: v2.0.0 (PSE), v2.5.0 (PSE), v3.0.0 (Veridise), v4.0.0 (PSE) — [Semaphore docs](https://docs.semaphore.pse.dev/)
- **Identity.** A V4 identity uses EdDSA keys and yields a private key, a public key and a **commitment** ("a public representation of the identity (similar to an Ethereum address)"). Package: `@semaphore-protocol/identity` (also bundled in `@semaphore-protocol/core`). Code: `const { privateKey, publicKey, commitment } = new Identity()`; deterministic form `new Identity("secret-value")`; `signMessage`, `Identity.verifySignature`, `export()`/`Identity.import()`. Warning in the docs: deriving the identity from the same wallet signature on multiple sites lets those sites link the user — [Semaphore identities guide](https://docs.semaphore.pse.dev/guides/identities)
- **Proofs.** `import { generateProof, verifyProof } from "@semaphore-protocol/proof"`; `const proof = await generateProof(identity, group, message, scope)`; `await verifyProof(proof) // true or false`. "Each user may generate only one valid proof per scope", and the nullifier is generated from the scope and the user's private key. On-chain: `@semaphore-protocol/contracts`, `Semaphore.sol`, `semaphore.validateProof(groupId, proof)`. Groups can be loaded from a subgraph (`@semaphore-protocol/data`) — [Semaphore proofs guide](https://docs.semaphore.pse.dev/guides/proofs)

**RLN (Rate-Limiting Nullifier)**
- RLN is a ZK gadget for spam prevention in anonymous networks, built as an extension of Semaphore with Shamir secret sharing. Each message carries a share of the member's secret on a linear polynomial whose constant term is the secret key. Sending more than the allowed number of messages in one epoch (external nullifier) reveals enough shares to reconstruct the key, after which anyone can remove the member and claim their stake (slashing). It is used in Waku-RLN-Relay for P2P spam protection — [arXiv 2207.00116](https://arxiv.org/pdf/2207.00116.pdf); [PSE blog](https://pse.dev/blog/rate-limiting-nullifier-rln); [RLN docs](https://rate-limiting-nullifier.github.io/rln-docs/what_is_rln.html); [ethresear.ch original proposal](https://ethresear.ch/t/semaphore-rln-rate-limiting-nullifier-for-spam-prevention-in-anonymous-p2p-setting/5009) **[pre-2023 origin]**
- 2026 research: "Collaborative Rate Limiting Nullifier Signaling" keeps the group secret as additive SPDZ shares so it is never reconstructed — [IACR ePrint 2026/1259](https://eprint.iacr.org/2026/1259)

**Privacy Pass / blind tokens**
- RFC 9578, "Privacy Pass Issuance Protocols" (June 2024, Proposed Standard; Celi, Davidson, Valdez, Wood), defines two token types. A **privately verifiable** type uses VOPRF(P-384, SHA-384). A **publicly verifiable** type uses Blind RSA (2048-bit). Issuance is a single round trip (TokenRequest/TokenResponse), and the RFC includes test vectors — [RFC 9578](https://www.rfc-editor.org/rfc/rfc9578.html)
- Deployment example: Apple Private Access Tokens (see Q6) separate the *attester* (Apple, which checks the device) from the *issuer* (Cloudflare). "The attester can't tell what website you visited", and the issuer and origin never see device data — [Cloudflare blog, 2022](https://blog.cloudflare.com/eliminating-captchas-on-iphones-and-macs-using-new-standard/)

**Anonymous credentials (BBS / CL) and the EUDI debate**
- The EUDI design relies on one-time credentials issued in batches (salted-hash selective disclosure). Researchers at HPI argue this "helps for unlinkability towards RPs (but is rather costly)" and "does not achieve unlinkability/untraceability if IdP and RP collude", that presentations are linkable through the IdP signature and user public key, and that it fails the eIDAS unlinkability requirement. They propose ZKP-based anonymous credentials such as BBS, which already appears in an IETF draft, ISO work and W3C VC — [HPI slides at IACR RWC 2025](https://iacr.org/submit/files/slides/2025/rwc/rwc2025/95/95_slides.pdf); [HPI EUDI anoncreds note](https://hpi.de/oldsite/fileadmin/user_upload/fachgebiete/lehmann/EUDI_anoncreds.pdf)
- ETSI published a feasibility study covering batch issuance and BBS schemes for EUDI (TR 119 476-1 v1.3.1, Aug 2025) — [ETSI TR 119 476-1](https://www.etsi.org/deliver/etsi_tr/119400_119499/11947601/01.03.01_60/tr_11947601v010301p.pdf). A 2026 paper shows batch-issued salted-hash credentials do not achieve privacy against subversion attacks — [IACR ePrint 2026/1229](https://eprint.iacr.org/2026/1229)
- **Google longfellow-zk.** Google open-sourced its ZKP libraries on 3 Jul 2025 (github.com/google/longfellow-zk) for privacy-preserving age assurance. The release was tied to work with Sparkasse and offered for EU Member States to build into future EUDI Wallets — [Google blog](https://blog.google/technology/safety-security/opening-up-zero-knowledge-proof-technology-to-promote-privacy-in-age-assurance/)

**ZK over e-passports (ICAO 9303)**
- **Chip structure.** Data groups (DG1 = MRZ data, DG2 = photo, DG3/DG4 = fingerprint/iris behind Terminal Authentication, DG14 = Chip Authentication key, DG15 = Active Authentication key) and **EF.SOD**, which "contains a list of hashes of all the Data Groups, and a signature over all these hashes", chained to the country's CSCA — [Trail of Bits, 31 Oct 2025](https://blog.trailofbits.com/2025/10/31/the-cryptography-behind-electronic-passports/)
- **Passive Authentication (PA)** proves the data was signed by the issuing state but "does nothing to prevent the copying of existing passports". **Active Authentication (AA)** has the chip sign a challenge with the DG15 key, but it is not bound to the secure channel, so relay is possible. **Chip Authentication (CA)** upgrades the channel with static-ephemeral DH. BAC is weak (low-entropy MRZ, offline brute force); PACE is the improvement — [Trail of Bits](https://blog.trailofbits.com/2025/10/31/the-cryptography-behind-electronic-passports/)
- **Implications for ZK identity apps.** "Passports cannot generate ZK proofs by themselves, so this necessarily involves exposing your passport to a prover". With PA-only proofs, "anyone who has ever seen your passport can pretend to be you on this service". If proofs can be shared, the identity loses value. "Full security requires AA or CA": services should require AA or CA at enrollment even if the proofs don't include them. The authors recommend audits — [Trail of Bits](https://blog.trailofbits.com/2025/10/31/the-cryptography-behind-electronic-passports/). Older documents may support only PA, with no clone detection — [Signicat](https://www.signicat.com/blog/overview-security-mechanisms-in-epassports)
- **Self (self.xyz, formerly Proof of Passport/OpenPassport).** "an identity wallet that lets users generate privacy-preserving proofs from government-issued IDs". It supports e-passports, ICAO-compliant biometric ID cards and Aadhaar, uses zk-SNARKs, and supports selective disclosure (age, nationality, "humanity") and sanctions checks. The repo contains `circuits`, `contracts`, `noir`, `sdk` and `app` directories — [Self GitHub README](https://github.com/selfxyz/self). The current docs present an enterprise platform with "Proof of Human" and "Age Verification" workspaces (10 credits each), an `@selfxyz/enterprise-sdk` v0.5.0 package, and an "Agent ID" product ("Prove who's real. Human or agent.") — [Self docs](https://docs.self.xyz/); [self.xyz](https://self.xyz/)
- **ZKPassport.** Reads passport NFC chips from 120+ countries and proves attributes (age, nationality, sanctions non-membership) with Noir/UltraHonk on mobile. Its TS SDK (`zkpassport-sdk`) is marked archived on GitHub — [Ethereum IPTF](https://iptf.ethereum.org/use-cases/private-identity/); [ZKPassport GitHub](https://github.com/zkpassport)
- **Rarimo.** Circuits for passport registration plus an on-chain sparse Merkle tree linking identities to passports. Its circuits pair AA with ZK, so a valid passport is tied to an AA public key and the AA signature is checked on-chain — [Rarimo passport-zk-circuits](https://github.com/rarimo/passport-zk-circuits/blob/main/README.md); [Rarimo passport-contracts](https://github.com/rarimo/passport-contracts)
- **Anon Aadhaar.** Verifies UIDAI's RSA signature on the Aadhaar QR client-side and emits EVM-verifiable proofs — [ethereum.org](https://ethereum.org/de/developers/tools/anon-aadhaar/)
- **Comparative trade-offs** (Safe Research, comparing ZKPassport, Rarimo, Self, Privado ID): device limits, replay risks, and the gap between proving *personhood* and proving *full identity* — [Safe Research](https://safefoundation.org/blog/safe-research-zk-passport-where-are-we-now)

### Inferences
- **The minimal cryptographic core for the hackathon:** identity commitment in a group of verified humans → per-context proof with `scope = H(service || action || epoch)` → nullifier stored by the verifier. Together these implement both PHC properties: credential limits (one commitment per enrolled human per issuer) and unlinkable pseudonymity (a different nullifier per scope). This is exactly Semaphore's API.
- **Approach card: Semaphore.**
  - *Proves:* the prover knows the secret of *some* commitment in the group, and this is their first proof in this scope.
  - *Does NOT prove:* who is in the group or how they got there; that depends entirely on the enrollment process. It also does not prove the person is present now.
  - *Attacks:* weak enrollment, and secret theft or sale.
  - *Privacy cost:* low (anonymity set = group size; the timing of joins can leak).
  - *24h demo:* **high feasibility** with `@semaphore-protocol/core` (identity, group and proof in Node or the browser), with optional on-chain `Semaphore.sol`.
- **Approach card: RLN.**
  - *Proves:* the same membership, plus "at most k actions per epoch".
  - *Adds:* economic deterrence against lending credentials to bots, because a bot that spams leaks the owner's key and loses the stake.
  - *24h demo:* medium. The concept is simple; candidate libraries such as "rlnjs" or Waku's "zerokit" are (unverified).
- **Approach card: Privacy Pass / blind tokens.**
  - *Proves:* the issuer judged the client worthy at issuance time, whatever the attester checked.
  - *Does NOT prove:* humanity, unless the attester checked humanity.
  - *Attacks:* farming tokens from many attested devices.
  - *Privacy:* strong unlinkability between issuance and redemption.
  - *24h demo:* medium-high. Blind RSA is easy to implement following RFC 9578's test vectors; specific TS libraries are (unverified).
- **Approach card: zk-passport (Self/ZKPassport/Rarimo).**
  - *Proves:* the holder possessed chip data signed by a state CSCA, plus selected attributes. With AA or CA, that they had the *physical chip* at proof time. The nullifier gives one-per-document uniqueness per scope.
  - *Does NOT prove:* the person presenting is the passport's owner (no face match unless one is added), or global uniqueness (dual citizens hold several passports).
  - *Attacks:* PA-only replay or cloning; lending the passport; relaying AA.
  - *Privacy:* the document data is exposed to the prover (phone or TEE).
  - *24h demo:* medium. It needs real NFC passports and phones; the Self app and SDK are an option, while the ZKPassport SDK is archived.
- **Approach card: BBS anonymous credentials.** The cleanest fit for "bank-issued PHC with unlinkable presentations". However, EUDI currently relies on batch issuance instead, and BBS libraries were not verified in this session.

### Gaps
- The exact Semaphore V4 nullifier formula (believed to be a Poseidon hash of scope and secret) was not confirmed in the docs pages read; check the Semaphore V4 spec on zkspecs.
- The companion RFCs RFC 9576 (architecture) and RFC 9577 (HTTP auth scheme) were not fetched.
- CL signatures / Hyperledger AnonCreds were not sourced this session.
- Self's nullifier and scope mechanics, supported-country count and on-chain network were not confirmed from primary docs. Self's claim that "Google uses Self" comes from its own marketing via secondary sources and was not verified.
- Mature JS libraries for RLN and BBS (names and maintenance status) were not verified.

---

## Q5. EU context for a European bank: eIDAS 2.0 and the EUDI Wallet, selective disclosure, age and personhood attributes, PSD2/PSD3/PSR SCA, BankID and ROeID

### Takeaway
eIDAS 2.0 (Regulation (EU) 2024/1183) requires each Member State to offer at least one EUDI Wallet within 24 months of the first implementing acts entering into force. Those acts were published 4 Dec 2024 and entered into force 24 Dec 2024, giving **24 Dec 2026** for wallets and public-sector acceptance. Private relying parties legally required to use strong user authentication, such as banks, must accept it by **24 Dec 2027**. Selective disclosure today relies on batch-issued SD-JWT/mdoc-style credentials. ZKP (Google longfellow-zk) is arriving through the EU age-verification blueprint, which uses ZKP and was technically ready by April 2026. Unlinkability is contested by researchers (Q4), and the pseudonym functionality is still unsettled. On payments, the PSR/PSD3 deal (provisional agreement 27 Nov 2025) keeps SCA and adds fraud-liability rules for impersonation scams. That matters because SCA proves possession of a key or device, not human intent, as Sweden's BankID social-engineering fraud shows. Romania is building its wallet (RO Wallet / RoEUDIW) on Germany's open-source solution, with Mastercard as technical provider, on top of ROeID (2023) and the electronic ID card (2025).

### Cited Findings
**eIDAS 2.0 / EUDI timeline**
- Implementing Regulation (EU) 2024/2977 (PID and electronic attestations of attributes) was adopted 28 Nov 2024, published in the OJ 4 Dec 2024, and entered into force on the 20th day after publication (24 Dec 2024) — [EUR-Lex 2024/2977](https://eur-lex.europa.eu/eli/reg_impl/2024/2977/oj); [Commission EUDI milestone page](https://ec.europa.eu/digital-building-blocks/sites/spaces/EUDIGITALIDENTITYWALLET/pages/844759146/EU+Digital+Identity+Wallet+milestone+reached+as+Commission+adopts+implementing+regulations)
- Article 5a of Regulation 2024/1183 requires Member States to provide at least one wallet within 24 months of the implementing acts entering into force, i.e. by 24 Dec 2026. From 24 Dec 2026 the public sector must accept notified wallets. **Regulated private entities that require strong user authentication must accept them from 24 Dec 2027** — [Didit (secondary)](https://didit.me/blog/eudi-wallet-deadlines-2026-2027/); [Gataca (secondary)](https://www.gataca.io/resources/blog/eIDAS2-timeline/); [Wikipedia](https://en.wikipedia.org/wiki/EU_Digital_Identity_Wallet)
- **2026 amendments.** Implementing Regulation (EU) 2026/1731 (15 Jul 2026) amends 2024/2977, 2024/2979, 2024/2980 and 2024/2982 on standards and specifications, and delays to 11 Aug 2028 the application date for validating wallet-relying-party registration certificates — [EUR-Lex 2026/1731](https://eur-lex.europa.eu/eli/reg/2026/1731/oj)
- **Readiness is uneven.** Secondary assessments suggest fewer than half of Member States are clearly on track for end-2026 — [Namirial status check](https://www.namirial.com/en/blog/stories/status-check-eudi-wallet/); [TrustTech](https://trusttech.nl/blog/when-will-the-eudi-wallet-be-available-in-all-eu-countries/)
- **The ARF is non-binding.** It "holds no legal value and does not prejudge the final mandatory legal requirements" (v1.7.0 seen) — [EUDI ARF 1.7.0](https://eu-digital-identity-wallet.github.io/eudi-doc-architecture-and-reference-framework/1.7.0/architecture-and-reference-framework-main)
- **Pseudonyms.** An ARF discussion (Topic E) criticizes using WebAuthn passkeys as wallet pseudonyms, since they suit device-managed pairwise IDs rather than the user-chosen pseudonyms the law mandates — [ARF GitHub discussion #375](https://github.com/eu-digital-identity-wallet/eudi-doc-architecture-and-reference-framework/discussions/375). netzpolitik.org reported that the Commission removed the "Pseudonym Rule Book" from the repository (2024) — [netzpolitik.org](https://netzpolitik.org/2024/eudi-wallet-a-wallet-full-of-loopholes/). A 2025 paper suggests EUDI-derived pseudonyms for account creation and recovery, with passkeys for routine login, and notes that pseudonyms only add privacy when combined with selective disclosure — [arXiv 2510.05419](https://arxiv.org/html/2510.05419v1)

**Age and attribute proofs (the closest EU analogue to a "personhood attribute")**
- **EU age-verification blueprint.** An open-source reference app that reveals only whether the user meets an age threshold, with unlinkability by design. It was technically ready as of April 2026, and a Commission recommendation encourages adoption. Denmark, France, Greece, Italy and Spain are building national versions. An EU Age Verification Scheme and a list of trusted solutions are planned — [Commission factpage](https://digital-strategy.ec.europa.eu/en/factpages/blueprint-age-verification-solution-help-protect-minors-online); [Commission: 2nd version](https://digital-strategy.ec.europa.eu/en/news/commission-releases-enhanced-second-version-age-verification-blueprint)
- **ZKP status.** One portal says a later revision made ZKP the mandatory presentation mechanism, with plain mDoc presentation as fallback — [ageverification.dev](https://ageverification.dev/). EDRi criticized earlier text that only said "SHOULD" for ZKP and argued that unlinkability safeguards were insufficient — [EDRi](https://edri.org/our-work/eu-age-verification-tool-does-not-solve-privacy-concerns/)

**Payments: PSD2 → PSD3/PSR**
- The Parliament and Council reached a provisional political agreement on the Payment Services Regulation (PSR) and PSD3 on 27 Nov 2025. Payment providers must apply SCA, offer spending limits and blocking tools, run fraud prevention including **payee name/IBAN matching**, and **refund victims of impersonation scams** (bank-impersonation fraud) under conditions such as reporting to police and the provider. Providers without adequate fraud prevention bear liability — [William Fry](https://www.williamfry.com/knowledge/psr-psd3-eu-payment-services-legislation-is-agreed/); [BioCatch](https://www.biocatch.com/blog/psd3-at-year-end-the-deal-is-done); [Projective Group](https://www.projectivegroup.com/breakthrough-in-the-european-payments-landscape-provisional-agreement-on-psr-and-psd3-opens-the-door-to-safer-and-more-innovative-payments/)
- Before the deal, the Council's June 2025 position on SCA differed from Parliament's, preferring existing instruments — [Council position summary (PDF)](https://service.betterregulation.com/sites/default/files/2025-07/Council%20adopts%20position%20on%20PSD3%20and%20PSR%20%E2%80%93%20key%20take-aways.pdf). Formal adoption is pending; the European Parliament legislative-train page tracks status — [EP Legislative Train](https://www.europarl.europa.eu/legislative-train/theme-an-economy-that-works-for-people/file-revision-of-eu-rules-on-payment-services)

**Sweden BankID: strong authentication is not proof of intent**
- The Riksbank says social manipulation is the most common fraud type, mainly hitting the elderly. Typically the fraudster claims to be calling from the victim's bank and misleads the victim into signing with their BankID — [Riksbank Payments Report 2025](https://www.riksbank.se/en-gb/payments--cash/payments-in-sweden/payments-report-2025/safety-efficiency-and-accessibility/are-payments-in-sweden-safe/fraud-remains-a-major-problem/); [Riksbank 2024](https://www.riksbank.se/en-gb/payments--cash/payments-in-sweden/payments-report--2024/safety-efficiency-and-accessibility/are-payments-in-sweden-safe/fraud-is-the-fastest-growing-type-of-crime-in-sweden/)
- Online fraud in Sweden took about SEK 1.2 billion in 2023, double the 2021 level. The argument: BankID's ubiquity means users "don't really think twice" about what they are approving — [Fortune](https://fortune.com/europe/2024/06/21/why-going-cashless-has-turned-sweden-from-one-of-the-safest-countries-into-a-high-crime-nation/)

**Romania: ROeID to RO Wallet (RoEUDIW)**
- Romania has offered ROeID since 2023 and the electronic identity card since 2025 — [EU Digital Skills & Jobs Platform](https://digital-skills-jobs.europa.eu/en/latest/news/romania-end-year-digital-wallet-becomes-mandatory-adoption-does-not-come-alone). ROeID is a centralized login for public platforms: a precursor, not an EUDI Wallet — [AlfaSign](https://alfasign.ro/eudiw-portofel-identitate-digitala/)
- In May 2026 Romania signed an MoU with **Mastercard** as technical provider for the national wallet, with delivery targeted for December — [Biometric Update](https://www.biometricupdate.com/202605/romania-signs-mastercard-deal-for-eu-aligned-digital-identity-wallet). In late June 2026 the government announced it will use **Germany's open-source** wallet solution for RoEUDIW — [EU Digital Skills & Jobs Platform](https://digital-skills-jobs.europa.eu/en/latest/news/romania-adopts-german-open-source-solution-european-digital-identity-wallet-roeudiw); [Romania Insider](https://www.romania-insider.com/romania-digital-wallet-german-solution-june-2026)
- An Interior Ministry survey says about 95% of respondents would use RO Wallet — [Romania Insider](https://www.romania-insider.com/roughly-95-romanians-would-use-ro-wallet-interior). As of March 2026 Romania had passed 36 of 44 tests (per a Romanian vendor blog) — [AlfaSign](https://alfasign.ro/eudiw-portofel-identitate-digitala/)

### Inferences
- **For a Deutsche Bank pitch, the EUDI Wallet is the strongest "issuer-anchored, legally recognized" root of trust.** By end-2027 banks *must* accept it for SCA-grade authentication. A "2080 personhood token" can be pitched as derived from an EUDI PID presentation (or bank KYC) and then converted into an unlinkable per-service token (Semaphore/BBS/Privacy Pass). This also fills the unlinkability gap researchers point to in batch-issued credentials.
- SCA under PSD2/PSR proves "possession plus inherence/knowledge of the account holder's factors". It does **not** prove the account holder *intends* the transaction (BankID scams), nor that a human rather than an authorized agent clicked. The PSR's impersonation-fraud refund rules make "is this really my customer acting knowingly?" a bank P&L issue, which strengthens the business case for intent-binding (signed mandates, Q9).
- **Approach card: EUDI Wallet PID/attributes.**
  - *Proves:* a state-issued PID or attribute (e.g., age over 18) bound to a wallet instance on a certified device.
  - *Does NOT prove:* presence at transaction time beyond the wallet's user-authentication step; unlinkability against a colluding issuer and RP under batch issuance.
  - *Attacks:* social engineering (as with BankID), device theft and coercion.
  - *Privacy cost:* medium today (batch issuance), lower if ZKP becomes mandatory.
  - *24h demo:* medium-low. National wallets are not uniformly live; EU reference implementations exist on GitHub (ARF site), but specific verifier and wallet repos were not verified in this session.

### Gaps
- The legal deadline is computed here as 24 Dec 2026. At least one secondary commentary seen in search gave "6 December 2026"; treat that as likely erroneous unless confirmed against Art. 5a and EUR-Lex.
- SD-JWT VC and ISO/IEC 18013-5 mdoc specifics, and their status in the 2026 implementing acts, were not sourced this session (only the "mDoc fallback" mention).
- No source confirms whether any EU text defines a "personhood" attribute as distinct from age or PID.
- Final adoption and publication of PSR/PSD3 after the ECON vote (reported 5 May 2026 by one source) was not confirmed. Final SCA wording (e.g., on behavioral biometrics or delegated authentication) was not verified.
- No BankID-specific fraud statistics were found; the figures cover payment fraud in general.

---

## Q6. Hardware/device attestation as "personhood-adjacent": Apple PATs, Privacy Pass, Play Integrity, WebAuthn attestation, Web Environment Integrity, TPM/secure enclave

### Takeaway
Device attestation proves "a genuine, unmodified device (and app) made this request", sometimes with per-device rate limits. It **does not prove a human**. Google itself documents that abusers generate valid attestations on real devices and relay them to bots, and device farms of real phones defeat it by construction. Privacy-preserving variants (Apple PATs built on Privacy Pass) separate the attester from the issuer, so sites learn nothing about the device. Attempts to bring full attestation to the open web (Google's Web Environment Integrity, 2023) were abandoned after the "DRM for the web" backlash. WebAuthn attestation defaults to "none" for privacy, so passkeys prove possession of a key plus local user verification, not device provenance or humanity.

### Cited Findings
- **Apple Private Access Tokens (PATs), announced 8 Jun 2022.** Four roles: origin, client (Safari), attester (Apple), issuer (Cloudflare). "Rather than interrogating a device directly, we ask the device vendor to do it for us"; "The Apple attester will check various device components, confirm they are valid". The site "knows only your URL and IP"; the attester "can't tell what website you visited, and doesn't know your IP". Supported on iOS 16, iPadOS 16 and macOS 13; it would "eliminate nearly 100% of CAPTCHAs served to these users" on supported devices — [Cloudflare blog](https://blog.cloudflare.com/eliminating-captchas-on-iphones-and-macs-using-new-standard/)
- **Privacy Pass standardization.** RFC 9578 (June 2024) defines the VOPRF and Blind RSA token types underlying such schemes — [RFC 9578](https://www.rfc-editor.org/rfc/rfc9578.html)
- **Play Integrity: Google's own warning.** Abusers commonly generate valid attestation results from real devices and pass them to bots. Google recommends checking recent device activity for devices that make many attestation requests — [Android Developers: Play Integrity overview](https://developer.android.com/google/play/integrity/overview). Newer verdicts use hardware-backed Android Platform Key Attestation signals more, making bypass "significantly harder and more costly" — [Android Developers Blog, Dec 2024](https://android-developers.googleblog.com/2024/12/making-play-integrity-api-faster-resilient-private.html); [Android Authority](https://www.androidauthority.com/google-play-integrity-hardware-attestation-3561592/)
- **Web Environment Integrity (WEI).** Google abandoned it on 2 Nov 2023 and removed the Chromium prototype, proposing a narrower "Android WebView Media Integrity API" instead. Google said: "the Web Environment Integrity proposal is no longer being considered by the Chrome team" — [The Register](https://www.theregister.com/2023/11/02/google_abandons_web_environment_integrity). The criticism: it would let sites refuse users with content blockers or non-approved browsers ("DRM for the web") and entrench Chrome's dominance — [Vivaldi](https://vivaldi.com/blog/googles-new-dangerous-web-environment-integrity-spec/); [Wikipedia](https://www.Wikipedia.org/wiki/Web_Environment_Integrity)
- **WebAuthn attestation.** The default attestation conveyance is "none" — [MojoAuth (vendor)](https://mojoauth.com/blog/webauthn-attestation-why-none-is-the-right-default). With "none", the AAGUID is all zeros, as seen with Safari — [Apple Developer Forums](https://developer.apple.com/forums/thread/726208). FIDO says using attestation to track users would violate FIDO privacy principles — [FIDO Alliance technote](https://fidoalliance.org/fido-technotes-the-truth-about-attestation/). Enterprise attestation can uniquely identify devices and is meant for managed fleets — [Yubico](https://developers.yubico.com/WebAuthn/Concepts/Enterprise_Attestation/)
- **Secure elements as a root of trust (examples from Q7).** The Leica M11-P signs manifests "with a secure chipset that has a stored private key" — [IEEE Spectrum](https://spectrum.ieee.org/leica-camera-content-credentials). Pixel 10's C2PA uses Tensor G5, Titan M2 and hardware-backed Android APIs — [SecurityAffairs](https://securityaffairs.com/182068/security/google-pixel-10-adds-c2pa-to-camera-and-photos-to-spot-ai-generated-or-edited-images.html)

### Inferences
- **Approach card: device attestation (PAT, Play Integrity, App Attest, TPM).**
  - *Proves:* a genuine device/OS/app, and sometimes that this device has not requested too many tokens.
  - *Does NOT prove:* a human. An AI agent driving a real phone, or a farm of real phones, passes.
  - *Attacks:* device farms; relaying attestations to bots (documented by Google); leaked attestation keys (anecdotal, see Gaps).
  - *Privacy cost:* low for PATs (attester/issuer split); higher for raw attestation, which reveals device model and possibly a stable identifier.
  - *24h demo:* low for PATs (requires the Apple/Cloudflare roles); medium for Play Integrity (requires a Play-distributed app).
- **Approach card: WebAuthn/passkeys.**
  - *Proves:* the holder of a private key on an authenticator, plus a local "user verification" step (biometric or PIN) at that moment.
  - *Does NOT prove:* a human in general, or which human, or uniqueness (one human can hold many passkeys).
  - *Attacks:* phishing-resistant by design, but vulnerable to social engineering of the approval (cf. BankID) and to device sharing.
  - *Privacy:* good, with per-RP keys and "none" attestation.
  - *24h demo:* **high**; mature libraries such as SimpleWebAuthn exist (unverified).
- In the hackathon architecture, passkeys and attestation are best used as a **presence and possession factor bound to each personhood proof**: sign the Semaphore message, or the AP2 mandate, with a fresh WebAuthn assertion. This raises the cost of renting a credential to a bot farm, without claiming to detect humans.
- The WEI backlash is a design constraint for any "prove you're human" web standard: it must not let sites discriminate by browser or OS, and it must keep the attester from learning browsing behavior (the Privacy Pass split).

### Gaps
- Apple's per-device/per-issuer rate-limiting details for PATs, and the Privacy Pass rate-limited-token drafts, were not sourced.
- Claims of leaked Android "keyboxes" that pass hardware attestation came only from an anecdotal LinkedIn post; unverified.
- Vendor claims (e.g., Approov) that rented real-phone farms defeat Apple App Attest were not opened directly.
- The status of WebAuthn Level 3 as a W3C Recommendation (one snippet said 25 Aug 2026) was not verified.

---

## Q7. Content provenance as a related idea: C2PA, camera-signed photos (Leica, Sony, Nikon), Google Pixel C2PA, and limits

### Takeaway
C2PA "Content Credentials" sign the *provenance of media* at capture or edit time, with keys in secure hardware: Leica M11-P (2023, the first camera); Pixel 10 (2025, every JPEG, with Google claiming C2PA Assurance Level 2). This proves "this file was signed by a device or tool holding a certified key and has not been altered since". It does not prove that the scene was real or that a human pressed the shutter. Real attacks exist. In 2025 a Nikon Z6III flaw let the camera sign an image it had not captured, and Nikon revoked *all* issued certificates; validators often do not check revocation by default. Credentials are also routinely stripped, and a missing credential is ambiguous. Re-photographing a screen (the "analog hole") is an obvious bypass, though no primary source on it was found this session.

### Cited Findings
- **Leica M11-P** (26 Oct 2023) was "the world's first camera with Content Credentials built-in" — [Adobe blog](https://blog.adobe.com/en/publish/2023/10/26/leica-launches-world-first-camera-with-content-credentials-built-in); [CAI](https://contentauthenticity.org/blog/leica-launches-worlds-first-camera-with-content-credentials). It embeds camera, lens, time and location metadata in a C2PA manifest signed with a key stored in a secure chipset; Canon and Nikon had prototypes at the time — [IEEE Spectrum](https://spectrum.ieee.org/leica-camera-content-credentials)
- **Nikon Z6III incident (2025).** C2PA signing shipped in firmware 2.00 (27 Aug 2025). A NikonRumors reader ("Horshack") showed that a multi-exposure workaround let the camera sign a photo taken by another, non-C2PA camera. Nikon confirmed the issue on 4 Sep 2025, suspended its Authenticity Service, and announced that all certificates issued before the suspension would be invalidated — [PetaPixel](https://petapixel.com/2025/09/04/nikon-z6-iiis-c2pa-functionality-has-a-significant-security-vulnerability); [Digital Camera World](https://www.digitalcameraworld.com/photography/photojournalism/nikon-revokes-all-c2pa-image-authenticity-certificates-after-major-vulnerability-exposed); [NikonRumors](https://nikonrumors.com/2025/09/03/major-vulnerability-in-nikons-c2pa-feature-on-the-z6-iii-detected-by-a-reader.aspx/amp)
- **Revocation gap.** The C2PA SDK *can* check revocation, but common validation tools do not by default, so images from revoked cameras may still validate — [PetaPixel](https://petapixel.com/2025/09/22/nikon-cant-fully-solve-the-z6-iiis-c2pa-problems-alone/). A third-party viewer vendor says the service had not been restored as of early 2026 — [c2paviewer.com](https://c2paviewer.com/articles/nikon-cameras-c2pa)
- **Google Pixel 10** (security blog, 10 Sep 2025). Pixel Camera adds Content Credentials to all JPEG captures, and Google Photos adds them to AI and non-AI edits. The Pixel Camera app achieved **C2PA Assurance Level 2**, "the highest level the C2PA Conformance Program defines", which Google says is currently possible for a mobile app only on Android. Pixel 10 adds an on-device offline time-stamping authority. Google says Content Credentials on Pixel 10 cannot be used to link a user's images to the user or to each other — [Google Security Blog](https://security.googleblog.com/2025/09/pixel-android-trusted-images-c2pa-content-credentials.html); [SecurityAffairs](https://securityaffairs.com/182068/security/google-pixel-10-adds-c2pa-to-camera-and-photos-to-spot-ai-generated-or-edited-images.html)
- **Limits, stripping and ambiguity.** Credentials are easily removed, and their absence does not mean an image is authentic or AI-made. RAND notes that consumers cannot tell whether unmarked content was never marked or lost its mark — [RAND commentary, Jun 2025](https://www.rand.org/pubs/commentary/2025/06/overpromising-on-digital-provenance-and-security.html). Ordinary workflow tools strip XMP or recompress images — [DEV Community](https://dev.to/craig_solomon/c2pa-content-credentials-and-the-chain-of-custody-gap-25hc). The World Privacy Forum lists metadata stripping, forgeries and validation vulnerabilities, plus privacy and identity concerns — [World Privacy Forum](https://worldprivacyforum.org/posts/privacy-identity-and-trust-in-c2pa)
- **Limits, integrity is not truth.** A valid signature certifies that the metadata has not changed since signing, not the semantic truth of the content. Manifests are vulnerable to re-signing attacks (strip and re-attach with altered assertions) — [arXiv 2602.18681](https://www.arxiv.org/pdf/2602.18681). An AI image can be re-signed asserting only a human edit while still carrying an AI watermark — [arXiv 2604.24890](https://arxiv.org/abs/2604.24890). The criticism that C2PA cannot establish irrefutable provenance is "fair" — [Yondon Fu](https://yondonfu.substack.com/p/what-c2pa-does-and-does-not-solve)

### Inferences
- **Approach card: C2PA/camera signing.**
  - *Proves:* the content passed through a certified device or tool key and is unmodified since signing; Level-2 devices make extracting that key harder.
  - *Does NOT prove:* the scene was real (screen re-photography); a human operated the device (a robot or agent can press the shutter); anything about the *author's* personhood unless an identity assertion is added, which would itself be a privacy cost.
  - *Attacks:* firmware bugs (Nikon); stripping; re-signing; non-checked revocation; the analog hole.
  - *Privacy cost:* low to medium (device and location metadata, possible linkage if identity assertions are used).
  - *24h demo:* medium; open-source C2PA SDKs and tools exist (names such as c2pa-rs/c2patool unverified).
- C2PA is relevant to the hackathon as an **analogy and building block, not a personhood solution**. It shows the same pattern (hardware key → signed claim → verifier trust list → revocation), and the Nikon case is a vivid illustration that a single compromised signer forces mass revocation. That argues for per-device keys, transparency logs and default revocation checking in any personhood-token design.

### Gaps
- No primary source on the "analog hole" or re-photography attacks against C2PA cameras was found (the inference is straightforward but uncited).
- Sony's camera authenticity products ("Camera Verify", C2PA video) were not found in this session's results.
- Independent confirmation of Pixel 10's Assurance Level 2 from a C2PA conformance listing was not found.

---

## Q8. Social and vouching approaches and Sybil-resistance theory (SybilGuard/SybilLimit, BrightID, web of trust, Idena) and known attacks

### Takeaway
Social-graph Sybil defenses assume that honest and Sybil regions are joined by few "attack edges" and that honest graphs are fast-mixing. Under those assumptions SybilLimit bounds accepted Sybils to O(log n) per attack edge, against O(√n log n) for SybilGuard. This theory still underlies BrightID's Aura, which uses an adapted SybilRank. The practical weakness is that attack edges are cheap to buy or socially engineer: collusion, vouching markets, and "puppeteers" running pools of real people. Idena's synchronous "flip" ceremonies add a time constraint, but they suffer from pools and flip sharing, and AI solved 63–75% of flips in Idena's own tests. That makes Idena-style tests fail the 2080 premise.

### Cited Findings
- **SybilGuard/SybilLimit theory.** Attack edges connect the honest and Sybil regions; a large Sybil region creates a small cut. SybilGuard accepts at most O(√n log n) Sybils per attack edge when there are o(√(n/log n)) attack edges. SybilLimit bounds it at O(log n) per attack edge for g = o(n/log n) attack edges, a Θ(√n) improvement, using many short random routes of length Θ(log n). On a million-node synthetic graph, SybilGuard accepted nearly 2,000 Sybils per attack edge and SybilLimit about 10. Both rely on the fast-mixing assumption — [SybilLimit paper](https://www.comp.nus.edu.sg/~yuhf/yuh-sybillimit.pdf); [SybilGuard, SIGCOMM 2006](https://www.comp.nus.edu.sg/~yuhf/sybilguard-sigcomm06.pdf); [Sybil attacks and defenses survey](https://arxiv.org/pdf/1312.6349) **[pre-2023]**
- **BrightID / Aura.** Aura players send each other "energy" (the power to verify) through an adapted SybilRank algorithm. This creates an inner graph of Aura players above the wider BrightID graph — [Aura docs](https://brightid.gitbook.io/aura/background/how-aura-works); [Aura site](https://aura.brightid.org/); [Gitcoin governance forum on Aura](https://gov.gitcoin.co/t/what-can-we-learn-from-brightids-aura-sybil-defense-software/11159/5)
- **Proof of Humanity** (video, vouching, deposit, Kleros challenges) and **Circles** (personal trust graph) as described by Vitalik — [Vitalik 2023](https://vitalik.eth.limo/general/2023/07/24/biometric.html); [Proof of Humanity site](https://proofofhumanity.org/)
- **Idena mechanism.** Human-made reverse Turing tests ("flips") solved in a synchronous, global validation session; the time limit stops one person from solving several sets — [Idena attack discussion on ethresear.ch](https://ethresear.ch/t/can-anyone-come-up-with-attacks-for-idena/6260)
- **Idena attacks.** Validators can share flips in advance (collusion). Hidden pools emerged, mostly run by "puppeteers" who paid participants to periodically prove uniqueness — [ethresear.ch](https://ethresear.ch/t/can-anyone-come-up-with-attacks-for-idena/6260); [Ohlhaver et al., Harvard Ash Center 2024](https://ash.harvard.edu/wp-content/uploads/2024/06/proof-of-personhood_ohlhaver.pdf)
- **AI versus flips.** The Idena team tested GPT-4 on flips and reported a 63% success rate. Its own "Idena AI" reached 75% on the training set and 68% on the validation set — [Idena team posts on Medium](https://medium.com/idena/a130e370d11c); [Idena Chronicles](https://medium.com/idena/idena-chronicles-epochs126-130-ca6ed9e78c11)
- **Review of subjective (social) Sybil-resistance in PoP:** "Who Watches the Watchmen?" **[pre-2023]** — [arXiv 2008.05300](https://arxiv.org/pdf/2008.05300)

### Inferences
- **Approach card: social graph / vouching.**
  - *Proves:* the account is vouched for by others the system already trusts, with Sybil count bounded by the number of attack edges.
  - *Does NOT prove:* that the voucher met a human rather than a perfect AI over video in 2080; that vouchers are independent.
  - *Attacks:* vouching markets and bribery; puppeteer pools; collusion rings; and AI impersonation, if vouching happens remotely.
  - *Privacy cost:* medium to high, since the social graph is itself sensitive, though BrightID keeps it pseudonymous.
  - *24h demo:* medium. A small vouching graph with SybilRank-style trust propagation is easy to simulate; real Sybil resistance needs a real graph.
- In a 2080 world where remote interaction cannot be trusted, the only sound version of vouching is **in-person** vouching (key-signing parties, physical ceremonies), essentially a decentralized "Orb made of people". That is a potentially attractive hackathon narrative: bank branches or notaries as physical vouching points that issue PHCs.
- **Approach card: Idena-style synchronous ceremonies.**
  - *Proves:* someone solved a puzzle set in a time window.
  - *Fails under the premise:* AI already solves a majority of flips, and pools already industrialized participation.
  - *Remaining value:* only "synchronous scarcity" (one session per person at a fixed time), which helps only if combined with physical presence.

### Gaps
- Current (2025–2026) activity and adoption figures for BrightID/Aura, Proof of Humanity v2 and Circles v2 were not found.
- No primary quantitative study of vouching-market prices was found.
- The exact Medium post containing the Idena AI figures was not individually confirmed (the figures come from Idena team posts surfaced in search).

---

## Q9. Agent delegation: binding AI agents to accountable humans (authenticated delegation, OpenID/OAuth for agents, Visa, Mastercard, Google AP2, Cloudflare Web Bot Auth, "Know Your Agent") and how this reframes the problem

### Takeaway
Since 2025 industry has largely given up on blocking automation and moved to **authenticating it and tying it to accountable principals**. There are three layers. (1) *Agent identity on the wire*: Cloudflare's Web Bot Auth (HTTP Message Signatures, RFC 9421, Ed25519, now an IETF working-group draft) is used by OpenAI's agents and adopted by Visa's Trusted Agent Protocol, Mastercard Agent Pay and American Express. (2) *Delegation and authorization*: OAuth/OIDC extensions for agents (South et al. 2025; OpenID Foundation whitepaper, Oct 2025; IETF drafts). (3) *Human intent and accountability*: Google AP2's user-signed Intent and Cart "mandates" as verifiable credentials; Visa/Mastercard agentic tokens bound to device passkeys; World AgentKit's ZK "a unique human backs this agent". "Know Your Agent" (KYA) is the vendor umbrella term. The question shifts from "is this a human?" to "**is there a verified, unique, accountable human (or organization) behind this agent, and did they authorize this specific action?**". That question stays answerable even when AI is behaviorally indistinguishable.

### Cited Findings
**Research and standards**
- **"Authenticated Delegation and Authorized AI Agents"** (Tobin South, Samuele Marro, Thomas Hardjono, Robert Mahari, Cedric Deslandes Whitney, Dazza Greenwood, Alan Chan, Alex Pentland; arXiv 2501.09674, 16 Jan 2025). A framework for authenticated, authorized and auditable delegation that "extend[s] OAuth 2.0 and OpenID Connect with agent-specific credentials and metadata", translates natural-language permissions into auditable access-control configurations, and maintains "clear chains of accountability" — [arXiv](https://arxiv.org/abs/2501.09674)
- **OpenID Foundation, "Identity Management for Agentic AI"** (7 Oct 2025; lead author Tobin South; arXiv 2510.25819). "True delegation requires explicit 'on-behalf-of' flows where agents prove their delegated scope while remaining identifiable as distinct from the user they represent". It warns that recursive delegation (sub-agents) creates authorization chains "without clear scope attenuation mechanisms" and urges standards bodies to act before the space fragments into proprietary solutions — [OpenID Foundation](https://openid.net/new-whitepaper-tackles-ai-agent-identity-challenges/); [arXiv 2510.25819](https://arxiv.org/abs/2510.25819)
- **IETF draft "AI Agent Authentication and Authorization"** (draft-klrc-aiagent-auth-03, July 2026). Profiles existing IETF, CNCF and OpenID standards for agents, with WIMSE identifiers as the primary agent identifier — [IETF Datatracker](https://datatracker.ietf.org/doc/html/draft-klrc-aiagent-auth-03); related: [draft-ietf-wimse-aims-00](https://datatracker.ietf.org/doc/html/draft-ietf-wimse-aims-00)
- The PHC paper also recommends "trust infrastructure for AI agents" analogous to HTTPS — [arXiv HTML v4](https://arxiv.org/html/2408.07892v4)

**Agent identity on the wire: Web Bot Auth**
- Cloudflare (15 May 2025). Agents sign requests with HTTP Message Signatures (RFC 9421). The `Signature-Input` header carries the covered components, `created`/`expires`, a `keyid` (JWK thumbprint, RFC 7638) and a `tag` such as `web-bot-auth`; `Signature` carries the signature; `Signature-Agent` points to the signer's key directory. The demo uses Ed25519. The motivation: User-Agent strings and IP ranges are spoofable, shared and unstable. Request-mTLS is an experimental alternative. **OpenAI signs Operator requests** so "site owners can verify they genuinely originate from Operator". Tooling includes a Chrome extension example and a Go/Caddy plugin — [Cloudflare blog](https://blog.cloudflare.com/web-bot-auth/)
- IETF working-group draft "HTTP Message Signatures for Bots" (draft-ietf-webbotauth-httpsig-protocol-01, Oct 2026, Standards Track, still a draft) — [IETF](https://www.ietf.org/archive/id/draft-ietf-webbotauth-httpsig-protocol-01.html). Cloudflare's implementation does not support every RFC 9421 component — [Cloudflare docs](https://developers.cloudflare.com/bots/reference/bot-verification/web-bot-auth/)

**Payments networks**
- **Visa Intelligent Commerce** (unveiled 30 Apr 2025, Global Product Drop). Opens Visa's rails to AI agent developers; launch partners include Anthropic, IBM, Microsoft, Mistral AI, OpenAI, Perplexity, Samsung and Stripe. Card data is replaced by network tokens, and the cardholder is authenticated with **payment passkeys** — [PYMNTS](https://pymnts.com/visa/2025/visa-powers-ai-shopping-agents-with-intelligent-commerce-payment-rails); [Visa press release](https://corporate.visa.com/en/sites/visa-perspectives/press-releases/product-drop-intelligent-commerce.html). Later developer docs: "Payment tokens are bound to user devices and secured using Passkeys" — [Visa Developer](https://developer.visa.com/use-cases/visa-intelligent-commerce-for-agents)
- **Mastercard Agent Pay** (29 Apr 2025). "Agentic Tokens" extend existing tokenization. Agents must be **registered and verified** before paying on a user's behalf, and users set limits. Microsoft was the first partner — [Mastercard newsroom](https://newsroom.mastercard.com/news/press/2025/april/mastercard-unveils-agent-pay-pioneering-agentic-payments-technology-to-power-commerce-in-the-age-of-ai)
- **Visa Trusted Agent Protocol and Mastercard Agent Pay on Web Bot Auth** (Cloudflare, 24 Oct 2025). Both use Web Bot Auth as the agent-authentication layer. Agents register with the network, and public keys sit in network-hosted directories. A `Signature-Input` tag distinguishes browsing (`agent-browser-auth`) from paying (`agent-payer-auth`). Nonces prevent replay, and `created`/`expires` bound validity. Merchants can identify a registered agent, tell browsing from buying, **link the agent to a consumer identity**, and see the expected payment method. American Express will also use Web Bot Auth — [Cloudflare blog](https://blog.cloudflare.com/secure-agentic-commerce/). Visa's spec states the agent recognition signature follows RFC 9421 and aligns with web-bot-auth — [Visa TAP specifications](https://developer.visa.com/docs/trusted-agent-protocol/trusted-agent-protocol-specifications)
- **Google AP2 (Agent Payments Protocol)** (16 Sep 2025). Mandates are "tamper-proof, cryptographically-signed digital contracts that serve as verifiable proof of a user's instructions… signed by verifiable credentials (VCs)". The **Intent Mandate** captures instructions and, for human-not-present tasks, rules such as price limits and timing. The **Cart Mandate** is the user's signed approval of exact items and price. Together, "intent, to cart, to payment" forms "a non-repudiable audit trail". AP2 has more than 60 partners (Adyen, American Express, Coinbase, Mastercard, PayPal, Revolut, Worldpay and others), works as an A2A/MCP extension, and has an A2A x402 extension for crypto payments — [Google Cloud blog](https://cloud.google.com/blog/products/ai-machine-learning/announcing-agents-to-payments-ap2-protocol)

**Human-backing proofs and KYA**
- **World AgentKit** (Mar 2026): ZK proof that a unique Orb-verified human backs an agent, with unlimited agents per human (see Q3) — [The Block](https://www.theblock.co/news/ecosystems/2026-03-17-sam-altman-world-identity-toolkit-ai-bots-coinbase-x402-protocol-393920); [The Register](https://www.theregister.com/2026/03/17/worldcoin_identity_ai_agents_whatever/)
- **Self "Agent ID"** product ("Prove who's real. Human or agent.") — [Self docs](https://docs.self.xyz/)
- **"Know Your Agent" (KYA).** A vendor term extending KYC principles (identity binding, authentication, auditability) to autonomous agents, recommending a persistent agent identity bound to a verified owner. Not mandated, but "increasingly recognized as best practice" — [Entrust](https://www.entrust.com/resources/learn/know-your-agent); [Experian](https://www.experian.com/blogs/insights/what-is-know-your-agent-kya/); [Persona](https://withpersona.com/blog/what-is-know-your-agent-kya). Academic framings: a five-dimension model (identity, capability, authority, verification, recourse) — [arXiv 2607.00245](https://arxiv.org/pdf/2607.00245); an open-source Apache-2.0 KYA governance layer — [arXiv 2605.25376](https://arxiv.org/html/2605.25376)

### Inferences
- **The reframing.** In the hackathon's 2080 world, "block AI" is impossible and undesirable, because legitimate agents will act for people. The sound question is: *(1) which accountable principal is behind this request, (2) is that principal a unique human (or a licensed organization), (3) did they authorize this specific action within limits, and (4) how many actions has this human caused across all their agents?* Each sub-question maps to a cryptographic primitive covered above:
  - (1) Web Bot Auth agent key
  - (2) PHC/Semaphore membership proof from an issuer-anchored credential (EUDI/KYC/NFC passport)
  - (3) an AP2-style signed mandate bound to a fresh passkey assertion
  - (4) a per-human, per-epoch nullifier or RLN quota shared across that human's agents, which fixes AgentKit's "unlimited agents" gap
- **Approach card: Web Bot Auth.**
  - *Proves:* the request came from the holder of a key listed in an operator's or network's directory.
  - *Does NOT prove:* the bot is benign or that a human authorized this action.
  - *Attacks:* key theft; registering many operators.
  - *Privacy:* reveals the agent operator, not the end user.
  - *24h demo:* **high** (Ed25519 + RFC 9421; Cloudflare's example extension and Go/Caddy plugin).
- **Approach card: AP2 mandates.**
  - *Proves:* a user-held credential signed this intent or cart.
  - *Does NOT prove:* the signer is a unique human, or was not coerced or scammed (BankID-style).
  - *Privacy:* the merchant sees the mandate contents.
  - *24h demo:* medium-high (the reference implementation is linked from the announcement; repository contents not verified).
- **Approach card: AgentKit-style human backing.**
  - *Proves:* some unique verified human registered this agent.
  - *Does NOT prove:* that human authorized this action; agents per human are not limited.
  - *Privacy:* good (ZK), but inherits World's biometric enrollment issues.
- **Cross-approach matrix for the report** (H/M/L; "sound under 2080 premise" = the root of trust does not depend on behavior):

  | Approach | Proves unique human? | Proves present/intending human? | Sound if AI behavior is indistinguishable? | Main attack | Privacy cost | 24h demo |
  |---|---|---|---|---|---|---|
  | CAPTCHA / behavioral | no | no | **no** | AI solves it | low–med | H |
  | Selfie/document-photo KYC | weak | no | **no** (OnlyFake, deepfakes) | generative fakes | high | M |
  | World ID (Orb) | yes (enrollment) | no | yes, if the Orb is trusted | buying/renting IDs, paid enrollment | high (iris) | M (IDKit) |
  | zk-passport (with AA/CA) | per document | at proof time (chip in hand) | yes | lending passports; PA-only replay | med | M (Self) |
  | EUDI PID + ZKP | per PID | wallet user-auth step | yes | social engineering, coercion | med→low | M–L |
  | Bank KYC → PHC (Semaphore/BBS) | per issuer | no (add passkey) | yes | credential lending | low (if unlinkable) | **H** |
  | Social vouching (remote) | probabilistic | no | **no** (AI can be vouched for) | vouching markets | med–high | M |
  | Social vouching (in person) | probabilistic | at ceremony | partly | collusion | med | M |
  | Idena ceremonies | weak | at ceremony | **no** (AI solves 63–75%) | pools, AI | low | M |
  | Device attestation / PATs | no | no | **no** (device farms) | farms, relaying | low (PAT) | L–M |
  | WebAuthn passkeys | no | local user verification | as a factor only | social engineering | low | **H** |
  | C2PA | no (content) | no | n/a (content, not person) | stripping, signer bugs | low–med | M |
  | Web Bot Auth + AP2 mandate | no (agent) + depends on credential | yes (signed intent) | yes, as an accountability layer | key theft, scams | low–med | **H** |

- **Suggested hackathon architecture ("Proof of Accountable Human", 24h-feasible):**
  1. *Enrollment:* the bank, acting as one PHC issuer among several, adds a Semaphore identity commitment after KYC. In the pitch this is "via EUDI PID or NFC passport with AA/CA"; in the demo, mocked.
  2. *Per-service use:* the user generates a Semaphore proof with `scope = H(service, action, epoch)`, giving one human one token per context, unlinkable across services.
  3. *Presence:* the user binds the proof's message to a fresh WebAuthn assertion.
  4. *Agents:* the human signs an AP2-like Intent Mandate authorizing an agent key. The agent signs HTTP requests with Web Bot Auth. The verifier checks the agent signature, the mandate chain and a per-human-per-epoch nullifier quota (RLN-style, so a lent credential that spams gets burned).
  5. *Accountability and recourse:* any de-anonymization requires a threshold of independent parties, reflecting the PHC paper's call for "checks on power" (a design proposal, not a sourced deployed system).

  None of this needs AI to be detectable. It only needs scarcity at issuance and binding at use.

### Gaps
- The exact AP2 repository contents (Payment Mandate fields; whether mandates are W3C VC or SD-JWT based) were not verified from the GitHub spec. One secondary source mentions a separate "Payment Mandate", which the Google announcement does not.
- How Visa and Mastercard concretely bind the *consumer* identity inside Trusted Agent Protocol / Agent Pay messages (e.g., ID tokens, consumer recognition objects) was not detailed in the sources read.
- Adoption figures for Web Bot Auth (how many agents or sites sign or verify) were not found.
- No standards-body (as opposed to vendor) definition of KYA was found.
- The OpenAI/Stripe "Agentic Commerce Protocol" and Coinbase x402 internals were not researched.
