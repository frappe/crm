# Explore CRM content

Add each entry as an English Markdown file in `entries/`. Use a stable slug as both the filename and the `id`. Between the opening and closing `---` lines, add a JSON object with `id`, `kind`, `title`, `summary`, `locale`, `keywords` and `related`. Use the existing entries as examples.

- Features and guides have a topic. Include tasks users would search for in `keywords`, describe requirements in the article, and link to the canonical docs with `docs`.
- Use `related` for stable IDs and an approved `action` for a link into CRM. The app checks whether the current user can open that destination.
- Use `media` for an HTTPS screenshot URL and `media_alt` for a description.
- A release must set `since` to the installed version it applies to and `channel` to `stable` or `nightly`. Give each announcement a new ID and link it to enduring features or guides. Features and guides can set inclusive `since` and exclusive `until` bounds.

## Publishing

Run `PYTHONPATH=. python .github/helpers/build_explore_feed.py /tmp/explore-feed` from the repository root to validate content and build the static feed. The build emits `stable/manifest.json`, `nightly/manifest.json`, and content-addressed JSON under `articles/`.

The Explore CRM content workflow validates pull requests. To publish on develop, configure GitHub Pages to deploy from GitHub Actions and set the repository variable `PUBLISH_EXPLORE_FEED` to `true`. You can also serve the generated directory from another HTTPS static host. Keep old article revisions available when possible so sites with cached manifests can still open them during a rollout.

Set `crm_explore_publisher` in the Frappe site configuration to the trusted HTTPS base URL of the published directory. Sites without that setting use the starter catalog shipped with CRM. CRM caches the last valid manifest, refreshes it on demand, and falls back to bundled content when the publisher is unavailable.
