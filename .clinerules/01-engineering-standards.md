# Engineering Standards

- Follow the repository's existing language, framework, formatting, naming and architectural conventions unless there is a justified reason to change them.
- Prefer small, cohesive, reviewable changes over broad rewrites.
- Preserve backwards compatibility unless a breaking change is explicitly approved.
- Validate external input at trust boundaries; use parameterized database access and context-appropriate output encoding.
- Handle errors explicitly. Do not silently swallow exceptions or leak sensitive internals.
- Add or update tests for changed behavior. Include edge cases and failure paths.
- Avoid unnecessary dependencies. Assess maintenance, license, security and bundle/runtime impact before adding one.
- Document meaningful configuration, API, schema and operational changes.
- Do not add placeholder implementations, fake data, TODO-only completion or mock security controls to production paths.
