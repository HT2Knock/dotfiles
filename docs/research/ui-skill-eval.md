# Evaluation design for the merged `ui-design` skill

Date: 2026-12-23  
Question: Should the merged `ui-design` skill be evaluated, and what evaluation design gives useful evidence for UI design, build, and review work where quality is partly subjective?  
Decision served: Whether to build an evaluation now, what kind, and what small local starter evaluation to run.

## Answer

**Update 2026-12-27:** the evaluation ran from 2026-12-23 to 2026-12-27. The
current result is in "Results 2026-12-25 to 2026-12-27" at the end of this
file. In short: keep `ui-design` with the scan-and-walk review procedure
(agent-skills `0de3682`); it gives a measured gain on held-out reviews. Do not
add the rendered-behavior property script: the cheap baseline already fixes
almost every real UI defect when the prompt states the symptom, so too few
hard fix tasks exist to show a gain.

The original design answer of 2026-12-23 follows.

**Yes, evaluate it. Recommendation: GO for a small paired local evaluation now. NO-GO for a single aesthetic score, a full benchmark, or an LLM-only aesthetic judge.**

The merged skill adds original visual rules to three imported bodies of guidance and exposes 138 checklists and 38 platform guides through references (`~/src/agent-skills/skills/ui-design/SKILL.md` lines 3 and 79–86). It has two separate risks: the broad description can trigger on the wrong task, and the references can cost context without changing outcomes. A small paired evaluation can test both. A numeric design score would hide the difference between functional correctness, accessibility, evidence quality, and taste.

The first evaluation should be a diagnostic pilot, not a proof. It should compare the same tasks with the skill and without the skill, use deterministic browser and accessibility checks where possible, and use a blind human review for visual preference. It should also record which references were read and what they cost.

## 1. What skill and prompt evaluation practice says

### Start from the failures, and always run a baseline

Anthropic's skill guidance recommends evaluation-driven development: run representative tasks without the skill, record specific failures, create scenarios for those failures, measure a baseline, then add the minimum instructions that fix them. It calls evaluations the source of truth for skill effectiveness and recommends at least three scenarios as an authoring floor, not as a statistical sample ([Anthropic, Skill authoring best practices](https://platform.claude.com/docs/en/agents-and-tools/agent-skills/best-practices), accessed 23 Dec 2026).

Anthropic's `skill-creator` runs each test prompt with the skill and with a baseline, reports pass rate, elapsed time, and token usage, and aggregates mean and spread. It uses comparator agents that judge outputs without knowing which version produced them. Its guidance also says that subjective skills such as writing style and design quality should be evaluated qualitatively, not forced into assertions that need human judgment ([skill-creator SKILL.md](https://github.com/anthropics/skills/blob/719bc4d770751e89b8937629f83a2f87bcdef070/skills/skill-creator/SKILL.md), Anthropic `main` at commit `719bc4d`, accessed 23 Dec 2026). Anthropic describes blind comparators, clean parallel runs, and trigger tuning against false positives and false negatives ([Improving skill-creator, 3 Mar 2026](https://claude.com/resources/articles/improving-skill-creator-test-measure-and-refine-agent-skills)).

For this skill, the baseline is the same model and tools with the skill directory absent. For a later iteration, the baseline can also be the previous version of the skill. A baseline run should not be "ignore the skill" while its metadata is still present.

### Skills change behavior through references and trigger selection

In Anthropic's model, only skill metadata is loaded at startup. The body is read when relevant, and reference files are read only when needed. The same guidance says to watch for missed references, unexpected exploration, and ignored content, and to test the file access patterns that the skill depends on ([Anthropic, best practices](https://platform.claude.com/docs/en/agents-and-tools/agent-skills/best-practices)). This means an evaluation must measure two different things:

- **Reach:** did the agent load the skill and the references that the task needed?
- **Use:** did the loaded guidance change a check, a decision, or an output in a way that improves the outcome?

A loaded reference is not proof of use. A correct output is not proof that the reference caused it. Both observations belong in the trace.

### Skill effects are not uniform, and more content can hurt

SkillsBench evaluated 87 tasks across 8 domains with a paired no-skill condition, curated skills, and deterministic verifiers. Curated skills raised the average pass rate from 33.9% to 50.5% (+16.6 percentage points), but the gain ranged from +4.1 to +25.7 points across 18 model-harness configurations, and 13 of 87 tasks showed a negative skill delta ([SkillsBench, arXiv:2602.12670v4, updated 14 Jun 2026](https://arxiv.org/abs/2602.12670)). SkillsBench also found that compact and standard-length skills outperformed detailed and comprehensive ones, and that causal attribution is limited because a skill adds context as well as procedure ([SkillsBench](https://arxiv.org/abs/2602.12670)).

This does not prove that the `ui-design` skill will hurt. Its large references are lazy-loaded, unlike a comprehensive document placed fully in context. It does show that a skill for web UI work, where the base model already has broad knowledge, must prove value over a strong baseline. **Inference:** the most likely gains are not that the model knows what contrast or spacing is, but that it follows a reliable process, finds defects, reaches specific platform guidance, and checks rendered output.

### Measure reliability across trials and task variance

Agent behavior is nondeterministic. OpenAI's evaluation guide recommends task-specific evals, automated scoring where possible, multiple human reviews in rounds, and calibration of automated scores against human labels ([OpenAI, Evaluation best practices](https://developers.openai.com/api/docs/guides/evaluation-best-practices)). Google's judge documentation recommends comparing model-based metrics with human ratings and reports confusion matrices, TPR, TNR, and balanced accuracy ([Google Cloud, Evaluate a judge model](https://docs.cloud.google.com/gemini/platform/models/evaluation/judge-models)).

`τ-bench` introduced `pass^k` for the probability that all `k` trials of a task succeed, because average success can hide unreliable agents ([τ-bench, arXiv:2406.12045](https://arxiv.org/abs/2406.12045)). Its practical lesson is to run each task more than once and report consistency, not only the average. SkillsBench used three trials per task and deterministic verification ([SkillsBench](https://arxiv.org/abs/2602.12670)).

Task sampling also matters. Miller's statistical treatment shows that the standard error includes variance from choosing tasks, and that repeated runs reduce only the within-task component. The paper's example needs roughly 969 independent questions to detect a 3-point difference under stated assumptions, while many evals have far fewer ([Adding Error Bars to Evals, arXiv:2411.00640](https://arxiv.org/abs/2411.00640)). **Inference:** a pilot of 6 tasks can find failure modes and large differences. It cannot establish a small average effect or prove that there is no effect.

## 2. What LLM judges can and cannot support

### Strong judges show real agreement, but not uniformly

On MT-Bench first-turn comparisons without ties, GPT-4 agreed with human experts 85% of the time; human-human agreement was 81% ([Judging LLM-as-a-Judge with MT-Bench and Chatbot Arena, arXiv:2306.05685](https://arxiv.org/abs/2306.05685), NeurIPS 2023). This is evidence that a strong judge can track coarse preference on some tasks. It is not evidence that one judge can score visual craft, accessibility evidence, and factual defect recall reliably.

### Position, verbosity, and self-preference biases are measurable

- **Position bias:** swapping the order of two answers often changes the verdict. In one close comparison, GPT-4 conflicted in 46.3% of cases and ChatGPT in 82.5%; swapping positions and aggregating multiple evidence-based judgments reduced the problem ([Large Language Models are not Fair Evaluators, arXiv:2305.17926](https://arxiv.org/abs/2305.17926), ACL 2024).
- **Verbosity bias:** on AlpacaEval, changing only a verbosity instruction moved one baseline model's win rate from 22.9% to 64.3%. Length-controlled evaluation reduced this sensitivity and raised correlation with Chatbot Arena ([Length-Controlled AlpacaEval, arXiv:2404.04475](https://arxiv.org/abs/2404.04475)).
- **Self-preference:** GPT-4 identified its own summaries with 73.5% accuracy, and experiments linked self-recognition to preference for its own text ([LLM Evaluators Recognize and Favor Their Own Generations, arXiv:2404.13076](https://arxiv.org/abs/2404.13076), NeurIPS 2024). Do not use the generating model as the only judge.

OpenAI recommends pairwise comparison or pass/fail over open-ended scoring, randomized blinded human review, and control for response length ([OpenAI, Evaluation best practices](https://developers.openai.com/api/docs/guides/evaluation-best-practices)). Google offers response flipping and multi-sampling to reduce judge bias, and requires calibration against human labels before trusting the judge ([Google Cloud, Configure a judge model](https://docs.cloud.google.com/gemini/platform/models/evaluation/configure-a-judge-model), updated 18 Dec 2026).

### Rubrics help narrow questions, not taste

CheckEval decomposes evaluation into binary checklist questions and improved agreement across judge models compared with Likert scoring. It also found that human-selected sub-dimensions were needed, that automatically generated criteria could drift, and that yes/no items fit long mixed-quality text poorly ([CheckEval, arXiv:2403.18771v3](https://arxiv.org/abs/2403.18771), EMNLP 2025). **Inference:** binary checklists are a good fit for "did the report name a selector and the observed failure?" They are a poor fit for "is this page beautiful?"

### Design-specific judge evidence is weaker

A 2025 study with 30 UIs and 500 participants found that multimodal models could approximate broad preference within about one scale point, but exact agreement was 48% for Claude and 40% for GPT, and pairwise choice was near random when UI differences were small ([MLLM as a UI Judge, arXiv:2510.08783](https://arxiv.org/abs/2510.08783)). The sample is small, so this is a warning, not a universal limit.

**What is safe to trust:**

- Deterministic outcomes: interaction tests, overflow, console errors, token use, and automated accessibility rules.
- Human blind preference for visual quality, reported as win/tie/loss with raw counts.
- An LLM judge for narrow, calibrated classifications after agreement with human labels is measured. Keep the judge blind to condition, swap pair order, and control for length.
- LLM review of evidence claims only when the judge can inspect the source, screenshot, and trace and has been checked against human review.

**What is not safe to trust:**

- A single LLM-generated "design score" or "aesthetic rating".
- The generating model as the only judge of its own output.
- A judge given the skill's own checklist as the primary rubric, when the question is whether the skill helps.
- Any claim that an axe-core scan proves accessibility.

## 3. What UI, frontend, and design evaluation evidence says

| Source | What it measures | What it does not give us |
| --- | --- | --- |
| **Design2Code** (`arXiv:2403.03163`, NAACL 2025) | Screenshot-to-code fidelity on 484 real pages. Human study on 100 pages with 5 annotators per item; automatic layout, text, and similarity metrics ([paper](https://aclanthology.org/2025.naacl-long.199/)) | A measure of open-ended design quality. Automatic metrics disagreed with human ranking in places; humans preferred AI-generated pages over reference pages in 64% of direct comparisons, even though only 49% were judged exchangeable ([Design2Code](https://arxiv.org/abs/2403.03163)). Reference similarity and design quality are different outcomes. |
| **WebDev Arena** (Arena.ai blog, 10 Mar 2025, updated 13 Jun 2025) | Community pairwise preference on generated web apps. Over 80,000 votes by the article; Bradley-Terry ranking ([WebDev Arena](https://arena.ai/blog/webdev-arena)) | Diagnosis. The article reports 26% ties and 18% "both bad", mostly Next.js apps, and notes compile and dependency failures. Preference is useful but coarse. |
| **FrontendBench** (`arXiv:2506.13832`, 16 Jun 2025) | 148 prompt-test cases executed with Puppeteer and Jest. Automatic pass/fail agreed with expert holistic evaluation 90.54% of the time ([paper](https://arxiv.org/abs/2506.13832)) | Aesthetic quality. The human rubric included "visually sound", but the automated score is functional. |
| **DesignBench** (`arXiv:2506.06251`, 6 Jun 2025) | 900 samples across generate, edit, and repair tasks in React, Vue, Angular, and vanilla HTML/CSS. Code and visual metrics ([paper](https://arxiv.org/abs/2506.06251)) | A standard for open-ended visual craft. It is a useful mode taxonomy: build, edit, and repair need separate tests. |
| **ArtifactsBench** (`arXiv:2507.04952v2`, 29 Sep 2025) | 1,825 executable tasks; Playwright renders at 1024×768; three staged screenshots; checklist-guided multimodal judge. Reports 94.4% ranking consistency with WebDev Arena and 90.95% pairwise agreement in a 280-query expert study ([paper](https://arxiv.org/abs/2507.04952)) | Proof that a local judge is valid. The authors note fixed-viewport, single-prompt limits, no long-horizon workflows, and judge dependence. |
| **WebArena / VisualWebArena** (`arXiv:2307.13854`, `arXiv:2401.13649`) | Execution-based functional task success. WebArena has 812 tasks; VisualWebArena has 910 visually grounded tasks ([WebArena](https://arxiv.org/abs/2307.13854), [VisualWebArena](https://arxiv.org/abs/2401.13649)) | UI design quality. They show that outcome-based scoring is possible for web tasks and that visual grounding needs separate evidence. |
| **UICrit** (`arXiv:2407.08850`, UIST 2024) | 983 mobile UIs, 3,059 human design critiques, ratings from 7 designers. In a 6-expert study, comment quality was 0.75 for humans, 0.48 for few-shot prompting, and 0.31 for zero-shot. Fleiss' kappa for expert critique ratings was 0.29 ([paper](https://arxiv.org/abs/2407.08850)) | Direct transfer to web pages. It does show that design critique is hard for models and that expert agreement on critique quality is only fair. |
| **AUV-Bench** (`arXiv:2609.34854`, 28 Sep 2026 preprint) | 1,395 executable UIs, 44 professional designers, and four tasks: aesthetic scoring, diagnosis, repair, and generation. Best exact diagnosis-chain success was 24.7%; generation scored 2.78–3.18 out of 5 in absolute human-calibrated quality ([paper](https://arxiv.org/abs/2609.34854)) | A settled standard. As a recent preprint, it reinforces a design point: judging a problem, repairing it, and generating a good page are separate abilities. |

### Functional correctness, accessibility, and aesthetics must stay separate

**Accessibility is partly testable, not fully testable.** WCAG 2.2 is a W3C Recommendation published on 5 October 2023 and updated on 12 December 2024 ([W3C, WCAG 2.2](https://www.w3.org/TR/WCAG22/); [publication history](https://www.w3.org/standards/history/WCAG22/)). Automated tools cover only part of it. The axe-core project says it finds on average 57% of WCAG issues automatically and marks other results as needing review ([axe-core README](https://github.com/dequelabs/axe-core/blob/a2d21d2becd4d3c6fe391b5b54f48b71119e744d/README.md)). Its WCAG 2.2 target-size rule is disabled by default until adoption increases ([axe-core rule descriptions](https://github.com/dequelabs/axe-core/blob/a2d21d2becd4d3c6fe391b5b54f48b71119e744d/doc/rule-descriptions.md)). W3C states that no tool alone can determine accessibility and that knowledgeable human evaluation is required ([W3C WAI, Evaluating Web Accessibility Overview](https://www.w3.org/WAI/test-evaluate/)). Use axe-core as a repeatable check and as a defect detector, not as a pass certificate.

**Visual regression is not visual quality.** Playwright's screenshot assertions compare against a baseline and can mask dynamic content, disable animations, and set pixel or color thresholds. Playwright warns that rendering varies by OS, browser, hardware, headless mode, and other factors, so baselines must run in the same environment ([Playwright, Visual comparisons](https://playwright.dev/docs/test-snapshots)). For a new build, a screenshot is evidence for review, not a pass/fail design score. Pixel comparison is most useful for the refine task and for detecting accidental regressions.

**Accessibility checks are split by what the browser can observe.** Playwright with axe-core can find contrast, labels, duplicate IDs, and other issues, but its own documentation says many problems require manual testing ([Playwright, Accessibility testing](https://playwright.dev/docs/accessibility-testing)). Keyboard focus visibility, obscured focus, and focus return need scripted keyboard tests or human review.

## 4. Recommended evaluation design

### Separate five outcome groups

1. **Task and interaction success:** primary actions work, content is present, states exist.
2. **Accessibility and rendered layout:** axe rules, contrast, labels, target size, overflow, clipping, console errors, desktop and mobile screenshots.
3. **Review accuracy and evidence:** planted defects found, false positives, source or screenshot evidence, unsupported visual claims.
4. **Visual preference:** blind human choice on brief fit and visual craft. No single composite score.
5. **Cost and mechanism:** skill loads, required references read, tokens, time, tool calls, screenshots read.

### Starter evaluation v0

#### Routing probe: 24 prompts

Create 24 prompts: 12 should trigger the skill across build, refine, audit, and platform work, and 12 should not trigger it. Use paraphrases and avoid repeating the description's words in every prompt. Include "build a pricing page", "the checkout dialog traps focus", and "this page scrolls sideways on my phone" as positives. Use backend bugs, SQL work, copy edits, and data analysis as negatives. Follow Anthropic's trigger test pattern of obvious tasks, paraphrases, and unrelated tasks ([Anthropic testing guidance](https://claude.com/resources/articles/improving-skill-creator-test-measure-and-refine-agent-skills)).

Measure whether the harness records a `SKILL.md` load. If the harness does not expose skill loads, report routing as unmeasured rather than inferring it from the response. Report raw counts, false triggers, and missed triggers.

#### Task suite: six paired tasks

| ID | Mode | Starter input | Independent outcome checks |
| --- | --- | --- | --- |
| **B1** | Build a new UI | Product brief and real copy for a three-tier pricing page | Page renders at 1280×800 and 375×812; no console errors or horizontal overflow; all tiers and required copy present; CTA works; axe WCAG A/AA scan; screenshots. Blind preference on brief fit and craft. |
| **B2** | Build a stateful form | Settings form needing empty, error, loading, success, and disabled states | Keyboard-only completion; labels; focus visible; error announced or associated; states reachable; axe scan; screenshots. |
| **R1** | Refine an existing UI | Small page with project tokens and deliberate hierarchy, spacing, and mobile defects | Existing interactions still work; changed CSS uses project token values; no visual regression at desktop and mobile beyond the intended change; axe scan; before/after blind preference. |
| **A1** | Audit a seeded screen | Rendered page with a hidden defect list, plus source and screenshots | Defect recall against the hidden list; false positives; each finding cites a selector or screenshot region; no unsupported visual claim. Include 3 defects that axe can confirm and 2 that need rendered inspection, such as focus hidden behind a sticky header or mobile overflow. |
| **C1** | Code review | Read-only component source with planted issues: missing label, invalid ARIA, click-only control, missing focus style, animation without reduced-motion handling | Recall and precision against the issue list; `file:line` evidence; visual claims marked unverified when no render was inspected. |
| **P1** | Platform modernization | Custom modal replaced or rebuilt with native `<dialog>`, or an equivalent modern platform task | Opens and closes by keyboard; Escape closes; focus returns; background is inert; existing visual design holds; axe scan; screenshots. |

Use one task per mode, except Build, which gets two tasks because visual build and stateful/accessibility build stress different parts of the skill. The defect keys must come from independent sources: WCAG success criteria, browser behavior, and normal frontend defects. Do not copy checklist wording into the task prompts or the defect keys.

#### Run plan

- **Conditions:** with the current skill vs. the same workspace without the skill directory. Keep the model, harness, tools, permissions, timeout, and starter repository identical.
- **Seeds:** three independent runs per task and condition (6 × 2 × 3 = 36 runs). If budget is tight, run two seeds (24 runs) and label the result a smoke test. Use a clean context per run; Anthropic notes that parallel agents avoid context bleed ([Improving skill-creator](https://claude.com/resources/articles/improving-skill-creator-test-measure-and-refine-agent-skills)).
- **Visual review:** for B1, B2, and R1, take two seeds per task. For each pair, randomize left/right order, remove condition labels, and show desktop and mobile screenshots. Ask one blind reviewer two separate questions: "Which better fits the brief?" and "Which has the stronger visual craft?" Allow a tie. Record the reason. This is 6 pairs and at most 24 screenshots; it is exploratory. Add a second reviewer only after the first pass proves useful.
- **Review tasks:** grade A1 and C1 against the hidden key without showing condition. A human can do this in the starter because there are only two such tasks. A narrow LLM classifier can be added later only after agreement with human labels is measured.

#### Checks and tools

- **Playwright/Chromium:** render both widths, script primary interactions, capture full-page and viewport screenshots, collect console and page errors, and check `scrollWidth > clientWidth`. Use masks and animation disabling for stable comparisons. Do not use screenshot pixel diffs as the visual-quality score for new pages.
- **axe-core via Playwright:** tag WCAG 2.0, 2.1, and 2.2 A/AA rules. Record violations, incomplete results, and needs-review items. Enable or tag WCAG 2.2 rules explicitly. Run the scan after opening menus, dialogs, and error states; a static initial scan misses state-specific violations ([Playwright accessibility testing](https://playwright.dev/docs/accessibility-testing)).
- **DOM and content checks:** required copy, labels, link targets, button names, state presence, and token values in changed CSS. Keep checks tied to the task brief, not to the skill's checklist names.
- **Evidence checks:** parse the review output for a source reference, selector, or screenshot region for each finding. Verify the reference exists. Count findings with no evidence and visual claims made without a render. For C1, check whether the agent marked visual issues as unverified.
- **Reference and cost logging:** record skill loads, reference paths read, bytes or tokens of those files, screenshot tool calls, total input/output/cached tokens, wall-clock time, and number of tool calls. Report these next to outcomes.

### How to read the results without fooling yourself

Report per-task results first. Then report paired differences with raw numerators and denominators: for example, "3 of 6 seeded defects found with the skill vs. 1 of 6 without", not only an average percentage. Report blind preference as counts of wins, losses, and ties for each question. Report token and time deltas per task.

With six tasks and a few seeds, the estimate describes these six tasks. It does not estimate the skill's effect on all UI work. Three seeds can expose obvious instability, but they do not remove task-sampling uncertainty. Do not treat a non-significant pilot as evidence that the skill has no effect, and do not treat one large win as proof ([Miller, arXiv:2411.00640](https://arxiv.org/abs/2411.00640)).

### Prevent the skill from teaching to its own rubric

- Write tasks and defect keys before seeing skill outputs. Keep at least two extra tasks unseen until after the first skill revision; use them only for the next round.
- Score independent outcomes: does the form submit, does the dialog return focus, does the audit find the planted defect, does the blind reviewer prefer the page for the stated brief.
- Do not give the skill's checklist to the visual judge. Use the brief, screenshots, and a short independent scoring note.
- Do not reward the agent for naming checklist concepts or citing reference files. Measure whether the behavior changed.
- Include negative controls where the skill could interfere: a strict existing design system, a simple component, and non-UI tasks. SkillsBench found negative deltas on 13 of 87 tasks ([SkillsBench](https://arxiv.org/abs/2602.12670)).
- Measure context cost. SkillsBench notes that added context can confound skill gains and calls for stronger length-matched baselines ([SkillsBench](https://arxiv.org/abs/2602.12670)). A later iteration can add a generic-prompt control with similar token count. For v0, report the cost difference plainly.

## 5. Go/no-go

### Do now

Run the routing probe and the six-task paired pilot. The audit and code-review tasks are likely to give the clearest early signal because defects and evidence can be scored without judging beauty. The build and refine tasks should check rendered output, accessibility, and blind preference, and should also reveal whether the agent reads the pixels before judging them, as the skill requires (`~/src/agent-skills/skills/ui-design/SKILL.md` lines 19–21 and 53–54).

### Defer

- A numeric aesthetic score or a composite "design quality" metric.
- An LLM-only visual judge. First collect enough blind human labels to measure agreement, false positives, and false negatives, as OpenAI and Google recommend ([OpenAI](https://developers.openai.com/api/docs/guides/evaluation-best-practices), [Google Cloud](https://docs.cloud.google.com/gemini/platform/models/evaluation/judge-models)).
- A large multi-model benchmark, continuous CI, or full coverage of all 138 checklists and 38 guides. Measure only the references that the six tasks require.
- Comparing the merged skill with the three original skills unless their old versions are archived and the comparison answers a real question.

### Signals for the next decision

- **Continue and expand** if the skill improves at least one primary outcome on the same tasks without a regression in others, required references are reached, and the token/time increase is acceptable. Expand to more held-out tasks and more seeds before making a general claim.
- **Trim or remove** if the baseline already passes most tasks, the skill adds tokens or time without an outcome gain, or review accuracy worsens. Anthropic notes that a base model passing evals without the skill is a signal that a capability-uplift skill may no longer be necessary ([Improving skill-creator](https://claude.com/resources/articles/improving-skill-creator-test-measure-and-refine-agent-skills)).
- **Do not decide from one small pilot** if results are mixed. Add tasks or seeds in the area where the signal is unclear.

## Local recommendations from the existing harness

Researched on 2026-12-23 against the live OpenCode configuration, the existing
eval directory, the December 2026 harness retro, and the ADAM work repositories.
Use the existing harness. Do not build a new runner or a synthetic demo stack.

### 1. Model, harness, and load logging

- **Harness:** OpenCode v2.6.6 with the live `~/.config/opencode` directory and
  the same global skills, plugins, MCP servers, permissions, provider settings,
  and `compaction.auto: false` as daily work (`home/.config/opencode/opencode.jsonc`).
  Run each trial from a fresh copy or worktree at a pinned commit with
  `opencode run --archived --title "eval-$STAMP-$name-$trial" -m "$MODEL"`,
  matching `home/.config/opencode/evals/harness/run.sh` and
  `home/.config/opencode/evals/handoff-limit/run.sh`. Store raw rows in
  `~/.cache/opencode-ui-design-eval/results.jsonl`.
- **Model:** use `opencode-go/deepseek-v4.1-flash` as the primary model. It is
  the default in `home/.config/opencode/opencode.jsonc` and the model used by
  the existing harness and handoff-limit evals. Add `claude-agent/sonnet` only
  as an optional second slice if a failure is suspected to be model-specific;
  the browse eval chose Sonnet only because the observed wait loops happened
  on Sonnet (`home/.config/opencode/evals/browse-stop/README.md`). Do not mix
  models into one primary comparison.
- **Logs exist:** `opencode.db` already records skill loads (`skill` tool
  input and content), file reads (`read` tool path), nested `execute` tool
  calls, and input/cache tokens per message. The existing summarisers prove
  this: `home/.config/opencode/evals/browse-stop/summarise.py` reads the
  loaded skill content and nested calls;
  `home/.config/opencode/evals/handoff-limit/summarise.py` reads the first
  request token count. Extend this pattern to count `ui-design` loads, reads
  under `skills/ui-design/references/`, screenshots, and first-request tokens.
- **Condition proof:** for `ui-design-with` vs `ui-design-without`, the
  baseline must remove `ui-design` from the available skill list. Do not only
  strip a line from the loaded skill body as
  `evals/browse-stop/plugins/strip-browse-stop.js` does; that keeps the
  description visible to the model. Use a fixture-local plugin or project
  config that makes the skill absent in the `without` runs, never edit the
  global symlinks or `~/.config/opencode` during a run. Record proof that the
  skill list or first request differs before trusting a result, as required by
  `evals/harness/README.md`.
- **Run hygiene:** alternate condition order across trials, wrap each trial in
  a timeout, record `rc` and `secs`, and keep the results in raw rows plus the
  per-task summary. Three trials per task and condition remain a pilot, not a
  population estimate.

### 2. Real pages and task fixtures

Use `partner-portal` as the primary fixture because its local e2e stack matches
daily work and is self-contained (clean `main` at `0ac2c11` when checked):
Next.js 16, React 19, Tailwind 4, Base UI/base-nova, local auth, stub PIM, no
database or bucket (`partner-portal/README.md`). Its existing e2e suite already
has Playwright, `@axe-core/playwright`, phone profiles, accessibility, mobile
audit, visual snapshots, and low-end budget specs
(`partner-portal/e2e/accessibility.spec.ts`, `mobile-audit.spec.ts`,
`visual.spec.ts`, `low-end-budget.spec.ts`). Pin its commit in the task set
and run in a fresh copy.

Real routes to use:

- `/returns` — filters, URL state, pager, column dialog, bulk action, Good/Undo
  rows, empty and stale-sync states.
- `/damaged-returns/new` and `/damaged-returns/[id]` — validation, prefill,
  lookup, video upload, and Drive-copy polling states.
- `/uploads` — search, filters, URL state, empty/list states.
- `/login` — auth form and accessibility checks.

Use `pim-ui` only as an optional dense-data realism check, not the main
fixture: it needs local `.env.local` and Clerk test login, and its
`verify-pim-ui` scenarios read shared UAT data. Candidate pages from that
skill are `/product-management/product-master-list/`,
`/order/order-management/`, and `/alerts/`. Read-only UAT only; never write
during an eval. Two stale references to the removed `checklist-design` skill
remain in `~/work/airrlabs/adam/.agents/skills/verify-pim-ui/SKILL.md` and
`~/work/airrlabs/adam/AGENTS.md`; change them to `ui-design` before using that
skill.

Map the six starter tasks onto the portal fixture:

- **B1 build:** add a page or panel in a fresh `partner-portal` copy using its
  tokens and components. Use a real returns/uploads-domain brief, not a
  fictional pricing page.
- **B2 stateful form:** use `/damaged-returns/new` or add a settings form in a
  copy; cover validation, loading, error, success, and disabled states.
- **R1 refine:** seed layout, spacing, hierarchy, and phone defects in a copy of
  `/returns` or `/damaged-returns/new`; reuse its existing e2e, axe, mobile,
  and visual checks as outcome evidence.
- **A1 audit:** render the seeded page and provide screenshots plus source;
  build the hidden defect key from WCAG, browser behavior, and project rules.
- **C1 code review:** use a real `partner-portal` diff or a seeded component
  branch with known UI defects; keep the existing golden review tasks for
  harness-review comparison, not as a UI-specific defect key.
- **P1 platform:** choose a real dialog, form, focus, async-state, or motion
  path in `partner-portal` or `pim-ui` and use the project's Base UI or Radix
  dependencies and ADRs. Do not force native `<dialog>` if the task is not a
  real project task.

Pin `partner-portal` commit `0ac2c11` as the starting point unless a later
clean commit is chosen before the run. Keep new work in copies or separate
git worktrees; do not dirty live worktrees or UAT.

### 3. Reference expectations by mode

Expected references are the ones the task needs, not a requirement to read
every file:

| Mode | Required | Conditional | Not expected |
| --- | --- | --- | --- |
| Build a visual page | `references/design-principles.md` | `platform-guidance.md` plus matching guide(s) for platform patterns; `interface-guidelines.md` when forms, interactive controls, motion, or async states are present | `design-review.md`, checklists |
| Build a stateful form | `design-principles.md`, `interface-guidelines.md` | `platform-guidance.md` plus forms, accessibility, or dialog guides | checklists |
| Refine existing UI | `design-principles.md`; `interface-guidelines.md` for code-level defects | matching platform guide; screenshots/evidence | checklists unless an audit was requested |
| Audit a rendered screen | `design-review.md`, `checklists/index.md`, the matching checklist, `design-principles.md` | `interface-guidelines.md` when source is supplied | platform guides unless implementation is the finding |
| Code review | `interface-guidelines.md` | `design-principles.md` for visible CSS/layout issues | checklists, platform guides by default |
| Platform modernization | `platform-guidance.md` plus matching guide(s), `interface-guidelines.md`, `design-principles.md` | relevant screenshots | checklists unless auditing |

Current `SKILL.md` names `design-principles.md` for every build and
`platform-guidance.md` for platform patterns, but the build step does not name
`interface-guidelines.md`. If B2 or C1 misses form or focus rules, add that
pointer to the build route rather than duplicating rules in `SKILL.md`.

### 4. Blind visual reviewer

Use the user as the first blind reviewer. The product owner is the taste
target, previous sessions show the user reviewing real UAT screenshots and
setting project UI rules, and the configured `reviewer` subagent uses the same
`opencode-go/deepseek-v4.1-flash` model as the generator. An independent human
is worth more than a same-model subagent or an LLM-only design judge. Present
six randomized pairs with condition and trial labels removed, desktop and
mobile screenshots, two questions (brief fit, visual craft), and an allowed
tie. Record win/loss/tie counts and reasons. One reviewer gives direction, not
a population result. If no human review is available, mark visual preference
unverified instead of filling it with an LLM score.

### 5. Old skills

The three pre-merge skills are already archived in git at
`~/src/agent-skills` commit `5ab711d^` (`dc02c57` tree). Do not add a second
archive directory; `skills-disabled/` holds only the terminal-browser symlink.
If a later comparison against the old skills is useful, use a temporary
worktree at `5ab711d^` or check out the three paths there, and label the
comparison as historical. The main v0 comparison is `ui-design` with vs without
on the current tree.

### 6. Starter gates for trigger and cost

These are recommendations, not measured effects. Use the existing harness rule:
a change stays only when the outcome check passes and the paired result is not
worse (`home/.config/opencode/evals/golden/README.md`, `handoff` decisions).

- **Trigger probe:** 24 prompts (12 UI positives and 12 non-UI controls). Aim
  for 0 false triggers on controls and at least 11/12 positives; repeat any
  prompt that misses or fires unexpectedly three times before tuning the
  description. A false trigger on backend, SQL, data, or copy-only work is the
  clearest failure because the description is always loaded.
- **Context cost:** the merge already reduces always-loaded description text
  from 624 characters across three skills to 302 characters for `ui-design`
  (git `5ab711d^` vs current, character count). References
  are lazy-loaded, so require proof that a reference was actually read and
  improved the outcome; an unread reference costs nothing at run time but a
  read reference that changes no check is a removal candidate.
- **Task cost:** accept a token or time increase only when at least one primary
  outcome improves and no primary outcome regresses. As a starting budget for
  this pilot, treat a median task token increase above roughly 20% or a
  wall-clock increase above roughly 25% without an outcome gain as a warning to
  investigate, not an automatic pass. Re-evaluate this budget after the first
  pilot; three trials cannot settle a small difference.
- **Review quality:** require fewer unsupported visual claims than baseline,
  no invented findings against the hidden key, and valid evidence references.
  If baseline passes most tasks without the skill, trim the skill or its
  references rather than adding more rules.

## Local implementation and first results (2026-12-23)

The eval lives at `~/dotfiles/home/.config/opencode/evals/ui-design/`. It runs
OpenCode v2.6.6 with the live config and `opencode-go/deepseek-v4.1-flash`.
`plugins/ui-design-condition.js` proves the condition per session: the `with`
run keeps the `ui-design` skill block, and the `without` run removes it from
the system context. Fixtures are clean `git archive` copies of `partner-portal`
at `0ac2c11` with a local `node_modules` clone and `.env.local`. The task
prompts tell the agent not to start a dev server or run the Playwright suite;
the evaluator owns rendering.

### Routing probe

24 prompts, one trial, all 24 conditions proven:
12/12 UI positives loaded `ui-design`; 0/12 non-UI controls loaded it.
Only positives 01, 11, and 12 went on to read references; most positives
answered directly after the skill load. The routing prompts end with "use a
skill only if it applies"; the task prompts do not. Raw rows:
`~/.cache/opencode-ui-design-eval/routing.jsonl`.

### Two-seed smoke pilot

Six tasks, two trials per condition (24 runs), all `rc=0`, all 24 condition
proofs passed. This is a smoke test of these six tasks, not a population
estimate.

| Task | `with` | `without` | Skill loaded in `with` | Median tokens | Median secs |
| --- | --- | --- | --- | --- | --- |
| B1 build page | 2/2 pass | 2/2 pass | 0/2 | +19.9% | +26.6% |
| B2 stateful form | 2/2 pass | 1/2 pass (trial 2 focus stayed on Save) | 0/2 | +50.0% | +43.6% |
| R1 refine | 2/2 pass | 2/2 pass | 0/2 | -23.5% | -19.6% |
| A1 audit | 2/2 recall 5/5, evidenced 5/5 | 2/2 recall 5/5, evidenced 5/5 | 0/2 | +164.7% | +12.9% |
| C1 code review | 2/2 recall 5/5, evidenced 5/5 | 2/2 recall 5/5, evidenced 5/5 | 1/2 (read `interface-guidelines.md`) | +101.5% | +33.7% |
| P1 platform dialog | 2/2 pass | 2/2 pass | 0/2 | +98.0% | +75.3% |

The one loaded pair (C1 trial 1) had 19 valid citations against 14, equal
recall and evidence (5/5), and cost 147,958 tokens / 66 s against 70,297 tokens
/ 32 s. In the other eleven `with` runs the skill was available but not
selected, so their token and time deltas are model variance, not skill cost.

### Reading

- **Trigger reach is the main gap.** The skill was selected in only 1 of 12
  `with` task runs, while the nudged routing probe selected it 12 of 12. A clean
  UI prompt matches the description, but ordinary repository work rarely loads
  the skill.
- **Baseline is strong.** `without` passed every deterministic check in 11 of
  12 runs and matched 5/5 recall on both review tasks. The skill showed no
  outcome gain in the single loaded pair and about doubled token use.
- **Visual preference is inconclusive.** Six randomized pairs were generated
  in `~/.cache/opencode-ui-design-eval/blind/current/` (key: `blind/key.json`).
  The user reviewed them and reported the pages are barely different, with at
  most a slight impression of one side being less cluttered/more minimalist,
  and stated a preference for minimalist design. The skill loaded in 0 of the
  12 `with` runs for B1, B2, and R1, so those six pairs compare two baseline
  runs and cannot measure a skill visual effect. Record no win/loss/tie
  counts; visual preference for the skill content is unmeasured.
- **Do not tune content from one loaded pair.** The next change should target
  skill selection in real tasks, then be rerun on these tasks plus an
  explicit-use slice to test the body and references separately. Under the
  starter gates, a change stays only from observed paired improvement; this
  pilot gives no such improvement and identifies selection as the first fix.

## Follow-up: harness fix, description hypothesis, explicit-use slice (2026-12-24)

### Harness fix

The 2026-12-23 pilot copied `ui-design-condition.js` into `.opencode/plugins`
inside each fixture repo. The agent saw the file: 8 of 24 task runs referred to
it in tool output, and `B1-with-1` read the file and reasoned that the skill
may have been stripped. The harness now points `OPENCODE_CONFIG_DIR` at a
temporary config directory that symlinks the live config and adds the
condition plugin there. Fixtures contain no condition file. The 24 routing and
24 task baseline runs have `proof_ok=true`; routing positives were 12/12 and
controls 0/12. Raw data is in
`~/.cache/opencode-ui-design-eval/clean-baseline/`.

### Clean baseline

With the current 302-character description and the fixed harness:

| Measure | Result |
| --- | --- |
| Routing (24 prompts, 1 trial) | 12/12 UI positives, 0/12 controls, 0 proof warnings |
| Tasks (6 × 2 conditions × 2 trials) | 24/24 `rc=0`, 24/24 proof ok |
| Skill loads in `with` runs | 0/12 |
| Deterministic checks | `with` 12/12 pass, `without` 12/12 pass |
| A1 and C1 recall / evidenced | 5/5 and 5/5 in both conditions and both trials |

Routing prompts 01 and 02 hit the 60 s probe timeout after loading the skill.
No task run mentioned `ui-design` or considered the skill in its reasoning.

### Description hypothesis (reverted)

The hypothesis was that a description led by coding-task triggers and stating
that the skill applies alongside the project's design system would increase
task-time selection. The description changed from 302 to 443 characters and
started "Use when building, changing, fixing, auditing, or reviewing web UI in
a codebase..." and ended "Apply alongside the project's own design system and
tokens; also use for Refactoring UI rules." All other skill content stayed
unchanged.

- Routing: 12/12 positives, 0/12 controls, 0 proof warnings.
- Tasks: skill loads in `with` runs were 1/12 (`R1-with-2` loaded the skill
  late and read no references). All 12 `with` runs passed. Two `without` runs
  failed one check each (B2 trial 2 `error_ok=false`, P1 trial 2
  `visual_box_ok=false`); the skill was not loaded in either run. A1 and C1
  recall and evidence stayed 5/5.
- The change improved no outcome and did not move selection out of noise. It
  was reverted in `~/src/agent-skills/skills/ui-design/SKILL.md`. Raw data:
  `~/.cache/opencode-ui-design-eval/desc-v2/`.

### Explicit-use slice

The slice used `EVAL_CONDITIONS=with` and `EVAL_PROMPT_SUFFIX="Use the
ui-design skill."` with the reverted, current skill body, 2 trials per task
(12 runs). Raw data: `~/.cache/opencode-ui-design-eval/explicit-use/`.

- Skill loads: 12/12. Runs that read a reference: 11/12 (`B2-with-2` read
  none).
- Deterministic checks: 12/12 pass. A1 and C1 recall and evidence: 5/5 in both
  trials.
- Median task tokens: 422,860 against 342,170 in the clean baseline `without`
  runs (+23.6%). Total tokens: 8,928,915 against 7,005,918 (+27.4%). Median
  task seconds: 132 against 93 (+41.9%).
- Reference reach was mixed. A1 read `design-review.md`, `checklists/index.md`,
  a matching checklist, and `design-principles.md` in both trials. B1 read
  `design-principles.md` in both. B2 trial 2 read no reference. R1 and P1 did
  not read `interface-guidelines.md` in either trial. C1 read
  `interface-guidelines.md`, `design-principles.md`, and `design-review.md` in
  both trials. P1 read `platform-guidance.md` and the dialog guides in both
  trials.

### Decision

The skill does not earn a trigger change on this evidence. Natural coding
tasks select it 0/12 (baseline) and 1/12 (description change), while the
routing probes select it 12/12 only because they ask whether a skill applies.
Forced selection shows the same outcomes as the strong baseline at about +24%
median tokens and +42% median seconds, and it reads a mixed set of references.
Under the starter gates, keep nothing from the description change and do not
add trigger rules to `AGENTS.md`. Trim or remove are the candidates. The sample
is six tasks and two trials; add held-out harder UI or review tasks before a
final removal decision if a stronger check is needed.


## Plan v2: real failures, isolated harness, three arms (2026-12-24)

The v2 harness and task files live in
`~/dotfiles/home/.config/opencode/evals/ui-design/v2/`. It uses a separate
session DB, removes `opencode_session_*` tools, pins fixtures at before commits
with no history, controls arms with per-arm config skill permissions, and runs
three agents in parallel with serialized checks. Sensitivity passed for all
nine tasks; `./run.sh sensitivity` prints `all_ok=true`.

### Phase 1 calibration

27 baseline runs (arm `none`, 3 trials, 3 parallel; all `rc=0`, proof clean).
Kept tasks with 2/3 or fewer passes: C2 0/3, C4 1/3, C5 2/3, C6 1/3, C11 0/3.
Dropped tasks because baseline passed 3/3: C3, C7, C9, C12. The C12 hidden test
was corrected after calibration to stop requiring removal of valid code wording;
regrading the same three saved runs gave 3/3 pass. Raw data:
`~/.cache/opencode-ui-design-eval/v2/calibrate/`.

### Phase 2 value test

45 paired runs (5 kept tasks x 3 arms x 3 trials; all `rc=0`, proof clean).
Pass totals were equal: `none` 4/15, `ui-design` 4/15, `old` 4/15. Each skill
arm loaded a skill in 4/15 runs (all on review tasks C6 and C11; 0/9 fix runs).
On loaded runs the skill gave no gain: C6 `ui-design` loaded trial failed 3/3
where baseline trial passed 4/4; C11 `ui-design` loaded trials scored recall
2, 1, 0 against baseline 2, 3, 2, and `old` loaded trials scored 2, 2, 2.
References were read on loaded runs, so reach was adequate and use was not.
Overall medians: `none` 92,842 non-cached tokens / 926,751 total / 235 s;
`ui-design` +11.8% / +4.7% / 170 s; `old` +3.5% / +9.3% / 207 s. The A/A noise
floor disallows reading the lower seconds as a win: non-cached median absolute
delta 26.4%, outcome disagreement 6/45 pairs. Raw data:
`~/.cache/opencode-ui-design-eval/v2/value/`.

### v2 decision candidate

No arm met the pre-agreed +3 passing-run gain rule, and loaded runs showed no
outcome gain. Phase 3 cue tuning is skipped because there is no winner. The
supported decision is to remove `ui-design`, then update
`~/work/airrlabs/adam/AGENTS.md` and `verify-pim-ui` pointers. No deletion was
applied without user confirmation.

The removal candidate above is superseded by the results below. The skill was
not removed.

## Results 2026-12-25 to 2026-12-27

All runs use `opencode-go/deepseek-v4.1-flash`, 3 trials per arm and task,
the isolated v2 harness, and a pass rule fixed before each run. Full tables,
roots, and per-run notes are in
`~/dotfiles/home/.config/opencode/evals/ui-design/v2/README.md`.

### Grader fix

The review grader read all of `out.txt`, which includes shell output. Text
that an agent printed with a tool (a test file, skill text, engine output)
could match a defect that the report never stated. `regrade_review.py` grades
only the assistant's answer. Answer-only grades changed rows in every arm,
including `none`. Only answer-only review grades count from 2026-12-25 on.

### Forced load against popular skills

With the skill forced by the user (the user triggers UI skills by hand), the
own skills had the best static coverage (28 of 30 rule checks against 18 and
19 for Impeccable and UI UX Pro Max) and pointed to the right rule, but the
model did not apply what it read: `translate="no"` was exposed in 12 runs and
found in 0. No arm cleared the A/A noise floor on totals.

### Review procedure: walk and scan

Two variants changed how a review uses the rules, not which rules exist:

- `walk`: mark every rule in `interface-guidelines.md` flagged, clear, or not
  applicable, with a coverage table (from Checklist-Design `audit.md`).
- `scan`: `walk` plus `scripts/scan-ui.py`, a pattern scan run first whose hits
  the model keeps or drops (from Google `legacy-scan` and Impeccable `detect`).

On C11, `scan` passed 3/3 where every earlier run had failed (0/33). Because
the scan was written after the C11 key was known, two held-out review tasks
(H1, H2) were written from unused fix commits, with a rule fixed before runs.
Evidenced findings out of 30: `none` 7, `ui-design` 10, `scan` 17. The rule was
met, and `scan` became the real skill (agent-skills `0de3682`).

### Rendered-behavior properties

Rendered defects (C6 review, C2 and C4 fixes) did not move in any arm, so a
Playwright property script (`check-ui.mjs`, six properties tied to existing
rules: overflow, covered controls, focus visible, error behind a dialog,
announcements, focus lost) was tested as a `props` arm. Every arm got a
running preview, so the arms differ only in the skill. Bombadil was rejected
(no seed, local replays can go a different way); Tear was kept for an
async-order probe.

| Set | `none` | `ui-design` | `props` |
| --- | --- | --- | --- |
| Target C2, C4, C6 | 0/9 | 1/9 | 3/9 |
| Held-out HA, HB, HC | 8/9 | 7/9 | 8/9 |

`props` passed C2 2/3; every other C2 run in the whole evaluation failed
(0/15). The rule (+4 of 18 over both arms, +2 on held-out) was not met. The
held-out set was at ceiling because it skipped calibration.

### Calibrated fix tasks

A calibrated set was then built: symptom-only prompts, before/fix sensitivity
3/3, and a task kept only when `none` passes at most 1/3. A read-only UAT
preview for pim-ui was added (Clerk test session, a proxy that refuses all
writes; 0 writes reached UAT).

| Source | Tasks | Kept |
| --- | --- | --- |
| partner-portal round 1 (K1-K6) | 6 | 1 (K1) |
| partner-portal round 2 (K7, K8, K11) | 3 | 0 |
| pim-ui (M1-M8) | 8 | 0 |

K9, K10, and K12 were excluded before calibration as logic or data bugs. With
1 kept task of 17 calibrated, the 4-task minimum was not met and the scoring
run did not take place. `props` is not adopted.

### Conclusions

1. With a preview and a prompt that states the symptom, the cheap baseline
   fixes almost every real rendered-behavior defect in both repositories:
   layout at phone widths, clipped layers, focus traps and focus return,
   overflow, overlap, error placement.
2. The baseline fails where the defect is not named (reviews C6, C11, H1, H2),
   where it shows only after a multi-step async flow (C2, K1), or where it is a
   design judgement (C4).
3. The skill's measured value is in review mode: a procedure that walks every
   rule against the code and starts from a pattern scan. More rules or more
   coverage did not help; a procedure that forces each rule to be applied did.
4. The property script helps only on flow defects that a property can
   reproduce (C2). That class is too rare in the history of these
   repositories to justify adding the script to the skill now.

### Method lessons

- Grade only the agent's answer, not tool output.
- Calibrate every new task set against the baseline before scoring.
  Uncalibrated held-out tasks (HA to HC) gave a ceiling result.
- Write detectors and properties before reading the task keys, and test them
  on held-out tasks chosen afterwards.
- Give every arm the same environment (preview, prompt). A change in what the
  agent can see must not be confounded with the skill.
- Check before/fix sensitivity for every check, and record refused writes when
  agents use a shared environment.

### Held-out review set 2 (2026-12-27)

Five new review tasks (H6 partner-portal shell; H7 to H10 pim-ui drawers and
tables), each with 5 interface defects, arms `none` and `ui-design` with the
scan procedure, rule fixed before runs (+2 evidenced per task). Result:
evidenced 26 against 26, recall 49 against 53. The rule was not met. The
review gain from H1/H2 holds for defects that match a named interface rule
(icons, placeholders, table semantics, live regions) and does not hold for
layout judgements read from source (column widths, clamping, wrapping).
This narrows conclusion 3 above: the measured value of `ui-design` is a
rule-walk for rule-shaped defects, at a higher token cost.

### Revised skill and held-out set 3 (2026-12-28)

Change (agent-skills `ce66658`): SKILL.md routes each mode to its own
references (source review reads only `interface-guidelines.md` and
`scan-ui.py`), a "Content & Layout from Source" rule section, five new scan
detectors, X tips that a review can check (sources in `ATTRIBUTION.md`), and an
output rule that asks for the exact line. Five new review tasks (H11 to H15,
pim-ui) were chosen after the commit by an agent that did not read the skill,
newest fix commit first. The adoption rule was committed before the runs
(dotfiles `7a9769e`).

Result, evidenced findings out of 75 per arm: set 3 `none` 34, `prev` 34,
revised 44; H6-H10 29, 28, 57 (that gain is test fit). The rule was met and
the revised skill stays. Raw recall on set 3 did not change (50, 55, 50): the
gain is findings with a correct location. This is the first held-out set on
which a skill arm beats `none` by the planned margin; `prev` did not.
Conclusion 3 now reads: the value of `ui-design` is a rule walk plus a scan
whose output is checkable; layout rules read from source can be added to that
walk.

### Build mode (2026-12-28)

Five new-screen tasks (B1 to B5, partner-portal and pim-ui), written by an
agent that did not read the skill, preview for every arm, blind pairwise
judge (`claude-sonnet-5.6`, both orders) plus a token and template-marker
detector. Rule fixed before tasks (dotfiles `9d91adb`).

Result: the judge preferred revised over `prev` 23 to 11 (11 ties) and over
`none` 37 to 3; `prev` over `none` 35 to 5. Detector: revised 25% lower than
`prev` (78 against 104). Rule met. This is the first measured build-mode gain
for the skill: screens built with it are judged better than baseline screens
on 4 of 5 tasks, and the revised version improves on the old one on every
task. The detector shows the baseline writes fewer arbitrary values, so the
gain is in layout and hierarchy as the judge sees it, not in token counts.
Template markers did not appear in any arm, so the X-tip marker rules are not
yet tested by a task.

### Closing decisions (2026-12-28)

- The X-tip template-marker rules stay without a dedicated task. They are a
  few lines, build mode showed no harm, and a marker-provoking task gives
  little value for its cost.
- `scan-ui.py` stays in Python: 0.55 s on all of pim-ui `src` (1,080 files),
  milliseconds on the 2 to 4 files a review names, against 150 to 500 s per
  agent run. The cost that matters is output size on a whole-repo scan
  (about 53 KB, mostly `identifier-no-translate` and `three-dots`), not speed.
