# design

UI and UX references for both apps. Start with `DESIGN.md`.

| Path | Holds |
| --- | --- |
| `DESIGN.md` | Direction, Nigerian and nonpartisan theme rules, tokens, components, phone and desktop layout, states, words, accessibility |
| `tokens.css` | Colour, type, space and radius as CSS variables |
| `screens/index.html` | Gallery of the 13 screens. Open it in a browser. |
| `screens/*.html` | One standalone page per screen, with the markup and inline styles to read |
| `screens/png/*.png` | The same screens as images |
| `screens/screens.json` | File, title and size for each screen |
| `fonts/` | Andika and Bricolage Grotesque (SIL Open Font License 1.1), self-hosted |

The screens come from the Claude Design canvas "Plain Sight: app screens", exported on 30 Nov 2026. Change the design on the canvas, then export again. Treat these files as references: the apps get their own components built from the tokens.

Sample data is fictional. Phone screens sit in a fixed 390 px frame here; the build is fluid (`DESIGN.md`, section 6).
