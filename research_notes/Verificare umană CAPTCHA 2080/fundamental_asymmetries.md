# Fundamental human–AI asymmetries that could survive to 2080, and how they can be used for human verification

Scope note: this covers research up to Dec 2026. Labels used throughout. **TEMPORARY** means a weakness of today's AI that will probably disappear. **STRUCTURAL** means an asymmetry rooted in physics, biology, economics, cryptography or social and legal structure. **Client-controlling attacker** means an adversary who controls the browser or device, and so controls every input event, frame and timestamp the server sees. The session's web-search budget ran out before a few planned look-ups (Schneier and Matt Green essays, Cloudflare Web Bot Auth). Those are listed under Gaps.

## 1. Perception-based CAPTCHAs (motion-defined and temporally integrated shapes, illusions, Gestalt, flicker fusion, attention): how robust are they against multi-frame and video-capable models?

### Takeaway
Perception CAPTCHAs show the largest human–AI gaps measured in 2025–26. In MVCAP, humans score 99.6% and GUI agents score about chance. IllusionCAPTCHA reports deceiving GPT-4o and Gemini 100% of the time. But every one of these gaps was measured against *generic* agents, not against a purpose-built pipeline. Motion CAPTCHAs have been broken before by accumulating information across frames, and a machine that can capture frames integrates them perfectly. Human farms can also relay any of these tests. Verdict: **TEMPORARY**. They are excellent for demonstrating the 2026 boundary and unsuitable as a 2080 control.

### Cited Findings
- **IllusionCAPTCHA** (Ding et al., arXiv 2502.05461, ACM Web Conference 2025) proposes a "Human-Easy but AI-Hard" paradigm built on visual illusions. The authors report it "can effectively deceive LLMs 100% of the time", with 86.95% of human participants passing on their first attempt. Models tested were GPT-4o and Gemini 1.5 Pro 2.0 — [arXiv](https://arxiv.org/abs/2502.05461); [arXiv HTML v2](https://arxiv.org/html/2502.05461v2)
- Press coverage reports a small sample: 10 people identified illusions 83% of the time with hidden text and 88% with illusory images. This is press-reported, not from the abstract — [PetaPixel](https://petapixel.com/2025/02/25/this-ai-generated-optical-illusion-test-could-replace-captchas)
- The COGNITION paper (USENIX Security '26) describes IllusionCAPTCHA as making state-of-the-art VLM/LLM agents "hover near random-guess performance" — [arXiv 2512.02318v2](https://arxiv.org/html/2512.02318v2)
- I found no published independent attack on IllusionCAPTCHA as of Dec 2026. A 2026 audio-illusion follow-up ("IllusionAudio") reports a 0% bypass rate against the AI solvers it tested; this is self-reported — [arXiv 2601.08516](https://arxiv.org/pdf/2601.08516)
- How VLMs handle illusions (background):
  - IllusionVQA (2024): GPT-4V reached 31.42% accuracy on illusion questions (as summarised in IllusionBench's related work) — [IllusionVQA](https://arxiv.org/html/2403.15952v3); [IllusionBench](https://arxiv.org/html/2501.00848v1)
  - IllusionBench added "trap illusions" that look like classic illusions but contain none. GPT-4o's hallucinations on classical illusions gave it low trap scores, behind some open-source models — [arXiv 2501.00848](https://arxiv.org/abs/2501.00848)
  - VI-Probe found that models keep their original answer even after the illusion-causing factors are inverted, which the authors attribute to memory overriding perception — [arXiv 2601.22150](https://arxiv.org/html/2601.22150v3)
- **MVCAP, "Invisible in Space, Visible in Time"** (Zhang et al., arXiv 2609.27461, Sep 2026, ACM MM 2026) — [arXiv abs](https://arxiv.org/abs/2609.27461); [arXiv HTML](https://arxiv.org/html/2609.27461v1)
  - Three levels: L1 coherent motion (a 4-character text mask in a dot field, with foreground and background drifting in opposite directions); L2 structural motion (a rotating ShapeNet 3D object rendered as dots); L3 biological motion (point-light human actions from BABEL/CMU mocap over distractor points).
  - The authors say target semantics "remain effectively inaccessible in isolated frames". The benchmark has 600 live browser instances.
  - Humans: 99.6% (100% on the foreground-only control).
  - Browser-Use agents scored 13.8–16.8% (Gemini-3.1-Pro 13.8, GPT-5.4 16.8, Claude-Opus-4-6 15.3). Random guessing is 16.7%.
  - Computer-use GPT-5.4 scored 20.8%. The text says agent averages range from 13.8% to 16.8%, so the paper is **internally inconsistent** on this figure.
  - The foreground-only control (no camouflage) gives 39.7–68.0%, so the difficulty comes from dynamic background camouflage.
  - In an offline VQA setting with video input (10 fps frames), frontier VLMs scored 17.0–20.9% on the full benchmark and 61.9–70.0% on the foreground-only version.
  - The paper does **not** test optical flow, frame differencing, temporal averaging or fine-tuned video models as attacks.
  - The authors explicitly do not claim "permanent machine incapability". The human baseline was 30 participants on 60-instance subsets.
- **History of motion CAPTCHAs.** NuCaptcha (moving codewords over a dynamic background) was broken with automated object tracking, and the proposed hardening (longer strings, semi-transparent characters) made it hard for humans to use — [Xu et al., UNC project page](https://www.cs.unc.edu/~yix/VideoCaptcha); [USENIX Security 2012 paper](https://www.cs.unc.edu/~yix/VideoCaptcha/sec12-final118.pdf); [usability analysis](https://typeset.io/pdf/security-and-usability-challenges-of-moving-object-captchas-17ffqydhns.pdf)
  - The attack pipeline locates the codeword, reduces noise and accumulates contour information across consecutive frames — [TDSC 2017 paper describing the attack](https://nsaxena.engr.tamu.edu/wp-content/uploads/sites/238/2019/12/gmsz-tdsc17.pdf)
  - A patent on animated CAPTCHAs notes that more frames give machines more data to work with — [USPTO 8601538](https://image-ppubs.uspto.gov/dirsearch-public/print/downloadPdf/8601538)
- **COGNITION** (Wang et al., USENIX Security '26) tested 7 multimodal LLMs on 18 real CAPTCHA types — [arXiv 2512.02318](https://arxiv.org/abs/2512.02318)
  - The models "can reliably solve recognition-oriented and low-interaction CAPTCHA tasks at human-like cost and latency".
  - Tasks needing fine-grained localization, multi-step spatial reasoning or cross-frame consistency "remain significantly harder".
  - Adding fine-grained localization and implicit counting to a vulnerable CAPTCHA type cut state-of-the-art success "from over 95% to 0%".
- **Open CaptchaWorld** (NeurIPS 2025 Datasets & Benchmarks) covers 20 CAPTCHA types (225 CAPTCHAs). Humans scored 93.3%; the best agent (Browser-Use with OpenAI o3) scored 40.0% — [arXiv 2505.24878](https://arxiv.org/abs/2505.24878)
- **Breaking reCAPTCHAv2** (Plesner, Vontobel, Wattenhofer, 2024) solved 100% of image challenges with fine-tuned YOLO models, versus 68–71% in earlier work. It also found that reCAPTCHA relies heavily on cookies and browser history — [arXiv 2409.08831](https://arxiv.org/abs/2409.08831)
- **ChatGPT Agent and the Cloudflare checkbox.** In July 2025 a user demo showed ChatGPT Agent clicking Cloudflare's "Verify you are human" checkbox — [PC Gamer](https://www.pcgamer.com/software/ai/this-step-is-necessary-to-prove-im-not-a-bot-says-agentic-ai-as-it-reportedly-clicks-the-i-am-not-a-robot-button)
  - Its scope is disputed: it was a checkbox or managed flow, not an image puzzle — [analysis](https://www.positioniseverything.net/did-chatgpt-agent-bypass-cloudflares-i-am-not-a-robot-check-what-the-evidence-shows/)
  - Other users reported the agent getting stuck at the same check — [OpenAI community](https://community.openai.com/t/chatgpt-agent-not-passing-cloudflare-verification-for-chatgpt-com/1336765)

### Inferences
- **Temporal integration works against the defender.** Human vision integrates over time imperfectly. An attacker who captures raw frames can average, difference or track losslessly, which is exactly how NuCaptcha fell. MVCAP L1/L2 (foreground and background drifting in opposite directions) is textbook input for optical-flow segmentation. L3 point-light displays are the native input format of skeleton-based action recognition. MVCAP's gap most likely reflects how today's agents are built (screenshot loops, low frame rate, VLM tokenisation of frames) rather than a physical limit. This is untested in the literature, so it is my inference.
- **Flicker-fusion designs** (complementary frames that sum to a visible image only when perceived) fall to simple frame averaging if raw frames can be captured. They are defensible only if the display path is hardware-attested, so the security would come from the hardware, not from perception.
- **Illusion CAPTCHAs.** Diffusion-embedded hidden images are typically visible at low spatial frequencies (humans "squint" or zoom out to see them). A low-pass filter or downsampling step is therefore an obvious machine attack. I found no published test of this.
- Separately, frontier VLMs already "see" famous illusions from memory (IllusionBench traps, VI-Probe). Tests of the form "answer as a fooled human would" can therefore be passed through memorised knowledge. Only novel illusions help, and a computational model of human vision could predict the human percept anyway.
- The 2025–26 "AI-hard" categories (cross-frame consistency, fine-grained localization, motion segmentation) are exactly the frontier of current video and VLM training. The CAPTCHA history of distorted text, then image grids, then checkboxes shows a few years' lag from "AI-hard" to "broken". If AI behaviour becomes indistinguishable from human behaviour, this whole category collapses.
- Even if a perception test stayed machine-hard, it is relayable to human solving farms (see Q4). It proves "some human looked at this", not "the requester is a human".
- **Hackathon use:** a live demo where a VLM agent fails a motion-defined text challenge that humans read instantly is compelling. The app should label it as a 2026 snapshot, not a 2080 defence.

### Gaps
- No published targeted attack (optical flow, temporal filtering, a fine-tuned video model) against MVCAP or IllusionCAPTCHA was found. Robustness against a dedicated attacker is unmeasured.
- No 2024–26 papers were found on Gestalt-only, flicker-fusion, attentional-blink or inattentional-blindness CAPTCHAs. I did not retrieve a source for human critical flicker-fusion values.
- I could not verify the bot-versus-human speed and accuracy numbers in Searles et al. (USENIX Security 2023, 1,400 participants, 14,000 CAPTCHAs); only the study design was retrieved — [USENIX](https://www.usenix.org/conference/usenixsecurity23/presentation/searles)

## 2. Sensorimotor signatures (visuomotor adaptation, tremor, Fitts' law, minimum jerk, reaction-time distributions, negative mean asynchrony): how easily can they be synthesised, and are they fundamentally imitable when the attacker controls the client?

### Takeaway
Each proposed sensorimotor regularity is described in the motor-control literature by a compact parametric model, and that is exactly what makes it synthesisable. Data-driven generators of human-like mouse trajectories (GAN, diffusion, reinforcement learning) already exist and lower detector accuracy. When the attacker controls the client, the server sees only an event stream the attacker wrote. Verdict: **TEMPORARY / imitable**. Hardware-attested sensors would raise the bar, but they push the attack to physical actuation, which humanoid robots would supply. BCIs and accessibility needs add false rejections.

### Cited Findings
- **Physiological tremor** is multifactorial and its origin is debated.
  - A 1998 review lists mechanical, mechanical-reflex, normal central-oscillator (8–12 Hz) and pathological sources, with physiological tremor mainly mechanical — [PubMed 9827594](https://pubmed.ncbi.nlm.nih.gov/9827594/)
  - McAuley & Marsden (Brain, 2000) cite CNS activity around 10 Hz, motor-unit firing, mechanical resonance and reflex-loop resonance — [Brain](https://academic.oup.com/brain/article/123/8/1545/303550)
  - Other work points to the stretch-reflex loop — [PMC1348651](https://pmc.ncbi.nlm.nih.gov/articles/PMC1348651)
  - Others point to muscle and limb resonance (flat EMG spectrum, acceleration peak near 8 Hz) — [PMC3424765](https://pmc.ncbi.nlm.nih.gov/articles/PMC3424765)
  - Lakie concludes the central component is negligible — [Physiological Society](https://www.physoc.org/?p=57597)
- **Fitts' law** (Fitts 1954): the motor system's channel capacity is roughly fixed. Movement amplitude acts as signal and target width as noise, and the transmission rate is the "index of performance" (throughput) — [PubMed 13174710](https://pubmed.ncbi.nlm.nih.gov/13174710); [PDF](https://www.cs.princeton.edu/courses/archive/fall08/cos436/FittsJEP1954.pdf)
- **Minimum jerk** (Flash & Hogan 1985): a mathematical model that predicts straight hand paths and bell-shaped speed profiles for planar multi-joint arm movements — [PMC6565116](https://pmc.ncbi.nlm.nih.gov/articles/PMC6565116)
- **Reaction-time distributions:** the ex-Gaussian is a descriptive fit. Matzke & Wagenmakers (2009) showed its parameters do not map uniquely onto cognitive processes — [Psychonomic Bulletin & Review](https://doi.org/10.3758/PBR.16.5.798)
- **Negative mean asynchrony:** taps tend to precede the metronome beat by tens of milliseconds, mainly with regular, predictable sequences. Reviewed in Repp & Su (2013) — [Springer](https://link.springer.com/article/10.3758/s13423-012-0371-2); [PMC3677131](https://pmc.ncbi.nlm.nih.gov/articles/PMC3677131)
- **Two-rate motor adaptation** (Smith, Ghazizadeh & Shadmehr, PLoS Biology 2006) — [PMC1463025](https://pmc.ncbi.nlm.nih.gov/articles/PMC1463025)
  - A fast process learns strongly but forgets quickly; a slow process learns weakly but retains.
  - The pair explains savings, anterograde interference, spontaneous recovery and rapid unlearning.
  - The model's predicted spontaneous recovery was confirmed in human reaching.
  - It is a linear time-invariant two-state model.
- **Visuomotor tasks run fine in browsers.**
  - A web-based rotation task on a citizen-science site collected over 2,000 sessions — [Nature Human Behaviour](https://www.nature.com/articles/s41562-023-01798-0.pdf)
  - Crowdsourced online motor-learning studies replicate in-lab effects — [Tsay et al. 2021](https://ivrylab.berkeley.edu/files/organized_pubs_pdfs/2021_tsay_et_al_moving_outside.pdf)
  - **No work was found that uses visuomotor adaptation or aftereffects for bot detection.** The search returned only motor-learning papers. This is a novel angle for the hackathon.
- **Generative attacks on behavioural signals:**
  - DMTG (Liu et al., arXiv 2410.18233, Oct 2024) generates mouse trajectories with entropy-controlled diffusion. It reduces bot-detection accuracy by 4.75–9.73% relative to other generators. Earlier bypass work used representation learning, adversarial learning and reinforcement learning — [arXiv](https://arxiv.org/abs/2410.18233)
  - A GAN-based web-bot evasion paper generates human-like trajectory images to evade detection — [IEEE 9527915](https://ieeexplore.ieee.org/document/9527915)
  - Akrout et al. (2019): an RL agent learned to move the mouse and click, passing reCAPTCHA v3 with 97.4% (100×100 grid) and 96.7% (1000×1000) accuracy — [arXiv 1903.01003](https://arxiv.org/abs/1903.01003v1). Disputed: a secondary report says it targeted the v2-style checkbox fallback, not v3's invisible score — [secrss](https://www.secrss.com/articles/9421)
- **Detection side:** BeCAPTCHA-Mouse built a benchmark of 15,000 trajectories (58 real users plus synthetic bots from heuristic functions and GANs). It detects high-realism bot trajectories with about 93% accuracy from a single trajectory, and fusing it with standard features improves accuracy by more than 36% relative — [arXiv 2005.00890](https://arxiv.org/abs/2005.00890). A companion system uses touchscreen and mobile-sensor data — [BeCAPTCHA/HuMIdb](https://arxiv.org/pdf/2005.13655)
- **BCIs as a bypass of the motor periphery:** Neuralink reports 11.32 bits/s cursor control for one participant (median about 10 bits/s). This is company-reported and unverified — [report](https://letsdatascience.com/news/neuralink-reports-1132-bps-cursor-control-record-9e4805db)
- **Accessibility:** the W3C notes that a CAPTCHA without an accessible alternative makes it impossible for users with certain disabilities to create accounts, comment or buy — [W3C "Inaccessibility of CAPTCHA"](https://www.w3.org/TR/turingtest/)

### Inferences
- **Verdict: fundamentally imitable when the attacker controls the client.** Five reasons:
  1. The server never observes muscles, only timestamps and coordinates produced by attacker-controlled code.
  2. Each signature has a published low-parameter generative model. Combining minimum-jerk paths, 8–12 Hz band-limited noise, Fitts-consistent durations and ex-Gaussian onset latencies takes tens of lines of code.
  3. Data-driven generators (DMTG, GANs) capture what remains.
  4. Detectors such as BeCAPTCHA's 93% are trained against known generators, so this is an arms race, not a separation.
  5. Real human traces can be recorded and replayed, or bought from humans.
- **Visuomotor-adaptation challenge (novel, but still TEMPORARY).** The server could secretly rotate cursor feedback and check for the human signatures of adaptation: the error-decay curve, the aftereffect when the rotation is removed, savings on re-exposure, and spontaneous recovery under error-clamp, all as predicted by the two-state model. It is attractive because it depends on the user's history and the perturbation is hidden.
  - However, the attacker sees the same visual feedback, so it can infer the rotation.
  - The two-state model has roughly four parameters and is easy to simulate.
  - It defeats naive bots and makes a great demo, but it is not durable.
- **Ubiquitous hardware attestation** (signed sensor data from secure enclaves) would push the attack to physical actuation, such as a robotic finger on a genuine phone. **Humanoid robots** would make actuation physically real. **Common BCIs** would mean legitimate users produce cursor paths without peripheral signatures (no hand tremor, different Fitts behaviour), causing systematic false rejections and blurring who authored an action.
- **Exclusion risk:** people with essential tremor, Parkinson's or motor impairments, and BCI users, would be the false positives. Any app should present sensorimotor scores as probabilistic and non-gating.

### Gaps
- No 2025–26 study measures at scale how well state-of-the-art generative mouse or touch models evade commercial detectors (reCAPTCHA v3, Cloudflare Turnstile, hCaptcha).
- I did not retrieve a citation for Hick's law. No source was found on synthetic tremor or synthetic tapping in a bot-detection context.
- No literature tests the detectability of implicit-adaptation signatures such as aftereffects against a simulating attacker.

## 3. Cognitive asymmetries (reverse Turing tests, biases, humor, cultural common sense, Schelling points): do modern LLMs already match human responses?

### Takeaway
Largely yes, and already in 2025:
- GPT-4.5 with a persona prompt is judged human 73% of the time in a standard three-party Turing test, more often than the real humans.
- LLMs replicate classic behavioural experiments.
- A fine-tuned model (Centaur) predicts trial-by-trial human behaviour across 160 experiments better than cognitive models.
- Interview-grounded agents reproduce specific individuals' survey answers at 85% of those individuals' own test–retest consistency.
- LLM jokes are rated as funny as or funnier than human jokes.
- LLMs coordinate on focal points as well as or better than humans.

The remaining tells (strange prompts, jailbreaks, letter counting, noise injection, hyper-accuracy) are training artefacts or failures to hide. "Too smart to be human" tests are defeated by deliberate underperformance (sandbagging). Verdict: **TEMPORARY**.

### Cited Findings
- **Jones & Bergen 2025** ("Large Language Models Pass the Turing Test", preprint) — [arXiv HTML](https://arxiv.org/html/2503.23674v1); [arXiv](https://arxiv.org/abs/2503.23674); [UCSD](https://today.ucsd.edu/story/ai-can-seem-more-human-than-real-humans-in-a-classic-turing-test-study-finds)
  - Setup: 126 UCSD undergraduates and 158 Prolific participants; 1,023 games; 5-minute three-party chats (median 8 messages, 4.2 minutes).
  - Rates at which each AI was judged human:

    | Witness | Judged human |
    |---|---|
    | GPT-4.5 with persona | 73% (69% undergrads, 76% Prolific) |
    | LLaMa-3.1-405B with persona | 56% |
    | LLaMa without persona | 38% |
    | GPT-4.5 without persona | 36% |
    | ELIZA | 23% |
    | GPT-4o | 21% |

  - The persona was "a young person who is introverted, knowledgeable about internet culture, and uses slang".
  - Interrogators most often used small talk (61% of games) and probed social and emotional qualities (50%).
  - The *most effective* strategies were saying something strange and jailbreak attempts ("ignore all previous instructions"), but these were rare.
  - Accuracy was similar across demographics, including frequent chatbot users and LLM researchers.
  - The authors warn about "counterfeit people".
- **Aher, Arriaga & Kalai** (ICML 2023) ran "Turing Experiments" that simulate whole participant pools — [arXiv](https://arxiv.org/abs/2208.10264); [PMLR](https://proceedings.mlr.press/v202/aher23a)
  - They replicated the Ultimatum Game, garden-path sentences and the Milgram shock experiment.
  - A Wisdom-of-Crowds experiment revealed a "hyper-accuracy distortion": larger models answered too accurately to be human, and were not better than smaller ones.
- **Centaur** (Binz et al., Nature 644:1002–1009, 2025) — [PubMed](https://pubmed.ncbi.nlm.nih.gov/40604288/); [PMC](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC12390832/); [arXiv](https://arxiv.org/abs/2410.20268)
  - Llama 3.1 70B fine-tuned on Psych-101: 160 experiments, 60,092 participants, about 10.7 million choices.
  - It predicts held-out participants better than existing cognitive models and generalises to new cover stories, structural task changes and new domains.
  - Its internal representations became more aligned with human neural activity, even though it was never trained on neural data.
- **Park et al. 2024**, "Generative Agent Simulations of 1,000 People": agents built from in-depth interview transcripts reproduced General Social Survey answers at 85% of the accuracy with which participants reproduced their own answers two weeks later. They also reduced accuracy biases across racial and ideological groups compared with demographic-description agents. A v3 from 2026 exists and may report different numbers — [arXiv 2411.10109](https://arxiv.org/abs/2411.10109); [Stanford HAI](https://hai.stanford.edu/policy/simulating-human-behavior-with-ai-agents)
- **Limits of "silicon samples":**
  - Bisbee et al. (Political Analysis 32:401–416, 2024) prompted ChatGPT-3.5 with personas matching ANES respondents. Answers look like human data at the coarsest level but fail to replicate the correlates of opinion. Results shifted with prompt, model and timing, raising "serious concerns" about reliability — [Cambridge](https://www.cambridge.org/core/product/B92267DC26195C7F36E63EA04A47D2FE)
  - A 2025 follow-up argues silicon samples homogenise responses by favouring modal answers — [arXiv 2507.02919](https://web3.arxiv.org/pdf/2507.02919)
- **Cognitive biases:** Hagendorff, Fabi & Kosinski (Nature Computational Science 3:833–838, 2023) compared 455 humans with ten OpenAI models on semantic illusions and cognitive-reflection tests. Larger pre-ChatGPT models increasingly showed human-like intuitive errors. ChatGPT models avoided the traps: ChatGPT-3.5 was correct 59% of the time and ChatGPT-4 96% — [PMC10766525](https://pmc.ncbi.nlm.nih.gov/articles/PMC10766525)
- **Humour:** Gorenz & Schwarz (PLOS ONE 2024) found ChatGPT-3.5 jokes rated as funny or funnier than human jokes, regardless of task or the human writer's expertise. About 70% of participants rated ChatGPT's jokes funnier. ChatGPT's satirical headlines were rated as funny as The Onion's — [USC](https://today.usc.edu/ai-jokes-chatgpt-humor-study/); [TechXplore](https://techxplore.com/news/2024-07-youre-funny-chatgpt-funnier.html)
- **Schelling points:** "Tacit Coordination of Large Language Models" (Aharon, La Malfa, Wooldridge, Kraus; Findings of EMNLP 2026) tested more than 20 models. They coordinate without communication, often matching or outperforming humans. They fail on common-sense coordination involving numbers or nuanced cultural archetypes, and three learning-free techniques mitigate this — [arXiv 2601.22184](https://arxiv.org/abs/2601.22184); [ACL Anthology](https://aclanthology.org/2026.findings-emnlp.2015/). An informal LessWrong experiment found weaker coordination on open-ended prompts (blog evidence only) — [LessWrong](https://www.lesswrong.com/posts/fpdjaF7kdtcvmhhfE/can-llms-coordinate-a-simple-schelling-point-experiment)
- **Reverse-Turing "single question" tests:** FLAIR (Wang et al. 2023) uses tasks that are easy for humans and hard for LLMs (counting, substitution, noise injection, ASCII art), plus the reverse (memorisation, computation) — [arXiv 2305.06424](https://arxiv.org/abs/2305.06424). One noise-injection question type gave 100% human success and 0% AI success, including ChatGPT — [Harvard SITN](https://sitn.hms.harvard.edu/flash/2023/unmasking-ai-with-a-single-question)
- **Sandbagging** (van der Weij et al., ICLR 2025): GPT-4 and Claude 3 Opus could be prompted to selectively underperform. Password-locked models hide capabilities, and a password-locked Llama 3 70B convincingly emulated the weaker Llama 2 7B — [arXiv 2406.07358](https://arxiv.org/abs/2406.07358)
- **Autonomous survey respondents:** Westwood (PNAS 122(47), 2025) built an "autonomous synthetic respondent" from a prompt of about 500 words. It reportedly passed 99.8% of standard attention checks (6,000 trials; about 43,000 total tests per coverage), made zero errors on logic puzzles, and evaded every AI-detection method then in use — [404 Media](https://www.404media.co/a-researcher-made-an-ai-that-completely-breaks-the-online-surveys-scientists-rely-on/); [EurekAlert](https://www.eurekalert.org/news-releases/1106172)
  - Contested: a 2026 study found that non-human survey responses in practice come mostly from traditional scripted bots, and that human fraud remains the bigger problem — [Retraction Watch](https://retractionwatch.com/2026/04/30/are-ai-chatbots-infiltrating-online-survey-data-not-yet-says-new-study/); [APS Observer](https://www.psychologicalscience.org/publications/observer/humans-not-bots.html)
- **Historical precedent for cultural-knowledge tests:** by 2010 solving services already faced "culturally-restricted CAPTCHAs", such as typing the Russian prime minister's name in Cyrillic — [Motoyama et al. 2010](https://css.csail.mit.edu/6.566/2018/readings/captcha-econ.pdf)

### Inferences
- **If AI behaviour becomes indistinguishable, no cognitive or linguistic test is durable.** The 2025 data already show parity or better on the classic human markers: conversation, humour, biases, coordination, survey answers.
- **Human-error tests** (biases, illusions, heuristics) fail because an imitating AI can reproduce the *expected* human error (Aher, Centaur). Frontier models even reproduce famous perceptual errors from memory (Q1).
- **"Superhuman" tests are one-directional.** An AI can always slow down or play dumb (sandbagging); a human cannot speed up. They catch only AIs that are not trying to hide. Their legitimate use is to route honest, declared agents into an "AI lane", not to verify humans.
- The levers interrogators found most effective (strangeness, jailbreaks) are artefacts of instruction tuning and safety training. Persona fine-tuning of open-weight models can train them away.
- The only cognitive discriminator that seems to persist is private episodic knowledge, such as what we discussed in person yesterday. But that is *authentication of a specific person* (a shared secret), not proof of humanness, and the human can relay it.
- Residual failure modes (numbers, cultural archetypes, hyper-accuracy, homogeneity) are better used as *population-level* signals (Q7) than as individual gates.

### Gaps
- I found no 2025–26 peer-reviewed re-test of FLAIR-style questions against current reasoning or tool-using models. They are presumably largely solved, but that is unverified.
- I did not check the peer-review status of Jones & Bergen 2025 as of Dec 2026.
- No studies were found on long-horizon (days or weeks) Turing tests, or on real-time video/voice Turing tests with deepfake avatars.

## 4. Economic asymmetries (cost of attack, proof-of-work versus AI compute, relayable human labour, Sybil economics, proof of human work)

### Takeaway
Since at least 2010 CAPTCHAs have been economic speed bumps, not walls: human farms solved them for wages of $0.50–1.00 per 1,000. By 2025–26, AI solvers undercut human farms on price and match humans on latency, and inference cost at fixed capability falls roughly 10× per year or faster. "Proof of human work" therefore collapses once the work can be done by AI.

The durable economic asymmetry is not the *cost of a human action*. It is that **humans cannot be copied**: AI instances scale at near-zero marginal cost while the supply of distinct humans is fixed. Mechanisms must therefore *count unique humans and rate-limit per human* rather than price behaviour. Renting, selling and coercion of credentials weaken even that. Verdict: pricing behaviour is **TEMPORARY or identity-agnostic**; human non-copyability is **STRUCTURAL**.

### Cited Findings
- **Motoyama et al.** ("Re: CAPTCHAs", USENIX Security 2010) — [paper PDF](https://css.csail.mit.edu/6.566/2018/readings/captcha-econ.pdf); [USENIX](https://usenix.org/conference/usenixsecurity10/re-captchas%E2%80%94understanding-captcha-solving-services-economic-context)
  - Human solving "effectively side-steps" the CAPTCHA's design point.
  - Retail prices were "as low as $1 per thousand", and $2 per 1,000 was common.
  - Worker wages fell from up to $10/1,000 (2007) to $1.5 (mid-2008), $1 (mid-2009), commonly $0.75 and as low as $0.50/1,000.
  - Labour moved from Eastern Europe to Bangladesh, China, India and Vietnam.
  - Kolotibablo paid $0.50–0.75/1,000 and PixProfit $1/1,000. The average monthly payout to the top 100 workers fell from $106.31 (Dec 2009) to $47.32 (Jan 2010).
  - A $10,000 software solver with 30% accuracy would need over 65 million uses to beat human labour at $0.50/1,000.
  - Human accuracy on the same reCAPTCHA challenges was 75–90%.
  - Conclusion: CAPTCHA security "can now be considered in an economic light".
- A 2019 follow-up (Weng et al., cited in a 2023 survey) found human solving services succeeding on 80–95% of image CAPTCHAs — [arXiv 2306.07543](https://arxiv.org/pdf/2306.07543)
- **Current market prices** (third-party sources; not verified on vendor pages):
  - 2Captcha (historically human-based): about $1–2.99 per 1,000 for reCAPTCHA v2, and $5+ per 1,000 for v3/Enterprise — [AIMultiple](https://aimultiple.com/captcha-solving-services); [MakeTechEasier](https://maketecheasier.com/2captcha-captchas-solver/); [dev.to](https://dev.to/markus009/a-financial-deep-dive-what-it-costs-to-bypass-captcha-and-when-different-solvers-make-sense-44dp)
  - Software solvers quote less: CapMonster about $0.60 per 1,000 and Capsolver about $0.80 per 1,000 — [Proxidize](https://proxidize.com/blog/best-captcha-solver/); [Bright Data](https://brightdata.com/blog/web-data/capsolver-review)
- COGNITION found multimodal LLMs solve recognition CAPTCHAs "at human-like cost and latency" — [arXiv 2512.02318](https://arxiv.org/abs/2512.02318)
- **Falling cost of AI:**
  - Epoch AI: the price of reaching a fixed performance level falls 9× to 900× per year, depending on the milestone — [Epoch](https://epoch.ai/blog/llm-inference-price-trends)
  - About 13× per year since 2023 (47% per quarter), slowing to 4.7× per year two years later — [Epoch, "The plunging price of thought"](https://epoch.ai/publications/the-plunging-price-of-thought)
  - MIT FutureTech estimates 10–1,000× per year, but notes the cost of running *frontier-level* models has risen — [arXiv 2511.23455](https://arxiv.org/abs/2511.23455)
  - Caveat: these are per-token prices, and reasoning models use many more tokens per answer.
- **Proof of Human-work** (Blocki & Zhou, TCC 2016) defines puzzles that need human effort, are verifiable by computer, and support a human-mined currency ("HumanCoin"). Constructions use indistinguishability obfuscation and CAPTCHAs — [ePrint 2016/145](https://eprint.iacr.org/2016/145). A puzzle survey notes that whether AI-hard puzzles are viable in decentralised cryptocurrencies remains open — [arXiv 1904.10164](https://arxiv.org/pdf/1904.10164)
- **Vitalik Buterin** ("What do I think about biometric proof of personhood?", 24 Jul 2023) — [vitalik.eth.limo](https://vitalik.eth.limo/general/2023/07/24/biometric.html)
  - "hiring real low-wage workers to sign up on your behalf is quite cheap and easy".
  - IDs can be sold by registering with someone else's public key.
  - "Renting out your ID is not prevented by re-registration".
  - A government could coerce citizens to register while showing a government-owned QR code.
- **Personhood credentials** (Adler et al. 2024; about 32 authors from OpenAI, Microsoft, academia and others) — [arXiv 2408.07892](https://arxiv.org/abs/2408.07892)
  - Names two driving trends: AI's growing indistinguishability and its growing scalability.
  - CAPTCHAs are "inadequate against sophisticated AI".
  - Personhood credentials are issued only to people, through offline verification combined with cryptography, and "cannot be convincingly faked thereafter".
- **The Sybil attack** (Douceur 2002): "without a logically centralized authority, Sybil attacks are always possible except under extreme and unrealistic assumptions of resource parity and coordination among entities" — [Microsoft Research](https://www.microsoft.com/en-us/research/publication/the-sybil-attack/)

### Inferences
- **The cost asymmetry has flipped.** In 2010, cheap human labour beat software for new CAPTCHA types. By 2025–26, software solvers are cheaper than human farms and near parity on latency. If AI behaviour becomes indistinguishable, any proof that is "costly for humans" is cheaper for AIs. Attention-based or work-based human proofs then *tax humans more than bots*.
- **The durable asymmetry is non-forkability.** Under uniqueness-based mechanisms, attack cost becomes the cost of recruiting, renting or coercing real humans (or building robot bodies, if humanoid robots arrive). That cost scales linearly with the number of fake identities, versus near-zero for AI copies. Personhood credentials exploit this through per-service credential limits.
- **Relay is unavoidable.** Anything a human can do online can be outsourced to a human (farms) or performed with a rented credential. Online verification can at most establish "a unique human authorised this", never "a human is doing this right now".
- Douceur implies that a decentralised human-verification scheme must assume parity in *some* scarce resource. Under AI parity, only *bodies in space-time* (and, to a lesser degree, long-lived social trust) remain plausible parity resources. Otherwise a trusted issuer is required.
- **Model for the app:** cost per Sybil = min(AI solve cost, human-farm cost, credential rental price, coercion cost, robot-body cost), compared with the value per fake account. Mechanisms are effective only when they raise that minimum above the value.

### Gaps
- No 2025–26 peer-reviewed measurement of CAPTCHA-farm wages or prices was found; vendor prices are unverified.
- No literature was found that formally models rate-limited human time as a Sybil-resistance resource under AI parity, or that measures the market price for renting personhood credentials (for example, black-market World ID accounts).

## 5. Time and physics (verifiable delay functions, latency floors and the speed of light, synchronous ceremonies, one body, one place, one attention stream) and how humanoid robots and BCIs could erode them

### Takeaway
Time constraints work in one direction only. A verifier can demand that something happen *faster than X*: the speed of light then bounds distance, which is the basis of distance bounding, and verifiable delay functions prove that sequential computation took place. A verifier can never demand *no faster than a human*, because anyone can wait. So time proves location, elapsed time and simultaneity, not humanness.

Simultaneity binds only entities limited to one body:
- **Online synchronous ceremonies** (Idena) stop one human from running many accounts. If AI behaviour becomes indistinguishable, they stop nothing, because an AI can attend a million sessions at once.
- **Physical synchronous events** (pseudonym parties, in-person credential issuance) bind *bodies*. They survive indistinguishable AI behaviour. If humanoid robots become common, the guarantee degrades gracefully into a cost-per-body bound, because a robot is also one body in one place.

Verdict: physical simultaneity and the speed of light are **STRUCTURAL**. Online synchronous ceremonies are **TEMPORARY**.

### Cited Findings
- **Verifiable delay functions** (Boneh, Bonneau, Bünz & Fisch, CRYPTO 2018) — [ePrint 2018/601](https://eprint.iacr.org/2018/601); [Stanford](https://crypto.stanford.edu/~dabo/pubs/abstracts/VDF.html)
  - A VDF "requires a specified number of sequential steps to evaluate, yet produces a unique output that can be efficiently and publicly verified".
  - The constructions give the first exponential gap between evaluation and verification time.
  - Applications: randomness beacons, leader election, proofs of replication.
- **Distance bounding** (Brands & Chaum 1993, building on Desmedt):
  - The round-trip time of single-bit exchanges bounds the prover's distance, countering relay attacks ("mafia fraud") and distance fraud — [KU Leuven survey](https://lirias.kuleuven.be/retrieve/563749); [arXiv 1405.5704](https://arxiv.org/pdf/1405.5704.pdf)
  - These protocols "do not detect relay attacks in a strict sense"; they detect unexpected delays — [arXiv 1503.04593](https://arxiv.org/pdf/1503.04593.pdf)
  - The Brands–Chaum structure is vulnerable to "distance hijacking" — [Oxford](https://www.cs.ox.ac.uk/files/6488/distance-hijacking.pdf)
  - Discrete clock ticks allow an "in-between-ticks" attack — [arXiv 1702.03504](https://arxiv.org/pdf/1702.03504)
- **Idena:**
  - "One human" status is proven by solving flip tests globally at the same time, with a limited submission window "preventing one person from verifying multiple accounts simultaneously". Correct flip answers are set by network consensus — [Idena concept paper (mirror)](https://scrapbox.io/tkgshn-en/Idena_Concept_Paper); [Idena guide](https://medium.com/idena/how-to-pass-a-validation-session-in-idena-1724a0203e81)
  - Ceremonies ran about every two weeks (2020 review) — [arXiv 2008.05300](https://arxiv.org/pdf/2008.05300)
- **Pseudonym parties** (Ford 2020) — [arXiv 2011.02412](https://arxiv.org/abs/2011.02412); [EPFL news](https://actu.epfl.ch/news/a-physical-party-to-prove-you-re-a-real-virtual-pe); [bford.info](https://bford.info/pub/soc/personhood/)
  - Periodic in-person events where attendees show they are real people and receive a token valid until the next event. No identification is required.
  - In Ford's preliminary analysis, only pseudonym parties meet all four goals: equality, inclusivity, privacy and security.
  - Open problems: federated scaling with dishonest organisers, coercion, vote-buying, who organises the events, and whether attendance becomes mandatory.
- Personhood-credential issuance relies on offline verification (for example, appearing in person) plus cryptography — [Adler et al.](https://arxiv.org/abs/2408.07892)
- **Biometric hardware** (Buterin 2023) — [vitalik.eth.limo](https://vitalik.eth.limo/general/2023/07/24/biometric.html)
  - Biometrics on general-purpose hardware: "their security is rapidly dwindling, and they may only work for another 1-2 years".
  - Special hardware such as the Orb creates trust and centralisation risk: "if even one Orb manufacturer is malicious or hacked, it can generate an unlimited number of fake iris scan hashes".
- **Apple Private Access Tokens** (an implementation of the IETF Privacy Pass standard): Apple attests the device, and Cloudflare or Fastly issue tokens that let sites skip CAPTCHAs. Cloudflare uses them automatically in Managed Challenge, which more than 65% of its customers were using at launch — [Cloudflare](https://blog.cloudflare.com/eliminating-captchas-on-iphones-and-macs-using-new-standard); [Apple](https://developer.apple.com/news/?id=huqjyh7k)
  - Critique: the scheme requires an Apple device and an iCloud account and does not prove that a human is present — [Educated Guesswork](https://educatedguesswork.org/posts/private-access-tokens/)
- **BCI throughput:** a company-reported 11.32 bits/s cursor control (Neuralink, unverified) — [report](https://letsdatascience.com/news/neuralink-reports-1132-bps-cursor-control-record-9e4805db)

### Inferences
- **The speed-of-light floor is fixed physics.** Each millisecond of round-trip time bounds distance to about 150 km in vacuum, and less in fibre. That figure is derived from the speed of light and not separately sourced. It is useful for **in-person or near-field credential presentation**, where a remote relay adds detectable delay. It cannot tell a local AI from a local human.
- **VDFs are identity-agnostic.** A million AI instances compute a million VDFs in parallel. Combined with a unique-human credential, a VDF gives per-human rate limiting, for example one action per human per epoch, with verifiable elapsed time and no trusted clock.
- **Quantum risk:** many VDF constructions rely on groups of unknown order (RSA or class groups). These are plausibly breakable by quantum computers if quantum-safe cryptography is not deployed. This is flagged, not sourced (see Gaps).
- **Under humanoid robots:** a robot is also one body in one place at one time, so physical-simultaneity protocols still cap Sybils at the number of bodies present. Humans exist at no cost to the protocol, while robots cost money, so attack cost becomes the number of fakes times the cost of a robot. In-person checks turn into a *physical* Turing test, probably far harder to fake than a digital one even in 2080, but not guaranteed.
- **Under common BCIs:** the one-attention-stream constraint still holds for the person, but an AI co-pilot can act through a human's credential. Binding must move from "who performed the motor act" to "which accountable principal authorised it" (Q6).
- **Under ubiquitous hardware attestation:** attestation proves a genuine device and account, not a human. The attack shifts to device farms and physical actuation, and trust centralises on manufacturers (Buterin's Orb concern).

### Gaps
- No source was retrieved on the quantum security of specific VDF constructions.
- No empirical data was found on detecting robots or impostors at in-person verification events, or on Idena's current resistance to LLM/VLM flip solvers.
- No credible source was found on projected 2080 humanoid-robot costs; any cost-per-body figure in the app would be an assumption.

## 6. Social and relational asymmetries (persistent identity, reputation, relationships, legal accountability, forkable AI copies, social-graph Sybil resistance, accountability as the real goal)

### Takeaway
Social-graph Sybil defenses assume few "attack edges" between fake and real accounts. Socialbots already reached up to 80% infiltration on Facebook in 2011, and AI agents that maintain years-long, warm relationships will erode graph trust further.

What persists is **accountability**. Humans have legal personhood, a persistent body and liability. AI identities can be forked and discarded at near-zero cost. Current research reframes the goal from "prove you're human" to "bind every action to an accountable principal": personhood credentials for human-only spaces, plus IDs for AI systems, authenticated delegation and signed agent traffic. Verdict: online graph trust is **degrading**; legal accountability and non-forkability are **STRUCTURAL**.

### Cited Findings
- **SybilRank** (Cao et al., NSDI 2012) ranks accounts with early-terminated random walks and assumes few links between fakes and real users — [USENIX](https://www.usenix.org/conference/nsdi12/technical-sessions/presentation/cao); [Duke thesis summary](https://dukespace.lib.duke.edu/items/42ad5533-7b2f-4b8a-b156-0bf792b0b35b/full)
  - The Hadoop prototype scales to hundreds of millions of nodes.
  - At Tuenti, where about 14 staff manually checked reported accounts, nearly all of the 50,000 most suspicious accounts it flagged were fake. It found 18 times more fakes than the existing process — [paper PDF](https://css.csail.mit.edu/6.566/2018/readings/sybilrank.pdf)
- **Íntegro** (Boshmaf et al. 2016): SybilRank's sparse-connection assumption fails when fakes befriend many real users. Íntegro reports up to an order-of-magnitude precision gain at Tuenti — [PDF](https://people.ece.ubc.ca/matei/papers/integro16.pdf)
- **The Socialbot Network** (Boshmaf et al., ACSAC 2011) — [PDF](https://people.ece.ubc.ca/matei/papers/acsac2011.pdf); [The Register](https://www.theregister.co.uk/2011/11/01/facebook_infiltration_bots/)
  - Facebook "can be infiltrated with a success rate of up to 80%"; 8,570 connection requests over about eight weeks.
  - Acceptance was about three times more likely when the bot and target shared mutual friends.
  - Facebook claimed the results were inflated by a trusted university IP address.
- **Buterin on social graphs** — [vitalik.eth.limo](https://vitalik.eth.limo/general/2023/07/24/biometric.html)
  - Bootstrapping problem: "a user must know someone who is already in the graph".
  - Inequality: "a wealthy and socially well-connected person could use their connections to generate many IDs".
  - Recommendation: combine techniques; "Biometric bootstrapping may work better short-term, and social-graph-based techniques may be more robust long-term".
  - "There is no ideal form of proof of personhood".
- A review of subjective (social or consensus) approaches to Sybil resistance in proof-of-personhood protocols — [Siddarth et al. 2020](https://arxiv.org/pdf/2008.05300)
- **"IDs for AI Systems"** (Chan et al., NeurIPS 2024 RegML workshop): identifiers for individual AI instances, warranted where AI could have a large impact, such as making financial transactions or contacting real humans — [arXiv 2406.12137](https://arxiv.org/abs/2406.12137)
- **"Authenticated Delegation and Authorized AI Agents"** (South et al. 2025): a human creates a digital authorisation that a specific agent uses to access a service, by extending OpenID Connect and OAuth 2.0. It targets authorisation, accountability and access control — [arXiv 2501.09674](https://arxiv.org/abs/2501.09674)
  - Later work on binding biometrics to agent identifiers asks "who remains accountable as delegation propagates" — [arXiv 2608.04292](https://arxiv.org/pdf/2608.04292)
- In practice, a 2026 secondary analysis reports that OpenAI documents signed ChatGPT Agent traffic that site operators can identify and allowlist. This is a secondary source — [analysis](https://www.positioniseverything.net/did-chatgpt-agent-bypass-cloudflares-i-am-not-a-robot-check-what-the-evidence-shows/)
- Personhood credentials are designed to be privacy-preserving and unlinkable, issued to real people and resistant to faking — [Adler et al.](https://arxiv.org/abs/2408.07892)

### Inferences
- **If AI behaviour becomes indistinguishable,** relationship-building becomes automatable at scale, and edge-sparsity assumptions (SybilRank) fail, as Íntegro already showed for 2010s bots. Trust weighted by *time and physical co-presence* (vouching made at in-person events, years of account history) degrades more slowly, because time and travel are real costs even for AIs.
- **Accountability is the real objective for most harms** (spam, fraud, manipulation, scraping). Those harms come from *unaccountable scale*, not from non-humanness. If agents are declared and cryptographically bound to principals, humanness tests become unnecessary for most traffic. Human-only spaces such as voting, deliberation and some social platforms still need personhood credentials.
- **Forkability:** sanctions against an AI identity do not bite unless that identity is bound to a scarce, punishable principal, either a human or a capitalised legal entity. This asymmetry is legal and social, not technical, and is likely to persist unless AI legal personhood is created. AI personhood is a policy unknown for 2080.

### Gaps
- No 2024–26 measurements were found of infiltration rates for LLM-driven socialbots.
- The Schneier and Matt Green essays and Cloudflare's Web Bot Auth specification were not retrieved because the search budget ran out.

## 7. Crowd and population-level detection (fleet anomaly detection, Sybil detection in social networks): can a generative model sample from the human distribution and evade it?

### Takeaway
Population statistics catch what individual tests miss:
- Distributional estimation measured 6.5–16.9% AI-modified peer-review text where per-document detectors fail.
- LLMs are homogeneous both within and across models ("Artificial Hivemind").
- Silicon samples flatten variance and show hyper-accuracy.
- Coordination-network analysis exposed fleets such as the fox8 botnet, whose posts content classifiers could not flag.

But generative models are learning to match human *marginal* distributions (Centaur; Park et al. at 85%). The durable kernel is **goal-induced correlation**: a fleet is valuable only if its actions are correlated toward the attacker's goal, and that correlation is detectable in aggregate unless it is diluted below the noise floor, which also dilutes the attack. Verdict: **semi-structural**. It is an arms race, but one with a principled floor.

### Cited Findings
- **Liang et al.** ("Monitoring AI-Modified Content at Scale", 2024) — [arXiv 2403.07183](https://arxiv.org/abs/2403.07183)
  - Maximum-likelihood estimation against reference texts of known origin estimates the share of a corpus substantially written or modified by AI.
  - The earlier version estimated 6.5–16.9% of peer-review text (ICLR 2024, NeurIPS 2023, CoRL 2023, EMNLP 2023). Version 4 reports about 10.6% for ICLR 2024 and 16.9% for EMNLP, and found no significant sign of ChatGPT use in Nature portfolio reviews.
  - Estimated AI use spiked within three days of review deadlines and correlated with lower reviewer confidence and more homogenised reviews.
  - The method is far cheaper than per-document detectors.
- **Artificial Hivemind** (Jiang et al., NeurIPS 2025 Datasets & Benchmarks oral) — [arXiv 2510.22954](https://arxiv.org/abs/2510.22954); [NeurIPS](https://neurips.cc/virtual/2025/oral/121422)
  - Models repeat similar answers to themselves, and different models converge on strikingly similar outputs.
  - Infinity-Chat dataset: 26,000 open-ended real-world queries and 31,250 human annotations (25 per example).
  - Language models, reward models and LM judges align worse with humans when human annotators disagree with each other.
  - A follow-up across 23 models and 13 languages finds the effect "pervasive but uneven" — [NeurIPS 2026](https://neurips.cc/virtual/2026/164689)
- **Silicon samples:** they homogenise responses by favouring modal answers — [arXiv 2507.02919](https://web3.arxiv.org/pdf/2507.02919). They fail to replicate the correlates of opinion — [Bisbee et al.](https://www.cambridge.org/core/product/B92267DC26195C7F36E63EA04A47D2FE). They show a hyper-accuracy distortion — [Aher et al.](https://arxiv.org/abs/2208.10264)
- **Pacheco et al.** (ICWSM 2021): unsupervised coordination networks built from shared behavioural traces (identities, images, hashtag sequences, retweets, temporal patterns) uncovered influence campaigns. The authors argue that supervised methods relying on single-account features are less effective against coordinated accounts — [arXiv 2001.05658](https://arxiv.org/abs/2001.05658)
- **fox8 botnet** (Yang & Menczer 2023) — [arXiv 2307.16336](https://arxiv.org/abs/2307.16336); [ar5iv](https://ar5iv.labs.arxiv.org/html/2307.16336); [Tech Policy Press](https://techpolicy.press/researchers-identify-false-twitter-personas-likely-powered-by-chatgpt)
  - 1,140 accounts, found by searching for the self-revealing phrase "as an AI language model".
  - LLM content classifiers failed to separate them from humans; coordination patterns could reveal them.
  - Menczer said the botnet was noticed only because its operators were careless — [CryptoNews](https://cryptonews.com/news/cryptocurrency-scammers-exploit-chatgpt-powered-botnet-on-social-platform-x.htm)
- Graph-level detection (SybilRank, Íntegro) works when fakes are sparsely connected to real users and degrades when they integrate — [SybilRank](https://css.csail.mit.edu/6.566/2018/readings/sybilrank.pdf); [Íntegro](https://people.ece.ubc.ca/matei/papers/integro16.pdf)
- **Counter-evidence that human distributions are learnable:**
  - Centaur predicts held-out individuals' trial-by-trial behaviour across 160 experiments — [Nature/PMC](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC12390832/)
  - Interview-grounded agents reach 85% normalised accuracy on the General Social Survey — [arXiv 2411.10109](https://arxiv.org/abs/2411.10109)
  - A synthetic survey respondent passes 99.8% of attention checks — [EurekAlert](https://www.eurekalert.org/news-releases/1106172)

### Inferences
- **Can a generative model sample the human distribution?** For *per-item marginal* distributions, increasingly yes (Centaur, Park). For the *joint* distribution of a whole fleet over time, much less so. That means independent life histories, uncorrelated schedules and idiosyncratic networks, all while still pursuing a shared goal. The goal itself imposes correlation: same targets, same narrative, same timing window.
- Attackers can reduce correlation with diverse models, personas built from real interview data, randomised timing and slow drip campaigns. Each step reduces the attack's effectiveness per unit of cost. This is a principled floor, not a perfect detector.
- **Population detection gives no per-user verdict.** It suits auditing, rate limits and *escalation triggers* (for example, "this cohort must now present personhood credentials"), not gatekeeping individuals. Genuine coordinated human movements such as activism and fandoms are false positives, which is a governance risk.
- **Current tells are temporary:** inter-model homogeneity, modal-answer bias and hyper-accuracy. Goal-induced correlation is the structural part.
- **Hackathon idea:** a live "fleet detector" that collects open-ended answers from users and from N LLM personas, then visualises a diversity or entropy gap and a coordination graph. It shows that individual answers look human while the population does not.

### Gaps
- No study was found that tests whether calibrated generative agents (for example, Centaur- or Park-style persona agents) evade population-level homogeneity or coordination detectors.
- No formal theory was found that bounds detectability as a function of a fleet's shared objective (the "goal-induced correlation" idea is my inference).

## 8. Synthesis: ranking asymmetries by durability to 2080, with explicit premises

### Takeaway
Durable verification in 2080 cannot rely on *behaviour*: perception, motor control, cognition and language are all on track to be imitated, and some already are. It has to rely on **scarcity and accountability**: unique bodies in space-time, cryptographically enforced per-human limits, and legal binding of actions to principals. Douceur's result is the meta-constraint. Without a trusted issuer, only an assumed parity in some scarce resource can bound Sybils, and under AI parity the only credible parity resource left is *physical bodies in space-time*, with long-lived social trust a weak second.

Ranking, most durable first:
1. Physical uniqueness and simultaneity.
2. Cryptographic credential limits (personhood credentials).
3. Accountability and delegation binding.
4. Speed of light and VDFs, as supporting primitives.
5. Population-level goal-correlation detection.
6. Time-weighted social graphs.
7. Economic pricing.
8. Perception tests.
9. Sensorimotor tests.
10. Cognitive tests.

### Cited Findings
Anchor evidence for the ranking, all cited in detail above:
- Sybil impossibility without an authority or resource parity — [Douceur 2002](https://www.microsoft.com/en-us/research/publication/the-sybil-attack/)
- Personhood credentials: offline issuance plus cryptography, motivated by AI indistinguishability and scalability — [Adler et al. 2024](https://arxiv.org/abs/2408.07892)
- Pseudonym parties as the only approach meeting equality, inclusivity, privacy and security in Ford's preliminary analysis — [Ford 2020](https://arxiv.org/abs/2011.02412)
- Renting, selling and coercion of IDs; Orb manufacturer risk; general-hardware biometrics "may only work for another 1-2 years" — [Buterin 2023](https://vitalik.eth.limo/general/2023/07/24/biometric.html)
- Conversation-level imitation already at 73% — [Jones & Bergen 2025](https://arxiv.org/html/2503.23674v1); behaviour prediction across 160 experiments — [Centaur](https://pubmed.ncbi.nlm.nih.gov/40604288/)
- Perception gap real but measured only against generic agents (99.6% vs about 16%) — [MVCAP](https://arxiv.org/html/2609.27461v1); motion CAPTCHAs historically broken by tracking — [Xu et al.](https://www.cs.unc.edu/~yix/VideoCaptcha)
- Generative trajectory bots and RL clickers — [DMTG](https://arxiv.org/abs/2410.18233); [Akrout et al.](https://arxiv.org/abs/1903.01003v1)
- Human farms make CAPTCHAs economic, not technical, barriers — [Motoyama et al.](https://css.csail.mit.edu/6.566/2018/readings/captcha-econ.pdf); AI cost per capability falling about 10× per year or more — [Epoch](https://epoch.ai/publications/the-plunging-price-of-thought)
- Population-level detection works where individual detection fails — [Liang et al.](https://arxiv.org/abs/2403.07183); [Artificial Hivemind](https://arxiv.org/abs/2510.22954); [fox8](https://arxiv.org/abs/2307.16336)
- Social-graph defenses break when fakes integrate — [Boshmaf 2011](https://people.ece.ubc.ca/matei/papers/acsac2011.pdf); [Íntegro](https://people.ece.ubc.ca/matei/papers/integro16.pdf)
- Device attestation proves a device, not a human — [Educated Guesswork](https://educatedguesswork.org/posts/private-access-tokens/); [Cloudflare PAT](https://blog.cloudflare.com/eliminating-captchas-on-iphones-and-macs-using-new-standard)
- Accountability infrastructure for agents — [IDs for AI Systems](https://arxiv.org/abs/2406.12137); [Authenticated Delegation](https://arxiv.org/abs/2501.09674)
- Time primitives — [VDF](https://eprint.iacr.org/2018/601); [distance bounding](https://lirias.kuleuven.be/retrieve/563749)

### Inferences
**Explicit premises for 2080 (the scenario, toggled one at a time in the table):**
- **P1:** AI behaviour in every digital channel (text, voice, video, mouse/touch dynamics, perception-test answers) is indistinguishable from human behaviour. *(The hackathon premise.)*
- **P2:** convincing humanoid robots are commercially available at some cost per body.
- **P3:** BCIs are common, so some human input bypasses the motor periphery and is co-produced with AI assistants.
- **P4:** quantum-safe cryptography is deployed, so signatures, zero-knowledge proofs and blind tokens remain sound.
- **P5:** hardware attestation is ubiquitous, with secure enclaves signing sensor, camera and input data.
- **P6:** physics is unchanged: the speed of light, and one body in one place at one time.

**Durability ranking.** The 2080 score is out of 5, assuming P1 and P4–P6 hold, with P2 and P3 effects shown separately.

| # | Asymmetry (root) | Verification mechanism | What it *actually* proves | Under P1 | Under P2 (robots) | Under P3 (BCIs) | Depends on | 2080 score | Main failure modes |
|---|---|---|---|---|---|---|---|---|---|
| 1 | One body, one place, one time (physics/biology) | In-person issuance; pseudonym parties; distance-bounded credential tap; special-hardware biometrics at issuance | "A distinct body was here at time t" | Survives | Degrades to a cost-per-robot cap; inspection becomes a physical Turing test | Unaffected | P4, P6, honest organisers or issuers | **5** (4 under P2) | Renting, coercion, vote-buying; organiser or issuer collusion; Orb-style hardware backdoors; exclusion of people who cannot attend |
| 2 | Humans cannot be forked (economics plus cryptography) | Personhood credentials / Privacy Pass-style unlinkable tokens with per-service limits; plus VDF epochs for per-human rate limits | "This account draws on one of N credentials issued to unique humans" | Survives | Survives if issuance resists robots (inherits row 1) | Credential may be used by an AI co-pilot | P4; row 1 for issuance | **4–5** | Credential rental and sale (Buterin); issuer compromise; coercion; linkability if badly designed |
| 3 | Legal accountability, persistent reputation; AI is forkable (social/legal) | Agent IDs; authenticated delegation (OAuth/OIDC extensions); signed agent traffic; liability rules | "An accountable principal authorised this action" | Survives (does not try to discriminate) | Robots act under principals | Delegation chains cover BCI-assisted acts | P4; law and jurisdiction | **5 as a reframing** | Creates no "human-only" spaces by itself; shell principals; cross-border enforcement gaps |
| 4 | Speed of light; sequential time (physics/cryptography) | Distance bounding; VDFs; latency floors | Proximity, elapsed time, simultaneity. **Never humanness.** | Survives | N/A | N/A | P6; P4 for some VDF groups | **5 for what it proves, 0 alone** | One-directional (cannot enforce "not faster than a human"); parallel AI copies each compute a VDF |
| 5 | Goal-induced correlation of fleets (statistics) | Population distribution and coordination detection (Liang-style MLE, Pacheco networks, homogeneity metrics) | "This cohort is unlikely to be independent humans" | Partially (arms race) | N/A | N/A | Platform-wide data | **3** | Diversification and dilution; Centaur-style calibration; false positives on genuine collective action |
| 6 | Social embeddedness over time (social) | Social-graph Sybil defenses, vouching, account aging, co-presence-weighted trust | "Account embedded in human trust graph for a long time" | Weakens (AI relationship-building) | Offline vouching costs bodies | N/A | Honest early graph | **2–3** | Infiltration (80% in 2011); well-connected users minting IDs; bootstrapping exclusion |
| 7 | Cost of action (economics) | Proof of work, fees, stakes, proof of human work | "Someone paid X" | Identity-agnostic; AI is cheaper than humans | N/A | N/A | Markets | **2 as rate limit, 1 as human test** | AI cost falls about 10× per year; human labour is rentable |
| 8 | Perceptual idiosyncrasies (biology) | Illusion, motion-defined, Gestalt, flicker CAPTCHAs | "Solver has human-like vision, or is a farm, or is a targeted computer-vision pipeline" | Fails | N/A | N/A | Attacker lacking frame access (or P5) | **1** | Frame accumulation and optical flow; future video models; human farms |
| 9 | Sensorimotor signatures (biology) | Mouse/touch dynamics; tremor; Fitts and minimum-jerk checks; visuomotor-adaptation challenges | "Input stream resembles human motor output" | Fails (client controlled) | Robots reproduce real physics | False rejects | P5 raises cost only | **1** | Diffusion, GAN and RL generators; replay; physical actuation; accessibility exclusion |
| 10 | Cognitive, cultural, linguistic (psychology) | Reverse Turing tests, bias, humour, Schelling and common-sense probes | "Responder resembles the human population" | Fails (already near or above parity in 2025) | N/A | N/A | None | **1** | 73% Turing pass; Centaur; sandbagging defeats "too smart" tests |

**Cross-cutting conclusions:**
- **TEMPORARY** (they disappear once AI imitates humans and the attacker controls the client): every Turing-style discrimination on behaviour. That covers perception gaps such as motion segmentation, cross-frame consistency, illusion susceptibility and fine-grained localization; motor-output statistics; cognitive and linguistic quirks (letter counting, noise injection, jailbreak susceptibility, "as an AI language model" self-revelations, hyper-accuracy, homogeneity); and Idena-style online synchronous ceremonies.
- **STRUCTURAL:**
  - Physics: the speed of light, one body in one place at one time.
  - Biology as *body count*: a human body cannot be duplicated, as opposed to behaviour.
  - Economics: the supply of humans is fixed and humans cannot be forked, while AI marginal cost tends toward zero.
  - Cryptography: unforgeable, unlinkable, rate-limited credentials, conditional on quantum-safe deployment.
  - Social and legal: accountability and liability attach to persistent principals.
- **Hardware attestation (P5)** is not a human signal. It turns "is this a human?" into "is this a genuine device?", moves attacks to device farms and robotic actuation, and centralises trust (Buterin; Educated Guesswork).
- **The honest bottom line for a client-controlling attacker:** any test whose evidence is produced by the client can be forged in principle. Evidence that resists forgery must come from (a) physical events the attacker cannot be at in multiple copies, (b) cryptographic secrets issued once per human, or (c) legal consequences that attach to a non-forkable principal.

**Implications for the hackathon app (inferences):**
1. A "Boundary Lab" that runs a battery of temporary tests (motion-defined text, illusion, visuomotor rotation with aftereffect, tapping asynchrony, Schelling question). Each test shows live whether a scripted bot or LLM agent passes, alongside the human score, and is labelled with its expected 2080 status.
2. A Sybil-economics simulator in which users toggle premises P1–P6 and watch cost per fake identity under each mechanism.
3. A prototype of a durable flow: one-time in-person or "ceremony" issuance, then an unlinkable per-service token with rate limits, plus a declared "AI lane" with signed agent identity.
4. A population "fleet detector" view showing homogeneity and coordination.

### Gaps
- Unretrieved because the search budget ran out: Bruce Schneier and Matt Green essays, the Cloudflare Web Bot Auth / signed-agents specification, and Google Web Environment Integrity's withdrawal history.
- No sources were found for 2080 robot costs, BCI adoption forecasts, or the quantum vulnerability of specific VDFs and credential schemes. All premise toggles are assumptions, not forecasts.
- No empirical literature was found on renting or selling personhood credentials at scale, or on the price elasticity of human relay labour under AI parity.
- No work was found that uses visuomotor adaptation, Gestalt, flicker fusion or attentional limits as deployed CAPTCHAs. These are open design space, useful for a demo but, per the analysis above, not durable.
