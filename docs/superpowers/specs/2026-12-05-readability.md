# Readability and overused words

Issue 60. Two reading aids for a chapter and the free writing page, ported from the web app. Neither changes the text.

## Side of the page
"Readability", "Overused words" and "Snapshots" share the space beside the page; one is open at a time. Focus mode clears it, highlighting included. The last reading aid and the overuse limit are remembered. Opening Snapshots is not remembered and forgets the reading aid. The whole-book view has neither.

## Readability
Measures follow the chapter's writing direction and refresh half a second after typing stops. Under five words there are none.

- Words are the ones the word count counts. Sentences end at `. ! ? ؟ …`; a piece without a word is not a sentence. Paragraphs are non-empty lines.
- Letters are letters only: no vowel marks, no elongation. The web app counted both.
- Vocabulary richness compares words by their letters, lower-cased, ignoring one-letter words.
- Left to right: Flesch reading ease (0 to 100), Flesch-Kincaid grade, words ending in "ly" per 1,000. Syllables follow the web app's rule.
- Right to left: LIX, share of words of seven or more letters, vowel marks (U+064B to U+065F) per 100 words.
- A minute is 238 words.

## Overused words
A word is a run of letters and digits with inner apostrophes; a closing "'s" counts with its word. Words of three or more letters are compared as search compares them (case, accents, vowel marks, elongation and hamza seats ignored). The web app's English and Arabic common words are left out. A word is overused when used more than the limit (5, from 1 to 99).

Because common words are folded too, a name spelt like one after folding is left out as well: علي reads as على.

## English reference sample

> The cat sat quietly on the mat. Was it asleep?
>
> Suddenly the dog barked loudly at every single person who walked slowly past the old wooden gate of our little green garden today… Nobody moved.

- Words by sentence: 7, 3, 23, 2, so 35 words and 4 sentences. The empty line is not a paragraph: 2.
- Words per sentence 35 / 4 = 8.75, shown 8.8. Longest 23. Over 20 words: 1 of 4 = 25%.
- Letters by sentence: 24, 11, 107, 11 = 153. Per word 153 / 35 = 4.37, shown 4.4.
- "the" appears four times and nothing else repeats: 32 of 35 different = 91%.
- Reading time 35 / 238 minutes, shown 9 sec.
- Syllables by sentence: 8, 4, 33, 4 = 49, so 1.4 a word.
- Ease 206.835 - 1.015 × 8.75 - 84.6 × 1.4 = 79.51, shown 79.5, easy.
- Grade 0.39 × 8.75 + 11.8 × 1.4 - 15.59 = 4.34, shown 4.3, elementary.
- quietly, Suddenly, loudly, slowly: 4 / 35 × 1000 = 114.3.

## Arabic reference sample

> ذَهَبَ الولد إلى المدرسة صباحاً. هل رأيت المكتبــة الكبيرة؟
> قالت المعلمات: استمعوا الولدُ…

- Words by sentence: 5, 4, 4, so 13 words, 3 sentences, 2 paragraphs.
- Words per sentence 13 / 3 = 4.33, shown 4.3. Longest 5. None over 20: 0%.
- Letters: 3 5 3 7 5, then 2 4 7 7, then 4 8 7 5 = 67. The elongation and marks are left out. Per word 67 / 13 = 5.15, shown 5.2.
- الولد appears twice, once with a damma: 12 of 13 different = 92%.
- Reading time 13 / 238 minutes, shown 3 sec.
- Seven letters or more: المدرسة, المكتبة, الكبيرة, المعلمات, استمعوا = 5, so 38%.
- LIX 13 / 3 + 5 / 13 × 100 = 42.79, shown 42.8, standard.
- Vowel marks: three in ذَهَبَ, one in صباحاً, one in الولدُ: 5 / 13 × 100 = 38.5.

## Not verified by automation
How the panels and highlighting look and feel in both themes, the writing bar now taking two rows, narrow windows, whether the measures read well in Arabic, and typing with an input method while highlighting is on.
