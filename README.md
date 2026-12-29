# ANTIL

A private, invite-only cinema club. The frontend is served by GitHub Pages. All private club data is stored separately behind authenticated database access.

**Status:** foundation uploaded; backend provisioning pending. The site deliberately stays closed until the backend is configured. No demo assets, personal data, credentials, or database exports are committed here.

## Structure
- `index.html`: deployable, self-contained frontend.
- `app/`: TypeScript/React source, database migration, server-side catalog adapter.
- `.nojekyll`: GitHub Pages static deployment marker.

For maintainers: build with `npm ci && npm run build` from `app/`. Configure only the public Supabase project URL and publishable key in the build environment. API provider credentials belong exclusively in server-side secrets. Publish the resulting `dist/index.html` to the repository root. Access to club records is limited to two explicitly enrolled members.
