# Languages: plan and status

Goal: choosing a language in Settings changes the whole site, except
(a) messages people send you, names, bios and other user content, and
(b) text the law requires in English (the legal documents).

## The 20 languages

| Code | Language | Direction | Review risk |
|------|----------|-----------|-------------|
| en | English | ltr | source |
| zh | Mandarin Chinese (Simplified) | ltr | low |
| hi | Hindi | ltr | low |
| es | Spanish | ltr | low |
| ar | Modern Standard Arabic | **rtl** | low |
| fr | French | ltr | low |
| bn | Bengali | ltr | medium |
| pt | Portuguese | ltr | low |
| id | Indonesian | ltr | low |
| ur | Urdu | **rtl** | medium |
| ru | Russian | ltr | low |
| de | German | ltr | low |
| ja | Japanese | ltr | low |
| pcm | Nigerian Pidgin | ltr | **high** (no standard spelling) |
| arz | Egyptian Arabic | **rtl** | **high** (colloquial, written form varies) |
| mr | Marathi | ltr | medium |
| vi | Vietnamese | ltr | low |
| te | Telugu | ltr | medium |
| sw | Swahili | ltr | medium |
| ha | Hausa | ltr | **high** |

Machine-written translations need a native reader before anyone relies on
them. Pidgin, Hausa and Egyptian Arabic first.

## How it works

- `i18n/<code>.json` holds one language: `{ "English text": "translation" }`.
  Only the chosen language is downloaded.
- `js/ui/i18n.js` (loads last) translates text, `placeholder`, `title`,
  `aria-label` and `alt` anywhere on the page, and watches for new content, so
  toasts, error messages and lists are covered without editing each call site.
- A line with a changing part uses `{0}`, `{1}` in the key and the translation:
  `"Code sent to {0}": "Código enviado a {0}"`.
- Anything without a translation stays in English. Nothing breaks.
- Skipped on purpose: message bubbles, names, bios, anything marked
  `translate="no"` or `.notranslate`, and the bodies of the legal documents.
- Right-to-left languages set `dir="rtl"` on the page.
- Fonts come from each device's own script fonts (no extra downloads).

## Legal text

The Privacy Policy, Terms, Accessibility Statement, community rules and
security disclosure stay in English as the governing text. The policy
translations already in the page stay as courtesy copies. A lawyer should
decide whether any translation may be called binding.

## Phases

1. **Framework** and the language picker for all 20. Done when this file says so.
2. **Dialogs, Settings and sign-in** in all 20 languages.
3. **Right-to-left polish** for Arabic, Egyptian Arabic and Urdu.
4. **Toasts, errors and lists** (strings built in code).
5. **The rest of the site**, then native review of the high-risk languages.

`node scripts/i18n/extract.js` rebuilds `i18n/_source.json` (every English string
found). `node scripts/i18n/coverage.js` shows what each language is missing.

## Status

**Phase 1 (framework): done.** Runtime translator, language picker, RTL, fonts.

**Phase 2a (core strings): done for all 19 non-English languages.** Each catalogue
covers the 510 core strings (dialogs, settings, sign-in, landing page). Coverage of
everything found in the site today: about 43% of modal strings, 55% of page
strings, 60% of attributes, 3% of strings built in code. Anything untranslated shows
in English.

**Still to do:** phase 3 RTL checks on ur and arz screens beyond the dialogs;
phase 4 toasts, errors and lists built in code (912 strings); phase 5 the remaining
page strings. Native review is needed before launch, most of all for pcm, ha, arz
(high risk) and bn, ur, mr, te, sw (medium). Legal text stays English.
