---
"@omnidotdev/providers": patch
---

`redactSessionToken` loads `better-auth/api` by a literal `import()` again, so an app's server bundler includes it. Since 0.25.3 the non-literal specifier left it out of app bundles, and an app image that ships only its bundle failed every `/get-session` call (`Cannot find package 'better-auth'`), so signing in appeared to do nothing. A service that bundles its server without better-auth installed should mark `better-auth` external in its bundler.
