# The guard asks without what was taken back

While a landing that throws stands on main, every spec crashes, for half an hour and for all that lands on top. After its revert the guard
looked for a second break in the same landings, found the crash first, and told the pull request it had already taken back that
it broke that too. The one that did was never told, and from then on the break counted as an old one.

So a commit between a landing and its revert is now asked with that landing taken out (`under`, `stand(sha, out)`), the way the
revert itself is made. A crash where an expectation fails now is no answer, not a yes. Where it still hides the answer (somebody
mended the game by hand, or the patch does not apply) both ends of the dark stretch are found and every landing in it is named, "one of #13, #14 broke b",
and each is told: a wrong name costs more than two that look.
A pull request is told once for each spec and not once for good: one of three that may have broken one can alone have broken another.

Given up: naming one at any price. `tests/scripts/guard.test.js` plays the whole guard in a repository of its own.
