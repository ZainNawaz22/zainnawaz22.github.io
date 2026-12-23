# Zain Nawaz | Portfolio

[Portfolio](https://zainnawaz22.github.io/) and [résumé](https://zainnawaz22.github.io/resume.pdf)

A static GitHub Pages site. Serve this folder with any static file server. There is no build step, API key, or external font service.

## Design

The projects share one idea: software whose answers can be checked. The page borrows from security printing, the craft of making documents checkable.

- **Hero:** a sheet of engraved lines that bend around the name.
- **Projects:** each main project has a small working version of its check beside real evidence, such as a report screenshot or the résumé itself.
- **Saffron** (`--mark`) means "this value was checked". Do not use it for decoration.
- **Type:** Special Gothic Expanded sets names and headings. Special Gothic sets everything else. Both are self-hosted Latin subsets under the SIL Open Font License, with licenses in `fonts/`.

## Files

- `index.html` holds all the content. Keep the project IDs, because links may point to them.
- `styles/site.css` has the shared styles, hero, experience, about, and contact sections. `styles/projects.css` has the project sections.
- `scripts/hero.js` draws the hero. `scripts/projects.js` runs the project examples.

## Hero

The heading is real text. `scripts/hero.js` measures it, builds a distance field from it, and draws the lines and letters in one WebGL 2 fragment shader. Changing the name, its size, or the introduction needs no change to the script.

- It draws frames only during the opening, while the pointer moves, and while the page scrolls. It lowers its resolution if frames run long and settles at full resolution.
- With reduced motion it draws one still frame.
- Without WebGL 2, the heading shows as plain text on green.

## Project examples

The examples are simulations that run in the browser with sample data. Each one follows a behaviour of the real project, so update both together.

- **TradeMind AI** compares the number in the sentence with 0.86, the value in `images/projects/report.webp`. It ignores the word "below", because the real checker only compares numbers. If the screenshot changes, update the sentence, the stored value, and the `.mark` positions in `styles/projects.css`.
- **Umrah ERP** records one payment for each request ID and refuses the same ID with a different amount.
- **CV Tailor** marks skills on `images/projects/resume.webp`, which is page one of `resume.pdf`. When the PDF changes, render page one again at 1224 pixels wide and update the coordinates in `scripts/projects.js`.
- **Codegraphify** uses the classes and arrows from `images/projects/graph.webp`.

## Résumé

`resume.pdf` comes from CV Tailor, my résumé generator. It is rendered from the saved profile with five projects (TradeMind AI, Umrah ERP, Codegraphify, CV Tailor, Anki-Mon) in their default framings, and with the phone number left out. To refresh it, re-render in CV Tailor with the same selection and replace the file.

## Before publishing

1. Try each project example with a mouse, a keyboard, and a phone.
2. Test the live links as a signed-out visitor. Keep private repositories and client data out of the published files.
3. Check the page with JavaScript disabled and with reduced motion.
4. Regenerate `images/share.png` (1200 by 630) if the hero or headline changes.
