<!-- Canonical source: bwd://docs/troubleshooting; section 18 -->
### `DESIGNER_PROFILE_REFLECTION_FAILED`

**Symptom:** Part of the profile could not be examined at all, so it was refused rather than half-read.

**Cause:** A JavaScript reflection operation needed to inspect the profile—Array.isArray, Object.getPrototypeOf, Reflect.ownKeys, or Object.getOwnPropertyDescriptor—threw. This normally means a Proxy or other hostile/revoked object prevented safe descriptor-only inspection.

**What to change:** Copy the candidate into stable plain records and arrays whose reflection operations do not throw, then submit that detached data. There is no valid unchanged retry: the compiler intentionally refuses to partially read an uninspectable object.

**Related Guidelines topic:** [`customization`](bwd://topic/customization)

<a id="troubleshooting-designer-profile-shape-geometry-unsupported"></a>
