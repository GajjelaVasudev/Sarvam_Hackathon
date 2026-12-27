---
name: "unstuck. — Complete Mobile Design System"
description: "Premium Frosted Glassmorphism × Refined Neumorphism × Modern Minimalism for Unstuck, built on Pure Black, Deep Slate, Electric Cyan, Cool White, Sora, and Manrope."
---

## Overview

**unstuck.** (*Get unstuck. Get moving.*) is an AI-powered procrastination execution companion that helps students overcome resistance, identify their first actionable step, begin working, record progress, and resume unfinished tasks.

- **Design Identity:** Premium Frosted Glassmorphism × Refined Neumorphism × Modern Minimalism.
- **Material Philosophy:** Realistic translucent frosted-glass surfaces with soft backdrop blur, delicate white glass borders, subtle inner highlights, restrained neumorphic depth, and solid high-contrast surfaces where readability matters.
- **Strict Exclusions:** No holographic waves, no neon cyan glow, no giant 3D decorations, no purple, green, pink, or orange accents, and no generic chatbot bubbles.

## Colors

The entire application uses eight calibrated brand tokens—anchored by **Pure Black** (`#05080B`), **Deep Slate** (`#0E1A24`), **Electric Cyan** (`#00B4F0`), **Pure White** (`#FFFFFF`), **Cool White** (`#F7FAFC`), and **Ice Blue** (`#EAF5FB`)—with **Muted Blue Grey** (`#9BAFBE`) and **Secondary Text** (`#526574`) for hierarchy.

```yaml
colors:
  pure-black: "#05080B"
  deep-slate: "#0E1A24"
  electric-cyan: "#00B4F0"
  pure-white: "#FFFFFF"
  cool-white: "#F7FAFC"
  ice-blue: "#EAF5FB"
  muted-blue-grey: "#9BAFBE"
  secondary-text: "#526574"
  cyan-deep: "#006689"
  slate-border: "#D8E5EE"
  light:
    primary: "#0E1A24"
    on-primary: "#FFFFFF"
    surface: "#F7FAFC"
    surface-container-lowest: "#FFFFFF"
    surface-container: "#EAF5FB"
    on-surface: "#05080B"
    on-surface-variant: "#526574"
  dark:
    primary: "#00B4F0"
    on-primary: "#05080B"
    surface: "#05080B"
    surface-container: "#0E1A24"
    on-surface: "#FFFFFF"
    on-surface-variant: "#9BAFBE"
```

## Typography

**Sora** drives display headings, section titles, and prominent task titles with confident geometric clarity. **Manrope** powers body copy, labels, metadata, buttons, and navigation with crisp legibility at mobile sizes.

- **Wordmark:** Lowercase `unstuck` in Sora Bold (`700`) with a geometric `#00B4F0` Electric Cyan square full stop.
- **Number Formatting:** All timers, counts, percentages, and durations use `tabular-nums`.

```yaml
typography:
  display-lg:
    fontFamily: "Sora"
    fontSize: 36px
    fontWeight: 700
    lineHeight: 42px
    letterSpacing: -0.8px
  display-lg-mobile:
    fontFamily: "Sora"
    fontSize: 26px
    fontWeight: 700
    lineHeight: 32px
    letterSpacing: -0.6px
  headline-lg:
    fontFamily: "Sora"
    fontSize: 22px
    fontWeight: 700
    lineHeight: 28px
    letterSpacing: -0.45px
  headline-md:
    fontFamily: "Sora"
    fontSize: 18px
    fontWeight: 700
    lineHeight: 24px
    letterSpacing: -0.35px
  title-lg:
    fontFamily: "Sora"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 22px
    letterSpacing: -0.2px
  title-md:
    fontFamily: "Sora"
    fontSize: 15px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: -0.15px
  body-lg:
    fontFamily: "Manrope"
    fontSize: 15px
    fontWeight: 500
    lineHeight: 22px
    letterSpacing: 0px
  body-md:
    fontFamily: "Manrope"
    fontSize: 13px
    fontWeight: 500
    lineHeight: 19px
    letterSpacing: 0px
  label-lg:
    fontFamily: "Manrope"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 18px
    letterSpacing: 0px
  label-md:
    fontFamily: "Manrope"
    fontSize: 12px
    fontWeight: 600
    lineHeight: 16px
    letterSpacing: 0.1px
  label-sm:
    fontFamily: "Manrope"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 14px
    letterSpacing: 0.15px
```

## Layout & Spacing

Android-first mobile layout targeting `390 × 884` logical pixels with `20px` horizontal margins, `4px` and `8px` spacing increments, realistic touch targets (`>= 44px`), and Android gesture-bar safe-area clearance.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 12px
  gutter-lg: 16px
  gutter-xl: 20px
  section: 24px
  page-margin: 20px
```

## Elevation & Depth

Five distinct glass and solid material tiers establish calm, readable hierarchy. Text-bearing glass cards never apply `backdrop-filter` directly on the text container (using crisp translucent gradients with `isolation: isolate`, or isolating blur on an `absolute inset-0` backdrop layer) so typography remains razor-sharp:
1. **Light Frosted Glass:** `linear-gradient(155deg, rgba(255, 255, 255, 0.94), rgba(247, 250, 252, 0.88))` with `1px solid rgba(255, 255, 255, 0.95)`, `isolation: isolate`, and soft cool-slate shadow.
2. **Dark Frosted Glass:** `linear-gradient(155deg, rgba(14, 26, 36, 0.95), rgba(5, 8, 11, 0.98))` with `1px solid rgba(255, 255, 255, 0.12)` and subtle top-edge inner highlight.
3. **Elevated Translucent Glass:** `rgba(234, 245, 251, 0.90)` with refined neumorphic outer/inner highlights.
4. **Subtle Inset Glass:** `rgba(234, 245, 251, 0.65)` with soft inner shadow for tracks, wells, and nested controls.
5. **Floating Glass Dock & Sheets:** `rgba(255, 255, 255, 0.90)` with `blur(24px)` and elevated ambient shadow.

## Shapes

Controlled, modern corner radii: `14px`–`22px` for cards and sheets, `14px` (`rounded-md`) for compact action buttons, `10px`–`14px` for icon wells, and `9999px` (`rounded-full`) for full-width primary/secondary buttons, pills, capsules, and the floating navigation dock.

```yaml
rounded:
  sm: 6px
  DEFAULT: 10px
  md: 14px
  lg: 18px
  xl: 22px
  full: 9999px
```

## Motion & Micro-interaction

Subtle, purposeful motion (`140ms`–`220ms`) using `transform` and `opacity` only.

```yaml
motion:
  state-change:
    duration: 140ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-enter:
    duration: 220ms
    delay: 0ms
    timingFunction: cubic-bezier(0.16, 1, 0.3, 1)
  surface-exit:
    duration: 140ms
    delay: 0ms
    timingFunction: cubic-bezier(0.4, 0, 1, 1)
```

## Voice & Content Strategy

Calm, encouraging, non-gamified, and action-first. Never invent fake progress. Every empty or error state explains what happened clearly and offers a single helpful next step.

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Input Field** → `@components/input-field.html` — `input-field-text`, `input-field-icon`
- **Loading** → `@components/loading.html` — `loading-linear`, `loading-linear-2`, `loading-circular`, `loading-circular-2`, `loading-meter`
- **Modal** → `@components/modal.html` — `modal-standard`, `modal-alert`, `modal-drawer`
- **Toast** → `@components/toast.html` — `toast-success`
