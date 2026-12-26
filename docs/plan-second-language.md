# Second languages: Hindi first (owner, 2026-12-26)

The owner asked for Hindi, with best practice for a second language worked out the way it was for humanities.

## What the research says, and what we do

| Finding | Source | On owlrnd |
|---|---|---|
| Fitting answers that differ from the scheme earn the marks | CBSE Class 10 Hindi B marking scheme 2024–25, general instructions | Any correct word, form or idea counts |
| The same kind of error is not penalised again | Same | A repeated slip counts once |
| Writing is marked mostly on content; language is 1 mark of 5 in a paragraph or letter | Same, section घ | Checkpoints: content points never lose marks for language |
| Grammar items are worth 1 mark each, and some ask why a form is right | Same, section ख | Grammar questions need the form itself right; "explain" questions ask why |
| Papers mix unseen passages, grammar, textbook and writing | CBSE Hindi B scheme; ICSE has composition 15, letter 7, comprehension 10, grammar 8 (from publishers' pages, not CISCE itself) | Lesson meaning, words and each grammar point are separate topics |
| Agreement (gender, number, case) is a main difficulty for non-native speakers, more so when their first language has no grammatical gender | HiLearners, IJCNLP-AACL 2025 findings | Wrong options and flashcards aim at gender, ने and case markers |
| Bindu/chandrabindu and short/long vowels are common spelling slips | ProZ article for translators (practical guidance, not research) | Matra and bindu near-misses as wrong options |
| Correcting written errors helps accuracy. Focused correction was not significantly better than correcting everything | Kang and Han 2015 (21 studies), read through reviews of it | We show one slip, or two on a long answer. This is teaching advice to keep it readable, not a proven gain |

Not found: a CISCE examiners' report on Hindi, and an official Class 8 split of marks (schools set their own).

## Found and fixed on the way

- The rule that marks identical answers without the AI dropped vowel signs, so की, का and कि were the same. A wrong matra could be marked right. Fixed for every track.
- The check that a question doesn't give its answer away only read a–z, so it never worked in Hindi.
- Devanagari relied on the computer having a font. The site now brings its own (Noto), fetched only by pages that show it.
- The browser's spell check could underline a wrong spelling in an answer. It is off on language papers.

## Hindi typing (owner, 2026-12-26)

On by default for typed answers on Hindi papers. It runs in the browser: `src/domain/hindiTyping.ts` matches what was typed, by sound, against 23,000 common words in `public/hindi/words-1.txt` (wordfreq, CC BY-SA 4.0). Google's typing service was not used, because children's answers would leave the site.

Measured 2026-12-26 on words typed by people (Dakshina, through AI4Bharat's Aksharantar test set), for words among the 5,000 most common: the right word goes in 85% of the time and is among those offered 94% of the time. In a made-up casual typing of 814 common words that end in a gender or number vowel, that vowel stayed right in 99.5%. Names and rare words are written as they sound and are often wrong; the learner can pick another or type again.

What it gives away: a common word comes out with its right matras. So spelling and sandhi questions go letter by letter instead.

## Left out

- An on-screen Hindi keyboard: Hindi typing (below) covers it.
- Listening and speaking.
- Hindi in the mobile app's preloaded question bank.
- Languages other than Hindi use the same instructions but have not been checked live. Urdu is not listed: it is written right to left, which the paper doesn't support.
