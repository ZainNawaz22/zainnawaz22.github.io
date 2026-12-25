# Zain Nawaz | Portfolio

[Portfolio](https://zainnawaz22.github.io/) and [résumé](https://zainnawaz22.github.io/resume.pdf)

A static GitHub Pages site. Serve this folder with any static file server. There is no build step, API key, or external font service.

## Design

The projects share one idea: software whose answers can be checked. The page borrows from security printing, the craft of making documents checkable.

- **Hero:** a sheet of engraved lines that bend around the name.
- **Projects:** each main project has a small working version of its check beside real evidence, such as a report screenshot or the résumé itself.
- **Saffron** (`--mark`) means "this value was checked". Do not use it for decoration, focus outlines, or plain markers.
- **Type:** Special Gothic Expanded sets names and headings. Special Gothic sets everything else. Both are self-hosted Latin subsets under the SIL Open Font License, with licenses in `fonts/`. Special Gothic has weights 400 to 700 at normal width only. The "Fallback" fonts in `site.css` are system fonts stretched to match, so update their numbers if a font changes.

## Files

- `index.html` holds all the content. Keep the project IDs, because links may point to them.
- `styles/site.css` has the shared styles, hero, ledger, experience, about, and contact sections. `styles/projects.css` has the project sections.
- `404.html` uses paths from the root, because GitHub Pages serves it at any depth. `robots.txt` and `sitemap.xml` name the public address, so update them if it changes.
- The structured data in `index.html` only repeats facts from the page or the résumé.
- `scripts/hero.js` draws the hero. `scripts/projects.js` runs the project examples.

## Hero

The heading is real text. `scripts/hero.js` measures it, prints it once on a canvas, and builds a distance field from it in three short WebGL 2 passes. One fragment shader then draws the lines and letters. Changing the name, its size, or the introduction needs no change to the script.

- It starts after the page's first frame, and compiles its shaders while the rest of the page loads.
- It opens looking like the plain heading, so the name can always be read, and the engraved lines roll in from the left. The shader's `PLAIN` and `PALE` are `--green` and `--pale` in `site.css`, so change them together.
- It draws frames only during the opening, while the pointer moves, and while the page scrolls. It lowers its resolution if frames run long, raises it again once they are steady, and settles at full resolution.
- With reduced motion it draws one still frame.
- Without WebGL 2, or if the browser takes it away, the heading shows as plain text on green.

## Check my numbers

The ledger after the projects lists the page's factual claims and how a stranger can check each one. Each claim has one of three states:

- **Public** links to a page anyone can open. Only use it, and its saffron label, after opening the link and seeing the number there. Update the date each time you check. The Google Play count was last seen on 25 December 2026.
- **Shown here** links to a demo or screenshot on this page.
- **Ask me** covers private work, and names what can be shown in an interview.

When a number on the page changes, change it here too.

## Project examples

The examples are simulations that run in the browser with sample data. Each one follows a behaviour of the real project, so update both together.

- **TradeMind AI** follows the rules of the real checker, both in the sentence and in "Write your own summary":
  - A percentage must match a percentage on the fact sheet, and any other number must match a plain one. Facts are rounded to the decimals written, but a whole number only matches a whole-number fact. The stored date is skipped, and the size of a fall is accepted as well as the negative value.
  - The stored decision must appear in capitals, and the other decision words are refused in capitals or title case.
  - Numbers written in words, banned phrases (including `$`), empty text, and text over 900 characters are refused.
  - Two mistakes still pass, as they do in the real checker: swapping "above" and "below", and swapping what two numbers refer to. The page shows "Missed" for the ones it recognises in this sample.
  - The facts are read from the `#facts` table, whose values come from `images/projects/report.webp`. The real sheet for one stock lists model outputs, such as agent weights, instead of a price. If the screenshot changes, update the sentence, the table, `STORED`, the sample texts, and the `.mark` positions in `styles/projects.css`.
- **Umrah ERP** records one payment for each request ID. The same ID and amount returns the payment already made, and the same ID with a different amount is a conflict. "Send two at once" shows two identical requests arriving together: the first is recorded and the second gets the same payment. "New payment" uses a new ID, so both counts go up. The log keeps the latest four requests, and its IDs are sample data.
- **CV Tailor** checks one skill, or a pasted job post, against two lists in `scripts/projects.js`. The pasted text is never stored or sent, and its spell checker is off because some browsers send text away to check it.
  - `RESUME` holds the skills on page one of `resume.pdf`, plus Technical Skills on page two. Page-one skills are marked on `images/projects/resume.webp`. Page-two skills only say "page 2".
  - `ABSENT` holds common technologies that are not on the résumé. Every other name is ignored, and the page says so.
  - Names match whole, and longer names go first, so "SQL Server" is not also "SQL". Names that are ordinary words or letters, such as "Go", "R" and "React", need capitals or a list around them.
- **Codegraphify** uses the classes and arrows from `images/projects/graph.webp`.

## Résumé

`resume.pdf` comes from CV Tailor, my résumé generator. It is rendered from the saved profile with five projects (TradeMind AI, Umrah ERP, Codegraphify, CV Tailor, Anki-Mon) in their default framings, and with the phone number left out. To refresh it, re-render in CV Tailor with the same selection and replace the file.

Then refresh the marks. Keep the tools outside this repo:

1. Render page one as `images/projects/resume.webp`, 1224 pixels wide. Save it as lossless WebP in 64 greys, which is smaller and sharper than lossy.
2. Get the word positions with PyMuPDF (`python -m venv`, then `pip install pymupdf`). `page.get_text("words")` gives left, top, right, bottom and the word, in PDF points from the top left. Punctuation is attached to the word, so use `page.get_text("rawdict")` and join the character boxes when a name ends in a comma or bracket.
3. In `RESUME`, give each skill one `[left, top, right, bottom]` box for every place it appears on page one, rounded to whole points. A name that wraps needs one box per line. Mark other spellings too, such as "MCP".
4. Give a skill that is only under Technical Skills on page two an empty list. Move names between `RESUME` and `ABSENT` if the résumé gained or lost them.
5. Paste a job post naming every page-one skill, and check the marks against the page by eye.

## Before publishing

1. Try each project example with a mouse, a keyboard, and a phone.
2. Test the live links as a signed-out visitor. Keep private repositories and client data out of the published files.
3. Check the page with JavaScript disabled and with reduced motion.
4. Regenerate `images/share.png` (1200 by 630) if the hero or headline changes.
