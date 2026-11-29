# Code Quality

Use this guide to write and review changes across languages and frameworks. Follow the repository's conventions and use the checks configured for its stack. For each change, verify the affected behavior, report the results, and call out deployment or migration steps.

For changes that affect security, stored data, public interfaces, or critical user flows, identify the applicable requirements and the evidence that will demonstrate they are met.

## Correctness and compatibility

- Define the expected behavior before changing it. Verify the change through the same entry point callers use.
- Preserve existing API contracts, defaults, and stored data formats unless the change explicitly updates them. When changing a schema or format, account for existing records and deployment order.
- Validate inputs at system boundaries. Handle the edge cases the interface supports, such as empty values, invalid input, and repeated requests.
- For writes that can fail partway, use a transaction where possible. For operations that may be retried or run concurrently, use the appropriate uniqueness constraints, locking, or idempotency controls.
- For risky migrations, verify the transition with representative existing records. Document the deployment sequence and how to recover if a step fails.

## Readability and scope

- Use names that reflect the domain. Include units in names when they matter, such as `timeout_ms`.
- Keep control flow straightforward and side effects visible. Extract a helper when it captures a meaningful operation or an established rule.
- Reuse existing logic and types when they express the same behavior. Keep new dependencies and abstractions tied to a concrete need.
- Keep the diff focused. Use comments to record constraints, invariants, and reasons a future reader would otherwise have to rediscover.
- Prefer an existing repository implementation, then a standard-library or platform feature, then an installed dependency when it fits. Add a new dependency when its benefit justifies its maintenance and security cost.

## Errors and security

- Handle expected failures where the code can recover or return an actionable error. Preserve the underlying cause when adding context.
- Enforce authorization where the protected action runs. Use parameterized queries and the framework's escaping mechanisms when handling untrusted data.
- Keep credentials and sensitive user data out of source code, test fixtures, and logs. Include enough context in error logs to diagnose the failure safely.
- Set timeouts on external calls where applicable. Retry transient failures only when repeating the operation is safe.
- For changes to a web app or API, identify the applicable OWASP ASVS requirements. Record the requirement IDs and verification evidence when the project tracks them.
- When adding or updating a dependency, review its purpose, maintenance status, and known vulnerabilities using the repository's existing tooling. Include the lockfile change where the stack uses one.

## Product quality and operations

Use the quality attributes relevant to the change. Define acceptance criteria from the project's requirements or an observed baseline.

| When a change affects | Verify |
| --- | --- |
| Performance or capacity | Measure the affected operation with representative inputs. Compare latency, throughput, or resource use with the baseline or agreed budget. |
| Reliability or recovery | Exercise likely failure modes. Check that recovery preserves data and that logs or metrics let operators detect and investigate the failure. |
| User interface | Verify the affected flow with the project's supported input methods and assistive technologies. Check keyboard operation, focus, and accessible names where applicable. |
| APIs, integrations, or data formats | Verify expected behavior with supported consumers and representative existing data. Test old and new components together if deployments can overlap. |

## Testing and verification

- Run the repository's relevant formatter, lint, type-check, test, and build checks where configured.
- Verify the changed behavior and the failure paths affected by it. Add a focused regression test when existing coverage would miss the bug.
- Assert observable behavior. Keep tests deterministic by controlling inputs such as clocks, randomness, and remote responses when they affect the result.
- Record the checks you ran, any checks you could not run, and any deployment or migration steps reviewers need to know about.

## Review checklist

- [ ] The change meets the request through the normal entry point.
- [ ] Existing callers and stored data are accounted for.
- [ ] Relevant error, retry, and concurrency paths leave state consistent.
- [ ] The implementation follows repository conventions and is easy to review.
- [ ] Relevant security, performance, accessibility, and operational requirements have verification evidence.
- [ ] Verification results and any remaining gaps are documented.

## References

Release status checked 29 November 2026.

| Reference | How to use it |
| --- | --- |
| [Google Engineering Practices](https://google.github.io/eng-practices/review/) | Review design, functionality, complexity, naming, tests, and documentation. |
| [ISO/IEC 25010:2023](https://www.iso.org/standard/78176.html) | Choose and evaluate the product quality attributes relevant to the change. |
| [OWASP ASVS 5.0.0](https://asvs.owasp.org/) | Select and verify technical security requirements for web applications and services. OWASP lists 5.0.0 as stable. |
| [NIST Secure Software Development Framework](https://csrc.nist.gov/Projects/ssdf/publications) | Apply secure development practices across the lifecycle, including dependency management and vulnerability response. NIST lists SSDF 1.1 as final and 1.2 as a draft. |
