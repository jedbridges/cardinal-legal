# Shared study pages Worker

Serves `cardinalbible.app/s/<id>`, the pages leaders create with "Share as a
page" in Cardinal, by forwarding to cardinal-api, which stores the study and
draws the page. Nothing else on the domain touches it.

Until it is deployed, GitHub Pages answers those links with `/404.html`, which
draws the same study in the browser. Links made before or after the switch
are the same, so nothing breaks in between. The only difference is the link
preview in a group text: generic without the Worker, the study's title with it.

## Turn it on

Needs the `cardinalbible.app` zone on Cloudflare (DNS move, in progress).

1. Pick a long random value and set it in both places:
   - Railway, cardinal-api: `SHARED_STUDY_EDGE_SECRET`
   - Here: `npx wrangler secret put EDGE_SECRET`
2. `npx wrangler deploy` from this folder.
3. Check: `curl -sI https://cardinalbible.app/s/<a real id>` answers 200 with
   `x-robots-tag: noindex, nofollow`.

Cost: Workers' free plan (100,000 requests a day).

The secret lets cardinal-api rate limit per reader instead of per Cloudflare
address. Without it the Worker still works, but every reader shares one
hourly limit.
