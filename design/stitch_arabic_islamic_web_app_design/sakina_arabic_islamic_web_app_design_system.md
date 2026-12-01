---
name: "سكينة (Sakina) - Arabic Islamic Web App Design System"
description: "A serene, trustworthy, uncluttered design system for modern Arabic Islamic web applications, fully RTL with harmonious green-and-gold aesthetic."
---

## Overview

سكينة (Sakina) is a calm, contemplative, and functional design system tailored for modern Muslims engaging daily with spiritual practices: Prayer Times (مواقيت الصلاة), Qibla (القبلة), The Noble Quran (القرآن الكريم), and Azkar & Supplications (الأذكار).

The experience is strictly peaceful and dignified: no advertisement clutter, no jarring high-frequency visuals, and no heavy or faux-gilded ornamentation. Instead, it balances rich botanical forest greens with warm, restrained gold accents, generous breathing room, organic 16–24px rounded surfaces, and authentic classical typography paired with modern geometric Arabic UI typefaces.

Every layout is built natively from right to left (`dir="rtl"`), ensuring cultural authenticity, natural reading rhythm, and fluid multi-device adaptability across desktop (1440px), tablet (768px), and mobile (390px).

## Colors

The palette is led by deep, grounded sanctuary greens complemented by parchment-tinted surfaces and restrained gold highlights for sacred moments, the upcoming prayer, and Quranic verse ornaments.

- **Primary 900 (`#0B3D2E`):** Headers, active dark banners, and brand anchors.
- **Primary 700 (`#0F5132`):** Interactive hover states and emphasized navigation cues.
- **Primary 500 (`#1B7F5C`):** Primary action buttons, active navigation, and key toggles.
- **Primary 300 (`#6CC4A1`):** Progress rings and gentle highlights.
- **Primary 100 (`#E8F5EE`):** Soft chip backgrounds, active row fills, and calm containers.
- **Accent Gold (`#C9A227`):** Next-prayer countdown indicator, Kaaba directional needle, and Quran verse markers.
- **Neutrals & Surfaces:** Clean serene parchment `#F7FAF8` and pure cards `#FFFFFF` in light mode; deep contemplative night `#0A1512` and `#12231D` in dark mode.

```yaml
colors:
  primary-900: "#0B3D2E"
  primary-700: "#0F5132"
  primary-500: "#1B7F5C"
  primary-300: "#6CC4A1"
  primary-100: "#E8F5EE"
  accent-gold: "#C9A227"
  gold-light: "#FDF8E7"
  success: "#1B7F5C"
  warning: "#D97706"
  error: "#DC2626"
  info: "#0284C7"
  light:
    primary: "#0F5132"
    on-primary: "#FFFFFF"
    secondary: "#1B7F5C"
    on-secondary: "#FFFFFF"
    accent: "#8F6E0B"
    on-accent: "#FFFFFF"
    surface: "#FFFFFF"
    on-surface: "#0B1F17"
    surface-container: "#F7FAF8"
    on-surface-container: "#0B1F17"
    surface-container-high: "#E8F5EE"
    on-surface-container-high: "#0F5132"
    outline: "#DCE7E1"
    outline-variant: "#BACFC4"
    muted: "#5B6F66"
  dark:
    primary: "#6CC4A1"
    on-primary: "#0A1512"
    secondary: "#A3E3C7"
    on-secondary: "#0A1512"
    accent: "#F2CF66"
    on-accent: "#3D2E04"
    surface: "#12231D"
    on-surface: "#EAF3EE"
    surface-container: "#0A1512"
    on-surface-container: "#EAF3EE"
    surface-container-high: "#1A3229"
    on-surface-container-high: "#A3E3C7"
    outline: "#26483C"
    outline-variant: "#365E4F"
    muted: "#8FAAA0"
```

## Typography

The typography leverages a dual-type strategy tailored to the Arabic language:
1. **IBM Plex Sans Arabic** for the modern UI hierarchy (navigation, buttons, prayer names, countdown labels, tabs, and system settings).
2. **Amiri** for the sacred Quranic scriptures, Hadith, Azkar, and supplication texts, set with generous line height (approx. 2.0) and comfortable letterforms.

Every level over 32px includes a corresponding `-mobile` specification for responsive viewports.

Icons: Material Symbols Outlined

```yaml
typography:
  display-lg:
    fontFamily: "IBM Plex Sans Arabic"
    fontSize: 48px
    fontWeight: 700
    lineHeight: 56px
    letterSpacing: 0px
  display-lg-mobile:
    fontFamily: "IBM Plex Sans Arabic"
    fontSize: 32px
    fontWeight: 700
    lineHeight: 40px
    letterSpacing: 0px
  display-md:
    fontFamily: "IBM Plex Sans Arabic"
    fontSize: 36px
    fontWeight: 600
    lineHeight: 44px
    letterSpacing: 0px
  display-md-mobile:
    fontFamily: "IBM Plex Sans Arabic"
    fontSize: 28px
    fontWeight: 600
    lineHeight: 36px
    letterSpacing: 0px
  headline-lg:
    fontFamily: "IBM Plex Sans Arabic"
    fontSize: 28px
    fontWeight: 600
    lineHeight: 36px
    letterSpacing: 0px
  headline-md:
    fontFamily: "IBM Plex Sans Arabic"
    fontSize: 22px
    fontWeight: 600
    lineHeight: 30px
    letterSpacing: 0px
  headline-sm:
    fontFamily: "IBM Plex Sans Arabic"
    fontSize: 18px
    fontWeight: 600
    lineHeight: 26px
    letterSpacing: 0px
  quran-lg:
    fontFamily: "Amiri"
    fontSize: 32px
    fontWeight: 700
    lineHeight: 64px
    letterSpacing: 0px
  quran-md:
    fontFamily: "Amiri"
    fontSize: 24px
    fontWeight: 700
    lineHeight: 50px
    letterSpacing: 0px
  body-lg:
    fontFamily: "IBM Plex Sans Arabic"
    fontSize: 18px
    fontWeight: 400
    lineHeight: 28px
    letterSpacing: 0px
  body-md:
    fontFamily: "IBM Plex Sans Arabic"
    fontSize: 16px
    fontWeight: 400
    lineHeight: 24px
    letterSpacing: 0px
  body-sm:
    fontFamily: "IBM Plex Sans Arabic"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0px
  label-lg:
    fontFamily: "IBM Plex Sans Arabic"
    fontSize: 15px
    fontWeight: 600
    lineHeight: 22px
    letterSpacing: 0px
  label-md:
    fontFamily: "IBM Plex Sans Arabic"
    fontSize: 13px
    fontWeight: 500
    lineHeight: 18px
    letterSpacing: 0px
  label-sm:
    fontFamily: "IBM Plex Sans Arabic"
    fontSize: 11px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0px
```

## Layout & Spacing

Layout adheres to an 8pt baseline rhythm with 4pt half-steps for micro-alignments. Desktop screens use a 12-column grid with a right-hand sidebar for RTL navigation. Tablet (768px) and mobile (390px) use fluid containers with a bottom navigation bar.

```yaml
spacing:
  spacing-2xs: 4px
  spacing-xs: 8px
  spacing-sm: 12px
  spacing-md: 16px
  spacing-lg: 24px
  spacing-xl: 32px
  spacing-2xl: 48px
  spacing-3xl: 64px
  page-margin: 24px
```

## Elevation & Depth

Surfaces maintain quiet dignity through soft borders (`1px solid #DCE7E1` in light, `#26483C` in dark) combined with subtle, diffused ambient shadows (`box-shadow: 0 4px 20px -2px rgba(11, 61, 46, 0.05)`). Floating sheets and sticky navigation bars use elevated backdrop filters with high-opacity grounding. Heavy drop shadows and harsh black borders are strictly forbidden.

## Shapes

Shapes feature serene, tactile rounded corners with 16px for standard cards and chips, 20–24px for hero cards and modals, and full pill shapes (`9999px`) for action buttons, badge indicators, and prayer time capsules.

```yaml
rounded:
  sm: 6px
  DEFAULT: 10px
  md: 14px
  lg: 18px
  xl: 24px
  full: 9999px
```

## Motion & Micro-interaction

Micro-interactions feel calm and organic. Tap targets on touch devices are strictly 44px minimum. The Tasbeeh counter and prayer progress indicators utilize smooth cubic-bezier transitions mimicking physical prayer beads and celestial clockwork.

```yaml
motion:
  state-change:
    duration: 150ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 250ms
    delay: 0ms
    timingFunction: cubic-bezier(0.16, 1, 0.3, 1)
  counter-pulse:
    duration: 200ms
    delay: 0ms
    timingFunction: cubic-bezier(0.34, 1.56, 0.64, 1)
```

## Voice & Content Strategy

The app communicates in clear, respectful, classical Arabic (فصحى معاصرة). Tone is reassuring, spiritual, and uncluttered.
- Numbers use authentic Arabic-Indic numerals (٠١٢٣٤٥٦٧٨٩) with seamless data-driven fallback capability.
- Actions are named purposefully: "استماع للتلاوة", "تحديد القبلة", "حفظ الآية", "بدء الورد", "تغيير المدينة".
- Empty and informational states offer gentle guidance: "تقبل الله طاعتكم", "يرجى تفعيل إذن الموقع لتحديد القبلة بدقة".

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Accordion** → `@components/accordion.html`: `accordion-single`, `accordion-group`
- **Button** → `@components/button.html`: `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html`: `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Modal** → `@components/modal.html`: `modal-standard`, `modal-alert`, `modal-drawer`
- **Tabs** → `@components/tabs.html`: `tabs-horizontal`, `tabs-with-icon`
