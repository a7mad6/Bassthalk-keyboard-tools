# Bassthalk Keyboard Tools

<img width="383" height="481" alt="image" src="https://github.com/user-attachments/assets/e3d4d125-37bf-46a6-a2ca-b4fe8a49b42d" />


Answer Bassthalk exam/homework questions **from the keyboard** — no mouse, no scrolling up to التالي to move between questions.

Main benefit is faster submission of homework and more time to focus in exams on answering rather than "Did I choose the right option?"
and obviously a replacement if your mouse is broken. I use it while on 200% zoom to see the questions clearly.

Instead of clicking an choice and then scrolling to the Next button for every question, you type a letter (`A`–`D`, `1`–`4`, or the Arabic options depending on the layout) and the script:

1. Picks that option for you.
2. Advances to the next question. (can be on/off)

Your hands stay on the keyboard.

## Install

Requires script manager I suggest [Violentmonkey](https://violentmonkey.github.io/).

**[Install Bassthalk Keyboard Tools](https://raw.githubusercontent.com/a7mad6/Bassthalk-keyboard-tools/main/bassthalk-keyboard-tools.user.js)**

Or: open the script file → click **Raw** → Violentmonkey shows the install screen.

## Keyboard shortcuts

| Key | Action |
|---|---|
| `A` `B` `C` `D` (or the selected layout) | Choose that option and advance |
| `1`–`4` | Choose A–D and advance (works in every layout) |
| `Space` | Next question (without answering) |
| `Backspace` | Previous question |
| `Alt+K` | Toggle keyboard mode on/off |
| `Alt+L` | Cycle the key layout (A S D F / J K L ; / numbers only) |
| `Alt+S` | Toggle auto-skip (advance after answering) |
| `Alt+Q` or `Alt+F` | Flag / unflag the current question | (تعلم على السؤال عشان ترجعله)
| `Alt+H` | Show/hide the built-in tutorial (also the `?` button in the panel) |
| `Alt+A` | Show/hide the helper panel |

## What's in the panel

- **Keyboard: ON/OFF** — turns answering by keyboard on/off
- **Keys: <layout>** — cycles the key layout.
- **Answers box + Fill sequence** — paste a string like `ABCD-AC` and the script fills the questions in order (`-` skips a question).
  
مفيد في تسليم الواجب لو معاك ك string حروف او أرقام، يسلم علطول
- **Compare all** — checks the answers on the page's question grid against your answer string.
- **Flag / note** — mark a question with an amber ⚑ badge on the grid and an optional note; flagged questions are skipped by "Compare all".
- **Auto-skip switch** (next to STOP) — when on (default), picking an answer advances to the next question; when off, you stay on the question.
- **STOP** — cancel any running fill/compare.
- **`?` button** — opens the built-in tutorial listing every shortcut and every panel control.

## Notes

- Made with AI
- Keyboard mode is **off** by default. Turn it on with `Alt+K` or the panel button.
- The script is scoped to `bassthalk.com` and works on both the homework question pages and the exam pages.
- Wrong-answer popups are respected: on تدريب تفاعلي that show `صواب` / `خطأ`, a wrong answer cancels the auto-advance and leaves you on the question.
- If a fill or compare is running, the letter keys are ignored until it finishes or you hit STOP.
- The shortcut toggles use `Alt` because they don't collide with the browser or the site's own shortcuts.

## contact
Discord: ahmaster1

## License

[![License: MITNC-1.1](https://img.shields.io/badge/License-MITNC--1.1-red.svg)](https://github.com/the-shop/mitnc/blob/v1.1/LICENSE)
