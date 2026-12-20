# Before pushing connector code

Use a full clone and Gitleaks 8.30.1. Check `git config --get core.hooksPath` first. If it prints an existing location, reconcile the hooks before changing it. Otherwise run `git config --local core.hooksPath "$PWD/scripts/hooks"` at the repository root. Repeat for each new clone. Review the hook before installing or updating it.

The pre-push check requires a fast-forward or new matching branch and scans its entire reachable history. It uses the default detection rules, ignores inline suppression comments and reads an empty exception list outside the checkout. A failure stops the push. Resolve it before publishing. Keep credentials and nonpublic source material out of every commit.

GitHub push protection and the automated verification job provide additional checks. A repository workflow runs after upload. Have a human inspect workflow and hook changes separately because the proposed code can change its own tests. Review the destination and intended audience of every source link before release.
