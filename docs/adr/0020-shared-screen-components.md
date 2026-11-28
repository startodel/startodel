# 20. Shared screen components

## Status

Accepted. Extends [ADR 0017](0017-design-system.md).

## Context

Every product page has a mock screen in the showcase. Until now the two were separate implementations. The page composed `Ui*` components with its own scoped styles, and the mock screen repeated that composition with its own markup, styles and copy.

The copies drifted. Some mock screens showed controls the product never had. Others missed states the page handles, such as a failed request. A fix to the layout of a page did not reach its mock screen, so the showcase stopped being a reliable place to review a page.

## Decision

A page and its mock screen render the same shared components from `apps/web/app/components/ui/`. A screen component such as `UiDashboardOverview` or `UiLessonReader` owns the markup, the styles and the static copy of the screen. It takes data through props and reports actions through events.

The page supplies the Owner's data and keeps everything that depends on the server: requests, error handling, redirects, head tags and polling. The mock screen supplies sample data from `components/showcase/sample.ts`. Neither has a `<style>` block. Both may compose the layout helpers of `base.css`.

Where a mock screen showed something the product does not have, the product wins. A useful state stays in the showcase as a state of the mock screen that renders the page's components.

The page keeps the bindings that carry a security rule. The practice page and the Lesson page pass Quiz feedback and Exercise solutions to `UiQuiz` and `UiExercise` themselves, through slots of the screen component, so the rule of [ADR 0014](0014-review-practice-and-ui-answers.md) can still be read and tested in one file. The slot fallback of `UiLessonReader` is the read-only form.

`apps/web/test/design-system.test.ts` fails when a page, a mock screen or a layout declares styles, apart from a short list of exceptions, and checks for each pair that both sides render the same components.

## Consequences

A change to a screen is made once and shows up in the product and the showcase together. The showcase can display the loading, empty and failed states of a page without a server.

Screen components are larger than the base components and belong to one route. They are named after the domain, not after the route file.

A page can no longer adjust its layout locally. A new variant is a prop of the shared component, with a state in the mock screen.

The onboarding pages, their mock screens and the focus layout still carry their own styles and are listed as exceptions in the test. So is the site layout, which declares the container that its pages query.
