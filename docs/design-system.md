# CIP interface design

CIP helps readers see how models describe a subject under sampled conditions and follow those observations back to evidence. Use the same vocabulary on the public site, in the workbench, and in reports. The [route map](architecture/route-map.md) identifies where each part of that journey belongs.

## Public site

- Keep the approved reference's desktop masthead, half-screen letter vortex, two-row navigation dock, and paired primary button. The narrow layout stacks the copy and the vortex under a smaller dock. Verify the 1440 × 900 and 390 × 844 layouts when changing these parts.
- The decorative vortex uses fingerprinted AVIF renders of the SVG in `public/graphics`. The mobile source is sized for its smaller panel, and both renders crop only the top and bottom beyond the visible area. Keep the SVG as the editable source and format fallback. On desktop the fixed-size panel slides across the screen and fades into the research ledger. Reduced motion keeps the initial split in document flow. Defer below-fold layout per section and preserve accurate positions for direct anchor links.
- Serve the Latin Geist subsets from `public/fonts` with system fallbacks for Chinese text. Keep both localized homepage responses cacheable and database-independent. Public sample reads belong to `/:locale/benchmarks/sample`, where an operator must configure an approved project.
- Lead with what users can observe. Explain how answers are sampled, how evidence is inspected, and when results merit follow-up. Reserve benchmark results and case studies for evidence that meets their published standards.

## Research workbench

- Use a warm, quiet working surface for tables, forms, evidence, and reports. Retain the dark interactive nebula within the private project experience. Carry meaning through text as well as color.
- Define shared surface, text, border, focus, and status tokens in `src/app/globals.css`. Site navigation uses `src/components/layout/site.css`, the homepage uses `src/app/[locale]/research.css`, secondary public layouts use `src/components/marketing/public-page.module.css`, and the workbench uses `src/components/layout/workspace.css`. Reuse existing controls from `src/components/ui`. Check light and dark contexts when changing a shared token. Existing CSS and accessible HTML controls cover layout, disclosures, and feedback without another runtime dependency.
- Keep scope, the latest observation, and the next useful action prominent. Put active or stalled sampling in the shared project status area. Keep full audit controls on the sampling page.
- Use spacing and dividers to separate sections. Use progressively disclosed controls for dense filters and settings. Keep mobile routes discoverable, ensure focus is visible and restored when dialogs close, and respect reduced motion.

## Verification

Start the local server and run `node scripts/verify-design.mjs`. Set `DESIGN_BASE_URL` for a nondefault address. The script checks both homepage locales, the desktop seam and scroll expansion, the demo dialog, route-preserving language switching, and mobile overflow. It also checks the native mobile menu and the semantic sample with browser scripts disabled. Captures go to `.artifacts/design-review/`.

Set `DESIGN_TEST_EMAIL` and `DESIGN_TEST_PASSWORD` for private routes, form checks, and evidence exports. Set `DESIGN_EXTENDED=1` for additional mobile routes, `DESIGN_ONLY_PRIVATE=1` to skip public checks, or `DESIGN_ADMIN_EMAIL` and `DESIGN_ADMIN_PASSWORD` to also check the operator console. Use disposable local accounts with existing test projects. The design script leaves projects, model sampling, and public shares untouched.

Review the home and workbench at a narrow and a wide viewport. Verify focus, source labels, and layouts with reduced motion enabled. Run `npm run lint`, `npm test`, and `npm run build` for changes that affect shared UI or route behavior.

Run `node scripts/verify-public-performance.mjs --with-motion` against `next start`. It checks cacheability, same-origin resources, and encoded transfer budgets of 330 KiB on desktop and 300 KiB on mobile, then reports median FCP, LCP, and longest task from five fresh Chromium contexts per viewport. On a dedicated test machine, set `DESIGN_LCP_BUDGET_MS` to enforce a median time limit.

Run `node scripts/verify-public-motion.mjs` on a machine without competing browser workloads. It measures idle and scrolling frame gaps and layout counts at 4× CPU slowdown on desktop and mobile. Set `DESIGN_CPU_RATE` to change the slowdown or `DESIGN_CHROMIUM_CHANNEL=chrome` to use installed Chrome. Both scripts accept `--capture-only` to record an older build.
