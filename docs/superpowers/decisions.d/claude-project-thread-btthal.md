## 2026-12-18 (landing tool: prepare builds before it pushes) — [LOOP] the process fix item 796 called for

D+1. **`land.mjs prepare` builds the merged branch and runs the byte budget before it pushes, when what ships
     changed** (`buildsBeforePush`, `budgetCheck`; `bundle-budget.mjs` reads `BUNDLE_BUDGET_DIR`). It refines item
     796, which named the pre-push hook: item 24 took builds out of that hook for the SSD, and the costly case is the
     merge with main, which only prepare makes. #143's merge of #142 was 629 B over its budget and CI said so 40
     minutes later; the build here says it in about two minutes and pushes nothing. A failure leaves the merge and the
     fold committed; `--no-build` skips the check. Mutation-proven (BB1 to BB3).
