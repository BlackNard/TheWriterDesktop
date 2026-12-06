# Stage 3: Story bible — what to test (about 20 minutes)

Open `TheWriter.exe` from the build folder. Use a throw-away novel (library: **Create your first novel**, any type except Blank, or a new novel with the Novel type). Do the English round first, then the Arabic round (switch the language in the settings, Ctrl+Comma; Arabic should read right to left and nothing should overlap).

Automation already covers: saving and reloading of every field, note, tag, link and relationship, backups holding pictures, the data of migration 10, the search, the rename-keeps-links rule, both languages in the screens, and keyboard use of the map. It cannot judge looks, picture quality or how the writing feels. That is what this list is for.

## 1. Profiles (5 min)

1. Menu → **Story bible**. Click **New character**, type `Mara`, press Enter. The heading and the **Name** box show `Mara`.
2. Under **Overview** fill **Role** (`Lighthouse keeper`) and **Other names** (`Captain`). Open **Questionnaire**: it says `0 of 11 answered`; answer one question, it says `1 of 11 answered`.
3. Under **Pictures** use **Add a picture** with a real photo (PNG or JPEG). Expect: the picture appears, sharp, not stretched, and a **Caption** box. Add a PNG with a transparent background if you have one: the background must stay transparent, not turn black.
4. Switch to **Places** and add `Harbour`; switch to **Terms** and add `Tidewalker`. Press Ctrl+K and type `Mar`: Mara is offered and opens.
5. Close the app and open it again: every field, answer, picture and caption is still there.

## 2. Notes, tags and links (6 min)

1. On Mara, under **Notes** click **New note**. Rename it with **Note title** to `Mooring`.
2. In the note type `Sails from [[Har`. A list **Link suggestions** appears below the text; press Enter to choose `Harbour`. It becomes a coloured link. Then type `every #voyage`.
3. Choose a template from **From a template** (for example `Backstory`): a note with ready headings appears.
4. Make a folder with **New folder**, move `Mooring` into it with the **Folder** box above the note. The **Filter notes by tag** box lists `#voyage` and narrows the list.
5. Open `Harbour`: under **Linked from** you see `Mooring`. Rename `Harbour` to `Old Harbour` and go back to Mara's note: the link now reads `Old Harbour`. Click it: the place opens.
6. In the **Tags** box of a profile type `hero, lighthouse` and press Enter; the tags stay after a restart.

## 3. Appears in, relationships, map and graph (4 min)

1. Open the manuscript, create a chapter and type `The Captain met Jonas at the pier`. Add a character `Jonas`.
2. Open Mara: **Appears in** lists the chapter (it found it by the other name `Captain`). Click it: the chapter opens.
3. On Mara pick `Jonas` in **Related profile**, type `sister of` in **Relationship**, click **Add relationship**: `Mara sister of Jonas` appears; on Jonas too.
4. Click **Relationship map**: a picture with Mara and Jonas joined by a line labelled `sister of`. Names must be readable and not on top of each other. Click a name: its profile opens. Use **Back to the story bible**, then **Notes graph**: every profile appears, links written in notes as dashed lines.

## 4. Story bible beside the text (3 min)

1. In a chapter click the **Story bible** button in the toolbar. A panel opens beside the text. Choose **Characters**, click `Mara`: her fields show. Look at **Ideas** and **Prompts** in the **Show** box.
2. Keep typing in the chapter while you open and close the panel several times: no letter is lost, the cursor stays where it was, the footer says `Saved`. Close the app straight after: the text is still there on reopening.

## 5. Arabic (2 min)

Switch to Arabic. Repeat one short pass: add a character with an Arabic name, write a note with a `[[` link to it (the suggestion list must still work), look at the relationship map and the **مرجع القصة** panel. Text must run right to left and the map names must not be cut off.

## Report

Reply `pass`, or the step number and what you saw (a screenshot helps). Known limits: the map layout is fixed (no dragging), very large novels (thousands of profiles) will draw the graph slowly, and Arabic names with pronoun endings are not found by **Appears in** (add the spelling to **Other names**).
