# Release Radar

One file per weekday, named for the day it runs. `node scripts/publish-radar.mjs <file>` checks a new file, and adding `--publish` puts it on the website. Neither sends an email.

The morning email links to the day's page when at least one frontier company has a release (`scripts/radar.mjs`).

## What a day covers
- Tuesday to Friday: releases dated the day before. Monday: Friday, Saturday and Sunday.
- A release found late goes in the next file with its real date, if it is no more than seven days old. Never repeat one that already ran.
- Friday's page gathers the week by itself. Friday's file may also hold `popular` (one recent release getting a lot of attention, with a plain fact that shows it) and `ahead` (dated version retirements).

## What to check every time
1. Anthropic (Claude), OpenAI (ChatGPT, Codex), Google (Gemini, Gemini Notebook, Antigravity), xAI (Grok, Grok Bot, Grok Build), Meta (Muse).
2. Perplexity, Microsoft Copilot, Mistral, DeepSeek, Qwen, Kimi.
3. Hermes Agent, ElevenLabs, Fish Audio, Higgsfield, OpenRouter, Obsidian, Firecrawl, Exa, Parallel, Vercel: main features only.
4. Two or more independent release roundups for the same dates, to catch anything missed and any tool not listed here.

## Rules
- Releases only. No opinion, rankings, rumors, promotions, funding or research papers. Something announced but not available to anyone is not a release.
- Read each company's own announcement and link to it. Use a news site only when there is no official page that opens.
- Saved copies of changelogs can be weeks old. If a page's newest entry or retrieval date is older than the days being covered, treat it as not checked and search for that company instead.
- Take the date from the announcement. If sources disagree, use the company's own.
- Give `what` and `who` to releases most readers could use or will hear about. The rest get a title and a link. Leave out bug fixes and small settings.
- Mark `top` on a company's main release of the week.
- Plain words, no jargon, no personal details about anyone.
- If nothing was found, publish an empty list. If a company could not be checked, say so in the run's report.
