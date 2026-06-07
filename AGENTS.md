# Project Working Rule

After every meaningful code change or game run, perform a post-run review before reporting completion:

1. Open the game in a browser preview.
2. Compare the result against the user's latest plan and requirements.
3. Check that the demo remains offline-friendly and does not directly include reference image assets.
4. If the preview does not match the requirements, continue editing and repeat the review.

Use `scripts/after-run-check.sh` for the objective checks and preview opening. Visual quality, game feel, and requirement fit still need a human-style review in the browser.
