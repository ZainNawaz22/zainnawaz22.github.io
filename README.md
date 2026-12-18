# Zain Nawaz | Portfolio

[Portfolio](https://zainnawaz22.github.io/) · [Résumé](https://zainnawaz22.github.io/resume.pdf)

A static GitHub Pages site. Open `index.html` directly or serve this folder with a static file server. No build, API key, or external font service is required.

## Updating the site

- **Content** lives in `index.html`. Each project is an article with a stable fragment ID. Keep IDs used by the résumé when renaming projects.
- **Featured projects** have a visual preview and a short engineering write-up. The remaining projects use compact rows. Use a public product page, marketplace listing, or public code link when available. Label sign-in pages and use sample data in screenshots.
- **Screenshots** live in `images/projects/`. The TradeMind AI screens use demo data. The CV Tailor, Codegraphify, and CloudVault previews use example inputs. The booking card is an illustration.
- **Résumé**: `resume.pdf` comes from CV Tailor, my résumé generator. It is rendered from the saved profile with the five projects shown on this site (TradeMind AI, Umrah ERP, Codegraphify, CV Tailor, Anki-Mon) in their default framings, and with the phone number left out. To refresh it, re-render in CV Tailor with the same selection and replace the file. Check the links and selectable text before publishing.
- **Social preview** uses `images/share.png`. Update this and the metadata if the headline or domain changes.

## Implementation

`styles/base.css` defines shared typography and colors. Page-specific layouts live in `styles/index.css` and `styles/projects.css`.

The site uses two self-hosted typefaces under the SIL Open Font License, with their licenses in `fonts/`. Piazzolla sets the name, headings, and case study text. Geologica sets the navigation, buttons, and short descriptions. Both files are subset to Latin characters, and Piazzolla's weights are limited to the ones the site uses.

`scripts/main.js` adds the grid/list switch, project dialogs, ring lookup example, and email copy control. Each project dialog takes its colour, stack, and link from the project card. The project descriptions and native disclosures remain available without JavaScript.

## Hero

The hero is a full-screen WebGL 2 scene drawn by `scripts/landscape.js`: a golden-hour desert where the name stands as red sandstone letters with a white marble inlay band. Everything is raymarched in one fragment shader. The letters are extruded from a signed distance field of the typeset name, so they use Piazzolla Black and change if the text in `compose()` changes.

- **Opening:** the letters rise out of the sand in reading order while the sun comes up from behind the ridge. The copy arrives after them.
- **Pointer:** the sun follows the pointer, so its shadows sweep across the ground. On touch screens, tap the sky to move the sun or drag across the scene. Tap the ground to send a ripple through the sand.
- **Scroll:** the camera climbs over the letters as the hero leaves the viewport.
- **Layout:** wide screens show the name on one line in three-quarter view. Narrow screens stack it over two lines. The camera fits the name between the navigation and the copy, so short laptop screens shrink it instead of overlapping.
- **Performance:** rendering stops when the hero is off screen, when the tab is hidden, or when a project dialog is open. The script lowers the internal resolution if frames take longer than about 26 ms.
- **Fallback:** browsers without WebGL 2 show `images/hero.webp`. Regenerate it, and `images/share.png`, from a headless render whenever the scene changes.

`scripts/motion.js` and `styles/motion.css` handle the entrance timing, pointer response, and project previews. The pause control saves the visitor's preference locally. With reduced motion, the scene renders its final frame without the opening, drift, or scroll flight, and the sun still follows the pointer.

Move across TradeMind to switch between screenshots. Codegraphify's animated paths are aligned to the class graph image, so update the SVG paths in `index.html` when replacing it.

## Before publishing

1. Check both project layouts on desktop and mobile. Open project details using the keyboard and press Escape to return.
2. Test the live links as a signed-out visitor. Keep private repositories and client data out of the published files.
3. Check the résumé, section links, and project text with JavaScript disabled.
4. Verify the routing demo wraps file positions 29 through 31 back to node 0.
5. Check the motion preference after a reload, vertical touch scrolling over the hero, and the static fallback.
