# Dice-Cube UI interaction rules

Applies to every action control in setup, lobby, game, inventory/reward dialogs, map editor, chat, and mobile dock.

1. **A control's appearance must match its actual behavior.** Enabled actions use their intended theme color and enabled affordance. Unavailable actions use native `disabled`, neutral gray (`#454c57` background, `#c7ced9` text, `#59616d` border), no colored gradient, elevation/shadow, or hover/press animation. Do not use a pale yellow as disabled gray. No click or keyboard activation for disabled controls. A pending action is also disabled to prevent duplicate submissions, but is visibly distinct: muted blue (#344e69), immediate subtle depression, and three animated dots after 180 ms. Enabled press feedback is a short 2 px depression; no press feedback on unavailable controls.
2. Keep the button's position and label stable when disabled; explain why in neighboring text when useful. When it becomes valid, immediately restore the enabled appearance and affordance. Do not silently hide an action unless it is irrelevant to the whole mode.
3. For inventory, normal descriptions are short. Detailed restrictions are in FAQ/Power-ups. If a Land Mine placement is invalid in the current tile, disable Use Item and show the contextual reason. The server remains authoritative and independently rejects stale or forged attempts without consuming the item. Freeze's random Self Freeze outcome is still legal even when its trap branch cannot be placed; display the contextual explanation, not a falsely disabled control.
4. A die is also a visible game result. It preserves the readable face and roll animation when unavailable, but its button has no active click affordance while locked. Roll buttons obey the same gray/active rule as all other action buttons.
5. On mobile, notifications must not overlap the action dock, including a toast from lobby that persists into play. Test safe areas and narrow viewports.

Acceptance: verify the actual DOM disabled attribute plus computed neutral background/no gradient/no shadow on representative controls, and verify that a valid action restores its active state. Include 320/390px browser and desktop checks rather than relying on screenshots alone.

Every change must have an automated regression test. Preserve all previous features and tests unless the user explicitly changes or removes a requirement; update only the relevant expectations, never skip failing coverage to make a release green. Run all existing suites before publishing.
