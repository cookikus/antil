# ANTIL

A private, invite-only cinema club. The frontend is served by GitHub Pages. All private club data is stored separately behind authenticated database access.

**Status:** frontend and protected database provisioned. Private activation uses one-time invitations; public signups are disabled. Catalog function deployed; TMDB token is still required. No demo assets, personal data, secret credentials, or database exports are committed here. The publishable Supabase client key is public by design; all data access is enforced by RLS and membership.

## Structure
- `index.html`: deployable, self-contained frontend.
- `app/`: TypeScript/React source, database migration, server-side catalog adapter.
- `.nojekyll`: GitHub Pages static deployment marker.

For maintainers: build with `npm ci && npm run build` from `app/`. Configure only the public Supabase project URL and publishable key in the build environment. API provider credentials belong exclusively in server-side secrets. Publish the resulting `dist/index.html` to the repository root. Access to club records is limited to two explicitly enrolled members.
