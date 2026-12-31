# V16 local home concept (not published)

The first screen is an illustrated forest game cover with subtle ambient dice movement and a visible player identity. Solo, create room, join room, dice customization and guide are reachable from the first viewport on 320×640, 390×844, 768×1024 and 1440×900. The existing room form, arena preview, profile, inventory rules and advanced settings remain available below; shortcuts reuse the existing inputs and server API. Solo presets bot count to fill the selected capacity; create room presets zero bots. Neither creates a room until the original confirmation button is pressed. Existing invites and session restoration are unchanged.

The illustration is original inline SVG, no image/network dependency. Motion respects reduced-motion settings. Desktop and mobile use the same DOM and profile state. No gameplay or server rules changed.

Test: `QA_OUTPUT=... CHROMIUM_EXECUTABLE=... python3 tests/browser_home_landing.py http://127.0.0.1:8862`. The four sizes passed actual solo room creation with three bots, shortcut navigation, profile reflection, dice dialog, guide, horizontal overflow and artwork/button separation. Existing 52 Rust tests passed. Full legacy regression runs separately before any release.

## Setup tabs iteration
The match settings now use three tabs: Arena (mode, presets, expandable random-level/theme controls, custom map), Players (capacity, bots, turn order, tempo), Advanced (hardcore, inventory, bomb durability, saved presets). The scroll region contains only the selected tab; the real original Create Room control and live map/player summary stay fixed in the footer while the middle panel scrolls. Desktop retains the actual arena preview beside the form. Keyboard arrows, Home/End, and focus navigation are supported.

`browser_setup_tabs.py` passes all four viewport sizes, including actual random generation, classic/power-up mode, state persistence across tabs, saving/loading preset with durability and hardcore, configured real host plus guest. Existing browser scenarios only add navigation to the Players tab before selecting player count; assertions and coverage remain unchanged. Old home landing test also passes at four sizes; 52 Rust tests pass again. Source remains a local review candidate; no publication.

## Alternative B: actual board, quieter art direction
The user disliked the generic gradient, large raised title and top-left app icon. The second concept replaces the illustrative island with an actual 100-cell Emerald Meadow board drawn by the existing engine, two restrained dice illustrations, a warm paper surface, a flat wordmark and a consistent small dice mark. The board is decorative and never changes game state. Reduced motion disables the small dice motion. The tabbed form and all controls remain the same. The original cover is retained by its earlier local commit. Four viewport home and setup-tab tests, real six-player mobile lobby, and 52 Rust tests pass. Preview only.
