<!-- Canonical source: bwd://docs/package-selection-reference; section 2 -->
## Version contract

Package versions use `yymm.dd.count`: year/month, day and positive release counter, with canonical numeric segments. Use the actual packed manifest version for a dependency range. A caret range stays within the same numeric major/calendar month; for example `^2608.7.4` admits `2608.20.17` but excludes `2609.1.1`.

Calendar versions are not semantic API-version promises. Month rollover does not authorize an API break, and same-month range eligibility does not guarantee API compatibility. Keep a lockfile and read migration notes before upgrading.

Protocol/profile-schema versions are separate compatibility contracts. `bwd_version_status` and `bwd://status/version` expose local component and protocol information. A cohort identifier describes a built set, not a package version or proof of registry publication.

