# V16 local home concept (not published)

The first screen is an illustrated forest game cover with subtle ambient dice movement and a visible player identity. Solo, create room, join room, dice customization and guide are reachable from the first viewport on 320×640, 390×844, 768×1024 and 1440×900. The existing room form, arena preview, profile, inventory rules and advanced settings remain available below; shortcuts reuse the existing inputs and server API. Solo presets bot count to fill the selected capacity; create room presets zero bots. Neither creates a room until the original confirmation button is pressed. Existing invites and session restoration are unchanged.

The illustration is original inline SVG, no image/network dependency. Motion respects reduced-motion settings. Desktop and mobile use the same DOM and profile state. No gameplay or server rules changed.

Test: `QA_OUTPUT=... CHROMIUM_EXECUTABLE=... python3 tests/browser_home_landing.py http://127.0.0.1:8862`. The four sizes passed actual solo room creation with three bots, shortcut navigation, profile reflection, dice dialog, guide, horizontal overflow and artwork/button separation. Existing 52 Rust tests passed. Full legacy regression runs separately before any release.
